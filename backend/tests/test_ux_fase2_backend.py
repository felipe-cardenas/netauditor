from netauditor.core.audit_runner import AuditRunner
from netauditor.core.coverage_view import build_coverage
from netauditor.core.summary import criticidad_rank
from netauditor.db.models import Audit, CoverageEntry, Device, Finding
from netauditor.db.repository import Repository


def _empty_audit() -> int:
    return Repository().create_audit(Audit(nombre="Vacia", fecha="2026-01-01", estado="completado"))


def test_summary_top_reglas_sorted_by_severity_then_devices(client, demo_audit):
    s = client.get(f"/api/audits/{demo_audit}/summary").json()
    tops = s["top_reglas"]
    assert tops and len(tops) <= 5
    for item in tops:
        assert set(item) == {"regla_id", "hallazgo", "criticidad", "equipos", "cantidad"}
        assert item["equipos"] >= 1 and item["cantidad"] >= item["equipos"]
    for a, b in zip(tops, tops[1:], strict=False):
        ra, rb = criticidad_rank(a["criticidad"]), criticidad_rank(b["criticidad"])
        assert ra <= rb
        if ra == rb:
            assert a["equipos"] >= b["equipos"]


def test_summary_top_reglas_groups_by_rule_and_counts_distinct_hosts(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="G", fecha="2026-01-01", estado="completado"))
    d1 = repo.save_device(Device(audit_id=aid, hostname="sw-a"))
    d2 = repo.save_device(Device(audit_id=aid, hostname="sw-b"))
    for did, host, rid, crit in [
        (d1, "sw-a", "R1", "Media"), (d1, "sw-a", "R1", "Media"), (d2, "sw-b", "R1", "Media"),
        (d1, "sw-a", "R2", "Alta"),
    ]:
        repo.save_finding(Finding(audit_id=aid, device_id=did, hostname=host, regla_id=rid,
                                  criticidad=crit, hallazgo=f"h-{rid}"))
    tops = client.get(f"/api/audits/{aid}/summary").json()["top_reglas"]
    assert tops == [
        {"regla_id": "R2", "hallazgo": "h-R2", "criticidad": "Alta", "equipos": 1, "cantidad": 1},
        {"regla_id": "R1", "hallazgo": "h-R1", "criticidad": "Media", "equipos": 2, "cantidad": 3},
    ]


def test_summary_top_equipos_have_device_id_and_severity_split(client, demo_audit):
    tops = client.get(f"/api/audits/{demo_audit}/summary").json()["top_equipos"]
    assert tops
    for item in tops:
        assert set(item["por_criticidad"]) == {"Alta", "Media", "Baja"}
        assert sum(item["por_criticidad"].values()) == item["cantidad"]
        assert item["device_id"] > 0


def test_summary_empty_audit_has_empty_tops(client):
    s = client.get(f"/api/audits/{_empty_audit()}/summary").json()
    assert s["top_reglas"] == [] and s["top_equipos"] == []


def test_coverage_faltantes_grouped_by_platform(client, demo_audit):
    c = client.get(f"/api/audits/{demo_audit}/coverage").json()
    faltantes = c["faltantes"]
    assert [f["plataforma"] for f in faltantes] == sorted(f["plataforma"] for f in faltantes)
    for f in faltantes:
        assert f["comandos"] and f["comandos"] == sorted(f["comandos"])
        assert f["equipos"] == sorted(f["equipos"])
        assert set(f) == {"plataforma", "comandos", "equipos", "reglas_sin_evaluar"}


def test_coverage_reglas_sin_evaluar_match_missing_command(db):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="C", fecha="2026-01-01", estado="completado"))
    did = repo.save_device(Device(audit_id=aid, hostname="sw-a", plataforma="ios"))
    repo.save_coverage(CoverageEntry(audit_id=aid, device_id=did, comando="show spanning-tree",
                                     encontrado=False))
    repo.save_coverage(CoverageEntry(audit_id=aid, device_id=did, comando="show version",
                                     encontrado=True))
    rules = [
        {"id": "R-ON", "enabled": True, "condicion": {"comando": "show spanning-tree"}},
        {"id": "R-OFF", "enabled": False, "condicion": {"comando": "show spanning-tree"}},
        {"id": "R-SUB", "enabled": True, "condicion": {"comando": "SHOW SPANNING-TREE VLAN 1"}},
        {"id": "R-OTHER", "enabled": True, "condicion": {"comando": "show version"}},
        {"id": "R-EMPTY", "enabled": True, "condicion": {"comando": ""}},
    ]
    f = build_coverage(repo, aid, rules)["faltantes"]
    assert f == [{"plataforma": "ios", "comandos": ["show spanning-tree"], "equipos": ["sw-a"],
                  "reglas_sin_evaluar": ["R-ON", "R-SUB"]}]
    assert build_coverage(repo, aid)["faltantes"][0]["reglas_sin_evaluar"] == []


def test_coverage_without_entries_has_no_faltantes(client):
    c = client.get(f"/api/audits/{_empty_audit()}/coverage").json()
    assert c["faltantes"] == []


def test_cancel_during_coverage_marks_cancelado(db, demo_zip):
    runner = AuditRunner(Audit(nombre="c"), str(demo_zip))

    def progress(pct, _msg):
        if pct == 85:
            runner.cancel()

    assert runner.run(progress_callback=progress) is False
    assert Repository().get_audit(runner.audit_id).estado == "cancelado"
