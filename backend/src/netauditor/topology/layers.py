"""Layer assignment (spec 10.5)."""
from netauditor.topology.schema import Layer, VisualType


def assign_layers(
    nodes: dict[str, VisualType],
    adjacency: dict[str, set[str]],
    wan_hints: set[str],
    audited: set[str],
    overrides: dict[str, Layer],
) -> dict[str, Layer]:
    def neighbors(n: str) -> set[str]:
        return adjacency.get(n, set())

    def ntype(n: str) -> str:
        return nodes.get(n, "unknown")

    result: dict[str, Layer] = {}
    l3 = [n for n, t in nodes.items() if t == "switch_l3"]
    for n, t in nodes.items():
        if n in overrides:
            result[n] = overrides[n]
        elif t == "firewall":
            result[n] = "perimeter"
        elif t == "router":
            wan = n in wan_hints or any(m not in audited for m in neighbors(n))
            result[n] = "wan" if wan else "core"
        elif t == "wlc":
            has_l3 = any(ntype(m) == "switch_l3" for m in neighbors(n))
            result[n] = "core" if has_l3 else "access"
        elif t != "switch_l3":
            result[n] = "access"

    core = {n for n in l3 if any(ntype(m) in ("router", "firewall") for m in neighbors(n))}
    if not core and l3:
        counts = {n: sum(1 for m in neighbors(n) if ntype(m) == "switch_l3") for n in l3}
        best = max(counts.values())
        core = {n for n in l3 if counts[n] == best}
    for n in l3:
        if n in overrides:
            result[n] = overrides[n]
        elif n not in core and any(ntype(m) in ("switch_l2", "ap") for m in neighbors(n)):
            result[n] = "distribution"
        else:
            result[n] = "core"
    return result
