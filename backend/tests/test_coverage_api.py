from netauditor.db.models import Audit, CoverageEntry, Device
from netauditor.db.repository import Repository


def test_coverage_demo(client, demo_audit):
    c = client.get(f"/api/audits/{demo_audit}/coverage").json()
    equipos = c["equipos"]
    assert equipos
    total = sum(len(e["comandos"]) for e in equipos)
    ok = sum(1 for e in equipos for cmd in e["comandos"] if cmd["encontrado"])
    assert c["global"]["total"] == total > 0
    assert c["global"]["encontrados"] == ok
    assert c["global"]["porcentaje"] == round(ok / total * 100, 1)
    assert c["global"]["porcentaje"] == client.get(f"/api/audits/{demo_audit}/summary").json()["completitud"]
    for e in equipos:
        found = sum(1 for cmd in e["comandos"] if cmd["encontrado"])
        assert e["porcentaje"] == round(found / len(e["comandos"]) * 100, 1)
        assert all(set(cmd) == {"comando", "encontrado", "confianza"} for cmd in e["comandos"])
        assert isinstance(e["device_id"], int)


def test_coverage_empty(client):
    aid = Repository().create_audit(Audit(nombre="Vacia", fecha="2026-01-01", estado="completado"))
    c = client.get(f"/api/audits/{aid}/coverage").json()
    assert c == {"global": {"porcentaje": None, "encontrados": 0, "total": 0}, "equipos": [], "faltantes": []}


def test_coverage_not_found(client):
    assert client.get("/api/audits/999/coverage").status_code == 404


def test_coverage_sorted(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="Orden", fecha="2026-01-01", estado="completado"))
    for host, cmds in {"sw-b": ["show vlan", "show version"], "sw-a": ["show logging", "show cdp"]}.items():
        did = repo.save_device(Device(audit_id=aid, hostname=host))
        for i, cmd in enumerate(cmds):
            repo.save_coverage(CoverageEntry(audit_id=aid, device_id=did, comando=cmd,
                                             encontrado=i == 0, confianza="Alta"))
    c = client.get(f"/api/audits/{aid}/coverage").json()
    assert [e["hostname"] for e in c["equipos"]] == ["sw-a", "sw-b"]
    assert [x["comando"] for x in c["equipos"][0]["comandos"]] == ["show cdp", "show logging"]
    assert [x["comando"] for x in c["equipos"][1]["comandos"]] == ["show version", "show vlan"]
    assert all(e["porcentaje"] == 50.0 for e in c["equipos"])
    assert c["global"] == {"porcentaje": 50.0, "encontrados": 2, "total": 4}


def test_coverage_duplicate_hostnames_and_rows(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="Dup", fecha="2026-01-01", estado="completado"))
    d1 = repo.save_device(Device(audit_id=aid, hostname="sw"))
    d2 = repo.save_device(Device(audit_id=aid, hostname="sw"))
    rows = [(d1, "show a", True), (d1, "show a", False), (d1, "show b", True), (d2, "show a", False)]
    for did, cmd, ok in rows:
        repo.save_coverage(CoverageEntry(audit_id=aid, device_id=did, comando=cmd, encontrado=ok, confianza="Alta"))
    c = client.get(f"/api/audits/{aid}/coverage").json()
    assert [e["device_id"] for e in c["equipos"]] == sorted([d1, d2])
    assert [len(e["comandos"]) for e in c["equipos"]] == [3, 1]
    assert c["global"] == {"porcentaje": 50.0, "encontrados": 2, "total": 4}
    assert c["global"]["total"] == len(repo.get_coverage(aid))
    s = client.get(f"/api/audits/{aid}/summary").json()
    assert s["completitud"] == c["global"]["porcentaje"]
