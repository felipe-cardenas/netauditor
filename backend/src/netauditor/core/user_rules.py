"""Reglas del usuario: sobrescrituras de las reglas del paquete guardadas en el directorio de datos.

El paquete nunca se modifica; todo cambio vive en <data_dir>/rules/user_rules.yaml.
"""
import copy
import os
import re
import threading
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import BinaryIO

import yaml  # type: ignore[import-untyped]
from pydantic import ValidationError

from netauditor.core.rule_engine import USER_RULES_FILENAME, RuleEngine
from netauditor.i18n.labels import Domain
from netauditor.i18n.rules import delocalize_rule
from netauditor.i18n import DOC, Lang, doc, key_from_label, label, t, translate_stored
from netauditor.rules.rule_models import AuditRule, RuleCondition

_LOCK = threading.RLock()

CATEGORY_PREFIXES = {
    "Seguridad": "SEC", "Interfaces": "INT", "STP": "STP", "Routing": "RTR",
    "Hardware": "HWR", "Inventario": "INV", "Monitoreo": "LOG", "Wireless": "WRL",
}
FALLBACK_PREFIX = "CST"

XLSX_COLUMNS = [
    "id", "enabled", "categoria", "subcategoria", "criticidad", "descripcion", "impacto",
    "recomendacion", "confianza", "requiere_validacion_manual", "motivo_validacion",
    "condicion_tipo", "condicion_comando", "condicion_patron", "condicion_section",
    "condicion_field", "condicion_operator", "condicion_value", "condicion_threshold",
    "condicion_field_a", "condicion_field_b",
]
_CONDITION_FIELDS = ["tipo", "comando", "patron", "section", "field", "operator", "value",
                     "threshold", "field_a", "field_b"]


class RuleValidationError(ValueError):
    """La regla no es valida (mensaje legible para el usuario)."""


class RuleStoreError(Exception):
    """El archivo de reglas del usuario existe pero no se puede leer; no se modifica."""


@dataclass
class ImportResult:
    count: int = 0
    errors: list[str] = field(default_factory=list)


def _rules_dir(data_dir: Path) -> Path:
    return Path(data_dir) / "rules"


def _user_path(data_dir: Path) -> Path:
    return _rules_dir(data_dir) / USER_RULES_FILENAME


def _clean(rule: dict) -> dict:
    return {k: v for k, v in rule.items() if not k.startswith("_")}


def _read_user(data_dir: Path) -> list[dict]:
    """Lee las sobrescrituras; si el archivo existe pero no es legible NUNCA se devuelve [] (se
    sobrescribiria): se lanza RuleStoreError y el archivo queda intacto."""
    path = _user_path(data_dir)
    if not path.is_file():
        return []
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError, UnicodeDecodeError) as exc:
        raise RuleStoreError(t("rules_store_unreadable", "es", file=USER_RULES_FILENAME, error=exc)) from exc
    if data is None:
        return []
    if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
        raise RuleStoreError(t("rules_store_bad_format", "es", file=USER_RULES_FILENAME))
    return data


def _write_user(data_dir: Path, rules: list[dict]) -> None:
    path = _user_path(data_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        tmp.write_text(yaml.safe_dump(rules, allow_unicode=True, default_flow_style=False, sort_keys=False),
                       encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def validate_pattern(pattern: str) -> str | None:
    try:
        re.compile(pattern)
    except re.error as exc:
        return str(exc)
    return None


def _validate(rule: dict) -> dict:
    if not isinstance(rule, dict):
        raise RuleValidationError(t("rule_not_object", "es"))
    rule = delocalize_rule(rule)  # nunca persistir el texto ingles de una regla base
    cond = rule.get("condicion")
    if isinstance(cond, dict) and cond.get("tipo", "regex") in ("regex", "absence"):
        error = validate_pattern(str(cond.get("patron") or ""))
        if error:
            raise RuleValidationError(t("rule_bad_regex", "es", error=error))
    try:
        dumped = AuditRule.model_validate(_clean(rule)).model_dump(exclude_none=True)
    except ValidationError as exc:
        msgs = "; ".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors())
        raise RuleValidationError(msgs) from exc
    persisted = {k: v for k, v in dumped.items() if k in AuditRule.model_fields}
    persisted["condicion"] = {k: v for k, v in dumped["condicion"].items() if k in RuleCondition.model_fields}
    return persisted


def _effective(data_dir: Path) -> list[dict]:
    return RuleEngine(user_rules_dir=str(_rules_dir(data_dir))).rules


def list_rules(data_dir: Path) -> list[dict]:
    package = {r["id"]: _clean(r) for r in RuleEngine().rules}
    result = []
    for rule in _effective(data_dir):
        item = _clean(rule)
        modified = rule["_origin"] == "user" and rule["id"] in package and item != package[rule["id"]]
        item["_origin"] = rule["_origin"]
        item["modified"] = modified
        result.append(item)
    return result


def _put(user: list[dict], rule: dict) -> None:
    for pos, existing in enumerate(user):
        if existing.get("id") == rule["id"]:
            user[pos] = rule
            return
    user.append(rule)


def upsert_rule(data_dir: Path, rule: dict) -> dict:
    valid = _validate(rule)
    with _LOCK:
        user = _read_user(data_dir)
        _put(user, valid)
        _write_user(data_dir, user)
    return next(r for r in list_rules(data_dir) if r["id"] == valid["id"])


def set_enabled(data_dir: Path, ids: list[str], enabled: bool) -> None:
    wanted = set(ids)
    with _LOCK:
        user = _read_user(data_dir)
        for rule in _effective(data_dir):
            if rule["id"] in wanted:
                updated = copy.deepcopy(_clean(rule))
                updated["enabled"] = enabled
                _put(user, _validate(updated))
        _write_user(data_dir, user)


def reset_rules(data_dir: Path) -> None:
    with _LOCK:
        _user_path(data_dir).unlink(missing_ok=True)


def next_rule_id(rules: list[dict], categoria: str) -> str:
    prefix = CATEGORY_PREFIXES.get(categoria, FALLBACK_PREFIX)
    pattern = re.compile(rf"^{prefix}-(\d+)$")
    highest = 0
    for rule in rules:
        match = pattern.match(str(rule.get("id", "")))
        if match:
            highest = max(highest, int(match.group(1)))
    return f"{prefix}-{highest + 1:03d}"


def _cell(value: object) -> object:
    if isinstance(value, bool):
        return 1 if value else 0
    return "" if value is None else value


_DOMAIN_COLUMNS: dict[str, Domain] = {"categoria": "categoria", "criticidad": "criticidad", "confianza": "confianza"}


def _header_aliases() -> dict[str, str]:
    """Encabezado (es o en, sin distinguir mayusculas) -> columna canonica."""
    aliases = {}
    for col in XLSX_COLUMNS:
        aliases[col.casefold()] = col
        for lang in DOC[f"rcol_{col}"].values():
            aliases[lang.casefold()] = col
    return aliases


def export_rules_xlsx(rules: list[dict], path: "str | Path | BinaryIO", lang: Lang = "es") -> None:
    from openpyxl import Workbook  # type: ignore[import-untyped]

    wb = Workbook()
    ws = wb.active
    ws.title = doc("rules_sheet", lang)
    ws.append([doc(f"rcol_{col}", lang) for col in XLSX_COLUMNS])
    for rule in rules:
        cond = rule.get("condicion") or {}
        row = []
        for col in XLSX_COLUMNS:
            if col.startswith("condicion_"):
                row.append(_cell(cond.get(col[len("condicion_"):], "")))
            elif col in _DOMAIN_COLUMNS and isinstance(rule.get(col), str):
                row.append(label(_DOMAIN_COLUMNS[col], rule[col], lang))
            else:
                row.append(_cell(rule.get(col, "")))
        ws.append(row)
    wb.save(path if hasattr(path, "write") else str(path))


def _to_bool(value: object) -> bool:
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "si", "sí", "yes")
    return bool(value)


_KEEP_WHEN_EMPTY = {"enabled", "requiere_validacion_manual", "criticidad", "confianza",
                    "condicion_tipo", "condicion_threshold"}


def _row_to_rule(row: dict, base: dict | None) -> dict:
    rule = copy.deepcopy(base) if base else {"condicion": {}}
    cond = rule.setdefault("condicion", {})
    for col, value in row.items():
        if col == "id":
            continue
        if value is None:
            if col in _KEEP_WHEN_EMPTY:
                continue
            value = ""
        if col in ("enabled", "requiere_validacion_manual"):
            rule[col] = _to_bool(value)
        elif col == "condicion_threshold":
            try:
                cond["threshold"] = int(float(value))
            except (TypeError, ValueError) as exc:
                raise RuleValidationError(t("rule_bad_threshold", "es", value=repr(value))) from exc
        elif col == "condicion_value":
            cond["value"] = value
        elif col.startswith("condicion_"):
            cond[col[len("condicion_"):]] = str(value)
        elif col in _DOMAIN_COLUMNS:
            rule[col] = key_from_label(_DOMAIN_COLUMNS[col], str(value))
        else:
            rule[col] = str(value)
    rule["id"] = str(row["id"]).strip()
    return rule


def import_rules_xlsx(data_dir: Path, path: str | Path, lang: Lang = "es") -> ImportResult:
    from openpyxl import load_workbook  # type: ignore[import-untyped]

    wb = load_workbook(str(path), read_only=True, data_only=True)
    try:
        rows = list(wb.active.iter_rows(values_only=True))
    finally:
        wb.close()
    if not rows:
        raise RuleValidationError(t("import_needs_id", lang))
    aliases = _header_aliases()
    header = [aliases.get(str(h).strip().casefold(), "") if h is not None else "" for h in rows[0]]
    if "id" not in header:
        raise RuleValidationError(t("import_needs_id", lang))
    columns = [(i, h) for i, h in enumerate(header) if h]

    result = ImportResult()
    all_errors: list[str] = []
    with _LOCK:
        effective = {r["id"]: _clean(r) for r in _effective(data_dir)}
        user = _read_user(data_dir)
        for number, raw in enumerate(rows[1:], start=2):
            row = {h: (raw[i] if i < len(raw) else None) for i, h in columns}
            rule_id = str(row.get("id") or "").strip()
            if not rule_id:
                if any(v is not None for v in row.values()):
                    all_errors.append(t("import_row_no_id", lang, number=number))
                continue
            try:
                valid = _validate(_row_to_rule(row, effective.get(rule_id)))
            except RuleValidationError as exc:
                all_errors.append(f"{rule_id}: {translate_stored(str(exc), lang)}")
                continue
            _put(user, valid)
            effective[rule_id] = valid
            result.count += 1
        if result.count:
            _write_user(data_dir, user)
    result.errors = all_errors[:5]
    return result
