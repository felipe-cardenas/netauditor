import re
import logging
from typing import Dict, List
from .base import BaseParser

logger = logging.getLogger(__name__)


class CiscoIOSParser(BaseParser):
    @staticmethod
    def _looks_like_interface(value: str) -> bool:
        v = (value or "").strip().rstrip(',.')
        if not v:
            return False
        patterns = [
            r'^(?:Gi|Gig|Fa|FastEthernet|Te|Ten|Eth|Ethernet|Po|Port-Channel|Vlan|Vl|Se|Serial)\s*\d',
            r'^(?:Mgmt|Management)\s*\d',
        ]
        for pat in patterns:
            if re.match(pat, v, re.IGNORECASE):
                return True
        return False

    def parse(self, comando: str, contenido: str) -> Dict:
        cmd_lower = comando.lower()
        result = {}

        if "show version" in cmd_lower:
            result["inventory"] = self._parse_show_version(contenido)

        elif "show running-config" in cmd_lower or "show startup-config" in cmd_lower:
            result["security"] = self._parse_security_from_config(contenido)
            result["inventory"] = result.get("inventory") or {}
            hn = self._extract_field(contenido, r'^hostname\s+(\S+)')
            if hn:
                result["inventory"]["hostname"] = hn

        elif "show interfaces" in cmd_lower and "status" in cmd_lower:
            result["interfaces"] = self._parse_interfaces_status(contenido)

        elif "show interfaces" in cmd_lower and "trunk" in cmd_lower:
            result["vlans"] = self._parse_interfaces_trunk(contenido)

        elif "show ip interface brief" in cmd_lower:
            result["interfaces"] = self._parse_ip_int_brief(contenido)

        elif "show vlan" in cmd_lower:
            result["vlans"] = self._parse_vlan_brief(contenido)

        elif "show spanning-tree" in cmd_lower:
            result["stp"] = self._parse_spanning_tree(contenido)

        elif "show ip route" in cmd_lower:
            result["routing"] = self._parse_ip_route(contenido)

        elif "show logging" in cmd_lower:
            result["health"] = self._parse_logging(contenido)

        elif "show cdp neighbors" in cmd_lower:
            result["neighbors"] = self._parse_cdp_neighbors(contenido)

        elif "show lldp neighbors" in cmd_lower:
            result["neighbors"] = self._parse_lldp_neighbors(contenido)

        elif "show inventory" in cmd_lower:
            result["inventory"] = self._parse_inventory(contenido)

        elif "show environment" in cmd_lower:
            result["health"] = self._parse_environment(contenido)

        elif "show process cpu" in cmd_lower:
            result["health"] = result.get("health") or {}
            cpu = self._extract_field(contenido, r'CPU utilization for five seconds:\s*(\d+%)')
            if cpu:
                result["health"]["cpu"] = cpu

        elif "show memory" in cmd_lower:
            result["health"] = result.get("health") or {}
            mem = self._extract_field(contenido, r'Total\s*:\s*(\d+)')
            if mem:
                result["health"]["memoria_uso"] = mem

        return result

    def _parse_show_version(self, content: str) -> Dict:
        model = self._extract_field(content, r'Cisco\s+(\S+)\s+.*revision')
        if not model:
            model = self._extract_field(content, r'cisco\s+(\S+)\s+\(')
        if not model:
            model = self._extract_field(content, r'cisco\s+(\S+)\s+Chassis')
        serial = self._extract_field(content, r'System Serial Number\s*:\s*(\S+)')
        if not serial:
            serial = self._extract_field(content, r'Processor board ID\s*(\S+)')
        version = self._extract_field(content, r'Version\s+([\d\.\(\)\w]+)')
        if not version:
            version = self._extract_field(content, r'Cisco IOS Software.*Version\s+([\d\.\(\)\w]+)')
        image = self._extract_field(content, r'System image file is\s*"?(\S+)"?')
        uptime = self._extract_field(content, r'(.+?)\s+uptime\s+is\s+(.+)')
        mem = self._extract_field(content, r'(\d+[KkMmGgBb]+)\s+bytes\s+of\s+(physical|processor)\s+memory')
        return {
            "modelo": model or "",
            "serial": serial or "",
            "version_software": version or "",
            "imagen_boot": image or "",
            "uptime": uptime or "",
            "memoria": mem or "",
        }

    def _parse_security_from_config(self, content: str) -> Dict:
        telnet = bool(re.search(r'transport input\s+.*telnet', content, re.IGNORECASE))
        ssh_re = self._extract_field(content, r'ip ssh version\s+(\d+)')
        http = bool(re.search(r'ip http server\s*$', content, re.MULTILINE | re.IGNORECASE))
        https = bool(re.search(r'ip http secure-server', content, re.IGNORECASE))
        aaa = bool(re.search(r'aaa new-model', content, re.IGNORECASE))
        vty_lines = self._extract_field(content, r'line vty\s+(\d+\s+\d+)')
        transport = self._extract_field(content, r'transport input\s+(.+)$', flags=re.MULTILINE | re.IGNORECASE)
        snmp_comms = '; '.join(self._extract_all_fields(content, r'snmp-server community\s+(\S+)', re.IGNORECASE))
        snmp_ver = self._extract_field(content, r'snmp-server.*version\s+(\S+)', flags=re.IGNORECASE)
        ntp = '; '.join(self._extract_all_fields(content, r'ntp server\s+(\S+)', re.IGNORECASE))
        logging_serv = '; '.join(self._extract_all_fields(content, r'logging\s+(\d+\.\d+\.\d+\.\d+)', re.IGNORECASE))
        banners = '; '.join(self._extract_all_fields(content, r'banner\s+(\w+)', re.IGNORECASE))
        acl_vty = self._extract_field(content, r'access-class\s+(\S+)', flags=re.MULTILINE | re.IGNORECASE)
        return {
            "vty_lines": vty_lines or "",
            "transport_input": transport or "",
            "ssh_version": ssh_re or "",
            "telnet_enabled": telnet,
            "snmp_communities": snmp_comms,
            "snmp_version": snmp_ver or "",
            "aaa_enabled": aaa,
            "ntp_servers": ntp,
            "logging_servers": logging_serv,
            "http_server": http,
            "https_server": https,
            "banners": banners,
            "acl_vty": acl_vty or "",
        }

    def _parse_interfaces_status(self, content: str) -> List[Dict]:
        interfaces = []
        for line in content.split('\n'):
            m = re.match(r'^(\S+(/\d+)*)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+(?:-\w+)?)\s+(.+)?', line.strip())
            if m:
                interfaces.append({
                    "nombre": m.group(1),
                    "estado_admin": m.group(3),
                    "estado_oper": m.group(4),
                    "vlan": m.group(6),
                    "duplex": m.group(5),
                    "speed": m.group(7) if m.group(7) else "",
                })
        return interfaces

    def _parse_ip_int_brief(self, content: str) -> List[Dict]:
        interfaces = []
        started = False
        for line in content.split('\n'):
            if 'Interface' in line and 'IP-Address' in line:
                started = True
                continue
            if not started:
                continue
            if not line.strip() or re.match(r'^\s*-+', line):
                continue
            parts = re.split(r'\s+', line.strip())
            if len(parts) >= 4:
                interfaces.append({
                    "nombre": parts[0],
                    "estado_admin": parts[-2] if len(parts) >= 5 else "",
                    "estado_oper": parts[-1] if len(parts) >= 5 else parts[-1],
                })
        return interfaces

    def _parse_vlan_brief(self, content: str) -> List[Dict]:
        vlans = []
        started = False
        for line in content.split('\n'):
            if re.match(r'^VLAN\s+Name', line, re.IGNORECASE):
                started = True
                continue
            if not started or re.match(r'^-+', line):
                continue
            if not line.strip():
                continue
            m = re.match(r'^(\d+)\s+(\S+)\s+(\S+)\s+(.*)', line)
            if m:
                vlans.append({"vlan_id": m.group(1), "nombre": m.group(2), "estado": m.group(3), "puertos": m.group(4).strip()})
        return vlans

    def _parse_interfaces_trunk(self, content: str) -> List[Dict]:
        vlans = []
        port = ""
        for line in content.split('\n'):
            m = re.match(r'^(\S+(/\d+)*)\s+(\S+)', line.strip())
            if m:
                port = m.group(1)
            native = re.search(r'native vlan\s+(\d+)', line, re.IGNORECASE)
            if native and port:
                vlans.append({"vlan_id": native.group(1), "native_vlan": native.group(1), "mode": "trunk"})
            allowed = re.search(r'Vlans allowed:\s*(\S+)', line, re.IGNORECASE)
            if allowed and port:
                vlans.append({"vlan_id": "0", "allowed_vlans": allowed.group(1), "mode": "trunk"})
        return vlans

    def _parse_spanning_tree(self, content: str) -> List[Dict]:
        entries = []
        for line in content.split('\n'):
            m = re.match(r'^\s*vlan\s+(\d+)', line, re.IGNORECASE)
            if m:
                entries.append({"vlan_instancia": m.group(1), "root_bridge": "", "priority": ""})
        return entries

    def _parse_ip_route(self, content: str) -> List[Dict]:
        routes = []
        for line in content.split('\n'):
            line = line.strip()
            m = re.match(r'^(S|C|O|D|B|R|i|E1|E2)\s+(\S+(?:/\d+)?)\s+\[.*\]\s+via\s+(\S+)', line)
            if m:
                routes.append({"protocolo": m.group(1), "destino": m.group(2), "next_hop": m.group(3), "tipo": "dynamic"})
            if '0.0.0.0/0' in line or 'default' in line.lower():
                routes.append({"protocolo": "S", "destino": "0.0.0.0/0", "next_hop": "", "tipo": "default"})
        return routes

    def _parse_logging(self, content: str) -> Dict:
        return {
            "logs_criticos": content[:500],
            "reloads": self._extract_field(content, r'(\d+ reload(s)?)', flags=re.IGNORECASE),
        }

    def _parse_inventory(self, content: str) -> Dict:
        return {
            "modelo": self._extract_field(content, r'PID:\s*(\S+)'),
            "serial": self._extract_field(content, r'SN:\s*(\S+)'),
        }

    def _parse_environment(self, content: str) -> Dict:
        return {
            "temperatura": self._extract_field(content, r'(Temperature|Temp).*?(\d+\s*C)'),
            "fuente_poder": self._extract_field(content, r'Power Supply.*?(OK|FAIL|Not Present)'),
            "ventiladores": self._extract_field(content, r'Fan.*?(OK|FAIL)'),
        }

    # ─── CDP Parser (handles BOTH detail/block format AND table format) ───

    def _parse_cdp_neighbors(self, content: str) -> List[Dict]:
        neighbors = []
        # Detect format: table (no colons) vs detail (colons)
        if re.search(r'Device[ \t]+ID[ \t]*:', content, re.IGNORECASE):
            # BLOCK format (detail)
            blocks = re.split(r'\n\s*-{5,}\s*\n', content)
            if len(blocks) < 2:
                blocks = [b for b in content.split('\n\n') if b.strip()]
            for block in blocks:
                dev_id = self._extract_field(block, r'Device[ \t]+ID[ \t]*:[ \t]*(.+)', flags=re.IGNORECASE)
                if not dev_id:
                    continue
                raw_iface = self._extract_field(block, r'Interface[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
                if raw_iface:
                    raw_iface = raw_iface.rstrip(',')
                port = self._extract_field(block, r'Port[ \t]+ID[ \t]*\([^)]+\)[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
                if port:
                    port = port.rstrip(',')
                ip = self._extract_field(block, r'IP[ \t]+address[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
                neighbors.append({
                    "neighbor_hostname": dev_id.split('.')[0],
                    "neighbor_ip": ip or "",
                    "local_interface": (raw_iface or ""),
                    "neighbor_interface": (port or ""),
                    "protocol": "cdp",
                })
        else:
            # TABLE format (show cdp neighbors)
            lines = content.split('\n')
            started = False
            i = 0
            while i < len(lines):
                line = lines[i]
                stripped = line.strip()
                if re.search(r'Device[ \t]+ID|Capability', stripped, re.IGNORECASE):
                    started = True
                    i += 1
                    continue
                if not started or not stripped or re.match(r'^[-=]+$', stripped):
                    i += 1
                    continue

                # Wrapped format: device id line, then data line
                wrapped_dev = ""
                if len(re.split(r'\s{2,}', stripped)) == 1 and i + 1 < len(lines):
                    next_line = lines[i + 1].strip()
                    next_cols = re.split(r'\s{2,}', next_line)
                    if next_cols and self._looks_like_interface(next_cols[0]):
                        wrapped_dev = stripped
                        stripped = f"{wrapped_dev}  {next_line}"
                        i += 1

                # Parse columnar output (columns separated by 2+ spaces)
                cols = re.split(r'\s{2,}', stripped)

                dev_id = ""
                local_iface = ""
                remote_port = ""
                platform = ""

                if len(cols) >= 6:
                    dev_id = cols[0].strip().rstrip('.')
                    local_iface = cols[1].strip()
                    remote_port = cols[-1].strip().rstrip(',.')
                    platform = cols[-2].strip()
                elif len(cols) == 5:
                    # Some platforms omit the Platform column
                    dev_id = cols[0].strip().rstrip('.')
                    local_iface = cols[1].strip()
                    remote_port = cols[-1].strip().rstrip(',.')
                elif len(cols) >= 3:
                    # Defensive fallback for irregular spacing
                    dev_id = cols[0].strip().rstrip('.')
                    local_iface = cols[1].strip()
                    remote_port = cols[-1].strip().rstrip(',.')

                if dev_id and self._looks_like_interface(local_iface) and self._looks_like_interface(remote_port):
                    neighbors.append({
                        "neighbor_hostname": dev_id.split('.')[0],
                        "neighbor_platform": platform,
                        "local_interface": local_iface,
                        "neighbor_interface": remote_port,
                        "protocol": "cdp",
                    })
                i += 1
        return neighbors

    # ─── LLDP Parser ───

    def _parse_lldp_neighbors(self, content: str) -> List[Dict]:
        neighbors = []
        blocks = re.split(r'---+\n|^-{3,}', content)
        for block in blocks:
            local_iface = self._extract_field(block, r'Local[ \t]+Intf[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
            if not local_iface:
                local_iface = self._extract_field(block, r'^Interface[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE | re.MULTILINE)
            dev_id = self._extract_field(block, r'System[ \t]+Name[ \t]*:[ \t]*(.+)', flags=re.IGNORECASE)
            if not dev_id:
                dev_id = self._extract_field(block, r'Chassis[ \t]+id[ \t]*:[ \t]*(.+)', flags=re.IGNORECASE)
            if not dev_id:
                continue
            port_id = self._extract_field(block, r'Port[ \t]+id[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
            chassis_mac = self._extract_field(block, r'Chassis[ \t]+id[ \t]*:[ \t]*(.{17})', flags=re.IGNORECASE)
            mgmt_ip = self._extract_field(block, r'Management[ \t]+Addresses[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
            if not mgmt_ip:
                mgmt_ip = self._extract_field(block, r'IPv4[ \t]*:[ \t]*(\S+)', flags=re.IGNORECASE)
            neighbors.append({
                "neighbor_hostname": dev_id.split('.')[0],
                "neighbor_ip": mgmt_ip or "",
                "neighbor_mac": chassis_mac or "",
                "local_interface": (local_iface or ""),
                "neighbor_interface": (port_id or ""),
                "protocol": "lldp",
            })

        # Table format fallback (show lldp neighbors)
        if not neighbors:
            lines = content.split('\n')
            started = False
            for line in lines:
                stripped = line.strip()
                if re.search(r'Device[ \t]+ID|Local[ \t]+Intf|Port[ \t]+ID', stripped, re.IGNORECASE):
                    started = True
                    continue
                if not started or not stripped or re.match(r'^[-=]+$', stripped):
                    continue
                cols = re.split(r'\s{2,}', stripped)
                if len(cols) >= 4:
                    dev_id = cols[0].strip().rstrip(',.')
                    local_iface = cols[1].strip()
                    remote_port = cols[-1].strip().rstrip(',.')
                    neighbors.append({
                        "neighbor_hostname": dev_id.split('.')[0],
                        "local_interface": local_iface,
                        "neighbor_interface": remote_port,
                        "protocol": "lldp",
                    })
        return neighbors
