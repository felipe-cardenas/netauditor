import logging
from collections import Counter
from typing import Dict, List
from ..db.repository import Repository
from ..db.models import Finding
from .triage import ABIERTO, ESTADOS, estado_of, instance_key

logger = logging.getLogger(__name__)

_SEVERITY_ORDER = {"Alta": 0, "Media": 1, "Baja": 2}


def _sev_key(s: str) -> tuple:
    return (_SEVERITY_ORDER.get(s, 3), s)


def _ordered(counter: Counter, key) -> Dict:
    return {k: counter[k] for k in sorted(counter, key=key)}


class ComparisonEngine:
    def __init__(self):
        self.repo = Repository()

    def compare(self, audit_id_a: int, audit_id_b: int) -> Dict:
        findings_a = self.repo.get_findings_by_audit(audit_id_a)
        findings_b = self.repo.get_findings_by_audit(audit_id_b)
        devices_a = self.repo.get_devices_by_audit(audit_id_a)
        devices_b = self.repo.get_devices_by_audit(audit_id_b)

        hostnames_a = {d.hostname for d in devices_a}
        hostnames_b = {d.hostname for d in devices_b}

        devices_new = hostnames_b - hostnames_a
        devices_removed = hostnames_a - hostnames_b
        devices_common = hostnames_a & hostnames_b

        # Nuevos y persistentes excluyen los falsos positivos de B; resueltos, los de A
        # (un falso positivo de A que desaparece no es "resuelto"): total_a -> total_b cuadra en Vigentes.
        triage_b = self.repo.get_triage(audit_id_b)
        estados_b = [estado_of(triage_b, f.id) for f in findings_b]
        vigentes_b = [f for f, e in zip(findings_b, estados_b) if e != "falso_positivo"]
        triage_a = self.repo.get_triage(audit_id_a)
        vigentes_a = [f for f in findings_a if estado_of(triage_a, f.id) != "falso_positivo"]

        findings_a_set = self._findings_key_set(findings_a)
        findings_b_set = self._findings_key_set(findings_b)
        vigentes_a_set = self._findings_key_set(vigentes_a)
        vigentes_b_set = self._findings_key_set(vigentes_b)

        findings_new = vigentes_b_set - findings_a_set
        findings_resolved = vigentes_a_set - findings_b_set
        findings_persistent = vigentes_b_set & findings_a_set

        new_finding_details = self._details(vigentes_b, findings_new)
        resolved_finding_details = self._details(vigentes_a, findings_resolved)
        persistent_finding_details = self._details(vigentes_b, findings_persistent)

        summary = self._build_summary(new_finding_details, resolved_finding_details,
                                       persistent_finding_details, devices_new, devices_removed)
        conteo = Counter(estados_b)
        summary["estado_b"] = {e: conteo.get(e, 0) for e in (ABIERTO, *ESTADOS)}
        summary["falsos_positivos_excluidos"] = conteo.get("falso_positivo", 0)

        return {
            "audit_a": audit_id_a,
            "audit_b": audit_id_b,
            "summary": summary,
            "devices_new": sorted(devices_new),
            "devices_removed": sorted(devices_removed),
            "devices_common": sorted(devices_common),
            "findings_new": new_finding_details,
            "findings_resolved": resolved_finding_details,
            "findings_persistent": persistent_finding_details,
        }

    def _details(self, findings: List[Finding], keys: set) -> List[Dict]:
        selected = [f for f in findings if self._finding_key(f) in keys]
        selected.sort(key=lambda f: (f.hostname, f.regla_id, f.objeto, f.hallazgo, f.id or 0))
        return [vars(f) for f in selected]

    def _findings_key_set(self, findings: List[Finding]) -> set:
        return {self._finding_key(f) for f in findings}

    def _finding_key(self, f: Finding) -> str:
        return instance_key(f)

    def _build_summary(self, new_f: list, resolved_f: list,
                       persistent_f: list, new_dev: set, rem_dev: set) -> Dict:
        return {
            "findings_new_count": len(new_f),
            "findings_resolved_count": len(resolved_f),
            "findings_persistent_count": len(persistent_f),
            "devices_new_count": len(new_dev),
            "devices_removed_count": len(rem_dev),
        }

    def enrich(self, comparison: Dict) -> Dict:
        """Agrega a summary los desgloses por criticidad/categoria y totales (inventario 8)."""
        id_a, id_b = comparison["audit_a"], comparison["audit_b"]
        # Totales y desgloses en "Vigentes" (sin falsos positivos de cada auditoria), spec §10.5
        findings_a = self._vigentes(id_a)
        findings_b = self._vigentes(id_b)
        sev_a = Counter(f.criticidad for f in findings_a)
        sev_b = Counter(f.criticidad for f in findings_b)
        cat_a = Counter(f.categoria for f in findings_a)
        cat_b = Counter(f.categoria for f in findings_b)
        severity_breakdown = [
            {"criticidad": s, "audit_a_count": sev_a.get(s, 0), "audit_b_count": sev_b.get(s, 0)}
            for s in sorted(set(sev_a) | set(sev_b), key=_sev_key)
        ]
        category_breakdown = [
            {"categoria": c, "audit_a_count": cat_a.get(c, 0), "audit_b_count": cat_b.get(c, 0)}
            for c in sorted(set(cat_a) | set(cat_b))
        ]
        summary = dict(comparison["summary"])
        summary.update({
            "audit_a_severity": _ordered(sev_a, _sev_key),
            "audit_b_severity": _ordered(sev_b, _sev_key),
            "audit_a_category": dict(sorted(cat_a.items())),
            "audit_b_category": dict(sorted(cat_b.items())),
            "devices_a": len(self.repo.get_devices_by_audit(id_a)),
            "devices_b": len(self.repo.get_devices_by_audit(id_b)),
            "severity_breakdown": severity_breakdown,
            "category_breakdown": category_breakdown,
            "total_a": len(findings_a),
            "total_b": len(findings_b),
        })
        return {**comparison, "summary": summary}

    def _vigentes(self, audit_id: int) -> List[Finding]:
        triage = self.repo.get_triage(audit_id)
        return [f for f in self.repo.get_findings_by_audit(audit_id)
                if estado_of(triage, f.id) != "falso_positivo"]

    def export_comparison(self, comparison: Dict) -> Dict:
        return comparison
