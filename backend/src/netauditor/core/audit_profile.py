"""Perfil de auditoria: modulos de reglas, opciones de analisis y comandos esperados."""
import copy
import json
import logging
import os
import uuid
from pathlib import Path

logger = logging.getLogger(__name__)

PROFILE_FILENAME = "audit_profile.json"

MODULE_COMMANDS_MAP: dict[str, list[str]] = {
    "security": ["show running-config", "show ip ssh", "show snmp community",
                 "show ntp associations", "show acl"],
    "interfaces": ["show interfaces status", "show ip interface brief", "show interfaces trunk"],
    "stp": ["show spanning-tree", "show vlan brief", "show cdp neighbors", "show lldp neighbors"],
    "routing": ["show ip route", "show ip protocols", "show standby", "show vrrp"],
    "hardware": ["show version", "show environment", "show process cpu", "show memory"],
    "inventory": ["show version", "show inventory"],
    "logging": ["show logging", "show clock"],
    "wireless": ["show ap summary", "show wlan summary", "show client summary"],
}

DEFAULT_PROFILE: dict = {
    "rules": {key: True for key in MODULE_COMMANDS_MAP},
    "analysis": {"redact_sensitive": True, "skip_invalid_files": True, "parse_tech_support": False},
    "coverage": {"expected_commands": [
        "show version", "show running-config", "show interfaces status",
        "show ip interface brief", "show vlan brief", "show interfaces trunk",
        "show spanning-tree", "show logging",
    ]},
}


def derive_expected_commands(rules: dict[str, bool]) -> list[str]:
    result: list[str] = []
    for module, commands in MODULE_COMMANDS_MAP.items():
        if rules.get(module):
            for cmd in commands:
                if cmd not in result:
                    result.append(cmd)
    return result


def _path(data_dir: Path) -> Path:
    return Path(data_dir) / PROFILE_FILENAME


def load_profile(data_dir: Path) -> dict:
    profile = copy.deepcopy(DEFAULT_PROFILE)
    path = _path(data_dir)
    if not path.exists():
        return profile
    try:
        stored = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(stored, dict):
            raise ValueError("el perfil no es un objeto JSON")
    except (OSError, ValueError) as exc:
        logger.warning("Perfil de auditoria ilegible (%s); se usan los valores por defecto", exc)
        return profile
    for section in ("rules", "analysis", "coverage"):
        value = stored.get(section)
        if isinstance(value, dict):
            profile[section].update(value)
    return profile


def save_profile(data_dir: Path, profile: dict) -> dict:
    result = copy.deepcopy(profile)
    result["coverage"] = {**result.get("coverage", {}),
                          "expected_commands": derive_expected_commands(result.get("rules", {}))}
    path = _path(data_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    return result


def reset_profile(data_dir: Path) -> dict:
    """Elimina el perfil guardado y devuelve los valores por defecto."""
    _path(data_dir).unlink(missing_ok=True)
    return copy.deepcopy(DEFAULT_PROFILE)
