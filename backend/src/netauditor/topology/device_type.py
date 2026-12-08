"""Classify devices into the visual type used to pick map icons."""
import re

from netauditor.topology.schema import VisualType

_F = re.IGNORECASE
_FIREWALL = re.compile(r"ASA\s?\d|Adaptive Security Appliance|FPR\d|Firepower|\bFTD\b", _F)
_WLC = re.compile(r"C9800|AIR-CT\d|CT\d{4}|Cisco Controller", _F)
_AP = re.compile(r"AIR-(C)?AP|C91\d\dAX|\bAP\d{4}|CW91\d\d", _F)
_ROUTER = re.compile(r"ISR|ASR|CSR|C8[0-9]{3}|C11\d\d|CISCO\d{4}", _F)
_SWITCH_L3 = re.compile(r"N\dK|Nexus|C9[3-6]\d\d|C9500|WS-C3[68]\d\d|C38\d\d", _F)
_SWITCH_L2 = re.compile(r"C9200|C2960|WS-C2|C1000|IE-", _F)
_IP_ROUTING = re.compile(r"^ip routing[ \t]*$", re.MULTILINE | re.IGNORECASE)
_SVI_BLOCK = re.compile(r"^interface Vlan\d+[^\n]*\n((?:[ \t][^\n]*\n?)*)", re.MULTILINE | re.IGNORECASE)


def _normalize(config_text: str) -> str:
    return (config_text or "").replace("\r\n", "\n").replace("\r", "\n")


def _strip_comments(config_text: str) -> str:
    lines = (
        ln for ln in _normalize(config_text).split("\n")
        if not ln.strip().startswith("!") and not ln.strip().lower().startswith("description ")
    )
    return "\n".join(lines)


def _has_l3_config(config_text: str) -> bool:
    config_text = _normalize(config_text)
    if not config_text or not _IP_ROUTING.search(config_text):
        return False
    return any(
        re.search(r"^[ \t]+ip address\b", m.group(1), re.MULTILINE | re.IGNORECASE)
        for m in _SVI_BLOCK.finditer(config_text)
    )


def _platform_key(plataforma: str) -> str:
    p = (plataforma or "").strip().lower()
    if "wlc" in p:
        return "wlc"
    if "nx-os" in p or "nxos" in p:
        return "nxos"
    return p


def classify_device(plataforma: str, tipo_equipo: str, modelo: str, config_text: str) -> VisualType:
    plataforma = plataforma or ""
    modelo = modelo or ""
    config_text = config_text or ""
    tipo = (tipo_equipo or "").strip().lower()
    plat = _platform_key(plataforma)
    text = f"{modelo}\n{plataforma}"

    if _FIREWALL.search(modelo) or _FIREWALL.search(plataforma) or _FIREWALL.search(_strip_comments(config_text)):
        return "firewall"
    if plat == "wlc" or _WLC.search(text):
        return "wlc"
    if _AP.search(text):
        return "ap"
    if tipo == "router" or _ROUTER.search(modelo):
        return "router"
    if plat == "nxos" or _SWITCH_L3.search(modelo) or _has_l3_config(config_text):
        return "switch_l3"
    if tipo == "switch" or _SWITCH_L2.search(modelo):
        return "switch_l2"
    return "unknown"


def classify_neighbor_platform(platform: str) -> VisualType:
    """Classify from CDP/LLDP platform text only."""
    text = platform or ""
    result = classify_device("", "", text, "")
    if result == "unknown" and re.search(r"WS-C", text, re.IGNORECASE):
        return "switch_l2"
    return result
