"""Builds the enriched topology graph of a stored audit."""
import re
from typing import Literal, cast
from collections import Counter

from netauditor.core.triage import estado_of
from netauditor.db.models import Device, Finding, ParsedInterface
from netauditor.db.repository import Repository
from netauditor.topology.device_type import classify_device, classify_neighbor_platform
from netauditor.topology.issues import match_port_findings
from netauditor.topology.keys import node_key
from netauditor.topology.layers import assign_layers
from netauditor.topology.links import (
    bundle_name,
    link_medium,
    normalize_ifname,
    port_status,
)
from netauditor.topology.schema import (
    Layer,
    LinkIssue,
    LinkOrigin,
    Position,
    TopoLink,
    TopologyGraph,
    TopoNode,
)

_ORIGIN_PRIORITY = {"cdp": 0, "lldp": 1, "stp": 2, "trunk": 3, "description": 4}
_WAN_DESC_RE = re.compile(r"(?i)\b(WAN|ISP|MPLS|INTERNET|INET|CARRIER)\b")
_RUNNING_CONFIG = "show running-config"


def _normalize_origin(protocol: str | None) -> LinkOrigin:
    """Map raw neighbor protocols (``desc:...``, ``stp-root``...) to the spec enum."""
    p = (protocol or "").strip().lower()
    if p in ("cdp", "lldp", "trunk"):
        return cast(LinkOrigin, p)
    if p.startswith("stp"):
        return "stp"
    # desc:*, inferred and unknown sources are the weakest evidence
    return "description"


def _prio(origin: str) -> int:
    return _ORIGIN_PRIORITY.get(origin, len(_ORIGIN_PRIORITY))


def _merge_half_known(found: dict[frozenset, dict]) -> None:
    """Fold links with an empty port into a fully known link on the same node pair.

    A half-known link merges into the known link whose port matches its known port;
    one without any known port merges when the pair has exactly one known link.
    """
    def known(entry: dict) -> bool:
        return all(port for _, port in entry["ends"])

    by_pair: dict[frozenset, list[frozenset]] = {}
    for k, entry in found.items():
        by_pair.setdefault(frozenset(node for node, _ in entry["ends"]), []).append(k)
    for keys in by_pair.values():
        full = [k for k in keys if known(found[k])]
        if not full:
            continue
        for k in keys:
            entry = found[k]
            if known(entry):
                continue
            ports = [end for end in entry["ends"] if end[1]]
            if ports:
                targets = [f for f in full if all(end in found[f]["ends"] for end in ports)]
            else:
                targets = full
            if len(targets) != 1:
                continue
            target = found[targets[0]]
            if _prio(entry["origin"]) < _prio(target["origin"]):
                target["origin"] = entry["origin"]
            del found[k]


def _config_descriptions(config_text: str) -> list[str]:
    """``description`` lines found inside ``interface`` blocks of a running-config."""
    out: list[str] = []
    inside = False
    for line in config_text.splitlines():
        if line and not line[0].isspace():
            inside = line.lower().startswith("interface ")
        elif inside and line.strip().lower().startswith("description "):
            out.append(line.strip()[len("description "):])
    return out


def build_topology(repo: Repository, audit_id: int) -> TopologyGraph:
    devices = repo.get_devices_by_audit(audit_id)
    findings_by_dev: dict[int, list[Finding]] = {}
    triage = repo.get_triage(audit_id)
    for f in repo.get_findings_by_audit(audit_id):
        if estado_of(triage, f.id) == "falso_positivo":
            continue  # nodos y enlaces cuentan solo hallazgos vigentes
        findings_by_dev.setdefault(f.device_id, []).append(f)

    dev_by_key: dict[str, Device] = {}
    models: dict[int, str] = {}
    ifaces: dict[int, dict[str, ParsedInterface]] = {}
    iface_lists: dict[int, list[ParsedInterface]] = {}
    for d in devices:
        dev_by_key[node_key(d.hostname)] = d
        inv = repo.get_inventory(d.id)
        models[d.id] = inv.modelo if inv else ""
        lst = repo.get_interfaces(d.id)
        iface_lists[d.id] = lst
        ifaces[d.id] = {normalize_ifname(i.nombre): i for i in lst}

    # nodes
    nodes: dict[str, dict] = {}
    for key, d in dev_by_key.items():
        vtype = d.tipo_visual
        if not vtype or vtype == "unknown":
            vtype = classify_device(d.plataforma, d.tipo_equipo, models[d.id], "")
        nodes[key] = {"hostname": d.hostname, "type": vtype, "model": models[d.id],
                      "platform": d.plataforma, "audited": True, "device": d}

    neighbors = repo.get_all_neighbors(audit_id)
    dev_by_id = {d.id: d for d in devices}
    for n in neighbors:
        name = (n.neighbor_hostname or "").strip()
        if not name:
            continue
        key = node_key(name)
        if key in nodes:
            known = nodes[key]
            if not known["audited"] and known["type"] == "unknown":
                known["type"] = classify_neighbor_platform(n.neighbor_platform)
                known["platform"] = n.neighbor_platform or known["platform"]
            continue
        nodes[key] = {"hostname": name, "type": classify_neighbor_platform(n.neighbor_platform),
                      "model": "", "platform": n.neighbor_platform or "", "audited": False,
                      "device": None}

    # links (dedupe by unordered endpoint pair)
    found: dict[frozenset, dict] = {}
    for n in neighbors:
        local = dev_by_id.get(n.device_id)
        if local is None or not (n.neighbor_hostname or "").strip():
            continue
        a = (node_key(local.hostname), normalize_ifname(n.local_interface))
        b = (node_key(n.neighbor_hostname), normalize_ifname(n.neighbor_interface))
        if a[0] == b[0]:
            continue
        ends = {a: n.local_interface, b: n.neighbor_interface}
        origin = _normalize_origin(n.protocol)
        k = frozenset((a, b))
        cur = found.get(k)
        if cur is None:
            found[k] = {"ends": ends, "origin": origin}
        elif _prio(origin) < _prio(cur["origin"]):
            cur["origin"] = origin
            for e, raw in ends.items():
                if raw and not cur["ends"].get(e):
                    cur["ends"][e] = raw

    _merge_half_known(found)

    config_cache: dict[int, str] = {}

    def config_of(dev: Device) -> str:
        if dev.id not in config_cache:
            co = repo.find_command_output(dev.id, _RUNNING_CONFIG)
            config_cache[dev.id] = co.contenido if co else ""
        return config_cache[dev.id]

    def status_of(end: tuple[str, str]):
        d = dev_by_key.get(end[0])
        itf = ifaces[d.id].get(end[1]) if d else None
        return port_status(itf.estado_admin, itf.estado_oper) if itf else "unknown"

    def issues_of(end: tuple[str, str], raw: str, side: Literal["source", "target"]) -> list[LinkIssue]:
        d = dev_by_key.get(end[0])
        if d is None or not findings_by_dev.get(d.id):
            return []
        matched = match_port_findings(findings_by_dev[d.id], raw, config_of(d))
        return [LinkIssue(finding_id=f.id, criticidad=f.criticidad, texto=f.hallazgo, side=side)
                for f in matched]

    links: list[TopoLink] = []
    adjacency: dict[str, set[str]] = {k: set() for k in nodes}
    for entry in found.values():
        src, tgt = sorted(entry["ends"])
        sp, tp = entry["ends"][src], entry["ends"][tgt]
        medium = link_medium(sp)
        if medium == "unknown":
            medium = link_medium(tp)
        links.append(TopoLink(
            id=f"{src[0]}|{src[1]}--{tgt[0]}|{tgt[1]}",
            source=src[0], target=tgt[0], source_port=sp, target_port=tp,
            source_status=status_of(src), target_status=status_of(tgt),
            medium=medium, bundle=bundle_name(sp, tp), origin=entry["origin"],
            issues=issues_of(src, sp, "source") + issues_of(tgt, tp, "target"),
        ))
        adjacency[src[0]].add(tgt[0])
        adjacency[tgt[0]].add(src[0])
    links.sort(key=lambda lk: lk.id)

    # layers
    wan_hints: set[str] = set()
    for key, d in dev_by_key.items():
        if nodes[key]["type"] != "router":
            continue
        if any(normalize_ifname(i.nombre).startswith(("se", "tu")) or
               _WAN_DESC_RE.search(i.descripcion or "") for i in iface_lists[d.id]):
            wan_hints.add(key)
        elif any(_WAN_DESC_RE.search(t) for t in _config_descriptions(config_of(d))):
            # the IOS interface parser does not keep descriptions; read them from the config
            wan_hints.add(key)
    overrides = cast(dict[str, Layer], repo.load_layer_overrides(audit_id))
    layers = assign_layers({k: v["type"] for k, v in nodes.items()}, adjacency, wan_hints,
                           {k for k, v in nodes.items() if v["audited"]}, overrides)
    positions = repo.load_topology_positions(audit_id)

    out: list[TopoNode] = []
    for key, v in nodes.items():
        d = v["device"]
        counts = Counter(f.criticidad for f in findings_by_dev.get(d.id, [])) if d else {}
        pos = positions.get(key)
        out.append(TopoNode(
            id=key, hostname=v["hostname"], type=v["type"], model=v["model"],
            platform=v["platform"], layer=layers.get(key, "access"),
            layer_overridden=key in overrides, audited=v["audited"],
            device_id=d.id if d else None,
            findings={c: n for c, n in counts.items() if n > 0},
            position=Position(x=pos[0], y=pos[1]) if pos else None,
        ))
    return TopologyGraph(audit_id=audit_id, nodes=out, links=links)
