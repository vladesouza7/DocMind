from __future__ import annotations

import asyncio
import socket
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager

import httpx
import pytest
import uvicorn
from fastapi.testclient import TestClient

from docmind_api.app import create_app
from docmind_api.config import Config
from docmind_api.proxy import MAX_BODY

DEFAULT = "http://default:8000"
OTHER = "http://other:8000"


def upstream(request: httpx.Request) -> httpx.Response:
    """Simula a API: devolve no cabeçalho o que recebeu."""
    return httpx.Response(
        200,
        headers={
            "X-Upstream": request.url.host,
            "X-Seen-Path": request.url.raw_path.decode(),
            "X-Seen-Auth": request.headers.get("authorization", ""),
            "X-Seen-Server": request.headers.get("x-vrag-server", ""),
            "X-Seen-Forwarded-For": request.headers.get("x-forwarded-for", ""),
            "X-Seen-Body": str(len(request.content)),
        },
        content=stream(b"ok"),
    )


async def stream(*chunks: bytes):
    # Corpo em stream, como o de uma API real (o MockTransport lê bytes de uma vez).
    for chunk in chunks:
        yield chunk


@contextmanager
def client(
    *allowed: str, default: str = DEFAULT, handler: Callable[[httpx.Request], httpx.Response] = upstream
) -> Iterator[TestClient]:
    cfg = Config(api_url=default, allowed_servers=allowed)
    with TestClient(create_app(cfg, transport=httpx.MockTransport(handler))) as c:
        yield c


def test_forwards_to_default_without_prefix() -> None:
    with client() as c:
        r = c.get("/api/v1/knowledge-bases?limit=5", headers={"Authorization": "Bearer k"})
    assert r.status_code == 200
    assert r.text == "ok"
    assert r.headers["x-upstream"] == "default"
    assert r.headers["x-seen-path"] == "/v1/knowledge-bases?limit=5"
    assert r.headers["x-seen-auth"] == "Bearer k"
    assert r.headers["x-seen-forwarded-for"]


def test_keeps_encoded_path() -> None:
    with client() as c:
        r = c.get("/api/v1/knowledge-bases/a%2Fb/documents")
    assert r.headers["x-seen-path"] == "/v1/knowledge-bases/a%2Fb/documents"


def test_routes_by_header_and_strips_it() -> None:
    with client(OTHER) as c:
        r = c.get("/api/health/live", headers={"X-Vrag-Server": OTHER})
    assert r.headers["x-upstream"] == "other"
    assert r.headers["x-seen-server"] == "", "o cabeçalho X-Vrag-Server não deveria chegar à API"


def test_rejects_other_servers_without_allow_list() -> None:
    with client() as c:
        for server in (OTHER, "http://169.254.169.254", "http://127.0.0.1:22"):
            r = c.get("/api/x", headers={"X-Vrag-Server": server})
            assert r.status_code == 400, server
        assert c.get("/api/x", headers={"X-Vrag-Server": DEFAULT}).status_code == 200


def test_allow_list() -> None:
    with client("http://somente-este:1") as c:
        assert c.get("/api/x", headers={"X-Vrag-Server": OTHER}).status_code == 400
        assert c.get("/api/x", headers={"X-Vrag-Server": DEFAULT}).status_code == 200
        assert c.get("/api/x", headers={"X-Vrag-Server": "http://x/../etc"}).status_code == 400


def test_forwards_body() -> None:
    with client() as c:
        r = c.post("/api/v1/knowledge-bases/kb/documents", files={"file": ("a.txt", b"x" * 1000)})
    assert r.status_code == 200
    assert int(r.headers["x-seen-body"]) > 1000


def test_rejects_oversized_body() -> None:
    with client() as c:
        r = c.post(
            "/api/v1/knowledge-bases/kb/documents",
            content=b"x",
            headers={"Content-Length": str(MAX_BODY + 1)},
        )
    assert r.status_code == 413
    assert "problem+json" in r.headers["content-type"]


def test_rejects_oversized_streamed_body() -> None:
    def chunks() -> Iterator[bytes]:
        for _ in range(MAX_BODY // (1 << 20) + 2):
            yield b"x" * (1 << 20)

    with client() as c:
        r = c.post("/api/v1/knowledge-bases/kb/documents", content=chunks())
    assert r.status_code == 413


def test_bad_gateway_as_problem_json() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    with client(handler=down) as c:
        r = c.get("/api/health/live")
    assert r.status_code == 502
    assert "problem+json" in r.headers["content-type"]


def test_bff_routes_and_security_headers() -> None:
    with client() as c:
        health = c.get("/bff/health")
        cfg = c.get("/bff/config")
        missing = c.get("/nada")
    assert health.json() == {"status": "ok"}
    assert cfg.json() == {"apiUrl": DEFAULT}
    assert missing.status_code == 404
    assert "problem+json" in missing.headers["content-type"]
    for r in (health, cfg, missing):
        assert r.headers["x-content-type-options"] == "nosniff"
        assert r.headers["x-frame-options"] == "DENY"
        assert r.headers["referrer-policy"] == "same-origin"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_streams_sse_without_buffering() -> None:
    """O primeiro evento do SSE precisa chegar antes de a API terminar a resposta."""
    release = threading.Event()

    async def events():
        yield b'event: delta\ndata: {"text":"Ol\xc3\xa1"}\n\n'
        while not release.is_set():
            await asyncio.sleep(0.02)
        yield b"event: done\ndata: {}\n\n"

    def sse(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=events())

    port = free_port()
    app = create_app(Config(api_url=DEFAULT), transport=httpx.MockTransport(sse))
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 5
        while not server.started:
            if time.monotonic() > deadline:
                pytest.fail("o servidor não subiu")
            time.sleep(0.02)

        with (
            httpx.Client(timeout=2.0) as http,
            http.stream("POST", f"http://127.0.0.1:{port}/api/v1/knowledge-bases/kb/query") as r,
        ):
            assert r.headers["content-type"].startswith("text/event-stream")
            lines = r.iter_lines()
            assert next(lines) == "event: delta"  # estoura o timeout se o proxy segurar o evento
            release.set()
            assert "event: done" in list(lines)
    finally:
        release.set()
        server.should_exit = True
        thread.join(timeout=5)
