"""Infiere enlaces de red a partir de multiples fuentes: descripciones, STP, ARP, VLANs."""
import re
import logging
from typing import Dict, List

from netauditor.topology.links import normalize_ifname

logger = logging.getLogger(__name__)

SKIP_WORDS = {"to", "a", "el", "la", "de", "del", "en", "por", "via", "through",
               "and", "with", "the", "is", "are", "link", "uplink", "trunk", "conectado",
               "conectada", "connected", "enlace", "connection", "interface", "port"}

HOSTNAME_PREFIXES = r'^(?:SW|RTR|BR|FW|WLC|AP|NEXUS|ROUTER|CORE|DIST|ACC|HQ|BRANCH|GW|FW|VPN)[\d\-]'

def _extract_neighbor_from_desc(desc: str) -> str:
    tokens = re.split(r'[\s,;:]+', desc)
    for token in tokens:
        t = token.strip().rstrip(".,;:")
        if not t:
            continue
        if re.match(HOSTNAME_PREFIXES, t, re.IGNORECASE):
            return t.split('.')[0]
    best = ""
    for token in tokens:
        t = token.strip().rstrip(".,;:")
        if not t or t.lower() in SKIP_WORDS or t[0].isdigit():
            continue
        if t[0].isupper() and re.match(r'^[\w\-]+$', t) and 2 <= len(t) <= 20:
            if re.match(r'^[\w\-]+\d', t):
                return t.split('.')[0]
            if not best:
                best = t
    if best and best.lower() not in SKIP_WORDS:
        return best.split('.')[0]
    return ""


class TopologyInferrer:
    def __init__(self):
        self.links: List[Dict] = []

    def infer_all(self, devices: Dict[str, List[Dict]]) -> List[Dict]:
        self.links = []
        for hostname, parsed in devices.items():
            self._from_descriptions(hostname, parsed.get("interfaces", []))
            self._from_stp(hostname, parsed.get("stp", []))
            self._from_trunks(hostname, parsed.get("vlans", []))
            self._from_cdp_lldp(hostname, parsed.get("neighbors", []))
        return self._deduplicate(self.links)

    def _from_descriptions(self, hostname: str, interfaces: List[Dict]):
        for iface in interfaces:
            desc = iface.get("descripcion", "") or iface.get("description", "")
            if not desc:
                continue
            neighbor = _extract_neighbor_from_desc(desc)
            if neighbor and neighbor != hostname and len(neighbor) > 1:
                local_port = iface.get("nombre", "")
                self.links.append({
                    "local_hostname": hostname,
                    "local_interface": local_port,
                    "neighbor_hostname": neighbor,
                    "neighbor_interface": "",
                    "protocol": f"desc:{desc[:40]}",
                })

    def _from_stp(self, hostname: str, stp_entries: List[Dict]):
        for entry in stp_entries:
            root = entry.get("root_bridge", "")
            if root and root != hostname and root != "this" and len(root) > 1:
                self.links.append({
                    "local_hostname": hostname,
                    "local_interface": entry.get("root_port", ""),
                    "neighbor_hostname": root.split('.')[0],
                    "neighbor_interface": "",
                    "protocol": "stp-root",
                })
            root_port = entry.get("root_port", "")
            if root_port:
                self.links.append({
                    "local_hostname": hostname,
                    "local_interface": root_port,
                    "neighbor_hostname": "",
                    "neighbor_interface": "",
                    "protocol": "stp-port",
                })

    def _from_trunks(self, hostname: str, vlans: List[Dict]):
        trunk_ports = set()
        for v in vlans:
            mode = v.get("mode", "")
            if mode == "trunk":
                port = v.get("vlan_id", "")
                if port:
                    trunk_ports.add(port)

    def _from_cdp_lldp(self, hostname: str, neighbors: List[Dict]):
        for n in neighbors:
            nh = n.get("neighbor_hostname", "")
            if nh and nh != hostname:
                self.links.append({
                    "local_hostname": hostname,
                    "local_interface": n.get("local_interface", ""),
                    "neighbor_hostname": nh,
                    "neighbor_interface": n.get("neighbor_interface", ""),
                    "protocol": n.get("protocol", "neighbor"),
                })

    def _deduplicate(self, links: List[Dict]) -> List[Dict]:
        # Process richer sources first (CDP/LLDP) before inferred/description links
        # so that when a partial-key collision is detected we keep the richer one.
        def _priority(lnk: Dict) -> int:
            p = (lnk.get("protocol") or "").lower()
            return 1 if (p.startswith("desc") or p.startswith("stp")) else 0

        seen_full = set()     # exact bidirectional (local, remote, local_if, remote_if)
        seen_partial = set()  # (sorted_pair, local_if) — catches same-port, missing remote_if
        result = []
        for link in sorted(links, key=_priority):
            local = (link.get("local_hostname") or "").lower().split('.')[0]
            remote = (link.get("neighbor_hostname") or "").lower().split('.')[0]
            if not remote:
                continue
            local_if = self._normalize_ifname(link.get("local_interface") or "")
            remote_if = self._normalize_ifname(link.get("neighbor_interface") or "")
            h_min, h_max = min(local, remote), max(local, remote)

            # Bidirectionally canonical full key
            if local <= remote:
                full_key = (local, remote, local_if, remote_if)
            else:
                full_key = (remote, local, remote_if, local_if)

            # Partial key: same pair + same known local interface, regardless of
            # whether the remote interface is known. This collapses description-
            # inferred links that duplicate an already-seen CDP/LLDP entry for the
            # same physical port.
            partial_key = (h_min, h_max, local_if) if local_if else None

            if full_key in seen_full:
                continue
            if partial_key and partial_key in seen_partial:
                continue

            seen_full.add(full_key)
            if partial_key:
                seen_partial.add(partial_key)
            result.append(link)
        return result

    @staticmethod
    def _normalize_ifname(name: str) -> str:
        """Return a lowercase abbreviated interface name for comparison purposes."""
        return normalize_ifname(name)
