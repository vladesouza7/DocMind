"""Ponto de entrada: ``python -m docmind_api`` ou ``docmind-api``."""

from __future__ import annotations

import logging
import sys

import uvicorn

from . import config
from .app import create_app


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, stream=sys.stdout, format="time=%(asctime)s level=%(levelname)s msg=%(message)s"
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)  # o AccessLog já registra cada chamada
    log = logging.getLogger("docmind")
    try:
        cfg = config.load()
    except config.ConfigError as e:
        log.error("configuração inválida err=%s", e)
        sys.exit(1)

    log.info("DocMind API no ar addr=%s:%d upstream=%s", cfg.host, cfg.port, cfg.api_url)
    uvicorn.run(
        create_app(cfg),
        host=cfg.host,
        port=cfg.port,
        access_log=False,  # o middleware AccessLog já registra cada requisição
        log_config=None,
        proxy_headers=True,
        timeout_graceful_shutdown=10,
        server_header=False,
    )


if __name__ == "__main__":
    main()
