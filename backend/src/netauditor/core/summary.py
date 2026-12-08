"""Calculos de resumen de una auditoria (conteos, rankings, completitud)."""
from collections import Counter
from typing import Any

from netauditor.core.coverage_view import build_coverage
from netauditor.core.triage import EstadoFiltro, estado_of, matches_estado
from netauditor.db.models import Finding
from netauditor.db.repository import Repository

CRITICIDADES = ("Alta", "Media", "Baja")
TOP_EQUIPOS = 5
TOP_REGLAS = 5


def criticidad_rank(criticidad: str) -> int:
    return CRITICIDADES.index(criticidad) if criticidad in CRITICIDADES else len(CRITICIDADES)


def sort_findings(findings: list[Finding]) -> list[Finding]:
    """Criticidad Alta -> Baja, luego hostname y regla_id."""
    return sorted(findings, key=lambda f: (criticidad_rank(f.criticidad), f.hostname, f.regla_id))


def filter_findings(
    repo: Repository, audit_id: int,
    criticidad: str | None = None, categoria: str | None = None, device_id: int | None = None,
    estado: EstadoFiltro = "vigentes",
) -> list[Finding]:
    triage = repo.get_triage(audit_id)
    found = [f for f in repo.get_findings_by_audit(audit_id) if matches_estado(estado_of(triage, f.id), estado)]
    if criticidad is not None:
        found = [f for f in found if f.criticidad == criticidad]
    if categoria is not None:
        found = [f for f in found if f.categoria == categoria]
    if device_id is not None:
        found = [f for f in found if f.device_id == device_id]
    return sort_findings(found)


def completitud(repo: Repository, audit_id: int) -> float | None:
    return build_coverage(repo, audit_id)["global"]["porcentaje"]  # type: ignore[no-any-return]


def _top_reglas(findings: list[Finding]) -> list[dict[str, Any]]:
    """Reglas mas relevantes: criticidad, luego equipos afectados (desc) y regla_id."""
    grupos: dict[str, dict[str, Any]] = {}
    for f in findings:
        if not f.regla_id:
            continue
        g = grupos.setdefault(f.regla_id, {
            "regla_id": f.regla_id, "hallazgo": f.hallazgo, "criticidad": f.criticidad,
            "hosts": set(), "cantidad": 0,
        })
        g["hosts"].add(f.hostname)
        g["cantidad"] += 1
    items = [
        {"regla_id": g["regla_id"], "hallazgo": g["hallazgo"], "criticidad": g["criticidad"],
         "equipos": len(g["hosts"]), "cantidad": g["cantidad"]}
        for g in grupos.values()
    ]
    items.sort(key=lambda i: (criticidad_rank(i["criticidad"]), -i["equipos"], i["regla_id"]))
    return items[:TOP_REGLAS]


def build_summary(repo: Repository, audit_id: int, estado: EstadoFiltro = "vigentes") -> dict[str, Any]:
    """Resumen sin el objeto `audit` (lo anade la capa API con AuditOut).

    Los conteos usan el filtro `estado`; `descartados` es siempre el total de falsos positivos.
    """
    triage = repo.get_triage(audit_id)
    todos = repo.get_findings_by_audit(audit_id)
    findings = [f for f in todos if matches_estado(estado_of(triage, f.id), estado)]
    descartados = sum(1 for f in todos if estado_of(triage, f.id) == "falso_positivo")
    por_criticidad = dict.fromkeys(CRITICIDADES, 0)
    for f in findings:
        por_criticidad[f.criticidad] = por_criticidad.get(f.criticidad, 0) + 1
    por_categoria = Counter(f.categoria for f in findings if f.categoria)
    por_equipo = Counter(f.hostname for f in findings if f.hostname)
    top = sorted(por_equipo.items(), key=lambda kv: (-kv[1], kv[0]))[:TOP_EQUIPOS]
    device_ids: dict[str, int] = {}
    split: dict[str, dict[str, int]] = {}
    for f in findings:
        if not f.hostname:
            continue
        device_ids.setdefault(f.hostname, f.device_id)
        sev = split.setdefault(f.hostname, dict.fromkeys(CRITICIDADES, 0))
        sev[f.criticidad] = sev.get(f.criticidad, 0) + 1
    top_equipos = [
        {"hostname": h, "device_id": device_ids[h], "cantidad": n,
         "por_criticidad": {c: split[h].get(c, 0) for c in CRITICIDADES}}
        for h, n in top
    ]
    top_reglas = _top_reglas(findings)
    return {
        "total_equipos": len(repo.get_devices_by_audit(audit_id)),
        "total_hallazgos": len(findings),
        "descartados": descartados,
        "por_criticidad": por_criticidad,
        "por_categoria": [{"categoria": k, "cantidad": v} for k, v in sorted(por_categoria.items())],
        "top_equipos": top_equipos,
        "top_reglas": top_reglas,
        "completitud": completitud(repo, audit_id),
        "limitaciones": repo.get_audit_notes(audit_id)["limitaciones"],
    }
