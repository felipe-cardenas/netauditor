"""Port-level matching of findings."""
import re

from netauditor.db.models import Finding
from netauditor.topology.links import is_interface_name, normalize_ifname

_TOKEN_RE = re.compile(r"(?i)\b(?:[A-Za-z][A-Za-z-]*)?\d+(?:/\d+)*(?:\.\d+)?\b")


def _port_block(config_text: str, port_norm: str) -> set[str]:
    """Return the stripped body lines of the ``interface <port>`` block."""
    lines = config_text.splitlines()
    out: list[str] = []
    inside = False
    for line in lines:
        if line and not line[0].isspace():
            inside = False
            parts = line.split(None, 1)
            if len(parts) == 2 and parts[0].lower() == "interface":
                inside = normalize_ifname(parts[1].strip()) == port_norm
            continue
        if inside:
            out.append(line)
    return {ln.strip() for ln in out if ln.strip()}


def match_port_findings(
    findings: list[Finding], port: str, config_text: str = ""
) -> list[Finding]:
    """Findings of one device that mention ``port`` (token match or config block match)."""
    target = normalize_ifname(port)
    if not target:
        return []
    block = _port_block(config_text, target) if config_text else set()
    result: list[Finding] = []
    for f in findings:
        text = f"{f.evidencia or ''}\n{f.hallazgo or ''}"
        tokens = _TOKEN_RE.findall(text)
        if any(normalize_ifname(t) == target for t in tokens):
            result.append(f)
            continue
        if block and not any(is_interface_name(t) for t in tokens):
            lines = [ln.strip() for ln in (f.evidencia or "").splitlines() if ln.strip()]
            if any(ln in block for ln in lines):
                result.append(f)
    return result
