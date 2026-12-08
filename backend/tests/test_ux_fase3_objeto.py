import yaml

from netauditor.core.comparison_engine import ComparisonEngine
from netauditor.core.rule_engine import RuleEngine
from netauditor.core.triage import instance_key
from netauditor.db.database import Database
from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository


def _engine(tmp_path, cond, rid="T-1"):
    rule = {
        "id": rid, "categoria": "Test", "subcategoria": "x", "criticidad": "Media",
        "descripcion": "desc", "condicion": cond, "impacto": "i",
        "recomendacion": "r", "confianza": "Media",
    }
    (tmp_path / "r.yaml").write_text(yaml.dump([rule]), encoding="utf-8")
    return RuleEngine(str(tmp_path))


def test_threshold_findings_carry_objeto(tmp_path):
    eng = _engine(tmp_path, {"tipo": "threshold", "section": "interfaces",
                             "field": "crc_errors", "operator": "gt", "threshold": 5})
    parsed = {"interfaces": [{"nombre": "Gi1/0/1", "crc_errors": 9},
                             {"nombre": "Gi1/0/2", "crc_errors": 7},
                             {"nombre": "Gi1/0/3", "crc_errors": 1}]}
    out = eng.evaluate(parsed, {}, 1, "SW1")
    assert [f["objeto"] for f in out] == ["Gi1/0/1", "Gi1/0/2"]


def test_parsed_field_list_objeto_and_dict_empty(tmp_path):
    eng = _engine(tmp_path, {"tipo": "parsed_field", "section": "wlans",
                             "field": "estado", "operator": "eq", "value": "down"})
    parsed = {"wlans": [{"ssid": "Corp", "wlan_id": "1", "estado": "down"},
                        {"ssid": "", "wlan_id": "7", "estado": "down"}]}
    out = eng.evaluate(parsed, {}, 1, "WLC1")
    assert [f["objeto"] for f in out] == ["Corp", "7"]
    eng2 = _engine(tmp_path, {"tipo": "parsed_field", "section": "inventory",
                              "field": "modelo", "operator": "eq", "value": "X"}, rid="T-2")
    out2 = eng2.evaluate({"inventory": {"modelo": "X"}}, {}, 1, "SW1")
    assert out2 and all(f["objeto"] == "" for f in out2)


def test_regex_and_absence_objeto_empty(tmp_path):
    cmds = {"SW1": [{"comando": "show run", "contenido": "telnet here"}]}
    eng = _engine(tmp_path, {"tipo": "regex", "comando": "show run", "patron": "telnet"})
    out = eng.evaluate({}, cmds, 1, "SW1")
    assert out and all(f["objeto"] == "" for f in out)
    eng2 = _engine(tmp_path, {"tipo": "absence", "comando": "show run", "patron": "aaa"}, rid="T-3")
    out2 = eng2.evaluate({}, cmds, 1, "SW1")
    assert out2 and all(f["objeto"] == "" for f in out2)


def test_objeto_persisted_and_migration_idempotent(tmp_path):
    Database.reset_instance()
    path = str(tmp_path / "m.db")
    Database(path)
    Database.reset_instance()
    Database(path)
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="a", fecha="2026-01-01"))
    repo.save_finding(Finding(audit_id=aid, hostname="SW1", regla_id="R1", objeto="Gi1/0/1"))
    assert [f.objeto for f in repo.get_findings_by_audit(aid)] == ["Gi1/0/1"]
    Database.reset_instance()


def _two_audits(db, a_findings, b_findings):
    repo = Repository()
    ids = []
    for fs in (a_findings, b_findings):
        aid = repo.create_audit(Audit(nombre="a", fecha="2026-01-01"))
        for f in fs:
            repo.save_finding(Finding(audit_id=aid, **f))
        ids.append(aid)
    return ids


def test_instance_key_accepts_finding_and_dict():
    f = Finding(regla_id="R1", hostname="SW1", objeto="Gi1")
    assert instance_key(f) == "R1|SW1|Gi1"
    assert instance_key({"regla_id": "R1", "hostname": "SW1"}) == "R1|SW1|"


def test_compare_uses_instance_key(db):
    a, b = _two_audits(
        db,
        [dict(hostname="SW1", regla_id="R1", objeto="Gi1", hallazgo="texto viejo")],
        [dict(hostname="SW1", regla_id="R1", objeto="Gi1", hallazgo="texto nuevo")],
    )
    r = ComparisonEngine().compare(a, b)
    assert len(r["findings_persistent"]) == 1
    assert not r["findings_new"] and not r["findings_resolved"]


def test_compare_distinguishes_objects(db):
    a, b = _two_audits(
        db,
        [dict(hostname="SW1", regla_id="R1", objeto="Gi1/0/1", hallazgo="h")],
        [dict(hostname="SW1", regla_id="R1", objeto="Gi1/0/2", hallazgo="h")],
    )
    r = ComparisonEngine().compare(a, b)
    assert len(r["findings_new"]) == 1 and len(r["findings_resolved"]) == 1
    assert not r["findings_persistent"]
