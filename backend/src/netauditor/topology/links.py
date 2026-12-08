"""Pure helpers for link attributes: interface names, port status, medium."""
import re

from netauditor.topology.schema import Medium, PortStatus

_LONG_NAMES = [
    (r"^HundredGigabitEthernet", "hu"),
    (r"^HundredGigE?", "hu"),
    (r"^GigabitEthernet", "gi"),
    (r"^FastEthernet", "fa"),
    (r"^TenGigabitEthernet", "te"),
    (r"^TwentyFiveGig(?:abitEthernet|E)?", "twe"),
    (r"^FortyGigabitEthernet", "fo"),
    (r"^TwoGigabitEthernet", "tw"),
    (r"^Management", "mgmt"),
    (r"^Ethernet", "et"),
    (r"^Loopback", "lo"),
    (r"^Port-channel", "po"),
    (r"^Tunnel", "tu"),
    (r"^Vlan", "vl"),
    (r"^Serial", "se"),
]
# Short forms must be followed by a digit; "twe" is tried before "tw".
_SHORT_RE = re.compile(r"^(twe|tw|gig|gi|ten|te|fo|hu|fas|fa|po|eth|et)(?=\d)", re.IGNORECASE)
_SHORT_CANON = {"eth": "et", "gig": "gi", "ten": "te", "fas": "fa"}
_FIBER = {"te", "twe", "fo", "hu"}
_COPPER = {"fa"}
_PREFIX_RE = re.compile(r"^[a-z]+")


def normalize_ifname(name: str) -> str:
    """Return a lowercase abbreviated interface name for comparison purposes."""
    if not name:
        return ""
    name = re.sub(r"^([A-Za-z-]+)\s+(?=\d)", r"\1", name.strip())  # "Gig 1/0/1" (CDP table)
    for pattern, abbrev in _LONG_NAMES:
        m = re.match(pattern, name, re.IGNORECASE)
        if m:
            return abbrev + name[m.end():].lower()
    m = _SHORT_RE.match(name)
    if m:
        pfx = m.group(1).lower()
        return _SHORT_CANON.get(pfx, pfx) + name[m.end():].lower()
    return name.lower()


_KNOWN_PREFIXES = frozenset({a for _, a in _LONG_NAMES} | set(_SHORT_CANON.values())
                            | {"twe", "tw", "gi", "te", "fo", "hu", "fa", "po", "et"})
_IFNAME_NORM_RE = re.compile(r"^([a-z]+)\d")


def is_interface_name(token: str) -> bool:
    """True if ``token`` looks like an interface name (known prefix followed by a digit)."""
    m = _IFNAME_NORM_RE.match(normalize_ifname(token))
    return m is not None and m.group(1) in _KNOWN_PREFIXES


def port_status(estado_admin: str, estado_oper: str) -> PortStatus:
    admin = (estado_admin or "").strip().lower()
    oper = (estado_oper or "").strip().lower()
    if oper in ("up", "connected"):
        return "up"
    if oper in ("down", "notconnect", "err-disabled", "disabled"):
        return "down"
    if "administratively down" in admin:
        return "down"
    return "unknown"


def link_medium(port: str) -> Medium:
    m = _PREFIX_RE.match(normalize_ifname(port))
    prefix = m.group(0) if m else ""
    if prefix in _FIBER:
        return "fiber"
    if prefix in _COPPER:
        return "copper"
    return "unknown"


def bundle_name(port_a: str, port_b: str) -> str | None:
    for port in (port_a, port_b):
        m = re.fullmatch(r"po(\d+)", normalize_ifname(port))
        if m:
            return f"Po{m.group(1)}"
    return None
