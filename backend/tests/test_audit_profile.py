import copy
import json

from netauditor.core import audit_profile
from netauditor.core.audit_profile import DEFAULT_PROFILE, derive_expected_commands

URL = "/api/config/audit-profile"


def _all_false():
    return {k: False for k in audit_profile.MODULE_COMMANDS_MAP}


def test_default_profile_roundtrip(client):
    r = client.get(URL)
    assert r.status_code == 200
    assert r.json() == DEFAULT_PROFILE


def test_put_derives_expected_commands(client):
    body = copy.deepcopy(DEFAULT_PROFILE)
    body["rules"] = {**_all_false(), "wireless": True}
    body["coverage"]["expected_commands"] = ["ignorado"]
    r = client.put(URL, json=body)
    assert r.status_code == 200
    expected = ["show ap summary", "show wlan summary", "show client summary"]
    assert r.json()["coverage"]["expected_commands"] == expected
    assert client.get(URL).json()["coverage"]["expected_commands"] == expected


def test_derive_dedupes_in_module_order():
    rules = {**_all_false(), "security": True, "hardware": True, "inventory": True}
    cmds = derive_expected_commands(rules)
    assert cmds.count("show version") == 1
    assert cmds == [
        "show running-config", "show ip ssh", "show snmp community", "show ntp associations",
        "show acl", "show version", "show environment", "show process cpu", "show memory",
        "show inventory",
    ]


def test_defaults_not_mutated(tmp_path):
    snapshot = copy.deepcopy(DEFAULT_PROFILE)
    p = audit_profile.load_profile(tmp_path)
    p["rules"]["security"] = False
    p["coverage"]["expected_commands"].append("x")
    audit_profile.save_profile(tmp_path, {**p, "rules": {**p["rules"], "stp": False}})
    audit_profile.load_profile(tmp_path)["analysis"]["parse_tech_support"] = True
    assert DEFAULT_PROFILE == snapshot


def test_reset(client):
    body = copy.deepcopy(DEFAULT_PROFILE)
    body["rules"]["security"] = False
    body["analysis"]["parse_tech_support"] = True
    assert client.put(URL, json=body).status_code == 200
    r = client.post(f"{URL}/reset")
    assert r.status_code == 200
    assert r.json() == DEFAULT_PROFILE
    assert client.get(URL).json() == DEFAULT_PROFILE


def test_corrupt_file_falls_back(client, tmp_path):
    (tmp_path / "audit_profile.json").write_text("{no es json", encoding="utf-8")
    assert client.get(URL).json() == DEFAULT_PROFILE


def test_module_commands(client):
    r = client.get("/api/config/module-commands")
    assert r.status_code == 200
    assert r.json() == audit_profile.MODULE_COMMANDS_MAP
    assert list(r.json()) == list(audit_profile.MODULE_COMMANDS_MAP)


def test_partial_file_merged_over_defaults(tmp_path):
    (tmp_path / "audit_profile.json").write_text(
        json.dumps({"rules": {"security": False}}), encoding="utf-8")
    p = audit_profile.load_profile(tmp_path)
    assert p["rules"]["security"] is False and p["rules"]["wireless"] is True
    assert p["analysis"] == DEFAULT_PROFILE["analysis"]


def test_new_audit_uses_saved_profile(client, demo_zip, wait_until):
    body = copy.deepcopy(DEFAULT_PROFILE)
    body["rules"]["security"] = False
    assert client.put(URL, json=body).status_code == 200
    r = client.post("/api/audits", data={"nombre": "Demo"},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(),
                    lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
    assert st["status"] == "done"
    from netauditor.db.repository import Repository

    findings = Repository().get_findings_by_audit(st["audit_id"])
    assert findings
    assert not [f for f in findings if f.regla_id.startswith("SEC-")]
