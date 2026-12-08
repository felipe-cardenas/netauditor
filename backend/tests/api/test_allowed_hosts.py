from fastapi.testclient import TestClient

from netauditor.api.app import create_app


def test_default_rejects_foreign_host(tmp_path):
    with TestClient(create_app(data_dir=tmp_path)) as c:
        assert c.get("/api/health", headers={"Host": "10.0.0.5"}).status_code == 400


def test_allowed_hosts_wildcard_accepts_foreign_host(tmp_path):
    with TestClient(create_app(data_dir=tmp_path, allowed_hosts=["*"])) as c:
        assert c.get("/api/health", headers={"Host": "10.0.0.5"}).status_code == 200


def _cancel(c, host, origin=None):
    headers = {"Host": host}
    if origin is not None:
        headers["Origin"] = origin
    return c.post("/api/jobs/nope/cancel", headers=headers).status_code


def test_lan_same_origin_write_allowed(tmp_path):
    # 404 = el guard dejo pasar la peticion (el trabajo no existe); 403 = bloqueada.
    with TestClient(create_app(data_dir=tmp_path, allowed_hosts=["*"])) as c:
        assert _cancel(c, "10.0.0.5:8765", "http://10.0.0.5:8765") == 404
        assert _cancel(c, "10.0.0.5", "http://10.0.0.5") == 404
        assert _cancel(c, "10.0.0.5:80", "http://10.0.0.5") == 404
        assert _cancel(c, "10.0.0.5:8765") == 404


def test_lan_foreign_origin_write_rejected(tmp_path):
    with TestClient(create_app(data_dir=tmp_path, allowed_hosts=["*"])) as c:
        assert _cancel(c, "10.0.0.5:8765", "http://10.0.0.6:8765") == 403
        assert _cancel(c, "10.0.0.5:8765", "http://10.0.0.5:9999") == 403
        assert _cancel(c, "10.0.0.5:8765", "https://10.0.0.5:8765.evil.example") == 403
        assert _cancel(c, "10.0.0.5:8765", "null") == 403


def test_loopback_origin_still_allowed(tmp_path):
    with TestClient(create_app(data_dir=tmp_path, allowed_hosts=["*"])) as c:
        assert _cancel(c, "10.0.0.5:8765", "http://localhost:5173") == 404
        assert _cancel(c, "127.0.0.1:8765", "http://127.0.0.1:5173") == 404


def test_lan_same_origin_websocket_allowed(tmp_path):
    import pytest
    from starlette.websockets import WebSocketDisconnect

    with TestClient(create_app(data_dir=tmp_path, allowed_hosts=["*"])) as c:
        with pytest.raises(WebSocketDisconnect) as foreign:
            with c.websocket_connect("/api/jobs/nope/ws",
                                     headers={"Host": "10.0.0.5:8765", "Origin": "http://10.0.0.6:8765"}):
                pass
        assert foreign.value.code == 1008
        with pytest.raises(WebSocketDisconnect) as same:
            with c.websocket_connect("/api/jobs/nope/ws",
                                     headers={"Host": "10.0.0.5:8765", "Origin": "http://10.0.0.5:8765"}) as ws:
                ws.receive_json()
        assert same.value.code != 1008
