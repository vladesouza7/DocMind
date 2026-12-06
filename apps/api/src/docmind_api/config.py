"""Configuração do servidor, lida de variáveis de ambiente."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from urllib.parse import urlsplit


class ConfigError(ValueError):
    """Configuração inválida."""


@dataclass(frozen=True)
class Config:
    # Endereço em que o servidor escuta (DOCMIND_ADDR), no formato [host]:porta.
    host: str = "0.0.0.0"
    port: int = 8080
    # Servidor Vlade-RAG padrão (VRAG_API_URL).
    api_url: str = "http://127.0.0.1:8000"
    # Servidores que o navegador pode escolher (VRAG_ALLOWED_SERVERS, separados por vírgula).
    # Vazio: só o servidor padrão.
    allowed_servers: tuple[str, ...] = field(default_factory=tuple)


def load(environ: dict[str, str] | None = None) -> Config:
    env = os.environ if environ is None else environ

    def get(key: str, fallback: str) -> str:
        return (env.get(key) or "").strip() or fallback

    try:
        api_url = parse_server(get("VRAG_API_URL", "http://127.0.0.1:8000"))
    except ValueError as e:
        raise ConfigError(f"VRAG_API_URL: {e}") from e

    allowed: list[str] = []
    for raw in (env.get("VRAG_ALLOWED_SERVERS") or "").split(","):
        if not (raw := raw.strip()):
            continue
        try:
            allowed.append(parse_server(raw))
        except ValueError as e:
            raise ConfigError(f"VRAG_ALLOWED_SERVERS: {e}") from e

    try:
        host, port = parse_addr(get("DOCMIND_ADDR", ":8080"))
    except ValueError as e:
        raise ConfigError(f"DOCMIND_ADDR: {e}") from e

    return Config(host=host, port=port, api_url=api_url, allowed_servers=tuple(allowed))


def parse_server(raw: str) -> str:
    """Aceita só a origem de um servidor: http(s)://host[:porta], sem caminho nem credenciais."""
    value = raw.strip().rstrip("/")
    error = ValueError(f"endereço inválido {raw!r}: use http(s)://host:porta")
    try:
        u = urlsplit(value)
        _ = u.port  # valida a porta
    except ValueError:
        raise error from None
    if (
        u.scheme not in ("http", "https")
        or not u.hostname
        or u.username is not None
        or u.password is not None
        or u.path
        or u.query
        or u.fragment
        or "?" in value
        or "#" in value
    ):
        raise error
    return f"{u.scheme}://{u.netloc}"


def parse_addr(raw: str) -> tuple[str, int]:
    """Lê ``[host]:porta``; sem host, escuta em todas as interfaces (como ``:8080``)."""
    host, sep, port = raw.rpartition(":")
    if not sep or not port.isdigit() or not 0 < int(port) < 65536:
        raise ValueError(f"endereço inválido {raw!r}: use [host]:porta")
    return (host.strip("[]") or "0.0.0.0"), int(port)
