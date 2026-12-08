import io
import json
import zipfile

from openpyxl import Workbook, load_workbook

from netauditor.core.file_classifier import FileClassifier
from netauditor.i18n import translate_stored

EN = {"Accept-Language": "en"}
SHARED = {"STP", "Hostname", "Score"}  # terminos que coinciden en ambos idiomas


def _sheets(body: bytes) -> dict[str, list[str]]:
    wb = load_workbook(io.BytesIO(body))
    return {ws.title: [c.value for c in ws[1]] for ws in wb}


def _cells(body: bytes) -> set[str]:
    wb = load_workbook(io.BytesIO(body))
    return {str(c.value) for ws in wb for row in ws.iter_rows() for c in row if c.value is not None}


def _assert_translated(es: dict[str, list[str]], en: dict[str, list[str]]) -> None:
    assert len(es) == len(en)
    assert all(len(n) <= 31 for n in en)
    assert not set(es) & set(en)  # ningun nombre de hoja repetido
    for name in en:
        assert name == name.strip()
    es_headers = {h for hs in es.values() for h in hs}
    en_headers = {h for hs in en.values() for h in hs}
    assert not (es_headers & en_headers) - SHARED, (es_headers & en_headers) - SHARED


def test_audit_xlsx_in_english(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/export/xlsx")
    en = client.get(f"/api/audits/{demo_audit}/export/xlsx?lang=en")
    assert es.status_code == en.status_code == 200
    assert "hallazgos_preliminares" in es.headers["content-disposition"]
    assert "preliminary_findings" in en.headers["content-disposition"]
    s_es, s_en = _sheets(es.content), _sheets(en.content)
    assert "Resumen" in s_es and "Hallazgos_Confirmados" in s_es
    assert {"Summary", "Confirmed_Findings", "Findings_Detail", "Coverage"} <= set(s_en)
    _assert_translated(s_es, s_en)
    cells = _cells(en.content)
    assert {"High", "Medium"} & cells
    assert not {"Alta", "Media", "Baja"} & cells


def test_audit_default_equals_explicit_es(client, demo_audit):
    a = client.get(f"/api/audits/{demo_audit}/export/xlsx")
    b = client.get(f"/api/audits/{demo_audit}/export/xlsx?lang=es")
    assert _sheets(a.content) == _sheets(b.content)
    assert _cells(a.content) == _cells(b.content)


def test_audit_json_in_english_keeps_keys(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/export/json").json()
    en = client.get(f"/api/audits/{demo_audit}/export/json?lang=en").json()
    assert set(en) == set(es)
    assert set(en["resumen"]) == set(es["resumen"])
    crit_es = {f["criticidad"] for f in es["hallazgos_confirmados"]}
    crit_en = {f["criticidad"] for f in en["hallazgos_confirmados"]}
    assert crit_es <= {"Alta", "Media", "Baja"}
    assert crit_en <= {"High", "Medium", "Low"}
    assert en["hallazgos_confirmados"][0]["hallazgo"] != es["hallazgos_confirmados"][0]["hallazgo"]


def test_audit_markdown_in_english(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/export/md").text
    en = client.get(f"/api/audits/{demo_audit}/export/md?lang=en").text
    assert "## Resumen" in es and "- Criticidad: " in es
    assert "## Summary" in en and "## Confirmed Findings" in en
    assert "- Criticality: High" in en or "- Criticality: Medium" in en
    assert "Resumen" not in en and "Hallazgos" not in en


def test_audit_zip_in_english(client, demo_audit):
    r = client.get(f"/api/audits/{demo_audit}/export/zip?lang=en")
    assert "full_audit_package" in r.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
        names = zf.namelist()
        assert len(names) == 3
        assert any(n.startswith("consolidated_audit") for n in names)
        assert any(n.startswith("audit_summary") for n in names)
        xlsx = next(n for n in names if n.endswith(".xlsx"))
        assert "Summary" in _sheets(zf.read(xlsx))
        md = zf.read(next(n for n in names if n.endswith(".md"))).decode("utf-8")
        assert "## Summary" in md


def test_compare_xlsx_in_english(client, demo_audit, demo_zip, wait_until):
    r = client.post("/api/audits", data={"nombre": "Otra"},
                    files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")})
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(),
                    lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
    other = st["audit_id"]
    es = client.get(f"/api/compare/export.xlsx?a={demo_audit}&b={other}")
    en = client.get(f"/api/compare/export.xlsx?a={demo_audit}&b={other}&lang=en")
    assert 'filename="Comparacion.xlsx"' in es.headers["content-disposition"]
    assert 'filename="Comparison.xlsx"' in en.headers["content-disposition"]
    s_es, s_en = _sheets(es.content), _sheets(en.content)
    assert s_en["Summary"] == ["Metric", "Value"]
    assert s_es["Resumen"] == ["Métrica", "Valor"]
    _assert_translated(s_es, s_en)
    assert "Severity" in s_en and "Categories" in s_en
    assert "Total findings A" in _cells(en.content)


def test_vdx_in_english(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/topology/export.vdx")
    en = client.get(f"/api/audits/{demo_audit}/topology/export.vdx?lang=en")
    assert 'Name="Topología"' in es.text and "Topología de Red" in es.text
    assert 'Name="Topology"' in en.text and "Network Topology" in en.text
    assert "topologia_" in es.headers["content-disposition"]
    assert "topology_" in en.headers["content-disposition"]


def _fill_template(client, lang: str) -> bytes:
    r = client.get(f"/api/rules/template.xlsx?lang={lang}")
    ws = load_workbook(io.BytesIO(r.content)).active
    header = [c.value for c in ws[1]]
    wb = Workbook()
    out = wb.active
    out.append(header)
    row = {h: "" for h in header}
    values = {"id": "USR-900", "category": "Security", "criticality": "High", "description": "Telnet",
              "condition type": "regex", "condition command": "show running-config",
              "condition pattern": "transport input telnet", "enabled": 1}
    for h in header:
        if h.casefold() in values:
            row[h] = values[h.casefold()]
    out.append([row[h] for h in header])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_rules_template_and_import_in_english(client):
    r = client.get("/api/rules/template.xlsx?lang=en")
    assert "audit_rules.xlsx" in r.headers["content-disposition"]
    sheets = _sheets(r.content)
    assert list(sheets) == ["Rules"]
    assert {"ID", "Category", "Criticality", "Confidence", "Condition pattern"} <= set(sheets["Rules"])
    assert "categoria" not in sheets["Rules"]
    es = _sheets(client.get("/api/rules/template.xlsx").content)
    assert list(es) == ["Reglas"] and "categoria" in es["Reglas"]

    imported = client.post("/api/rules/import",
                           files={"file": ("r.xlsx", _fill_template(client, "en"), "application/octet-stream")})
    assert imported.status_code == 200, imported.text
    assert imported.json()["count"] == 1
    rule = next(x for x in client.get("/api/rules").json() if x["id"] == "USR-900")
    assert rule["categoria"] == "Seguridad"
    assert rule["criticidad"] == "Alta"


def test_rules_import_accepts_spanish_headers_and_english_values(client):
    wb = Workbook()
    ws = wb.active
    ws.append(["id", "categoria", "criticidad", "descripcion", "condicion_tipo", "condicion_comando",
               "condicion_patron"])
    ws.append(["USR-901", "Monitoring", "low", "Syslog", "regex", "show running-config", "logging host"])
    buf = io.BytesIO()
    wb.save(buf)
    r = client.post("/api/rules/import", files={"file": ("r.xlsx", buf.getvalue(), "application/octet-stream")})
    assert r.status_code == 200, r.text
    rule = next(x for x in client.get("/api/rules").json() if x["id"] == "USR-901")
    assert (rule["categoria"], rule["criticidad"]) == ("Monitoreo", "Baja")


def test_rules_import_errors_follow_language(client):
    wb = Workbook()
    wb.active.append(["foo"])
    buf = io.BytesIO()
    wb.save(buf)
    files = {"file": ("r.xlsx", buf.getvalue(), "application/octet-stream")}
    assert client.post("/api/rules/import", files=files).json()["detail"] == \
        "El archivo debe contener una columna 'id'."
    assert client.post("/api/rules/import", files=files, headers=EN).json()["detail"] == \
        "The file must contain an 'id' column."
    bad = client.post("/api/rules/import", files={"file": ("r.xlsx", b"no es xlsx", "x/y")}, headers=EN)
    assert bad.status_code == 422 and bad.json()["detail"].startswith("The file could not be read")


def test_rule_validation_errors_follow_language(client):
    rule = {"id": "USR-950", "categoria": "Seguridad", "criticidad": "Alta", "descripcion": "x",
            "condicion": {"tipo": "regex", "comando": "show running-config", "patron": "("}}
    assert client.post("/api/rules", json=rule).json()["detail"].startswith("Patrón regex inválido")
    assert client.post("/api/rules", json=rule, headers=EN).json()["detail"].startswith("Invalid regex pattern")
    assert client.put("/api/rules/USR-950", json=rule, headers=EN).status_code == 422


def test_generic_xlsx_export_follows_language(client):
    body = {"filename": "", "sheet": "", "columns": [{"key": "a", "label": "A"}], "rows": [{"a": True}]}
    es = client.post("/api/xlsx", json=body)
    en = client.post("/api/xlsx?lang=en", json=body)
    assert 'filename="Tabla.xlsx"' in es.headers["content-disposition"]
    assert 'filename="Table.xlsx"' in en.headers["content-disposition"]
    assert _sheets(es.content) == {"Datos": ["A"]} and _sheets(en.content) == {"Data": ["A"]}
    assert "Sí" in _cells(es.content) and "Yes" in _cells(en.content)


def test_exports_errors_follow_language(client):
    assert client.get("/api/audits/999/export/json").json()["detail"] == "Auditoria no encontrada"
    assert client.get("/api/audits/999/export/json?lang=en").json()["detail"] == "Audit not found"
    assert client.get("/api/audits/999/topology/export.vdx?lang=en").json()["detail"] == "Audit not found"
    assert client.get("/api/compare/export.xlsx?a=1&b=1&lang=en").json()["detail"] == \
        "Select two different audits."


def test_invalid_file_reasons_translate():
    solar = FileClassifier.classify("SolarWinds Orion job log\nJob started\n", "job.txt")
    assert not solar["es_archivo_valido"]
    reason = solar["motivo_invalido"]
    assert "SolarWinds" in reason
    assert translate_stored(f"job.txt: {reason}", "en") == \
        "job.txt: SolarWinds operational log, not Cisco device output"
    assert translate_stored(f"Descartado: job.txt ({reason})", "en") == \
        "Discarded: job.txt (SolarWinds operational log, not Cisco device output)"
    assert translate_stored("Cancelado", "en") == "Cancelled"


def test_json_notes_are_translated(client, tmp_path):
    from netauditor.core.exporter import Exporter

    note = "a.txt: Fabricante no Cisco detectado en contenido"
    path = Exporter(str(tmp_path)).export_json(
        {"nombre": "X"}, [], [], [], [], {}, ["Archivo duplicado omitido: a.txt"], [note], lang="en")
    data = json.loads(open(path, encoding="utf-8").read())
    assert data["limitaciones"] == ["Duplicate file skipped: a.txt"]
    assert data["archivos_descartados"] == ["a.txt: Non-Cisco vendor detected in content"]


def test_inventory_confianza_hostname_translated(client, demo_audit):
    es = client.get(f"/api/audits/{demo_audit}/export/xlsx")
    en = client.get(f"/api/audits/{demo_audit}/export/xlsx?lang=en")
    wb_es = load_workbook(io.BytesIO(es.content))
    wb_en = load_workbook(io.BytesIO(en.content))

    def col_values(wb, sheet_idx):
        ws = wb.worksheets[sheet_idx]
        hdr = [c.value for c in ws[1]]
        idx = next(i for i, h in enumerate(hdr) if h and "onfi" in str(h) and "ostname" in str(h))
        return {ws.cell(row=r, column=idx + 1).value for r in range(2, ws.max_row + 1)}

    inv_es = next(i for i, ws in enumerate(wb_es.worksheets) if ws.title in ("Inventario", "Inventory") or "nvent" in ws.title)
    inv_en = next(i for i, ws in enumerate(wb_en.worksheets) if "nvent" in ws.title)
    vals_es, vals_en = col_values(wb_es, inv_es), col_values(wb_en, inv_en)
    assert vals_es <= {"alta", "media", "baja"}
    assert vals_en <= {"High", "Medium", "Low"} and vals_en
