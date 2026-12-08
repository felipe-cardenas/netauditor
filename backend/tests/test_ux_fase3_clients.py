import sqlite3

from netauditor.core.clients import normalize_client, resolve_client
from netauditor.db.database import Database
from netauditor.db.models import Audit
from netauditor.db.repository import Repository


def _audit(repo: Repository, cliente: str = "", fecha: str = "2026-01-01", estado: str = "completado",
           client_id: int | None = None) -> Audit:
    cid = resolve_client(repo, client_id, cliente)
    a = Audit(nombre="A", cliente=cliente, fecha=fecha, estado=estado, client_id=cid)
    a.id = repo.create_audit(a)
    return a


def test_normalize_client():
    assert normalize_client("  acme  corp ") == ("acme corp", "acme corp")
    assert normalize_client("ACME Corp")[1] == "acme corp"
    assert normalize_client("   ") == ("", "")


def test_client_normalized_reuse(client):
    repo = Repository()
    a = _audit(repo, "  acme  corp")
    b = _audit(repo, "ACME Corp")
    assert a.client_id is not None and a.client_id == b.client_id
    clients = client.get("/api/clients").json()
    assert [c["nombre"] for c in clients] == ["acme corp"]
    assert clients[0]["audit_count"] == 2


def test_client_normalized_reuse_via_post(client, demo_zip, wait_until):
    ids = []
    for cliente in ("  acme  corp", "ACME Corp"):
        r = client.post("/api/audits", data={"nombre": "X", "cliente": cliente},
                        files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
        st = wait_until(lambda: client.get(f"/api/jobs/{r.json()['job_id']}").json(),
                        lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
        ids.append(st["audit_id"])
    outs = [client.get(f"/api/audits/{i}").json() for i in ids]
    assert outs[0]["client_id"] == outs[1]["client_id"] is not None
    assert [o["cliente"] for o in outs] == ["acme corp", "acme corp"]
    assert len(client.get("/api/clients").json()) == 1
    assert client.get(f"/api/audits?client_id={outs[0]['client_id']}").json()


def test_post_audit_unknown_client_id_404(client, demo_zip):
    r = client.post("/api/audits", data={"nombre": "X", "client_id": "999"},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    assert r.status_code == 404


def test_accents_distinguish(client):
    repo = Repository()
    a, b = _audit(repo, "Álamo"), _audit(repo, "Alamo")
    assert a.client_id != b.client_id
    assert len(client.get("/api/clients").json()) == 2


def test_create_client_and_conflict_409(client):
    r = client.post("/api/clients", json={"nombre": " Demo  Corp "})
    assert r.status_code == 201 and r.json()["nombre"] == "Demo Corp" and r.json()["audit_count"] == 0
    assert client.post("/api/clients", json={"nombre": "demo corp"}).status_code == 409


def test_rename_conflict_409(client):
    a = client.post("/api/clients", json={"nombre": "Uno"}).json()
    client.post("/api/clients", json={"nombre": "Dos"})
    assert client.patch(f"/api/clients/{a['id']}", json={"nombre": "dos"}).status_code == 409
    assert client.patch("/api/clients/999", json={"nombre": "x"}).status_code == 404
    # cambiar solo mayusculas del propio nombre es valido
    r = client.patch(f"/api/clients/{a['id']}", json={"nombre": "UNO"})
    assert r.status_code == 200 and r.json()["nombre"] == "UNO"


def test_rename_updates_audit_cliente(client):
    repo = Repository()
    a = _audit(repo, "acme corp")
    r = client.patch(f"/api/clients/{a.client_id}", json={"nombre": "Demo Corp"})
    assert r.status_code == 200 and r.json()["audit_count"] == 1
    assert repo.get_audit(a.id).cliente == "Demo Corp"
    assert client.get(f"/api/audits/{a.id}").json()["cliente"] == "Demo Corp"


def test_create_client_empty_422(client):
    assert client.post("/api/clients", json={"nombre": "   "}).status_code == 422
    c = client.post("/api/clients", json={"nombre": "Uno"}).json()
    assert client.patch(f"/api/clients/{c['id']}", json={"nombre": " "}).status_code == 422


def test_migration_links_existing_audits(tmp_path):
    Database.reset_instance()
    path = str(tmp_path / "m.db")
    Database(path)
    conn = sqlite3.connect(path)
    for cliente in ("  Acme  Corp", "acme corp", "", "   ", "Otro"):
        conn.execute("INSERT INTO audits (nombre, cliente, fecha, estado) VALUES ('n', ?, '2026-01-01', 'completado')",
                     (cliente,))
    conn.commit()
    conn.close()

    def snapshot():
        c = sqlite3.connect(path)
        try:
            return (c.execute("SELECT nombre FROM clients ORDER BY id").fetchall(),
                    c.execute("SELECT client_id, cliente FROM audits ORDER BY id").fetchall())
        finally:
            c.close()

    for _ in range(2):  # la segunda apertura no debe duplicar
        Database.reset_instance()
        Database(path)
        names, links = snapshot()
        assert names == [("Acme Corp",), ("Otro",)]
        # al enlazar, el texto de la auditoria se sincroniza con el nombre limpio del cliente
        assert links == [(1, "Acme Corp"), (1, "Acme Corp"), (None, ""), (None, "   "), (2, "Otro")]
    Database.reset_instance()


def test_previous_audit_id(client):
    repo = Repository()
    a1 = _audit(repo, "acme corp", "2026-01-01")
    _audit(repo, "acme corp", "2026-02-01", estado="error")
    a3 = _audit(repo, "acme corp", "2026-03-01")
    a4 = _audit(repo, "acme corp", "2026-04-01")
    _audit(repo, "otro", "2026-02-15")
    assert [a.id for a in repo.previous_audits(a4)] == [a3.id, a1.id]
    assert client.get(f"/api/audits/{a4.id}").json()["previous_audit_id"] == a3.id
    assert client.get(f"/api/audits/{a1.id}").json()["previous_audit_id"] is None
    nocl = _audit(repo, "")
    out = client.get(f"/api/audits/{nocl.id}").json()
    assert out["client_id"] is None and out["previous_audit_id"] is None


def test_previous_audits_same_fecha_orders_by_id(client):
    repo = Repository()
    a = _audit(repo, "acme corp", "2026-01-01")
    b = _audit(repo, "acme corp", "2026-01-01")
    assert [x.id for x in repo.previous_audits(b)] == [a.id]
    assert repo.previous_audits(a) == []


def test_patch_audit_client(client):
    repo = Repository()
    a = _audit(repo, "acme corp")
    other = client.post("/api/clients", json={"nombre": "Demo Corp"}).json()
    r = client.patch(f"/api/audits/{a.id}", json={"client_id": other["id"], "nombre": "Nueva"})
    assert r.status_code == 200
    assert r.json()["client_id"] == other["id"] and r.json()["cliente"] == "Demo Corp"
    assert r.json()["nombre"] == "Nueva"
    # por nombre (crea o reutiliza)
    r = client.patch(f"/api/audits/{a.id}", json={"cliente": "  ACME   corp"})
    assert r.json()["cliente"] == "acme corp" and len(client.get("/api/clients").json()) == 2
    # desvincular
    r = client.patch(f"/api/audits/{a.id}", json={"client_id": None, "cliente": ""})
    assert r.json()["client_id"] is None and r.json()["cliente"] == ""
    assert client.patch(f"/api/audits/{a.id}", json={"client_id": 999}).status_code == 404
    assert client.patch("/api/audits/999", json={"nombre": "x"}).status_code == 404
    # cambiar el cliente no corre la herencia: no crea filas de triage
    assert repo.db.fetchone("SELECT COUNT(*) AS n FROM finding_triage")["n"] == 0


def test_list_audits_filter_client_id(client):
    repo = Repository()
    a = _audit(repo, "acme corp")
    _audit(repo, "otro")
    _audit(repo, "")
    ids = [o["id"] for o in client.get(f"/api/audits?client_id={a.client_id}").json()]
    assert ids == [a.id]
    assert len(client.get("/api/audits").json()) == 3
