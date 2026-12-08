import pytest

from netauditor.db.database import Database


@pytest.fixture
def db(tmp_path):
    Database.reset_instance()
    database = Database(str(tmp_path / "t.db"))
    yield database
    Database.reset_instance()


@pytest.fixture
def demo_zip(tmp_path):
    """ZIP del dataset de demostracion, generado a partir de examples/demo-dataset/raw."""
    import importlib.util
    from pathlib import Path

    script = Path(__file__).resolve().parents[2] / "examples" / "demo-dataset" / "build_demo_zip.py"
    spec = importlib.util.spec_from_file_location("build_demo_zip", script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.build(tmp_path / "demo-dataset.zip")


@pytest.fixture
def client(tmp_path):
    from fastapi.testclient import TestClient

    from netauditor.api.app import create_app

    Database.reset_instance()
    with TestClient(create_app(tmp_path)) as c:
        yield c
    Database.reset_instance()


@pytest.fixture
def wait_until():
    import time

    def _wait(fn, pred, timeout=10.0):
        deadline = time.monotonic() + timeout
        while True:
            value = fn()
            if pred(value):
                return value
            if time.monotonic() > deadline:
                raise AssertionError(f"wait_until timeout; last value: {value!r}")
            time.sleep(0.1)

    return _wait


@pytest.fixture
def demo_audit(client, demo_zip, wait_until):
    r = client.post(
        "/api/audits", data={"nombre": "Demo"},
        files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")},
    )
    jid = r.json()["job_id"]
    st = wait_until(
        lambda: client.get(f"/api/jobs/{jid}").json(),
        lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60,
    )
    assert st["status"] == "done"
    return st["audit_id"]
