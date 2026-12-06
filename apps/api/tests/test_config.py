import pytest

from docmind_api.config import ConfigError, load, parse_addr, parse_server


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("http://10.0.0.5:8000", "http://10.0.0.5:8000"),
        (" https://api.local/ ", "https://api.local"),
        ("http://localhost:18000", "http://localhost:18000"),
    ],
)
def test_parse_server_ok(raw: str, want: str) -> None:
    assert parse_server(raw) == want


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "10.0.0.5:8000",
        "ftp://x",
        "http://x/v1",
        "http://u:p@x",
        "http://x?a=1",
        "http://x:abc",
        "http://x/../etc",
    ],
)
def test_parse_server_rejects(raw: str) -> None:
    with pytest.raises(ValueError):
        parse_server(raw)


def test_load_allowed_servers() -> None:
    cfg = load({"VRAG_API_URL": "http://api:8000", "VRAG_ALLOWED_SERVERS": "http://a:1, https://b ,"})
    assert cfg.api_url == "http://api:8000"
    assert cfg.allowed_servers == ("http://a:1", "https://b")


def test_load_invalid_api_url() -> None:
    with pytest.raises(ConfigError):
        load({"VRAG_API_URL": "api:8000"})


def test_load_defaults() -> None:
    cfg = load({})
    assert (cfg.host, cfg.port, cfg.api_url, cfg.allowed_servers) == (
        "0.0.0.0",
        8080,
        "http://127.0.0.1:8000",
        (),
    )


@pytest.mark.parametrize(
    ("raw", "want"),
    [(":8080", ("0.0.0.0", 8080)), ("127.0.0.1:8090", ("127.0.0.1", 8090)), ("[::1]:9000", ("::1", 9000))],
)
def test_parse_addr(raw: str, want: tuple[str, int]) -> None:
    assert parse_addr(raw) == want


@pytest.mark.parametrize("raw", ["8080", ":", ":0", ":70000", "host:x"])
def test_parse_addr_rejects(raw: str) -> None:
    with pytest.raises(ValueError):
        parse_addr(raw)
