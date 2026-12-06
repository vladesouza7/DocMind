"""Middlewares ASGI puros: não fazem buffer, então o streaming (SSE) passa direto."""

from __future__ import annotations

import logging
import time

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .responses import problem

log = logging.getLogger("docmind")

SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"same-origin"),
    (b"x-frame-options", b"DENY"),
]


class SecurityHeaders:
    """Aplica cabeçalhos básicos de proteção do navegador."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def wrapped(message: Message) -> None:
            if message["type"] == "http.response.start":
                names = {h for h, _ in SECURITY_HEADERS}
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() not in names]
                message["headers"] = headers + SECURITY_HEADERS
            await send(message)

        await self.app(scope, receive, wrapped)


class AccessLog:
    """Registra método, caminho, status e duração; transforma exceções em 500."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        start = time.perf_counter()
        status = 0

        async def wrapped(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, wrapped)
        except Exception:
            log.exception("erro inesperado path=%s", scope["path"])
            if status:
                raise  # a resposta já começou: só resta encerrar a conexão
            status = 500
            await problem(500, "Erro interno", "Ocorreu um erro inesperado.")(scope, receive, send)
        finally:
            ms = int((time.perf_counter() - start) * 1000)
            log.info("http method=%s path=%s status=%s ms=%d", scope["method"], scope["path"], status, ms)
