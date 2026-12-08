import glob
import os

import yaml

from netauditor.i18n import rules as r

RULES_DIR = os.path.join(os.path.dirname(r.__file__), "..", "rules")


def _base():
    out = {}
    for f in sorted(glob.glob(os.path.join(RULES_DIR, "*.yaml"))):
        with open(f, encoding="utf-8") as fh:
            for rule in yaml.safe_load(fh):
                out[rule["id"]] = rule
    return out


def _en():
    with open(os.path.join(RULES_DIR, "i18n", "en.yaml"), encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _finding(rule_id="SEC-001", **over):
    b = _base()["SEC-001" if rule_id == "USR-001" else rule_id]
    f = {
        "regla_id": rule_id,
        "hallazgo": b["descripcion"],
        "impacto": b["impacto"],
        "recomendacion": b["recomendacion"],
        "subcategoria": b["subcategoria"],
        "motivo_validacion": b.get("motivo_validacion", ""),
        "criticidad": "Alta",
        "categoria": "Seguridad",
        "confianza": "Alta",
        "evidencia": "x",
    }
    f.update(over)
    return f


def test_catalog_complete():
    base, en = _base(), _en()
    assert len(base) == 60
    assert set(en) == set(base)
    for rid, rule in base.items():
        for k in ("descripcion", "impacto", "recomendacion", "subcategoria"):
            assert en[rid][k], (rid, k)
        if rule.get("motivo_validacion"):
            assert en[rid].get("motivo_validacion"), rid


def test_localize_base_finding():
    out = r.localize_finding(_finding(), "en")
    assert out["hallazgo"] == _en()["SEC-001"]["descripcion"]
    assert out["impacto"] == _en()["SEC-001"]["impacto"]
    assert out["criticidad"] == "Alta"


def test_edited_rule_text_kept():
    out = r.localize_finding(_finding(hallazgo="Texto propio"), "en")
    assert out["hallazgo"] == "Texto propio"
    assert out["impacto"] == _en()["SEC-001"]["impacto"]


def test_user_rule_unchanged():
    f = _finding(regla_id="USR-001")
    assert r.localize_finding(f, "en") == f


def test_es_identity_and_copy():
    f = _finding()
    out = r.localize_finding(f, "es")
    assert out == f and out is not f


def test_evidence_translated():
    f = _finding(evidencia="Comando 'show x' no encontrado o sin coincidencia")
    assert r.localize_finding(f, "en")["evidencia"] == "Command 'show x' not found or no match"


def test_localize_rule():
    b = dict(_base()["SEC-001"])
    assert r.localize_rule(b, "en")["descripcion"] == _en()["SEC-001"]["descripcion"]
    b["descripcion"] = "Mio"
    assert r.localize_rule(b, "en")["descripcion"] == "Mio"
    assert r.localize_rule(_base()["SEC-001"], "es") == _base()["SEC-001"]
