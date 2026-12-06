"""Aplicação ASGI do DocMind: backend do frontend que repassa /api para a Vlade-RAG."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from .config import Config
from .middleware import AccessLog, SecurityHeaders
from .proxy import Proxy, new_client
from .responses import problem

METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]


def create_app(cfg: Config, transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with new_client(transport) as client:
            app.state.proxy = Proxy(cfg.api_url, cfg.allowed_servers, client)
            yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/bff/health")
    async def health() -> JSONResponse:
        return JSONResponse({"status": "ok"})

    @app.get("/bff/config")
    async def config() -> JSONResponse:
        return JSONResponse({"apiUrl": cfg.api_url})

    @app.api_route("/api/{path:path}", methods=METHODS)
    async def api(request: Request, path: str):
        return await request.app.state.proxy.handle(request, path)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        if exc.status_code == 404:
            return problem(404, "Não encontrado", "Rota inexistente.")
        return problem(exc.status_code, "Erro", str(exc.detail))

    # O primeiro middleware adicionado fica por dentro.
    app.add_middleware(SecurityHeaders)
    app.add_middleware(AccessLog)
    return app
