import hashlib
from pathlib import Path

import pytest
import yaml
from openpyxl import Workbook, load_workbook

from netauditor.core import user_rules
from netauditor.core.rule_engine import RuleEngine
from netauditor.db.repository import Repository

PACKAGE_RULES = Path(__file__).resolve().parents[1] / "src" / "netauditor" / "rules"
FIRING_RULE = "SEC-005"  # dispara con el dataset de demostracion


def _package_hashes():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(PACKAGE_RULES.glob("*.yaml"))}


def _rule(rule_id="USR-001", **over):
    rule = {
        "id": rule_id, "categoria": "Seguridad", "criticidad": "Alta", "descripcion": "Regla de prueba",
        "condicion": {"tipo": "regex", "comando": "show running-config", "patron": "foo"},
    }
    rule.update(over)
    return rule


def _audit_rule_ids(client, demo_zip, wait_until):
    r = client.post("/api/audits", data={"nombre": "A"},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(),
                    lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
    assert st["status"] == "done"
    return {f.regla_id for f in Repository().get_findings_by_audit(st["audit_id"])}


def test_user_override_disables_rule_in_next_audit(client, demo_zip, wait_until):
    assert FIRING_RULE in _audit_rule_ids(client, demo_zip, wait_until)
    r = client.post("/api/rules/enabled", json={"ids": [FIRING_RULE], "enabled": False})
    assert r.status_code == 200
    assert FIRING_RULE not in _audit_rule_ids(client, demo_zip, wait_until)


def test_package_yaml_untouched(tmp_path):
    before = _package_hashes()
    user_rules.upsert_rule(tmp_path, _rule("SEC-001", descripcion="Modificada"))
    user_rules.upsert_rule(tmp_path, _rule("USR-001"))
    user_rules.set_enabled(tmp_path, ["SEC-002"], False)
    xlsx = tmp_path / "r.xlsx"
    user_rules.export_rules_xlsx(user_rules.list_rules(tmp_path), xlsx)
    user_rules.import_rules_xlsx(tmp_path, xlsx)
    user_rules.reset_rules(tmp_path)
    assert _package_hashes() == before


def test_override_survives_new_engine(tmp_path):
    user_rules.upsert_rule(tmp_path, _rule("SEC-001", descripcion="Modificada"))
    user_rules.upsert_rule(tmp_path, _rule("USR-001"))
    engine = RuleEngine(user_rules_dir=str(tmp_path / "rules"))
    by_id = {r["id"]: r for r in engine.rules}
    assert by_id["SEC-001"]["descripcion"] == "Modificada" and by_id["SEC-001"]["_origin"] == "user"
    assert by_id["USR-001"]["_origin"] == "user"
    assert by_id["SEC-002"]["_origin"] == "package"
    assert len([r for r in engine.rules if r["id"] == "SEC-001"]) == 1
    listed = {r["id"]: r for r in user_rules.list_rules(tmp_path)}
    assert listed["SEC-001"]["modified"] is True
    assert listed["USR-001"]["modified"] is False and listed["SEC-002"]["modified"] is False


def test_reset_restores_package(tmp_path):
    original = {r["id"]: r for r in user_rules.list_rules(tmp_path)}
    user_rules.upsert_rule(tmp_path, _rule("SEC-001", descripcion="Modificada"))
    user_rules.upsert_rule(tmp_path, _rule("USR-001"))
    user_rules.reset_rules(tmp_path)
    assert not (tmp_path / "rules" / "user_rules.yaml").exists()
    assert {r["id"]: r for r in user_rules.list_rules(tmp_path)} == original


def test_next_rule_id():
    rules = [{"id": f"SEC-{i:03d}"} for i in range(1, 21)] + [{"id": "INT-004"}]
    assert user_rules.next_rule_id(rules, "Seguridad") == "SEC-021"
    assert user_rules.next_rule_id(rules, "Interfaces") == "INT-005"
    assert user_rules.next_rule_id(rules, "Desconocida") == "CST-001"
    assert user_rules.next_rule_id([], "Monitoreo") == "LOG-001"


def test_invalid_regex_rejected_422(client):
    bad = _rule(condicion={"tipo": "regex", "comando": "x", "patron": "(["})
    assert client.post("/api/rules", json=bad).status_code == 422
    assert client.put("/api/rules/USR-001", json=bad).status_code == 422
    assert client.post("/api/rules/validate-pattern", json={"pattern": "(["}).json()["valid"] is False
    ok = client.post("/api/rules/validate-pattern", json={"pattern": "a+"}).json()
    assert ok == {"valid": True, "error": None}
    assert not (client.app.state.data_dir / "rules" / "user_rules.yaml").exists()


def test_post_duplicate_id_409(client):
    assert client.post("/api/rules", json=_rule("USR-001")).status_code == 201
    assert client.post("/api/rules", json=_rule("USR-001")).status_code == 409
    assert client.post("/api/rules", json=_rule("SEC-001")).status_code == 409
    assert client.put("/api/rules/USR-001", json=_rule("ignorado", descripcion="Otra")).json()["descripcion"] == "Otra"
    assert client.get("/api/rules/next-id", params={"categoria": "Seguridad"}).json()["id"].startswith("SEC-")


def test_xlsx_roundtrip_includes_field_a_b(tmp_path):
    cmp_rule = _rule("CMP-001", condicion={"tipo": "comparison", "section": "routing", "field_a": "fa",
                                           "field_b": "fb", "operator": "neq"})
    thr_rule = _rule("THR-001", enabled=False,
                     condicion={"tipo": "threshold", "section": "interfaces", "field": "crc", "operator": "gt",
                                "threshold": 50})
    user_rules.upsert_rule(tmp_path, cmp_rule)
    user_rules.upsert_rule(tmp_path, thr_rule)
    xlsx = tmp_path / "r.xlsx"
    rules = user_rules.list_rules(tmp_path)
    user_rules.export_rules_xlsx(rules, xlsx)
    header = [c.value for c in load_workbook(xlsx).active[1]]
    assert "condicion_field_a" in header and "condicion_field_b" in header

    other = tmp_path / "other"
    result = user_rules.import_rules_xlsx(other, xlsx)
    assert result.count == len(rules) and result.errors == []
    imported = {r["id"]: r for r in user_rules.list_rules(other)}
    assert imported["CMP-001"]["condicion"]["field_a"] == "fa"
    assert imported["CMP-001"]["condicion"]["field_b"] == "fb"
    assert imported["THR-001"]["enabled"] is False and imported["THR-001"]["condicion"]["threshold"] == 50


def test_import_requires_id_column_and_reports_errors(tmp_path, client):
    wb = Workbook()
    wb.active.append(["categoria", "descripcion"])
    wb.active.append(["Seguridad", "x"])
    path = tmp_path / "bad.xlsx"
    wb.save(path)
    with pytest.raises(user_rules.RuleValidationError, match="columna 'id'"):
        user_rules.import_rules_xlsx(tmp_path, path)
    r = client.post("/api/rules/import", files={"file": ("bad.xlsx", path.read_bytes())})
    assert r.status_code == 422 and "columna 'id'" in r.json()["detail"]

    wb = Workbook()
    wb.active.append(["id", "descripcion", "condicion_tipo", "condicion_patron"])
    wb.active.append(["USR-009", "ok", "regex", "a+"])
    wb.active.append(["USR-010", "mala", "regex", "(["])
    path = tmp_path / "mix.xlsx"
    wb.save(path)
    r = client.post("/api/rules/import", files={"file": ("mix.xlsx", path.read_bytes())})
    body = r.json()
    assert r.status_code == 200 and body["count"] == 1 and len(body["errors"]) == 1
    ids = {x["id"] for x in client.get("/api/rules").json()}
    assert "USR-009" in ids and "USR-010" not in ids


def test_template_download_and_atomic_yaml(client):
    r = client.get("/api/rules/template.xlsx")
    assert r.status_code == 200 and r.content[:2] == b"PK"
    client.post("/api/rules", json=_rule("USR-001"))
    saved = yaml.safe_load((client.app.state.data_dir / "rules" / "user_rules.yaml").read_text(encoding="utf-8"))
    assert [x["id"] for x in saved] == ["USR-001"]
    assert not list((client.app.state.data_dir / "rules").glob("*.tmp"))


def test_corrupt_user_file_is_never_overwritten(tmp_path, client):
    path = tmp_path / "rules" / "user_rules.yaml"
    path.parent.mkdir(parents=True)
    corrupt = b"- id: [unclosed\n  : :\n"
    path.write_bytes(corrupt)
    with pytest.raises(user_rules.RuleStoreError):
        user_rules.upsert_rule(tmp_path, _rule("USR-001"))
    with pytest.raises(user_rules.RuleStoreError):
        user_rules.set_enabled(tmp_path, ["SEC-001"], False)
    assert path.read_bytes() == corrupt
    assert client.post("/api/rules", json=_rule("USR-001")).status_code == 409
    assert {r["id"] for r in user_rules.list_rules(tmp_path)} == {r["id"] for r in RuleEngine().rules}
    engine = RuleEngine(user_rules_dir=str(tmp_path / "rules"))
    assert engine.rules and all(r["_origin"] == "package" for r in engine.rules)


def test_non_dict_entries_not_dropped_silently(tmp_path):
    path = tmp_path / "rules" / "user_rules.yaml"
    path.parent.mkdir(parents=True)
    path.write_text("- just a string\n", encoding="utf-8")
    with pytest.raises(user_rules.RuleStoreError):
        user_rules.upsert_rule(tmp_path, _rule("USR-001"))
    assert path.read_text(encoding="utf-8") == "- just a string\n"


def test_put_listed_rule_back_stays_unmodified_and_clean(client):
    rule = next(r for r in client.get("/api/rules").json() if r["id"] == "SEC-001")
    assert client.put("/api/rules/SEC-001", json=rule).status_code == 200
    again = next(r for r in client.get("/api/rules").json() if r["id"] == "SEC-001")
    assert again["modified"] is False, (again, rule)
    saved = yaml.safe_load((client.app.state.data_dir / "rules" / "user_rules.yaml").read_text(encoding="utf-8"))
    assert saved and all("modified" not in r and not any(k.startswith("_") for k in r) for r in saved)
    extra = _rule("USR-002", basura="x", condicion={"tipo": "regex", "patron": "a", "otra": 1})
    client.post("/api/rules", json=extra)
    saved = yaml.safe_load((client.app.state.data_dir / "rules" / "user_rules.yaml").read_text(encoding="utf-8"))
    usr = next(r for r in saved if r["id"] == "USR-002")
    assert "basura" not in usr and "otra" not in usr["condicion"]


def test_import_upload_uses_data_dir_tmp(client, tmp_path, monkeypatch):
    import tempfile
    real, dirs = tempfile.NamedTemporaryFile, []

    def spy(*args, **kwargs):
        dirs.append(kwargs.get("dir"))
        return real(*args, **kwargs)

    monkeypatch.setattr(tempfile, "NamedTemporaryFile", spy)
    wb = Workbook()
    wb.active.append(["id", "descripcion", "condicion_patron"])
    wb.active.append(["USR-020", "ok", "a+"])
    p = tmp_path / "ok.xlsx"
    wb.save(p)
    r = client.post("/api/rules/import", files={"file": ("ok.xlsx", p.read_bytes())})
    assert r.status_code == 200 and r.json()["count"] == 1
    assert dirs and all(Path(d) == client.app.state.data_dir / "tmp" for d in dirs)
    assert list((client.app.state.data_dir / "tmp").glob("*")) == []


def test_set_enabled_filters_stray_keys(client):
    base = _rule("SEC-001", descripcion="Modificada")
    base.update(modified=False, basura="x")
    path = client.app.state.data_dir / "rules" / "user_rules.yaml"
    path.parent.mkdir(parents=True)
    path.write_text(yaml.safe_dump([base], allow_unicode=True), encoding="utf-8")
    r = client.post("/api/rules/enabled", json={"ids": ["SEC-001"], "enabled": False})
    assert r.status_code == 200
    saved = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert len(saved) == 1 and "modified" not in saved[0] and "basura" not in saved[0]
    assert saved[0]["enabled"] is False
    rule = next(x for x in client.get("/api/rules").json() if x["id"] == "SEC-001")
    assert rule["modified"] is True and "basura" not in rule
