import os
import json
import logging
from typing import Dict, List, Optional
from datetime import datetime
from zipfile import ZipFile

import pandas as pd

from .. import __version__
from ..i18n import Lang, doc, doc_or, label, translate_stored
from ..i18n.rules import localize_for_export
from ..settings import get_data_dir
from .xlsx_safe import literalize, safe_to_excel

logger = logging.getLogger(__name__)


def _findings(rows: List[Dict], lang: Lang) -> List[Dict]:
    return [localize_for_export(r, lang) for r in rows] if lang != "es" else rows


def _texts(rows: List[str], lang: Lang) -> List[str]:
    return [translate_stored(r, lang) for r in rows]


def _headers(df: pd.DataFrame, lang: Lang) -> pd.DataFrame:
    """Encabezados de columnas crudas (claves de la BD) en `lang`; `es` no cambia nada."""
    if lang == "es":
        return df
    return df.rename(columns={c: doc_or(f"col_{c}", lang, str(c)) for c in df.columns})


class Exporter:
    def __init__(self, output_dir: str | None = None):
        # Por defecto bajo la carpeta de datos de la app, nunca relativo al cwd.
        if output_dir is None:
            output_dir = str(get_data_dir() / "exports")
        self._base_dir = output_dir
        self._session_dir = ""
        os.makedirs(output_dir, exist_ok=True)

    def _ensure_session_dir(self) -> str:
        if not self._session_dir:
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            self._session_dir = os.path.join(self._base_dir, f"export_{ts}")
            os.makedirs(self._session_dir, exist_ok=True)
            logger.info("Export session dir: %s", self._session_dir)
        return self._session_dir

    def _path(self, prefix: str, ext: str) -> str:
        d = self._ensure_session_dir()
        ts = datetime.now().strftime("%H%M%S")
        return os.path.join(d, f"{prefix}_{ts}.{ext}")

    def _with_dir(self, output_dir: Optional[str]):
        if output_dir:
            self._old_base = self._base_dir
            self._old_session = self._session_dir
            self._base_dir = output_dir
            self._session_dir = ""

    def _restore_dir(self, output_dir: Optional[str]):
        if output_dir:
            self._base_dir = self._old_base
            self._session_dir = self._old_session

    def export_json(self, audit_info: Dict, devices: List[Dict],
                     findings: List[Dict], confirmed: List[Dict],
                     inferred: List[Dict], coverage: Dict,
                     limitations: List[str], invalid_files: List[str],
                     output_dir: Optional[str] = None, lang: Lang = "es") -> str:
        findings, confirmed, inferred = (_findings(x, lang) for x in (findings, confirmed, inferred))
        limitations, invalid_files = _texts(limitations, lang), _texts(invalid_files, lang)
        data = {
            "metadata": {
                "app": "NetAuditor",
                "version": __version__,
                "generated_at": datetime.now().isoformat(),
            },
            "auditoria": audit_info,
            "resumen": {
                "total_equipos": len(devices),
                "hallazgos_confirmados": len(confirmed),
                "hallazgos_inferidos": len(inferred),
                "limitaciones": len(limitations),
                "archivos_descartados": len(invalid_files),
                "completitud_global": coverage.get("global_score", 0),
            },
            "limitaciones": limitations,
            "archivos_descartados": invalid_files,
            "equipos": [
                {
                    "hostname": d.get("hostname"),
                    "hostname_original": d.get("hostname_original", ""),
                    "plataforma": d.get("plataforma"),
                    "tipo": d.get("tipo_equipo"),
                    "confianza_hostname": d.get("confianza_hostname"),
                    "fuente_hostname": d.get("fuente_hostname"),
                }
                for d in devices
            ],
            "hallazgos": findings,  # todos, con su estado de triage
            "hallazgos_confirmados": confirmed,
            "hallazgos_inferidos": inferred,
            "cobertura": coverage,
        }

        self._with_dir(output_dir)
        try:
            path = self._path(doc("fn_json", lang), "json")
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            logger.info("JSON exported: %s", path)
            return path
        finally:
            self._restore_dir(output_dir)

    def export_excel(self, audit_name: str, devices: List[Dict],
                      findings: List[Dict], confirmed: List[Dict],
                      inferred: List[Dict], coverage: Dict,
                      limitations: List[str],
                      interfaces_data: Dict[str, List[Dict]] = None,
                      output_dir: Optional[str] = None, lang: Lang = "es",
                      accepted: Optional[List[Dict]] = None) -> str:
        findings = [f for f in findings if f.get("estado") != "falso_positivo"]
        findings, confirmed, inferred = (_findings(x, lang) for x in (findings, confirmed, inferred))
        limitations = _texts(limitations, lang)
        self._with_dir(output_dir)
        try:
            path = self._path(doc("fn_excel", lang), "xlsx")

            with pd.ExcelWriter(path, engine='openpyxl') as writer:
                metric, value = doc("m_metric", lang), doc("m_value", lang)
                resumen_df = pd.DataFrame([
                    {metric: doc("m_devices", lang), value: len(devices)},
                    {metric: doc("m_confirmed", lang), value: len(confirmed)},
                    {metric: doc("m_inferred", lang), value: len(inferred)},
                    {metric: doc("m_limitations", lang), value: len(limitations)},
                    {metric: doc("m_completeness", lang), value: f"{coverage.get('global_score', 0)}%"},
                ])
                safe_to_excel(resumen_df, writer, doc("sh_summary", lang))

                inv_df = pd.DataFrame(devices)
                if not inv_df.empty:
                    if lang != "es" and "confianza_hostname" in inv_df.columns:
                        inv_df["confianza_hostname"] = inv_df["confianza_hostname"].map(
                            lambda v: label("confianza", v, lang) if isinstance(v, str) else v)
                    safe_to_excel(_headers(inv_df, lang), writer, doc("sh_inventory", lang))

                if confirmed:
                    confirmed_df = pd.DataFrame(confirmed)
                    safe_to_excel(_headers(confirmed_df, lang), writer, doc("sh_confirmed", lang))

                if inferred:
                    inferred_df = pd.DataFrame(inferred)
                    safe_to_excel(_headers(inferred_df, lang), writer, doc("sh_inferred", lang))

                if limitations:
                    lim_df = pd.DataFrame({doc("h_limitation", lang): limitations})
                    safe_to_excel(lim_df, writer, doc("sh_limitations", lang))

                if findings:
                    detail_df = pd.DataFrame(findings)
                    if lang != "es" and "estado" in detail_df.columns:
                        detail_df["estado"] = detail_df["estado"].map(lambda v: doc_or(f"est_{v}", lang, v))
                    detail_df = _headers(detail_df, lang).rename(columns={
                        "estado": doc("col_estado", lang), "nota": doc("col_nota", lang)})
                    safe_to_excel(detail_df, writer, doc("sh_detail", lang))

                # Siempre se crea: sin aceptados lleva una fila con el texto "sin riesgos aceptados".
                acc_keys = ("hostname", "regla_id", "objeto", "criticidad", "hallazgo", "nota")
                acc_cols = [doc(k, lang) for k in ("acc_device", "acc_rule", "acc_object",
                                                    "acc_criticality", "acc_finding", "acc_note")]
                acc_rows = [[a.get(k, "") for k in acc_keys] for a in _findings(accepted or [], lang)]
                if not acc_rows:
                    acc_rows = [[doc("acc_none", lang)] + [""] * (len(acc_cols) - 1)]
                safe_to_excel(pd.DataFrame(acc_rows, columns=acc_cols), writer, doc("sh_accepted", lang))

                if coverage:
                    cov_data = []
                    for host, ds in coverage.get("device_scores", {}).items():
                        cov_data.append({
                            doc("cov_device", lang): host,
                            doc("cov_score", lang): ds.get("percentage", 0),
                            doc("cov_found", lang): ds.get("score", 0),
                            doc("cov_possible", lang): ds.get("possible", 0),
                        })
                    if cov_data:
                        cov_df = pd.DataFrame(cov_data)
                        safe_to_excel(cov_df, writer, doc("sh_coverage", lang))

                literalize(writer.book)

            logger.info("Excel exported: %s", path)
            return path
        finally:
            self._restore_dir(output_dir)

    def export_markdown(self, audit_info: Dict, devices: List[Dict],
                         confirmed: List[Dict], inferred: List[Dict],
                         coverage: Dict, limitations: List[str],
                         output_dir: Optional[str] = None, lang: Lang = "es",
                         accepted: Optional[List[Dict]] = None) -> str:
        confirmed = _findings(confirmed, lang)
        limitations = _texts(limitations, lang)
        md = []
        md.append(doc("md_title", lang, name=audit_info.get('nombre', 'N/A')))
        md.append("")
        md.append(doc("md_client", lang, v=audit_info.get('cliente', 'N/A')))
        md.append(doc("md_date", lang, v=audit_info.get('fecha', 'N/A')))
        md.append("")
        md.append(doc("md_summary", lang))
        md.append(doc("md_devices", lang, n=len(devices)))
        md.append(doc("md_confirmed", lang, n=len(confirmed)))
        md.append(doc("md_inferred", lang, n=len(inferred)))
        md.append(doc("md_limitations", lang, n=len(limitations)))
        md.append(doc("md_completeness", lang, n=coverage.get('global_score', 0)))
        md.append("")
        if limitations:
            md.append(doc("md_h_limitations", lang))
            for lim in limitations:
                md.append(f"- {lim}")
            md.append("")

        md.append(doc("md_h_confirmed", lang))
        for fg in confirmed:
            md.append(f"### {fg.get('regla_id', 'N/A')} - {fg.get('hallazgo', 'N/A')}")
            md.append(doc("md_criticality", lang, v=fg.get('criticidad', label('criticidad', 'Media', lang))))
            md.append(doc("md_devices", lang, n=fg.get('cantidad', 0)))
            md.append(doc("md_recommendation", lang, v=fg.get('recomendacion', 'N/A')))
            md.append("")

        md.append(doc("md_h_accepted", lang))
        accepted_rows = _findings(accepted or [], lang)
        for a in accepted_rows:
            md.append(doc("md_accepted_item", lang, host=a.get("hostname", ""), rule=a.get("regla_id", ""),
                          obj=f" ({a['objeto']})" if a.get("objeto") else "",
                          finding=a.get("hallazgo", "")))
            if a.get("nota"):
                md.append(doc("md_accepted_note", lang, v=a["nota"]))
        if not accepted_rows:
            md.append(f"- {doc('acc_none', lang)}")
        md.append("")

        md.append("---")
        md.append(doc("md_footer", lang))

        self._with_dir(output_dir)
        try:
            path = self._path(doc("fn_md", lang), "md")
            with open(path, 'w', encoding='utf-8') as f:
                f.write('\n'.join(md))
            logger.info("Markdown exported: %s", path)
            return path
        finally:
            self._restore_dir(output_dir)

    def export_full_package(self, audit_info: Dict, devices: List[Dict],
                             findings: List[Dict], confirmed: List[Dict],
                             inferred: List[Dict], coverage: Dict,
                             limitations: List[str], invalid_files: List[str],
                             interfaces_data: Dict[str, List[Dict]] = None,
                             output_dir: Optional[str] = None, lang: Lang = "es",
                             accepted: Optional[List[Dict]] = None) -> Dict:
        self._with_dir(output_dir)
        try:
            session = self._ensure_session_dir()
            json_path = self.export_json(audit_info, devices, findings,
                                          confirmed, inferred, coverage,
                                          limitations, invalid_files, lang=lang)
            excel_path = self.export_excel(
                audit_info.get("nombre", "auditoria"), devices, findings,
                confirmed, inferred, coverage, limitations, interfaces_data, lang=lang,
                accepted=accepted,
            )
            md_path = self.export_markdown(audit_info, devices, confirmed,
                                            inferred, coverage, limitations, lang=lang,
                                            accepted=accepted)

            zip_path = os.path.join(session, f"{doc('fn_zip', lang)}.zip")
            with ZipFile(zip_path, 'w') as zf:
                for fp in [json_path, excel_path, md_path]:
                    if os.path.exists(fp):
                        zf.write(fp, os.path.basename(fp))

            logger.info("Full package created: %s", zip_path)
            return {"json": json_path, "excel": excel_path, "markdown": md_path, "zip": zip_path}
        finally:
            self._restore_dir(output_dir)
