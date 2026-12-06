"""Repassa as chamadas do navegador para a API Vlade-RAG.

A API não habilita CORS, então o navegador fala só com /api neste servidor e o proxy
encaminha para o servidor padrão (VRAG_API_URL) ou para o escolhido pelo usuário,
informado no cabeçalho X-Vrag-Server. Respostas em streaming (SSE) são repassadas
sem buffer, pedaço a pedaço.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Sequence

import httpx
from fastapi import Request
from starlette.background import BackgroundTask
from starlette.responses import Response, StreamingResponse

from .config import parse_server
from .responses import problem

log = logging.getLogger("docmind")

# Cabeçalho com o servidor escolhido pelo usuário.
HEADER_SERVER = "x-vrag-server"

# Limite do corpo das requisições: a API aceita arquivos de até 50 MiB
# (max_upload_bytes) e o restante é margem para o multipart.
MAX_BODY = 55 << 20

# Cabeçalhos de uma só conexão (RFC 9110, seção 7.6.1): não atravessam o proxy.
HOP_BY_HOP = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "proxy-connection",
        "te",
        "trailer",
        "transfer-encoding",
        "upgrade",
    }
)
# Removidos da requisição: o proxy os recalcula.
DROP_REQUEST = HOP_BY_HOP | {
    "host",
    HEADER_SERVER,
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
    "forwarded",
}


class BodyTooLarge(Exception):
    pass


def new_client(transport: httpx.AsyncBaseTransport | None = None) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=transport,
        # A resposta só começa depois da busca e do primeiro token do modelo: pode demorar.
        # No streaming, o limite vale para o intervalo entre dois pedaços.
        timeout=httpx.Timeout(connect=10.0, read=300.0, write=60.0, pool=10.0),
        # A API (uvicorn) fecha conexões ociosas após 5 s; reaproveitar uma delas num POST
        # devolve erro, e POST não é repetido. Fechamos as ociosas antes disso.
        limits=httpx.Limits(keepalive_expiry=4.0),
        follow_redirects=False,
        trust_env=False,
    )


class Proxy:
    def __init__(self, default: str, allowed: Sequence[str], client: httpx.AsyncClient) -> None:
        self.default = default
        self.allowed = tuple(allowed)
        self.client = client

    def target(self, requested: str | None) -> str | None:
        """Escolhe o destino: o padrão, ou o servidor pedido se estiver na lista de permitidos.

        Sem lista, nenhum outro servidor é aceito: evita que o proxy alcance hosts
        arbitrários (SSRF).
        """
        if not requested:
            return self.default
        try:
            server = parse_server(requested)
        except ValueError:
            return None
        if server == self.default or server in self.allowed:
            return server
        return None

    async def handle(self, request: Request, path: str) -> Response:
        target = self.target(request.headers.get(HEADER_SERVER))
        if target is None:
            return problem(
                400,
                "Servidor não permitido",
                "O endereço informado não é válido ou não está na lista de servidores permitidos.",
            )

        length = request.headers.get("content-length")
        if length is not None and length.isdigit() and int(length) > MAX_BODY:
            return too_large()
        has_body = length not in (None, "0") or "transfer-encoding" in request.headers

        url = httpx.URL(target).copy_with(raw_path=_raw_path(request, path))
        upstream_req = self.client.build_request(
            request.method,
            url,
            headers=self._request_headers(request),
            content=_limited(request.stream()) if has_body else None,
        )
        try:
            upstream = await self.client.send(upstream_req, stream=True)
        except BodyTooLarge:
            return too_large()
        except httpx.HTTPError as e:
            log.warning("api indisponível err=%r path=%s", e, request.url.path)
            return problem(502, "Servidor indisponível", "Não foi possível falar com o servidor da API.")

        response = StreamingResponse(
            _relay(upstream, request.url.path),
            status_code=upstream.status_code,
            background=BackgroundTask(upstream.aclose),
        )
        response.raw_headers = _response_headers(upstream)
        return response

    def _request_headers(self, request: Request) -> list[tuple[str, str]]:
        connection = _connection_tokens(request.headers.getlist("connection"))
        headers = [
            (k, v) for k, v in request.headers.items() if k not in DROP_REQUEST and k not in connection
        ]
        client_ip = request.client.host if request.client else ""
        prior = request.headers.get("x-forwarded-for")
        forwarded_for = f"{prior}, {client_ip}" if prior and client_ip else (prior or client_ip)
        if forwarded_for:
            headers.append(("x-forwarded-for", forwarded_for))
        if host := request.headers.get("host"):
            headers.append(("x-forwarded-host", host))
        headers.append(("x-forwarded-proto", request.url.scheme))
        return headers


def too_large() -> Response:
    return problem(413, "Arquivo muito grande", "O limite de envio é 50 MB por arquivo.")


def _raw_path(request: Request, path: str) -> bytes:
    """Caminho sem o prefixo /api, ainda codificado como chegou (preserva %2F e afins)."""
    raw: bytes = request.scope.get("raw_path") or b""
    raw = raw[len(b"/api") :] if raw.startswith(b"/api/") else ("/" + path.lstrip("/")).encode()
    query: bytes = request.scope.get("query_string") or b""
    return raw + (b"?" + query if query else b"")


async def _limited(stream: AsyncIterator[bytes]) -> AsyncIterator[bytes]:
    total = 0
    async for chunk in stream:
        total += len(chunk)
        if total > MAX_BODY:
            raise BodyTooLarge
        yield chunk


async def _relay(upstream: httpx.Response, path: str) -> AsyncIterator[bytes]:
    try:
        async for chunk in upstream.aiter_raw():
            yield chunk
    except httpx.HTTPError as e:
        # A resposta já começou: só resta encerrar; o navegador percebe a interrupção.
        log.warning("resposta da api interrompida err=%r path=%s", e, path)


def _connection_tokens(values: list[str]) -> set[str]:
    return {t.strip().lower() for v in values for t in v.split(",") if t.strip()}


def _response_headers(upstream: httpx.Response) -> list[tuple[bytes, bytes]]:
    connection = _connection_tokens(upstream.headers.get_list("connection"))
    return [
        (k.lower(), v)
        for k, v in upstream.headers.raw
        if k.lower().decode("latin-1") not in HOP_BY_HOP
        and k.lower().decode("latin-1") not in connection
        # O servidor deste processo põe os próprios.
        and k.lower() not in (b"server", b"date")
    ]
