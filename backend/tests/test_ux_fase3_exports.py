"""Fase 3 - Entregas con triage: el informe omite falsos positivos y lista los riesgos aceptados."""
import io
import json
import zipfile

from openpyxl import load_workbook

from netauditor.core.clients import resolve_client
from netauditor.core.export_service import build_export_data
from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository


def _setup() -> tuple[Repository, int, dict[str, int]]:
    repo = Repository()
    a = Audit(nombre="Demo", cliente="acme corp", fecha="2026-01-01", estado="completado",
              client_id=resolve_client(repo, None, "acme corp"))
    aid = repo.create_audit(a)
    ids = {}
    for regla, host, crit, obj in [("R_OPEN", "sw1", "Alta", ""), ("R_FP", "sw2", "Alta", "Gi0/1"),
                                   ("R_ACC", "sw3", "Media", "Vlan10"), ("R_ACC2", "sw1", "Alta", "")]:
        ids[regla] = repo.save_finding(Finding(
            audit_id=aid, hostname=host, regla_id=regla, objeto=obj, criticidad=crit,
            categoria="Seguridad", hallazgo=f"hallazgo {regla}", recomendacion="arreglar"))
    return repo, aid, ids


def _triage(repo: Repository, ids: dict[str, int]) -> None:
    repo.set_triage([ids["R_FP"]], "falso_positivo", "no aplica")
    repo.set_triage([ids["R_ACC"]], "aceptado", "riesgo asumido por TI")
    repo.set_triage([ids["R_ACC2"]], "aceptado", "se corrige en Q3")


def _wb(body: bytes):
    return load_workbook(io.BytesIO(body))


def _all_cells(ws) -> list[str]:
    return [str(c.value) for row in ws.iter_rows() for c in row if c.value is not None]


def test_xlsx_excludes_fp_and_has_accepted_sheet(client):
    repo, aid, ids = _setup()
    _triage(repo, ids)
    r = client.get(f"/api/audits/{aid}/export/xlsx", params={"anonymize": "false"})
    assert r.status_code == 200
    wb = _wb(r.content)
    detail = wb["Hallazgos_Detalle"]
    cells = _all_cells(detail)
    assert "R_FP" not in cells and "R_OPEN" in cells
    assert "Estado" in [c.value for c in detail[1]]
    acc = wb["Riesgos aceptados"]
    assert [c.value for c in acc[1]] == ["Equipo", "Regla", "Objeto", "Criticidad", "Hallazgo", "Nota"]
    rows = [[c.value for c in row] for row in acc.iter_rows(min_row=2)]
    # Alta antes que Media
    assert [r_[1] for r_ in rows] == ["R_ACC2", "R_ACC"]
    assert rows[0][5] == "se corrige en Q3" and rows[1][5] == "riesgo asumido por TI"
    assert all("R_FP" not in _all_cells(ws) for ws in wb)


def test_md_excludes_fp_has_accepted_section(client):
    repo, aid, ids = _setup()
    _triage(repo, ids)
    md = client.get(f"/api/audits/{aid}/export/md", params={"anonymize": "false"}).text
    assert "R_FP" not in md and "R_OPEN" in md
    assert "## Riesgos aceptados" in md
    assert "riesgo asumido por TI" in md and "se corrige en Q3" in md
    en = client.get(f"/api/audits/{aid}/export/md", params={"anonymize": "false", "lang": "en"}).text
    assert "## Accepted risks" in en and "riesgo asumido por TI" in en


def test_json_and_zip_include_all_with_estado(client):
    repo, aid, ids = _setup()
    _triage(repo, ids)
    total = len(repo.get_findings_by_audit(aid))
    d = build_export_data(repo, aid, anonymize=False)
    assert len(d.findings) == total == 4
    assert {f["regla_id"]: f["estado"] for f in d.findings} == {
        "R_OPEN": "abierto", "R_FP": "falso_positivo", "R_ACC": "aceptado", "R_ACC2": "aceptado"}
    assert {f["regla_id"]: f["nota"] for f in d.findings}["R_FP"] == "no aplica"
    assert all(g["regla_id"] != "R_FP" for g in d.confirmed + d.inferred)

    j = client.get(f"/api/audits/{aid}/export/json", params={"anonymize": "false"})
    assert j.status_code == 200
    z = client.get(f"/api/audits/{aid}/export/zip", params={"anonymize": "false"})
    zf = zipfile.ZipFile(io.BytesIO(z.content))
    name = next(n for n in zf.namelist() if n.endswith(".json"))
    data = json.loads(zf.read(name))
    assert "R_FP" in json.dumps(data) and "falso_positivo" in json.dumps(data)
    assert len(data["hallazgos"]) == total
    fp = next(f for f in data["hallazgos"] if f["regla_id"] == "R_FP")
    assert fp["estado"] == "falso_positivo"
    assert len(j.json()["hallazgos"]) == total


def test_accepted_sheet_empty_row_en(client):
    repo, aid, _ids = _setup()
    r = client.get(f"/api/audits/{aid}/export/xlsx", params={"anonymize": "false", "lang": "en"})
    wb = _wb(r.content)
    assert "Accepted risks" in wb.sheetnames
    ws = wb["Accepted risks"]
    assert [c.value for c in ws[1]] == ["Device", "Rule", "Object", "Criticality", "Finding", "Note"]
    assert "No accepted risks" in _all_cells(ws)
    assert "Status" in [c.value for c in wb["Findings_Detail"][1]]
    es = _wb(client.get(f"/api/audits/{aid}/export/xlsx", params={"anonymize": "false"}).content)
    assert "Sin riesgos aceptados" in _all_cells(es["Riesgos aceptados"])
