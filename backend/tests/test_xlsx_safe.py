import io

from openpyxl import load_workbook

from netauditor.core.comparison_xlsx import build_comparison_xlsx
from netauditor.core.exporter import Exporter

BAD = "=1+1"


def _assert_all_text(wb):
    seen = 0
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                assert cell.data_type != "f", (ws.title, cell.coordinate, cell.value)
                if isinstance(cell.value, str):
                    assert "\x01" not in cell.value
                    seen += 1
    assert seen


def test_audit_xlsx_formulas_literal(tmp_path):
    dev = {"hostname": BAD, "evidencia_hostname": "a\x01b"}
    f = {"hostname": BAD, "regla_id": "R1", "hallazgo": "@SUM(1)", "evidencia": "x\x01=2",
         "cantidad": 1}
    path = Exporter(output_dir=str(tmp_path)).export_excel(
        "aud", [dev], [f], [f], [f], {"global_score": 0, "device_scores": {BAD: {}}},
        [BAD, "l\x01"])
    wb = load_workbook(path)
    _assert_all_text(wb)
    assert wb["Inventario"]["A2"].value == BAD
    assert wb["Inventario"]["B2"].value == "ab"


def test_comparison_xlsx_formulas_literal():
    f = {"hostname": BAD, "hallazgo": BAD, "criticidad": "Alta", "categoria": "Seguridad",
         "recomendacion": "r", "comando_origen": "c", "evidencia": "e\x01"}
    s = {k: 0 for k in ("total_a", "total_b", "devices_a", "devices_b", "findings_new_count",
                        "findings_resolved_count", "findings_persistent_count",
                        "devices_new_count", "devices_removed_count")}
    s["severity_breakdown"] = []
    s["category_breakdown"] = []
    comp = {"summary": s, "findings_new": [f], "findings_resolved": [f],
            "findings_persistent": [f], "devices_new": [BAD], "devices_removed": ["x\x01"]}
    wb = load_workbook(io.BytesIO(build_comparison_xlsx(comp)))
    _assert_all_text(wb)
    assert wb["Nuevos"]["A2"].value == BAD
    assert wb["Equipos"]["A2"].value == BAD
