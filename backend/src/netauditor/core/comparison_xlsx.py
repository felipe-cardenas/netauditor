"""Exportacion de una comparacion a Excel (hojas y columnas segun el inventario 8)."""
import io
from typing import Dict, List

import pandas as pd  # type: ignore[import-untyped]

from netauditor.core.xlsx_safe import literalize, safe_to_excel
from netauditor.i18n import Lang, doc, label
from netauditor.i18n.rules import localize_for_export

_DETAIL_COLUMNS = [
    ("hostname", "cx_hostname"), ("hallazgo", "cx_finding"), ("criticidad", "cx_col_severity"),
    ("categoria", "cx_col_category"), ("recomendacion", "cx_recommendation"),
    ("comando_origen", "cx_command"), ("evidencia", "cx_evidence"),
]


def _findings_frame(findings: List[Dict], lang: Lang) -> pd.DataFrame:
    localized = [localize_for_export(f, lang) for f in findings]
    return pd.DataFrame(
        [[f.get(key) or "" for key, _ in _DETAIL_COLUMNS] for f in localized],
        columns=[doc(col, lang) for _, col in _DETAIL_COLUMNS],
    )


def build_comparison_xlsx(comparison: Dict, lang: Lang = "es") -> bytes:
    """Comparison ya enriquecida (ComparisonEngine.enrich) -> bytes del .xlsx."""
    s = comparison["summary"]
    resumen = pd.DataFrame(
        [
            (doc("cx_total_a", lang), s["total_a"]),
            (doc("cx_total_b", lang), s["total_b"]),
            (doc("cx_devices_a", lang), s["devices_a"]),
            (doc("cx_devices_b", lang), s["devices_b"]),
            (doc("cx_new_b", lang), s["findings_new_count"]),
            (doc("cx_resolved_n", lang), s["findings_resolved_count"]),
            (doc("cx_persistent_n", lang), s["findings_persistent_count"]),
            (doc("cx_devices_new", lang), s["devices_new_count"]),
            (doc("cx_devices_removed", lang), s["devices_removed_count"]),
        ],
        columns=[doc("m_metric", lang), doc("m_value", lang)],
    )
    diff_columns = [doc("cx_audit_a", lang), doc("cx_audit_b", lang), doc("cx_diff", lang)]
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        safe_to_excel(resumen, writer, doc("cx_summary", lang))
        if s["severity_breakdown"]:
            safe_to_excel(pd.DataFrame(
                [(label("criticidad", r["criticidad"], lang), r["audit_a_count"], r["audit_b_count"],
                  r["audit_b_count"] - r["audit_a_count"])
                 for r in s["severity_breakdown"]],
                columns=[doc("cx_col_severity", lang), *diff_columns],
            ), writer, doc("cx_severity", lang))
        if s["category_breakdown"]:
            safe_to_excel(pd.DataFrame(
                [(label("categoria", r["categoria"], lang), r["audit_a_count"], r["audit_b_count"],
                  r["audit_b_count"] - r["audit_a_count"])
                 for r in s["category_breakdown"]],
                columns=[doc("cx_col_category", lang), *diff_columns],
            ), writer, doc("cx_categories", lang))
        for key, sheet in (("findings_new", "cx_new"), ("findings_resolved", "cx_resolved"),
                           ("findings_persistent", "cx_persistent")):
            if comparison[key]:
                safe_to_excel(_findings_frame(comparison[key], lang), writer, doc(sheet, lang))
        equipos = (
            [(h, doc("cx_status_new", lang)) for h in comparison["devices_new"]]
            + [(h, doc("cx_status_removed", lang)) for h in comparison["devices_removed"]]
        )
        if equipos:
            safe_to_excel(pd.DataFrame(equipos, columns=[doc("cx_device", lang), doc("cx_status", lang)]),
                          writer, doc("cx_devices", lang))
        literalize(writer.book)
    return buf.getvalue()
