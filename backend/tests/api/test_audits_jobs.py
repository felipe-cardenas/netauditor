import threading

import pytest

from netauditor.api import jobs as jobs_module


def _upload(client, data, nombre="Demo", name="d.zip"):
    return client.post(
        "/api/audits",
        data={"nombre": nombre},
        files={"file": (name, data, "application/zip")},
    )


def _terminal(s):
    return s["status"] in ("done", "error", "cancelled")


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_create_audit_and_poll_job(client, demo_zip, wait_until):
    r = _upload(client, demo_zip.read_bytes())
    assert r.status_code == 202
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=60)
    assert st["status"] == "done" and st["audit_id"]
    assert st["progress"] == 100
    audits = client.get("/api/audits").json()
    assert audits[0]["device_count"] == 8
    assert audits[0]["finding_count"] > 0
    aid = audits[0]["id"]
    assert client.get(f"/api/audits/{aid}").json()["nombre"] == "Demo"


def test_rejects_non_zip(client):
    assert _upload(client, b"hola", nombre="x", name="a.zip").status_code == 422


@pytest.mark.parametrize("nombre", ["", "x" * 121])
def test_rejects_bad_nombre(client, demo_zip, nombre):
    assert _upload(client, demo_zip.read_bytes(), nombre=nombre).status_code == 422


def test_device_detail_404(client):
    assert client.get("/api/audits/999/devices/1").status_code == 404
    assert client.get("/api/audits/999").status_code == 404


def test_delete_missing_audit_404(client):
    assert client.delete("/api/audits/999").status_code == 404


def test_unknown_job_404(client):
    assert client.get("/api/jobs/nope").status_code == 404
    assert client.post("/api/jobs/nope/cancel").status_code == 404


def test_device_detail_and_delete(client, demo_zip, wait_until):
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=60)
    aid = st["audit_id"]
    from netauditor.db.repository import Repository

    devices = Repository().get_devices_by_audit(aid)
    detail = client.get(f"/api/audits/{aid}/devices/{devices[0].id}")
    assert detail.status_code == 200
    body = detail.json()
    assert set(body) == {"device", "inventory", "interfaces", "findings"}
    assert body["device"]["id"] == devices[0].id
    assert all(f["device_id"] == devices[0].id for f in body["findings"])
    assert client.get(f"/api/audits/{aid}/devices/999999").status_code == 404
    assert client.delete(f"/api/audits/{aid}").status_code == 204
    assert client.get(f"/api/audits/{aid}").status_code == 404


def test_ws_streams_until_terminal(client, demo_zip):
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    seen = []
    with client.websocket_connect(f"/api/jobs/{jid}/ws") as ws:
        while True:
            msg = ws.receive_json()
            seen.append(msg)
            if _terminal(msg):
                break
    assert seen[-1]["status"] == "done"
    progress = [m["progress"] for m in seen]
    assert progress == sorted(progress)
    # late subscriber gets the final state and the socket closes
    with client.websocket_connect(f"/api/jobs/{jid}/ws") as ws:
        assert ws.receive_json()["status"] == "done"


def test_job_error_state(client, demo_zip, monkeypatch, wait_until):
    def boom(self, progress_callback=None, log_callback=None):
        raise RuntimeError("boom")

    monkeypatch.setattr(jobs_module.AuditRunner, "run", boom)
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=30)
    assert st["status"] == "error"
    assert "boom" in st["error"]


def test_job_cancel(client, demo_zip, monkeypatch, wait_until):
    started = threading.Event()

    class FakeRunner:
        def __init__(self, audit, zip_path, config=None, **kwargs):
            self.audit_id = 0
            self._stop = threading.Event()

        def cancel(self):
            self._stop.set()

        def run(self, progress_callback=None, log_callback=None):
            progress_callback(5, "working")
            started.set()
            self._stop.wait(20)
            return False

    monkeypatch.setattr(jobs_module, "AuditRunner", FakeRunner)
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    assert started.wait(10)
    r = client.post(f"/api/jobs/{jid}/cancel")
    assert r.status_code == 200
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=20)
    assert st["status"] == "cancelled"


def test_static_spa_fallback(tmp_path):
    from fastapi.testclient import TestClient

    from netauditor.api.app import create_app
    from netauditor.db.database import Database

    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<html>spa</html>")
    Database.reset_instance()
    with TestClient(create_app(tmp_path / "data", static)) as c:
        assert "spa" in c.get("/algo/ruta").text
        assert c.get("/api/nope").status_code == 404
        assert c.get("/api/health").json()["status"] == "ok"
    Database.reset_instance()


def test_openapi_typed_device_detail(client):
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    for name in ("DeviceOut", "InventoryOut", "InterfaceOut", "FindingOut", "DeviceDetail"):
        assert name in schemas
    assert schemas["DeviceDetail"]["properties"]["device"]["$ref"].endswith("DeviceOut")


def test_device_detail_demo_values(client, demo_zip, wait_until):
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    aid = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=60)["audit_id"]
    from netauditor.db.repository import Repository

    dev = Repository().get_devices_by_audit(aid)[0]
    body = client.get(f"/api/audits/{aid}/devices/{dev.id}").json()
    assert body["device"]["hostname"] == dev.hostname
    assert body["device"]["tipo_visual"] == dev.tipo_visual
    assert isinstance(body["interfaces"], list)


def test_upload_too_large_413(client, demo_zip, monkeypatch, tmp_path):
    monkeypatch.setenv("NETAUDITOR_MAX_UPLOAD_MB", "0.0001")
    r = _upload(client, demo_zip.read_bytes())
    assert r.status_code == 413
    assert list((tmp_path / "uploads").glob("*")) == []


def test_upload_deleted_after_job(client, demo_zip, wait_until, tmp_path):
    jid = _upload(client, demo_zip.read_bytes()).json()["job_id"]
    wait_until(lambda: client.get(f"/api/jobs/{jid}").json(), _terminal, timeout=60)
    wait_until(lambda: list((tmp_path / "uploads").glob("*.zip")), lambda v: v == [], timeout=10)


def test_job_manager_unsubscribe_cleans_key(client):
    import asyncio

    from netauditor.api.jobs import JobManager
    from netauditor.api.schemas import AuditCreate

    async def go():
        jm = JobManager()
        jm._jobs["j"] = jobs_module.JobState(job_id="j")
        q = jm.subscribe("j")
        assert "j" in jm._subs
        jm.unsubscribe("j", q)
        assert "j" not in jm._subs
        jm.shutdown()

    assert AuditCreate
    asyncio.run(go())


def test_ws_idle_disconnect_unsubscribes(client, monkeypatch):
    release = threading.Event()

    class SlowRunner:
        def __init__(self, audit, zip_path, config=None, **kwargs):
            self.audit_id = 0

        def cancel(self):
            release.set()

        def run(self, progress_callback=None, log_callback=None):
            release.wait(20)
            return False

    monkeypatch.setattr(jobs_module, "AuditRunner", SlowRunner)
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("a.txt", "x")
    jid = _upload(client, buf.getvalue()).json()["job_id"]
    jm = client.app.state.job_manager
    with client.websocket_connect(f"/api/jobs/{jid}/ws") as ws:
        ws.receive_json()
        assert jm._subs.get(jid)
    import time

    for _ in range(50):
        if not jm._subs.get(jid):
            break
        time.sleep(0.1)
    assert not jm._subs.get(jid)
    release.set()


def test_origin_guard(client, demo_zip):
    r = client.post("/api/audits", data={"nombre": "x"},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")},
                    headers={"Origin": "http://evil.example"})
    assert r.status_code == 403
    assert client.post("/api/jobs/x/cancel", headers={"Origin": "http://localhost:5173"}).status_code == 404
    assert client.get("/api/health", headers={"Host": "evil.example"}).status_code == 400
    assert client.get("/api/health", headers={"Origin": "http://evil.example"}).status_code == 200


def test_audit_writes_nothing_under_cwd(tmp_path, monkeypatch, demo_zip, wait_until):
    from fastapi.testclient import TestClient

    from netauditor.api.app import create_app
    from netauditor.db.database import Database

    cwd = tmp_path / "cwd"
    cwd.mkdir()
    monkeypatch.chdir(cwd)
    monkeypatch.setenv("NETAUDITOR_DATA_DIR", str(tmp_path / "env-data"))
    data_dir = tmp_path / "app-data"
    Database.reset_instance()
    try:
        with TestClient(create_app(data_dir)) as c:
            jid = _upload(c, demo_zip.read_bytes()).json()["job_id"]
            st = wait_until(lambda: c.get(f"/api/jobs/{jid}").json(), _terminal, timeout=60)
    finally:
        Database.reset_instance()
    assert st["status"] == "done"
    assert not (cwd / "data").exists()
    assert list(cwd.iterdir()) == []
    assert (data_dir / "temp").is_dir()


@pytest.mark.parametrize("path", [
    "/..%2f..%2fpyproject.toml",
    "/..%2F..%2Fpyproject.toml",
    "/%2e%2e/%2e%2e/pyproject.toml",
    "/%2e%2e%2f%2e%2e%2fpyproject.toml",
    "/..%5c..%5cpyproject.toml",
    "/assets/..%2f..%2f..%2fpyproject.toml",
    "/%2e%2e/secret.txt",
    "/..%2fsecret.txt",
])
def test_static_spa_fallback_blocks_traversal(tmp_path, path):
    from fastapi.testclient import TestClient

    from netauditor.api.app import create_app
    from netauditor.db.database import Database

    (tmp_path / "secret.txt").write_text("TOP-SECRET")
    (tmp_path / "pyproject.toml").write_text("[project]\nname = 'leak'\n")
    static = tmp_path / "web" / "static"
    static.mkdir(parents=True)
    (static / "index.html").write_text("<html>spa</html>")
    (tmp_path / "web" / "pyproject.toml").write_text("[project]\nname = 'leak'\n")
    Database.reset_instance()
    try:
        with TestClient(create_app(tmp_path / "data", static)) as c:
            r = c.get(path)
    finally:
        Database.reset_instance()
    assert r.status_code in (200, 404)
    assert "leak" not in r.text and "TOP-SECRET" not in r.text
    if r.status_code == 200:
        assert r.text == "<html>spa</html>"


def test_static_spa_encoded_path_reaches_handler(tmp_path):
    """Control positivo: las rutas codificadas llegan decodificadas al handler (la prueba de arriba es real)."""
    from fastapi.testclient import TestClient

    from netauditor.api.app import create_app
    from netauditor.db.database import Database

    static = tmp_path / "static"
    (static / "sub").mkdir(parents=True)
    (static / "index.html").write_text("<html>spa</html>")
    (static / "sub" / "a.txt").write_text("inside")
    Database.reset_instance()
    try:
        with TestClient(create_app(tmp_path / "data", static)) as c:
            assert c.get("/sub%2fa.txt").text == "inside"
            assert c.get("/sub/%2e%2e/sub/a.txt").text == "inside"
    finally:
        Database.reset_instance()
