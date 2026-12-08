"""Localizacion de hallazgos y reglas base (es -> en) con el catalogo ingles."""
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml  # type: ignore[import-untyped]

from netauditor.i18n.labels import Domain, label
from netauditor.i18n.lang import Lang
from netauditor.i18n.messages import translate_stored

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"

# campo del hallazgo -> campo de la regla
RULE_FIELDS = {
    "hallazgo": "descripcion",
    "impacto": "impacto",
    "recomendacion": "recomendacion",
    "subcategoria": "subcategoria",
    "motivo_validacion": "motivo_validacion",
}


@lru_cache(maxsize=1)
def _catalogs() -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    base: dict[str, dict[str, Any]] = {}
    for path in sorted(RULES_DIR.glob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        if isinstance(data, list):
            for rule in data:
                if isinstance(rule, dict) and rule.get("id"):
                    base[str(rule["id"])] = rule
    en = yaml.safe_load((RULES_DIR / "i18n" / "en.yaml").read_text(encoding="utf-8")) or {}
    return base, en


def _localize_fields(item: dict[str, Any], rule_id: Any, fields: dict[str, str], lang: Lang) -> None:
    if lang != "en":
        return
    base, en = _catalogs()
    base_rule = base.get(str(rule_id))
    en_rule = en.get(str(rule_id))
    if base_rule is None or en_rule is None:
        return
    for item_key, rule_key in fields.items():
        if item_key not in item:
            continue
        translated = en_rule.get(rule_key)
        if translated and item[item_key] == base_rule.get(rule_key):
            item[item_key] = translated


def localize_finding(finding: dict, lang: Lang) -> dict:
    """Copia del hallazgo con textos de reglas base y evidencia traducidos."""
    out = dict(finding)
    _localize_fields(out, out.get("regla_id"), RULE_FIELDS, lang)
    if isinstance(out.get("evidencia"), str):
        out["evidencia"] = translate_stored(out["evidencia"], lang)
    return out


def localize_rule(rule: dict, lang: Lang) -> dict:
    """Copia de la regla con los textos traducidos si no fueron editados."""
    out = dict(rule)
    _localize_fields(out, out.get("id"), {v: v for v in RULE_FIELDS.values()}, lang)
    return out


def delocalize_rule(rule: dict) -> dict:
    """Inversa de `localize_rule`: un texto igual al catalogo ingles de la regla base vuelve al
    texto espanol base, para que nunca se guarde ingles como edicion del usuario."""
    out = dict(rule)
    base, en = _catalogs()
    base_rule, en_rule = base.get(str(out.get("id"))), en.get(str(out.get("id")))
    if base_rule is None or en_rule is None:
        return out
    for key in RULE_FIELDS.values():
        english = en_rule.get(key)
        if english and key in out and out[key] == english and base_rule.get(key) is not None:
            out[key] = base_rule[key]
    return out


def localize_for_export(finding: dict, lang: Lang) -> dict:
    """Hallazgo para un entregable: textos localizados y etiquetas de criticidad,
    categoria y confianza en `lang`."""
    out = localize_finding(finding, lang)
    if isinstance(out.get("evidencia_rep"), str):  # hallazgos agrupados
        out["evidencia_rep"] = translate_stored(out["evidencia_rep"], lang)
    domains: tuple[Domain, ...] = ("criticidad", "categoria", "confianza")
    for domain in domains:
        if isinstance(out.get(domain), str):
            out[domain] = label(domain, out[domain], lang)
    return out
