"""Vista de cobertura de comandos por equipo: unico dataset (filas de `coverage` por device_id)."""
from collections import defaultdict
from typing import Any

from netauditor.db.repository import Repository


def porcentaje(encontrados: int, total: int) -> float | None:
    """Porcentaje con 1 decimal; None si no hay nada que medir. Unica formula de completitud."""
    return round(encontrados / total * 100, 1) if total else None


def _reglas_sin_evaluar(rules: list[dict] | None, comandos: set[str]) -> list[str]:
    """Heuristica: reglas habilitadas cuyo comando declarado coincide con algun comando faltante."""
    if not rules:
        return []
    faltantes = [c.lower() for c in comandos]
    ids = set()
    for r in rules:
        if not r.get("enabled", True):
            continue
        cmd = str((r.get("condicion") or {}).get("comando") or "").strip().lower()
        if cmd and any(cmd in c or c in cmd for c in faltantes):
            ids.add(str(r.get("id", "")))
    return sorted(ids)


def build_coverage(repo: Repository, audit_id: int, rules: list[dict] | None = None) -> dict[str, Any]:
    by_device = defaultdict(list)
    for e in repo.get_coverage(audit_id):
        by_device[e.device_id].append(e)
    devices = sorted(repo.get_devices_by_audit(audit_id), key=lambda d: (d.hostname, d.id))
    equipos = []
    total = encontrados = 0
    por_plataforma: dict[str, tuple[set[str], set[str]]] = {}
    for d in devices:
        entries = by_device.get(d.id)
        if not entries:
            continue
        comandos = [
            {"comando": e.comando, "encontrado": bool(e.encontrado), "confianza": e.confianza}
            for e in sorted(entries, key=lambda e: (e.comando, e.id))
        ]
        ok = sum(1 for c in comandos if c["encontrado"])
        faltan = {e.comando for e in entries if not e.encontrado}
        if faltan:
            cmds, hosts = por_plataforma.setdefault(d.plataforma, (set(), set()))
            cmds |= faltan
            hosts.add(d.hostname)
        total += len(comandos)
        encontrados += ok
        equipos.append({"device_id": d.id, "hostname": d.hostname,
                        "porcentaje": porcentaje(ok, len(comandos)), "comandos": comandos})
    return {
        "global": {"porcentaje": porcentaje(encontrados, total), "encontrados": encontrados, "total": total},
        "equipos": equipos,
        "faltantes": [
            {"plataforma": p, "comandos": sorted(cmds), "equipos": sorted(hosts),
             "reglas_sin_evaluar": _reglas_sin_evaluar(rules, cmds)}
            for p, (cmds, hosts) in sorted(por_plataforma.items())
        ],
    }
