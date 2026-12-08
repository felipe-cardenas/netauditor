import os
import yaml
import re
import logging
from typing import Dict, List

from pydantic import ValidationError

from ..i18n import t
from ..rules.rule_models import AuditRule

logger = logging.getLogger(__name__)

ROUTING_IDS = {"RTR-001", "RTR-002", "RTR-003", "RTR-004"}

DEFAULT_RULES_CACHE = {}

USER_RULES_FILENAME = "user_rules.yaml"

# Campos que identifican la instancia (objeto) dentro de cada seccion lista.
OBJECT_FIELDS: Dict[str, tuple] = {
    "interfaces": ("nombre",),
    "vlans": ("vlan_id",),
    "aps": ("nombre",),
    "wlans": ("ssid", "wlan_id"),
}


def _objeto_of(section: str, item: Dict) -> str:
    for key in OBJECT_FIELDS.get(section, ()):
        val = item.get(key)
        if val not in (None, ""):
            return str(val)
    return ""


class RuleEngine:
    def __init__(self, rules_dir: str = "", user_rules_dir: str | None = None):
        self.rules: List[Dict] = []
        self._rules_dir = rules_dir
        self._user_rules_dir = user_rules_dir
        if not self._rules_dir:
            self._rules_dir = os.path.join(
                os.path.dirname(os.path.dirname(__file__)), "rules"
            )
        self._load_rules()

    def _load_rules(self):
        self.rules = []
        if not os.path.exists(self._rules_dir):
            logger.warning("Rules directory not found: %s", self._rules_dir)
            return
        for fname in sorted(os.listdir(self._rules_dir)):
            if not (fname.endswith(".yaml") or fname.endswith(".yml")):
                continue
            fpath = os.path.join(self._rules_dir, fname)
            try:
                with open(fpath, 'r', encoding='utf-8') as f:
                    content = f.read()
                    data = yaml.safe_load(content)
                    if data and isinstance(data, list):
                        loaded_count = 0
                        for idx, rule in enumerate(data, start=1):
                            try:
                                validated_rule = AuditRule.model_validate(rule).model_dump(exclude_none=True)
                                validated_rule["_origin"] = "package"
                                validated_rule["_file"] = fpath
                                validated_rule["_filename"] = fname
                                self.rules.append(validated_rule)
                                loaded_count += 1
                            except ValidationError as e:
                                rule_id = "?"
                                if isinstance(rule, dict):
                                    rule_id = rule.get("id", "?")
                                logger.error(
                                    "Invalid rule skipped (%s:%d, id=%s): %s",
                                    fname,
                                    idx,
                                    rule_id,
                                    e,
                                )
                        logger.info("Loaded %d valid rules from %s", loaded_count, fname)
            except Exception as e:
                logger.error("Error loading rules from %s: %s", fpath, e)
        self._apply_user_rules()
        logger.info("Total rules loaded: %d", len(self.rules))

    def _apply_user_rules(self):
        """Aplica <user_rules_dir>/user_rules.yaml: mismo id reemplaza, el resto se agrega."""
        if not self._user_rules_dir:
            return
        fpath = os.path.join(self._user_rules_dir, USER_RULES_FILENAME)
        if not os.path.isfile(fpath):
            return
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f)
        except Exception as e:
            logger.error("Error loading user rules from %s: %s", fpath, e)
            return
        if not isinstance(data, list):
            return
        for idx, rule in enumerate(data, start=1):
            try:
                validated = AuditRule.model_validate(rule).model_dump(exclude_none=True)
            except ValidationError as e:
                rule_id = rule.get("id", "?") if isinstance(rule, dict) else "?"
                logger.error("Invalid user rule skipped (%d, id=%s): %s", idx, rule_id, e)
                continue
            validated["_origin"] = "user"
            validated["_file"] = fpath
            validated["_filename"] = USER_RULES_FILENAME
            for pos, existing in enumerate(self.rules):
                if existing.get("id") == validated["id"]:
                    self.rules[pos] = validated
                    break
            else:
                self.rules.append(validated)

    def reload_rules(self):
        self._load_rules()

    def get_grouped_rules(self) -> Dict[str, List[Dict]]:
        groups = {}
        for rule in self.rules:
            fpath = rule.get("_file", "")
            if fpath not in groups:
                groups[fpath] = []
            groups[fpath].append(rule)
        return groups

    CATEGORY_MAP = {
        "Seguridad": "security", "Acceso": "security", "Autenticaci\u00f3n": "security",
        "Interfaces": "interfaces", "VLAN": "interfaces",
        "STP": "stp", "Capa 2": "stp",
        "Routing": "routing", "HA": "routing", "Redundancia": "routing",
        "Hardware": "hardware", "Salud": "hardware",
        "Monitoreo": "logging",
        "Inventario": "inventory",
        "Wireless": "wireless",
    }

    def evaluate(self, parsed_data: Dict, commands_by_device: Dict[str, List[Dict]],
                 audit_id: int, hostname: str, tipo_equipo: str = "",
                 device_id: int = 0, rule_filter: dict = None) -> List[Dict]:
        findings = []
        for rule in self.rules:
            try:
                if not rule.get("enabled", True):
                    continue
                if rule_filter:
                    categoria = rule.get("categoria", "")
                    fkey = self.CATEGORY_MAP.get(categoria, "")
                    if fkey and not rule_filter.get(fkey, True):
                        continue
                if not self._should_apply_rule(rule, tipo_equipo, commands_by_device.get(hostname, [])):
                    continue
                result = self._evaluate_rule(rule, parsed_data, commands_by_device, hostname, audit_id, device_id)
                if result:
                    for r in result:
                        r["regla_origen"] = rule.get("id", "")
                    findings.extend(result)
            except Exception as e:
                logger.error("Error evaluating rule %s: %s", rule.get("id", "?"), e, exc_info=True)
        return findings

    def _should_apply_rule(self, rule: Dict, tipo_equipo: str,
                           command_blocks: List[Dict]) -> bool:
        rule_id = rule.get("id", "")
        categoria = rule.get("categoria", "")
        if rule_id in ROUTING_IDS:
            if tipo_equipo in ("switch", "access", "unknown"):
                return False
            if not self._has_command_evidence(command_blocks, ["show ip route", "router ospf", "router bgp", "router eigrp"]):
                return False
        if categoria in ("Routing", "HA", "Redundancia"):
            if not self._has_command_evidence(command_blocks, ["show ip route", "router"]):
                return False
        if categoria in ("STP", "Capa 2"):
            if not self._has_command_evidence(command_blocks, ["show spanning-tree", "spanning-tree"]):
                return False
        return True

    @staticmethod
    def _has_command_evidence(blocks: List[Dict], patterns: List[str]) -> bool:
        for block in blocks:
            cmd = block.get("comando", "").lower()
            for pat in patterns:
                if pat.lower() in cmd:
                    return True
        return False

    def generate_limitations(self, commands_by_device: Dict[str, List[Dict]],
                             tipo_equipo: str = "") -> List[str]:
        limitations = []
        expected = [
            ("show running-config", "reason_no_running_config"),
            ("show version", "reason_no_version"),
            ("show spanning-tree", "reason_no_stp"),
        ]
        blocks = list(commands_by_device.values())
        all_blocks = [b for bl in blocks for b in bl] if blocks else []
        found_commands = set(b.get("comando", "") for b in all_blocks)
        for cmd, reason in expected:
            if not any(cmd in fc for fc in found_commands):
                limitations.append(t("cmd_missing_reason", "es", cmd=cmd, reason=t(reason, "es")))
        return limitations

    def _evaluate_rule(self, rule: Dict, parsed_data: Dict,
                       commands_by_device: Dict[str, List[Dict]],
                       hostname: str, audit_id: int = 0, device_id: int = 0) -> List[Dict]:
        condition = rule.get("condicion", {})
        cond_type = condition.get("tipo", "regex")
        cmd = condition.get("comando", "")
        pattern = condition.get("patron", "")
        try:
            if cond_type == "regex":
                return self._eval_regex(rule, cmd, pattern, commands_by_device, hostname, audit_id, device_id)
            elif cond_type == "parsed_field":
                return self._eval_parsed(rule, condition, parsed_data, hostname, audit_id, device_id)
            elif cond_type == "absence":
                return self._eval_absence(rule, condition, commands_by_device, hostname, audit_id, device_id)
            elif cond_type == "threshold":
                return self._eval_threshold(rule, condition, parsed_data, hostname, audit_id, device_id)
            elif cond_type == "comparison":
                return self._eval_comparison(rule, condition, parsed_data, hostname, audit_id, device_id)
        except Exception as e:
            logger.warning("Rule %s failed: %s", rule.get("id", "?"), e)
        return []

    def _eval_regex(self, rule, cmd, pattern, commands_by_device, hostname, audit_id, device_id=0):
        findings = []
        for device_name, blocks in commands_by_device.items():
            if hostname and device_name != hostname:
                continue
            for block in blocks:
                if cmd and cmd not in block.get("comando", ""):
                    continue
                content = block.get("contenido", "")
                try:
                    matches = re.findall(pattern, content, re.IGNORECASE | re.MULTILINE)
                    if matches:
                        raw = matches[0]
                        evidence = str(raw[0]) if isinstance(raw, tuple) else str(raw)
                        findings.append(self._make_finding(rule, device_name, evidence, block.get("comando", ""), audit_id, device_id))
                except re.error:
                    continue
        if not findings and rule.get("generate_on_no_match", False):
            findings.append(self._make_finding(rule, hostname or "unknown", t("no_match", "es"), cmd, audit_id, device_id))
        return findings

    def _eval_absence(self, rule, condition, commands_by_device, hostname, audit_id, device_id=0):
        cmd = condition.get("comando", "")
        pattern = condition.get("patron", "")
        findings = []
        for device_name, blocks in commands_by_device.items():
            if hostname and device_name != hostname:
                continue
            found = False
            for block in blocks:
                if cmd and cmd not in block.get("comando", ""):
                    continue
                content = block.get("contenido", "")
                if pattern:
                    try:
                        if re.search(pattern, content, re.IGNORECASE):
                            found = True
                            break
                    except re.error:
                        continue
                else:
                    found = True
                    break
            if not found:
                findings.append(self._make_finding(rule, device_name, t("cmd_not_found", "es", cmd=cmd), cmd, audit_id, device_id))
        return findings

    def _eval_parsed(self, rule, condition, parsed_data, hostname, audit_id, device_id=0):
        findings = []
        section = condition.get("section", "")
        field = condition.get("field", "")
        operator = condition.get("operator", "eq")
        value = condition.get("value", "")
        data = parsed_data.get(section, {}) if parsed_data else {}
        if isinstance(data, dict):
            actual = data.get(field, "")
            if self._compare(actual, operator, value):
                findings.append(self._make_finding(rule, hostname, f"{field}={actual}", section, audit_id, device_id))
        elif isinstance(data, list):
            for item in data:
                if isinstance(item, dict):
                    actual = item.get(field, "")
                    if self._compare(actual, operator, value):
                        findings.append(self._make_finding(rule, hostname, f"{field}={actual}", section, audit_id, device_id,
                                                           objeto=_objeto_of(section, item)))
        return findings

    def _eval_threshold(self, rule, condition, parsed_data, hostname, audit_id, device_id=0):
        findings = []
        section = condition.get("section", "")
        field = condition.get("field", "")
        operator = condition.get("operator", "gt")
        threshold = condition.get("threshold", 0)
        data = parsed_data.get(section, []) if parsed_data else []
        if isinstance(data, list):
            for item in data:
                if isinstance(item, dict):
                    try:
                        val = int(item.get(field, 0))
                        if self._compare(val, operator, threshold):
                            findings.append(self._make_finding(rule, hostname, f"{field}={val} (umbral={threshold})", section, audit_id, device_id,
                                                               objeto=_objeto_of(section, item)))
                    except (ValueError, TypeError):
                        continue
        return findings

    def _eval_comparison(self, rule, condition, parsed_data, hostname, audit_id, device_id=0):
        findings = []
        section = condition.get("section", "")
        field_a = condition.get("field_a", "")
        field_b = condition.get("field_b", "")
        operator = condition.get("operator", "!=")
        data = parsed_data.get(section, {}) if parsed_data else {}
        if isinstance(data, dict):
            val_a = data.get(field_a, "")
            val_b = data.get(field_b, "")
            if self._compare(val_a, operator, val_b):
                findings.append(self._make_finding(rule, hostname, f"{field_a}={val_a} vs {field_b}={val_b}", section, audit_id, device_id))
        return findings

    def _compare(self, actual, operator, expected) -> bool:
        try:
            if operator == "eq":
                return str(actual).lower() == str(expected).lower()
            elif operator in ("neq", "!="):
                return str(actual).lower() != str(expected).lower()
            elif operator == "gt":
                return int(actual) > int(expected)
            elif operator in ("gte", ">="):
                return int(actual) >= int(expected)
            elif operator == "lt":
                return int(actual) < int(expected)
            elif operator in ("lte", "<="):
                return int(actual) <= int(expected)
            elif operator == "contains":
                return str(expected).lower() in str(actual).lower()
            elif operator == "not_contains":
                return str(expected).lower() not in str(actual).lower()
            elif operator == "regex":
                return bool(re.search(expected, str(actual), re.IGNORECASE))
            elif operator == "is_true":
                return bool(actual)
            elif operator == "is_false":
                return not bool(actual)
        except (ValueError, TypeError, re.error):
            return False
        return False

    def _make_finding(self, rule, hostname, evidence, comando, audit_id, device_id=0, objeto: str = ""):
        return {
            "audit_id": audit_id,
            "device_id": device_id,
            "hostname": hostname,
            "regla_id": rule.get("id", ""),
            "categoria": rule.get("categoria", ""),
            "subcategoria": rule.get("subcategoria", ""),
            "criticidad": rule.get("criticidad", "Media"),
            "hallazgo": rule.get("descripcion", ""),
            "impacto": rule.get("impacto", ""),
            "evidencia": evidence[:500],
            "comando_origen": comando,
            "recomendacion": rule.get("recomendacion", ""),
            "confianza": rule.get("confianza", "Media"),
            "requiere_validacion_manual": rule.get("requiere_validacion_manual", False),
            "motivo_validacion": rule.get("motivo_validacion", ""),
            "regla_origen": rule.get("id", ""),
            "objeto": objeto,
        }
