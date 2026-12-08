"""Fase 3 - Triage de hallazgos: almacenamiento, herencia por cliente, API y vista "Vigentes"."""
from netauditor.core.clients import resolve_client
from netauditor.core.triage import inherit_triage, instance_key, reappeared
from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository


def _audit(repo: Repository, nombre: str, cliente: str = "acme corp", fecha: str = "2026-01-01",
           estado: str = "completado") -> Audit:
    a = Audit(nombre=nombre, cliente=cliente, fecha=fecha, estado=estado,
              client_id=resolve_client(repo, None, cliente))
    a.id = repo.create_audit(a)
    return a


def _finding(repo: Repository, audit: Audit, regla: str, host: str = "sw1", objeto: str = "",
             criticidad: str = "Alta") -> int:
    return repo.save_finding(Finding(audit_id=audit.id, hostname=host, regla_id=regla, objeto=objeto,
                                     criticidad=criticidad, categoria="Seguridad", hallazgo=f"h {regla}"))


def _by_id(client, audit_id: int, estado: str = "todos") -> dict[int, dict]:
    r = client.get(f"/api/audits/{audit_id}/findings", params={"estado": estado})
    assert r.status_code == 200
    return {f["id"]: f for f in r.json()}


def test_inherit_accepted_and_fp(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    fa1, fa2 = _finding(repo, a, "R1"), _finding(repo, a, "R2", objeto="Gi0/1")
    repo.set_triage([fa1], "aceptado", "riesgo asumido")
    repo.set_triage([fa2], "falso_positivo", None)
    b = _audit(repo, "B", fecha="2026-02-01")
    fb1, fb2 = _finding(repo, b, "R1"), _finding(repo, b, "R2", objeto="Gi0/1")
    _finding(repo, b, "R3")  # sin estado previo: queda abierto

    assert inherit_triage(repo, b.id) == 2
    rows = repo.get_triage(b.id)
    assert set(rows) == {fb1, fb2}
    assert rows[fb1].estado == "aceptado" and rows[fb1].nota == "riesgo asumido"
    assert rows[fb2].estado == "falso_positivo" and rows[fb2].nota == ""
    assert all(r.heredado is True and r.origen_audit_id == a.id for r in rows.values())

    out = _by_id(client, b.id)
    assert out[fb1]["heredado"] is True and out[fb1]["origen_audit_id"] == a.id
    assert out[fb1]["origen_audit_nombre"] == "A" and out[fb1]["nota"] == "riesgo asumido"
    audit_out = client.get(f"/api/audits/{b.id}").json()
    assert audit_out["heredados"] == 2 and audit_out["descartados"] == 1


def test_corregido_not_inherited_and_reappeared(client):
    repo = Repository()
    a = _audit(repo, "Auditoria A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "R1")], "corregido", "parcheado")
    b = _audit(repo, "B", fecha="2026-02-01")
    fb = _finding(repo, b, "R1")
    fb_other = _finding(repo, b, "R9")

    assert inherit_triage(repo, b.id) == 0
    assert repo.get_triage(b.id) == {}
    assert reappeared(repo, b.id) == {fb: (a.id, "Auditoria A")}
    out = _by_id(client, b.id, "vigentes")
    assert out[fb]["estado"] == "abierto"
    assert out[fb]["reaparecido_de"] == {"audit_id": a.id, "nombre": "Auditoria A"}
    assert out[fb_other]["reaparecido_de"] is None


def test_most_recent_audit_wins(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K"), _finding(repo, a, "K2")], "aceptado", None)
    b = _audit(repo, "B", fecha="2026-02-01")
    _finding(repo, b, "K")  # B tiene K abierta y no tiene K2
    c = _audit(repo, "C", fecha="2026-03-01")
    _finding(repo, c, "K")
    fc2 = _finding(repo, c, "K2")

    assert inherit_triage(repo, c.id) == 1
    rows = repo.get_triage(c.id)
    assert set(rows) == {fc2} and rows[fc2].origen_audit_id == a.id


def test_inherit_ignores_non_completed_previous(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", None)
    err = _audit(repo, "Err", fecha="2026-02-01", estado="error")
    _finding(repo, err, "K")  # abierta, pero la auditoria con error no cuenta
    c = _audit(repo, "C", fecha="2026-03-01")
    _finding(repo, c, "K")
    assert inherit_triage(repo, c.id) == 1


def test_inherit_duplicate_keys(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    fa1, fa2 = _finding(repo, a, "K", objeto="Vlan10"), _finding(repo, a, "K", objeto="Vlan10")
    repo.set_triage([fa1], "aceptado", "viejo")
    repo.set_triage([fa2], "falso_positivo", "nuevo")
    # el estado de la clave en A es el de la fila con updated_at mayor
    repo.db.execute("UPDATE finding_triage SET updated_at='2026-01-01T00:00:00' WHERE finding_id=?", (fa1,))
    repo.db.execute("UPDATE finding_triage SET updated_at='2026-01-02T00:00:00' WHERE finding_id=?", (fa2,))
    c = _audit(repo, "C", fecha="2026-03-01")
    ids = {_finding(repo, c, "K", objeto="Vlan10"), _finding(repo, c, "K", objeto="Vlan10")}

    assert inherit_triage(repo, c.id) == 2
    rows = repo.get_triage(c.id)
    assert set(rows) == ids
    assert {(r.estado, r.nota) for r in rows.values()} == {("falso_positivo", "nuevo")}


def test_manual_state_never_overwritten(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", None)
    c = _audit(repo, "C", fecha="2026-03-01")
    fc = _finding(repo, c, "K")
    repo.set_triage([fc], "corregido", "a mano")

    assert inherit_triage(repo, c.id) == 0
    row = repo.get_triage(c.id)[fc]
    assert (row.estado, row.nota, row.heredado, row.origen_audit_id) == ("corregido", "a mano", False, None)


def test_no_client_no_inheritance(client):
    repo = Repository()
    a = _audit(repo, "A", cliente="", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", None)
    b = _audit(repo, "B", cliente="", fecha="2026-02-01")
    _finding(repo, b, "K")
    assert b.client_id is None
    assert inherit_triage(repo, b.id) == 0
    assert reappeared(repo, b.id) == {}


def _run(client, demo_zip, wait_until, cliente: str) -> int:
    r = client.post("/api/audits", data={"nombre": "Demo", "cliente": cliente},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    st = wait_until(lambda: client.get(f"/api/jobs/{r.json()['job_id']}").json(),
                    lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
    assert st["status"] == "done"
    return int(st["audit_id"])


def test_runner_calls_inheritance(client, demo_zip, wait_until):
    first = _run(client, demo_zip, wait_until, "Demo Corp")
    target = next(iter(_by_id(client, first).values()))
    r = client.put(f"/api/audits/{first}/triage", json={"finding_ids": [target["id"]], "estado": "aceptado"})
    assert r.status_code == 200 and r.json() == {"updated": 1}

    second = _run(client, demo_zip, wait_until, "Demo Corp")
    key = instance_key(target)
    same = [f for f in _by_id(client, second).values() if instance_key(f) == key]
    assert same and all(f["estado"] == "aceptado" and f["heredado"] is True for f in same)
    assert all(f["origen_audit_id"] == first for f in same)


def test_revert_deletes_row(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", "nota")
    b = _audit(repo, "B", fecha="2026-02-01")
    fb = _finding(repo, b, "K")
    assert inherit_triage(repo, b.id) == 1

    r = client.put(f"/api/audits/{b.id}/triage", json={"finding_ids": [fb], "estado": "abierto"})
    assert r.status_code == 200 and r.json() == {"updated": 1}
    assert repo.get_triage(b.id) == {}
    f = _by_id(client, b.id)[fb]
    assert (f["estado"], f["heredado"], f["nota"], f["origen_audit_id"]) == ("abierto", False, "", None)


def test_put_manual_replaces_inherited_and_keeps_note(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", "nota heredada")
    b = _audit(repo, "B", fecha="2026-02-01")
    fb = _finding(repo, b, "K")
    inherit_triage(repo, b.id)

    r = client.put(f"/api/audits/{b.id}/triage", json={"finding_ids": [fb], "estado": "corregido"})
    assert r.status_code == 200
    row = repo.get_triage(b.id)[fb]
    assert (row.estado, row.nota, row.heredado, row.origen_audit_id) == ("corregido", "nota heredada", False, None)
    client.put(f"/api/audits/{b.id}/triage", json={"finding_ids": [fb], "estado": "corregido", "nota": "otra"})
    assert repo.get_triage(b.id)[fb].nota == "otra"


def test_put_triage_foreign_id_404_atomic(client):
    repo = Repository()
    a, b = _audit(repo, "A"), _audit(repo, "B")
    fa, fb = _finding(repo, a, "K"), _finding(repo, b, "K")
    url = f"/api/audits/{a.id}/triage"
    assert client.put(url, json={"finding_ids": [fa, fb], "estado": "aceptado"}).status_code == 404
    assert client.put(url, json={"finding_ids": [fa, 999999], "estado": "aceptado"}).status_code == 404
    assert repo.get_triage(a.id) == {} and repo.get_triage(b.id) == {}
    assert client.put("/api/audits/999999/triage", json={"finding_ids": [fa], "estado": "aceptado"}).status_code == 404
    assert client.put(url, json={"finding_ids": [], "estado": "aceptado"}).status_code == 422
    assert client.put(url, json={"finding_ids": [fa], "estado": "bogus"}).status_code == 422
    assert client.put(url, json={"finding_ids": [fa], "estado": "aceptado", "nota": "x" * 2001}).status_code == 422
    assert client.put(url, json={"finding_ids": list(range(1001)), "estado": "aceptado"}).status_code == 422


def test_estado_filter_and_vigentes_default(client):
    repo = Repository()
    a = _audit(repo, "A")
    f_open, f_fp, f_acc, f_cor = (_finding(repo, a, r) for r in ("R1", "R2", "R3", "R4"))
    repo.set_triage([f_fp], "falso_positivo", None)
    repo.set_triage([f_acc], "aceptado", None)
    repo.set_triage([f_cor], "corregido", None)

    default = client.get(f"/api/audits/{a.id}/findings").json()
    assert {f["id"] for f in default} == {f_open, f_acc, f_cor}
    assert set(_by_id(client, a.id, "todos")) == {f_open, f_fp, f_acc, f_cor}
    assert set(_by_id(client, a.id, "falso_positivo")) == {f_fp}
    assert set(_by_id(client, a.id, "abierto")) == {f_open}
    assert set(_by_id(client, a.id, "aceptado")) == {f_acc}
    assert set(_by_id(client, a.id, "corregido")) == {f_cor}
    assert _by_id(client, a.id)[f_fp]["estado"] == "falso_positivo"
    assert client.get(f"/api/audits/{a.id}/findings?estado=bogus").status_code == 422
    assert client.get(f"/api/audits/{a.id}/summary?estado=bogus").status_code == 422


def test_summary_counts_vigentes_and_descartados(client):
    repo = Repository()
    a = _audit(repo, "A")
    _finding(repo, a, "R1", host="h1", criticidad="Alta")
    f_fp = _finding(repo, a, "R2", host="h2", criticidad="Alta")
    _finding(repo, a, "R1", host="h1", objeto="Gi0/2", criticidad="Media")
    repo.set_triage([f_fp], "falso_positivo", None)

    s = client.get(f"/api/audits/{a.id}/summary").json()
    assert s["total_hallazgos"] == 2
    assert s["por_criticidad"] == {"Alta": 1, "Media": 1, "Baja": 0}
    assert [r["regla_id"] for r in s["top_reglas"]] == ["R1"]
    assert [e["hostname"] for e in s["top_equipos"]] == ["h1"]
    assert s["descartados"] == 1
    assert s["audit"]["finding_count"] == s["total_hallazgos"] == 2
    assert s["audit"]["descartados"] == 1 and s["audit"]["heredados"] == 0

    todos = client.get(f"/api/audits/{a.id}/summary?estado=todos").json()
    assert todos["total_hallazgos"] == 3 and todos["descartados"] == 1
    fp = client.get(f"/api/audits/{a.id}/summary?estado=falso_positivo").json()
    assert fp["total_hallazgos"] == 1 and fp["descartados"] == 1
    assert [e["hostname"] for e in fp["top_equipos"]] == ["h2"]


def test_topology_counts_exclude_fp(client, demo_audit):
    def graph():
        return client.get(f"/api/audits/{demo_audit}/topology").json()

    before = graph()
    assert any(n["findings"] for n in before["nodes"])
    assert any(link["issues"] for link in before["links"])  # el demo tiene enlaces con problemas
    ids = list(_by_id(client, demo_audit))
    r = client.put(f"/api/audits/{demo_audit}/triage", json={"finding_ids": ids, "estado": "falso_positivo"})
    assert r.status_code == 200 and r.json() == {"updated": len(ids)}
    after = graph()
    assert all(n["findings"] == {} for n in after["nodes"])
    assert all(link["issues"] == [] for link in after["links"])


def test_compare_excludes_fp_counts_estado(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    for k in ("K1", "K2", "K5"):
        _finding(repo, a, k)
    b = _audit(repo, "B", fecha="2026-02-01")
    fb1, fb2, fb3, fb4 = (_finding(repo, b, k) for k in ("K1", "K2", "K3", "K4"))
    repo.set_triage([fb2, fb3], "falso_positivo", None)
    repo.set_triage([fb4], "aceptado", "ok")

    r = client.get("/api/compare", params={"a": a.id, "b": b.id})
    assert r.status_code == 200
    data = r.json()
    assert [f["id"] for f in data["findings_new"]] == [fb4]
    assert data["findings_new"][0]["estado"] == "aceptado" and data["findings_new"][0]["nota"] == "ok"
    assert [f["id"] for f in data["findings_persistent"]] == [fb1]
    assert [f["regla_id"] for f in data["findings_resolved"]] == ["K5"]
    s = data["summary"]
    assert s["findings_new_count"] == 1 and s["findings_persistent_count"] == 1
    assert s["findings_resolved_count"] == 1
    assert s["estado_b"] == {"abierto": 1, "aceptado": 1, "falso_positivo": 2, "corregido": 0}
    assert s["falsos_positivos_excluidos"] == 2
    # totales y desgloses en Vigentes: coinciden con finding_count de cada auditoria
    assert s["total_b"] == data["audit_b"]["finding_count"] == 2
    assert s["total_a"] == data["audit_a"]["finding_count"] == 3
    assert s["audit_b_severity"] == {"Alta": 2} and s["audit_b_category"] == {"Seguridad": 2}
    assert s["severity_breakdown"] == [{"criticidad": "Alta", "audit_a_count": 3, "audit_b_count": 2}]


def test_compare_totals_exclude_fp_of_a(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    fa = _finding(repo, a, "K1")
    _finding(repo, a, "K2")
    repo.set_triage([fa], "falso_positivo", None)
    b = _audit(repo, "B", fecha="2026-02-01")
    _finding(repo, b, "K2")
    s = client.get("/api/compare", params={"a": a.id, "b": b.id}).json()["summary"]
    assert s["total_a"] == 1 and s["audit_a_severity"] == {"Alta": 1}
    # resueltos usa las vigentes de A: K1 era falso positivo en A, su desaparicion no es "resuelto"
    assert s["findings_resolved_count"] == 0


def test_findings_table_untouched(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", None)
    b = _audit(repo, "B", fecha="2026-02-01")
    ids = [_finding(repo, b, "K"), _finding(repo, b, "R2"), _finding(repo, b, "R3")]

    def snapshot():
        return [tuple(r) for r in repo.db.fetchall("SELECT * FROM findings ORDER BY id")]

    before = snapshot()
    inherit_triage(repo, b.id)
    for estado in ("falso_positivo", "corregido", "aceptado", "abierto"):
        assert client.put(f"/api/audits/{b.id}/triage",
                          json={"finding_ids": ids[1:], "estado": estado, "nota": estado}).status_code == 200
    assert snapshot() == before


def test_delete_audit_cascades_triage(client):
    repo = Repository()
    a = _audit(repo, "A")
    keep = _audit(repo, "B")
    repo.set_triage([_finding(repo, a, "K"), _finding(repo, a, "R2")], "aceptado", None)
    repo.set_triage([_finding(repo, keep, "K")], "corregido", None)
    assert client.delete(f"/api/audits/{a.id}").status_code == 204
    rows = repo.db.fetchall("SELECT finding_id FROM finding_triage")
    assert len(rows) == 1 and repo.get_triage(keep.id)


def test_patch_audit_client_creates_no_triage(client):
    repo = Repository()
    a = _audit(repo, "A", fecha="2026-01-01")
    repo.set_triage([_finding(repo, a, "K")], "aceptado", None)
    b = _audit(repo, "B", cliente="otro", fecha="2026-02-01")
    _finding(repo, b, "K")
    r = client.patch(f"/api/audits/{b.id}", json={"client_id": a.client_id})
    assert r.status_code == 200
    assert repo.get_triage(b.id) == {}
