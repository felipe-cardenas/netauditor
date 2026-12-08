"""Fase 3 - Tablero de Inicio: atencion y progreso por cliente."""
from datetime import datetime, timedelta, timezone

from netauditor.core.clients import resolve_client
from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository


def _audit(repo: Repository, nombre: str, cliente: str | None = "acme corp", fecha: str = "2026-01-01",
           estado: str = "completado") -> Audit:
    cid = resolve_client(repo, None, cliente) if cliente else None
    a = Audit(nombre=nombre, cliente=cliente or "", fecha=fecha, estado=estado, client_id=cid)
    a.id = repo.create_audit(a)
    return a


def _finding(repo: Repository, audit: Audit, regla: str, criticidad: str = "Alta", host: str = "sw1") -> int:
    return repo.save_finding(Finding(audit_id=audit.id, hostname=host, regla_id=regla, criticidad=criticidad,
                                     categoria="Seguridad", hallazgo=f"h {regla}"))


def _days_ago(n: int) -> str:
    return (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=n)).strftime("%Y-%m-%d %H:%M:%S")


def test_attention_latest_per_client_only(client):
    repo = Repository()
    old = _audit(repo, "vieja", fecha="2025-01-01")
    _finding(repo, old, "R1")
    new = _audit(repo, "nueva", fecha="2025-06-01")
    _finding(repo, new, "R1")
    _finding(repo, new, "R2")
    data = client.get("/api/dashboard").json()
    assert [x["audit"]["id"] for x in data["atencion"]] == [new.id]
    assert data["atencion"][0]["altas"] == 2


def test_attention_excludes_accepted_and_fp(client):
    repo = Repository()
    a = _audit(repo, "A")
    acc, fp, cor, ope = (_finding(repo, a, f"R{i}") for i in range(4))
    _finding(repo, a, "RM", criticidad="Media")
    repo.set_triage([acc], "aceptado", None)
    repo.set_triage([fp], "falso_positivo", None)
    repo.set_triage([cor], "corregido", None)
    data = client.get("/api/dashboard").json()
    assert data["atencion"][0]["altas"] == 2  # corregido + abierto
    # Todas aceptadas/FP -> fuera de la lista
    b = _audit(repo, "B", cliente="otro")
    repo.set_triage([_finding(repo, b, "R1")], "aceptado", None)
    ids = [x["audit"]["id"] for x in client.get("/api/dashboard").json()["atencion"]]
    assert b.id not in ids and a.id in ids


def test_attention_no_client_30_days(client):
    repo = Repository()
    recent = _audit(repo, "reciente", cliente=None, fecha=_days_ago(29))
    stale = _audit(repo, "vieja", cliente=None, fecha=_days_ago(31))
    _finding(repo, recent, "R1")
    _finding(repo, stale, "R1")
    ids = [x["audit"]["id"] for x in client.get("/api/dashboard").json()["atencion"]]
    assert ids == [recent.id]


def test_attention_order_and_top5(client):
    repo = Repository()
    for i in range(7):
        a = _audit(repo, f"A{i}", cliente=f"cli{i}", fecha=f"2026-01-0{i + 1}")
        for j in range(i % 3 + 1):
            _finding(repo, a, f"R{j}")
    out = client.get("/api/dashboard").json()["atencion"]
    assert len(out) == 5
    keys = [(x["altas"], x["audit"]["fecha"]) for x in out]
    assert keys == sorted(keys, reverse=True)


def test_progress_two_latest_completed(client):
    repo = Repository()
    a1 = _audit(repo, "a1", fecha="2026-01-01")
    a2 = _audit(repo, "a2", fecha="2026-02-01")
    a3 = _audit(repo, "a3", fecha="2026-03-01")
    _audit(repo, "err", fecha="2026-04-01", estado="error")
    for a, n in ((a1, 5), (a2, 3), (a3, 2)):
        ids = [_finding(repo, a, f"R{i}", criticidad="Media") for i in range(n)]
    repo.set_triage([ids[0]], "aceptado", None)  # a3: 1 aceptado
    other = _audit(repo, "o1", cliente="zeta", fecha="2026-05-01")
    _finding(repo, other, "R1")
    _audit(repo, "sin completar", cliente="vacio", estado="pendiente")
    prog = client.get("/api/dashboard").json()["progreso_clientes"]
    assert [p["nombre"] for p in prog] == ["zeta", "acme corp"]
    acme = prog[1]
    assert acme["actual"]["id"] == a3.id and acme["anterior"]["id"] == a2.id
    assert acme["abiertos_actual"] == 1 and acme["abiertos_anterior"] == 3
    zeta = prog[0]
    assert zeta["anterior"] is None and zeta["abiertos_anterior"] is None and zeta["abiertos_actual"] == 1


def test_dashboard_empty_db(client):
    r = client.get("/api/dashboard")
    assert r.status_code == 200
    assert r.json() == {"atencion": [], "progreso_clientes": []}
