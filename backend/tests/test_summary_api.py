import pytest

from netauditor.db.models import Audit
from netauditor.db.repository import Repository


def test_summary_demo(client, demo_audit):
    s = client.get(f"/api/audits/{demo_audit}/summary").json()
    assert s["total_equipos"] == 8
    assert s["audit"]["id"] == demo_audit
    assert s["total_hallazgos"] == s["audit"]["finding_count"]
    assert {"Alta", "Media", "Baja"} <= set(s["por_criticidad"])
    assert sum(s["por_criticidad"].values()) == s["total_hallazgos"]
    top = s["top_equipos"]
    assert 0 < len(top) <= 5
    assert [t["cantidad"] for t in top] == sorted((t["cantidad"] for t in top), reverse=True)
    cats = [c["categoria"] for c in s["por_categoria"]]
    assert cats == sorted(cats) and "" not in cats
    assert sum(c["cantidad"] for c in s["por_categoria"]) <= s["total_hallazgos"]
    assert s["completitud"] is None or 0 <= s["completitud"] <= 100
    assert isinstance(s["limitaciones"], list)


def test_summary_empty_audit(client):
    aid = Repository().create_audit(Audit(nombre="Vacia", fecha="2026-01-01", estado="completado"))
    s = client.get(f"/api/audits/{aid}/summary").json()
    assert s["total_equipos"] == 0 and s["total_hallazgos"] == 0
    assert s["por_criticidad"] == {"Alta": 0, "Media": 0, "Baja": 0}
    assert s["por_categoria"] == [] and s["top_equipos"] == []
    assert s["completitud"] is None and s["limitaciones"] == []
    assert client.get(f"/api/audits/{aid}/devices").json() == []
    assert client.get(f"/api/audits/{aid}/findings").json() == []


def test_findings_filters(client, demo_audit):
    base = f"/api/audits/{demo_audit}/findings"
    allf = client.get(base).json()
    assert allf
    order = {"Alta": 0, "Media": 1, "Baja": 2}
    keys = [(order.get(f["criticidad"], 3), f["hostname"], f["regla_id"]) for f in allf]
    assert keys == sorted(keys)

    crit = allf[0]["criticidad"]
    got = client.get(base, params={"criticidad": crit}).json()
    assert got and all(f["criticidad"] == crit for f in got)
    assert len(got) == sum(1 for f in allf if f["criticidad"] == crit)

    cat = allf[0]["categoria"]
    got = client.get(base, params={"categoria": cat}).json()
    assert got and all(f["categoria"] == cat for f in got)

    dev = allf[0]["device_id"]
    got = client.get(base, params={"device_id": dev}).json()
    assert got and all(f["device_id"] == dev for f in got)

    both = client.get(base, params={"criticidad": crit, "device_id": dev}).json()
    assert all(f["criticidad"] == crit and f["device_id"] == dev for f in both)
    assert client.get(base, params={"criticidad": "Inexistente"}).json() == []


def test_devices_list(client, demo_audit):
    devs = client.get(f"/api/audits/{demo_audit}/devices").json()
    assert len(devs) == 8
    names = [d["hostname"] for d in devs]
    assert names == sorted(names)


def test_audit_notes_saved_and_deleted(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="N", fecha="2026-01-01", estado="completado"))
    repo.save_audit_notes(aid, ["lim 1", "lim 2"], ["a.txt: vacio"])
    assert repo.get_audit_notes(aid) == {
        "limitaciones": ["lim 1", "lim 2"], "archivos_descartados": ["a.txt: vacio"],
    }
    assert client.get(f"/api/audits/{aid}/summary").json()["limitaciones"] == ["lim 1", "lim 2"]
    repo.save_audit_notes(aid, ["solo"], [])
    assert repo.get_audit_notes(aid)["limitaciones"] == ["solo"]
    assert client.delete(f"/api/audits/{aid}").status_code == 204
    rows = repo.db.fetchall("SELECT * FROM audit_notes WHERE audit_id=?", (aid,))
    assert rows == []
    assert repo.get_audit_notes(aid) == {"limitaciones": [], "archivos_descartados": []}


def test_runner_persists_notes(client, demo_audit):
    notes = Repository().get_audit_notes(demo_audit)
    s = client.get(f"/api/audits/{demo_audit}/summary").json()
    assert s["limitaciones"] == notes["limitaciones"]


def test_runner_persists_notes_on_error(client, tmp_path, monkeypatch):
    from netauditor.core.audit_runner import AuditRunner

    runner = AuditRunner(Audit(nombre="E", fecha="2026-01-01"), str(tmp_path / "x.zip"))

    def boom(*a, **k):
        runner.limitations.append("nota previa")
        raise RuntimeError("fallo")

    monkeypatch.setattr(runner, "_process_files", boom)
    monkeypatch.setattr(runner.zip_loader, "extract", lambda p: ("", []))
    assert runner.run() is False
    assert runner.audit.estado == "error"
    assert runner.repo.get_audit_notes(runner.audit.id)["limitaciones"] == ["nota previa"]


@pytest.mark.parametrize("path", ["summary", "devices", "findings"])
def test_404_unknown_audit(client, path):
    assert client.get(f"/api/audits/9999/{path}").status_code == 404
