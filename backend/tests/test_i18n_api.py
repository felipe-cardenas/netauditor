from netauditor.db.models import Finding
from netauditor.db.repository import Repository
from netauditor.i18n import t

EN = {"Accept-Language": "en"}


def _findings(client, audit_id, **kw):
    return client.get(f"/api/audits/{audit_id}/findings", **kw).json()


def test_findings_en_localizes_base_rules_but_not_criticidad(client, demo_audit):
    es = _findings(client, demo_audit)
    en = _findings(client, demo_audit, headers=EN)
    assert len(es) == len(en) > 0
    assert any(a["hallazgo"] != b["hallazgo"] for a, b in zip(es, en, strict=True))
    assert {f["criticidad"] for f in en} <= {"Alta", "Media", "Baja"}
    assert [f["criticidad"] for f in en] == [f["criticidad"] for f in es]
    assert [f["regla_id"] for f in en] == [f["regla_id"] for f in es]


def test_findings_default_is_spanish_and_query_wins(client, demo_audit):
    es = _findings(client, demo_audit)
    assert _findings(client, demo_audit, headers={"Accept-Language": "es"}) == es
    en = _findings(client, demo_audit, headers=EN)
    r = client.get(f"/api/audits/{demo_audit}/findings?lang=en", headers={"Accept-Language": "es"})
    assert r.json() == en


def test_old_stored_evidence_translated(client, demo_audit):
    repo = Repository()
    fid = repo.save_finding(Finding(
        audit_id=demo_audit, hostname="X", regla_id="ZZZ", categoria="c",
        hallazgo="h", evidencia="Comando 'show x' no encontrado o sin coincidencia"))
    en = [f for f in _findings(client, demo_audit, headers=EN) if f["id"] == fid][0]
    assert en["evidencia"] == "Command 'show x' not found or no match"
    es = [f for f in _findings(client, demo_audit) if f["id"] == fid][0]
    assert es["evidencia"] == "Comando 'show x' no encontrado o sin coincidencia"


def test_compare_same_audit_message(client, demo_audit):
    r = client.get(f"/api/compare?a={demo_audit}&b={demo_audit}", headers=EN)
    assert r.status_code == 422
    assert r.json()["detail"] == t("same_audit", "en")
    r = client.get(f"/api/compare?a={demo_audit}&b={demo_audit}")
    assert r.json()["detail"] == t("same_audit", "es")


def test_evidence_messages_localized(client, demo_audit):
    repo = Repository()
    fid = repo.save_finding(Finding(audit_id=demo_audit, hostname="", regla_id="ZZZ", evidencia="x"))
    url = f"/api/audits/{demo_audit}/findings/{fid}/evidence"
    assert client.get(url, headers=EN).json()["mensaje"] == t("no_cmd_info", "en")
    assert client.get(url).json()["mensaje"] == t("no_cmd_info", "es")
    r = client.get(f"/api/audits/{demo_audit}/findings/999999/evidence", headers=EN)
    assert r.status_code == 404 and r.json()["detail"] == t("finding_not_found", "en")
    r = client.get(f"/api/audits/{demo_audit}/findings/999999/evidence")
    assert r.json()["detail"] == "Hallazgo no encontrado"


def test_summary_limitations_translated(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/summary").json()["limitaciones"]
    en = client.get(f"/api/audits/{demo_audit}/summary", headers=EN).json()["limitaciones"]
    assert len(es) == len(en)
    Repository().save_audit_notes(demo_audit, ["No se encontró show version; "
                                               "no fue posible validar versión de software ni modelo"], [])
    en = client.get(f"/api/audits/{demo_audit}/summary", headers=EN).json()["limitaciones"]
    assert en == ["show version not found; software version and model could not be validated"]


def test_rules_list_localized(client):
    es = client.get("/api/rules").json()
    en = client.get("/api/rules", headers=EN).json()
    assert len(es) == len(en)
    assert any(a["descripcion"] != b["descripcion"] for a, b in zip(es, en, strict=True))


def test_job_messages_follow_request_language(client, demo_zip, wait_until):
    r = client.post("/api/audits", data={"nombre": "J"}, headers=EN,
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(),
                    lambda s: s["status"] in ("done", "error"), timeout=60)
    assert st["status"] == "done"
    assert st["message"] == t("job_done", "en")
    assert t("job_log_start", "en") in st["log"]


def test_stored_text_stays_spanish(client, demo_audit):
    notes = Repository().get_audit_notes(demo_audit)
    assert notes["limitaciones"]
    assert any(x.startswith("Topología:") for x in notes["limitaciones"])
    evid = [f.evidencia for f in Repository().get_findings_by_audit(demo_audit)]
    assert not any("not found or no match" in e or "No match found" in e for e in evid)


def test_put_base_rule_from_english_stores_spanish(client, tmp_path):
    import yaml

    en_rules = client.get("/api/rules", headers=EN).json()
    rule = next(r for r in en_rules if r["id"] == "SEC-001")
    es_before = next(r for r in client.get("/api/rules").json() if r["id"] == "SEC-001")
    assert rule["descripcion"] != es_before["descripcion"]
    rule["criticidad"] = "Baja"
    saved = client.put("/api/rules/SEC-001", json=rule, headers=EN)
    assert saved.status_code == 200
    es_after = next(r for r in client.get("/api/rules").json() if r["id"] == "SEC-001")
    for key in ("descripcion", "impacto", "recomendacion", "subcategoria"):
        assert es_after[key] == es_before[key], key
    assert es_after["criticidad"] == "Baja"
    stored = [yaml.safe_load(p.read_text(encoding="utf-8")) for p in tmp_path.rglob("*.yaml") if "rules" in p.parts]
    texts = str(stored)
    assert es_before["descripcion"] in texts
    assert "Telnet enabled" not in texts


def test_origin_forbidden_translated(client):
    r = client.post("/api/rules/reset", headers={"Origin": "http://evil.example", "Accept-Language": "en"})
    assert r.status_code == 403
    assert r.json()["detail"] == "Origin not allowed"
    r = client.post("/api/rules/reset", headers={"Origin": "http://evil.example"})
    assert r.json()["detail"] == "Origen no permitido"
