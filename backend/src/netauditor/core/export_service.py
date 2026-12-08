"""Ensambla los datos de exportacion de una auditoria (con anonimizacion opcional)."""
import dataclasses
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from netauditor.core.coverage_view import porcentaje
from netauditor.core.redactor import Redactor
from netauditor.core.summary import criticidad_rank
from netauditor.core.triage import estado_of
from netauditor.db.repository import Repository

ADEQUATE_PCT = 70.0


@dataclass
class ExportData:
    audit_info: dict[str, Any]
    devices: list[dict[str, Any]]
    findings: list[dict[str, Any]]
    confirmed: list[dict[str, Any]]
    inferred: list[dict[str, Any]]
    coverage: dict[str, Any]
    limitations: list[str]
    invalid_files: list[str]
    accepted: list[dict[str, Any]] = dataclasses.field(default_factory=list)


def _coverage_from_rows(repo: Repository, audit_id: int) -> dict[str, Any]:
    """Cobertura desde las filas reales de la auditoria.

    global_score sale de los mismos totales que build_coverage (encontrados/total global).
    """
    by_device = defaultdict(list)
    for e in repo.get_coverage(audit_id):
        by_device[e.device_id].append(e)
    devices = sorted(repo.get_devices_by_audit(audit_id), key=lambda d: (d.hostname, d.id))
    matrix: dict[str, dict[str, bool]] = {}
    scores: dict[str, dict[str, Any]] = {}
    all_cmds: set[str] = set()
    total = found_total = 0
    for d in devices:
        entries = by_device.get(d.id)
        if not entries:
            continue
        cmds = {e.comando: bool(e.encontrado) for e in entries}
        ok = sorted(c for c, f in cmds.items() if f)
        missing = sorted(c for c, f in cmds.items() if not f)
        matrix[d.hostname] = dict(sorted(cmds.items()))
        scores[d.hostname] = {
            "score": len(ok), "possible": len(cmds),
            "percentage": porcentaje(len(ok), len(cmds)) or 0.0,
            "found_commands": ok, "missing": missing, "expected": sorted(cmds),
        }
        all_cmds.update(cmds)
        total += len(cmds)
        found_total += len(ok)
    adequate = sum(1 for s in scores.values() if s["percentage"] >= ADEQUATE_PCT)
    return {
        "matrix": matrix,
        "device_scores": scores,
        "global_score": porcentaje(found_total, total) or 0.0,
        "total_devices": len(scores),
        "devices_adequate": adequate,
        "devices_insufficient": len(scores) - adequate,
        "expected_commands": sorted(all_cmds),
    }


def build_export_data(repo: Repository, audit_id: int, anonymize: bool) -> ExportData:
    audit = repo.get_audit(audit_id)
    assert audit is not None
    audit_info = dataclasses.asdict(audit)
    devices = [dataclasses.asdict(d) for d in
               sorted(repo.get_devices_by_audit(audit_id), key=lambda d: (d.hostname, d.id))]
    triage = repo.get_triage(audit_id)
    raw = repo.get_findings_by_audit(audit_id)
    findings = [{**dataclasses.asdict(f), "estado": estado_of(triage, f.id),
                 "nota": triage[f.id].nota if f.id in triage else ""} for f in raw]
    grouped = repo.get_findings_grouped(
        audit_id, {f["id"] for f in findings if f["estado"] == "falso_positivo"})
    accepted = sorted(
        ({"hostname": f["hostname"], "regla_id": f["regla_id"], "objeto": f["objeto"],
          "criticidad": f["criticidad"], "hallazgo": f["hallazgo"], "nota": f["nota"]}
         for f in findings if f["estado"] == "aceptado"),
        key=lambda a: (criticidad_rank(a["criticidad"]), a["hostname"]))
    confirmed = [g for g in grouped if not g.get("requiere_validacion_manual")]
    inferred = [g for g in grouped if g.get("requiere_validacion_manual")]
    notes = repo.get_audit_notes(audit_id)
    limitations = list(notes["limitaciones"])
    invalid_files = list(notes["archivos_descartados"])
    if anonymize:
        red = Redactor()
        devices = [{**d, "evidencia_hostname": red.redact_text(d.get("evidencia_hostname") or "")}
                   for d in devices]
        findings = red.redact_findings(findings)
        confirmed = red.redact_findings(confirmed)
        inferred = red.redact_findings(inferred)
        accepted = red.redact_findings(accepted)  # la nota es texto del auditor: no se redacta
        limitations = [red.redact_text(t) for t in limitations]
        invalid_files = [red.redact_text(t) for t in invalid_files]
    return ExportData(audit_info, devices, findings, confirmed, inferred,
                      _coverage_from_rows(repo, audit_id), limitations, invalid_files, accepted)
