"""Stable node identifiers for the topology."""
import ipaddress


def node_key(hostname: str, ip: str = "", mac: str = "") -> str:
    """Node id: short lowercase hostname, plus ``|ip`` and ``|mac`` when present.

    Same as the legacy desktop ``_node_key`` except that the hostname is cut at
    the first ``.`` so names with a domain map to the same device.
    """
    h = hostname.strip().lower()
    try:
        ipaddress.ip_address(h)
    except ValueError:
        h = h.split(".", 1)[0]
    i = ip.strip().lower() if ip else ""
    m = mac.strip().lower() if mac else ""
    parts = [h]
    if i and not i.startswith("0.0"):
        parts.append(i)
    if m and m != "0000.0000.0000":
        parts.append(m)
    return "|".join(parts)
