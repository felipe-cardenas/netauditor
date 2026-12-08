"""Fase 3 - ola de correccion final: filtro 'pendientes', validacion de nombres y runner que no pisa ediciones."""
from netauditor.core.audit_runner import AuditRunner
from netauditor.core.clients import resolve_client
from netauditor.core.dashboard import compute_dashboard
from netauditor.core.triage import matches_estado
from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository


def _audit(repo: Repository, nombre: str = "A", cliente: str = "acme corp", fecha: str = "2026-01-01") -> Audit:
    a = Audit(nombre=nombre, cliente=cliente, fecha=fecha, estado="completado",
              client_id=resolve_client(repo, None, cliente))
    a.id = repo.create_audit(a)
    return a


def _finding(repo: Repository, audit: Audit, regla: str, criticidad: str = "Alta") -> int:
    return repo.save_finding(Finding(audit_id=audit.id, hostname="sw1", regla_id=regla, objeto="",
                                     criticidad=criticidad, categoria="Seguridad", hallazgo=f"h {regla}"))


def test_matches_estado_pendientes():
    assert matches_estado("abierto", "pendientes") and matches_estado("corregido", "pendientes")
    assert not matches_estado("aceptado", "pendientes")
    assert not matches_estado("falso_positivo", "pendientes")


def test_pendientes_filter_matches_dashboard_altas(client):
    """El drill-down de "Requieren atencion" cae en una lista con el mismo numero (spec §10.5)."""
    repo = Repository()
    a = _audit(repo)
    f_open, f_fp, f_acc, f_cor = (_finding(repo, a, r) for r in ("R1", "R2", "R3", "R4"))
    _finding(repo, a, "R5", criticidad="Media")
    repo.set_triage([f_fp], "falso_positivo", None)
    repo.set_triage([f_acc], "aceptado", None)
    repo.set_triage([f_cor], "corregido", None)

    r = client.get(f"/api/audits/{a.id}/findings", params={"estado": "pendientes", "criticidad": "Alta"})
    assert r.status_code == 200
    assert {f["id"] for f in r.json()} == {f_open, f_cor}
    attention, _ = compute_dashboard(repo)
    assert [x.altas for x in attention] == [len(r.json())]
    s = client.get(f"/api/audits/{a.id}/summary", params={"estado": "pendientes"}).json()
    assert s["total_hallazgos"] == 3


def test_patch_audit_blank_name_422(client):
    repo = Repository()
    a = _audit(repo, nombre="Original")
    r = client.patch(f"/api/audits/{a.id}", json={"nombre": "   "}, headers={"Accept-Language": "en"})
    assert r.status_code == 422 and r.json()["detail"] == "The name cannot be empty."
    assert repo.get_audit(a.id).nombre == "Original"
    assert client.patch(f"/api/audits/{a.id}", json={"nombre": "  Nuevo "}).json()["nombre"] == "Nuevo"


def test_client_names_max_length_and_i18n_empty(client):
    long_name = "x" * 121
    assert client.post("/api/clients", json={"nombre": long_name}).status_code == 422
    assert client.post("/api/clients", json={"nombre": "x" * 120}).status_code == 201
    c = client.post("/api/clients", json={"nombre": "Uno"}).json()
    assert client.patch(f"/api/clients/{c['id']}", json={"nombre": long_name}).status_code == 422
    a = _audit(Repository())
    assert client.patch(f"/api/audits/{a.id}", json={"cliente": long_name}).status_code == 422

    r = client.post("/api/clients", json={"nombre": "  "}, params={"lang": "es"})
    assert r.status_code == 422 and r.json()["detail"] == "El nombre no puede estar vacío."
    r = client.patch(f"/api/clients/{c['id']}", json={"nombre": " "}, params={"lang": "en"})
    assert r.status_code == 422 and r.json()["detail"] == "The name cannot be empty."


def test_runner_keeps_edits_made_during_processing(client, demo_zip, monkeypatch):
    """Editar nombre/cliente mientras procesa: el cierre del runner solo escribe estado/zip_path."""
    repo = Repository()
    nuevo_cliente = repo.create_client("Demo Corp")

    def edit_meanwhile(self, log_callback=None):
        edited = repo.get_audit(self.audit_id)
        assert edited is not None
        edited.nombre, edited.descripcion = "Editado", "desc editada"
        edited.cliente, edited.client_id = "Demo Corp", nuevo_cliente
        repo.update_audit(edited)

    monkeypatch.setattr(AuditRunner, "_inherit_triage", edit_meanwhile)
    runner = AuditRunner(Audit(nombre="Original", cliente="", descripcion=""), str(demo_zip))
    assert runner.run() is True
    saved = repo.get_audit(runner.audit_id)
    assert saved is not None and saved.estado == "completado"
    assert (saved.nombre, saved.descripcion, saved.cliente, saved.client_id) == (
        "Editado", "desc editada", "Demo Corp", nuevo_cliente)
    assert saved.zip_path == str(demo_zip)
