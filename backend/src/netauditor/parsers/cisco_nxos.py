import re
import logging
from typing import Dict, List
from .base import BaseParser

logger = logging.getLogger(__name__)


class CiscoNXOSParser(BaseParser):
    def parse(self, comando: str, contenido: str) -> Dict:
        cmd_lower = comando.lower()
        result = {}

        if "show version" in cmd_lower:
            result["inventory"] = self._parse_show_version(contenido)

        elif "show running-config" in cmd_lower:
            result["security"] = self._parse_security_from_config(contenido)

        elif "show interface" in cmd_lower and "status" not in cmd_lower:
            result["interfaces"] = self._parse_interface(contenido)

        elif "show ip interface brief" in cmd_lower or "show ip int brief" in cmd_lower:
            result["interfaces"] = self._parse_ip_int_brief(contenido)

        elif "show vlan" in cmd_lower:
            result["vlans"] = self._parse_vlan(contenido)

        elif "show spanning-tree" in cmd_lower:
            result["stp"] = self._parse_spanning_tree(contenido)

        elif "show ip route" in cmd_lower:
            result["routing"] = self._parse_ip_route(contenido)

        return result

    def _parse_show_version(self, content: str) -> Dict:
        model = self._extract_field(content, r'cisco\s+(\S+)\s+chassis')
        if not model:
            model = self._extract_field(content, r'(N[3579]K?-\S+)')

        serial = self._extract_field(content, r'Processor ID\s*:\s*(\S+)')
        version = self._extract_field(content, r'system:\s*version\s*([\d\.\(\)\w]+)')
        if not version:
            version = self._extract_field(content, r'NX-OS.*Version\s+([\d\.\(\)\w]+)')
        uptime = self._extract_field(content, r'uptime\s+(.+)')
        mem = self._extract_field(content, r'(\d+)\s+MB\s+Memory')

        return {
            "modelo": model or "",
            "serial": serial or "",
            "version_software": version or "",
            "imagen_boot": "",
            "uptime": uptime or "",
            "memoria": mem or "",
        }

    def _parse_security_from_config(self, content: str) -> Dict:
        telnet = bool(re.search(r'line\s+vty.*telnet', content, re.IGNORECASE | re.DOTALL))
        ssh = self._extract_field(content, r'ssh\s+version\s+(\d+)', flags=re.IGNORECASE)
        aaa = bool(re.search(r'aaa authentication login', content, re.IGNORECASE))
        snmp_comms = '; '.join(self._extract_all_fields(
            content, r'snmp-server community\s+(\S+)', re.IGNORECASE
        ))

        return {
            "ssh_version": ssh,
            "telnet_enabled": telnet,
            "aaa_enabled": aaa,
            "snmp_communities": snmp_comms,
        }

    def _parse_interface(self, content: str) -> List[Dict]:
        interfaces = []
        lines = content.split('\n')
        i = 0
        while i < len(lines):
            line = lines[i].strip()
            m = re.match(r'^interface\s+(\S+)', line, re.IGNORECASE)
            if m:
                iface = {"nombre": m.group(1)}
                i += 1
                while i < len(lines) and not re.match(r'^interface\s', lines[i].strip(), re.IGNORECASE):
                    sub = lines[i].strip()
                    if 'description' in sub.lower():
                        iface["descripcion"] = self._extract_field(sub, r'description\s+(.+)', flags=re.IGNORECASE)
                    if 'speed' in sub.lower():
                        iface["speed"] = self._extract_field(sub, r'speed\s+(\d+)', flags=re.IGNORECASE)
                    if 'duplex' in sub.lower():
                        iface["duplex"] = self._extract_field(sub, r'duplex\s+(\S+)', flags=re.IGNORECASE)
                    if 'switchport' in sub.lower():
                        iface["modo"] = "switchport"
                    if re.search(r'(no\s+)?shutdown', sub, re.IGNORECASE):
                        iface["estado_admin"] = "down" if sub.lower().startswith("no") else "up"
                    i += 1
                interfaces.append(iface)
            i += 1
        return interfaces

    def _parse_ip_int_brief(self, content: str) -> List[Dict]:
        interfaces = []
        for line in content.split('\n'):
            parts = line.strip().split()
            if len(parts) >= 6 and parts[1].count('.') >= 2:
                interfaces.append({
                    "nombre": parts[0],
                    "estado_admin": parts[4],
                    "estado_oper": parts[5],
                })
        return interfaces

    def _parse_vlan(self, content: str) -> List[Dict]:
        vlans = []
        started = False
        for line in content.split('\n'):
            if re.match(r'^\d+\s+\S+', line.strip()) and started:
                parts = line.strip().split(None, 2)
                if len(parts) >= 2:
                    vlans.append({
                        "vlan_id": parts[0],
                        "nombre": parts[1],
                        "estado": parts[2] if len(parts) > 2 else "",
                    })
            if 'VLAN Name' in line:
                started = True
        return vlans

    def _parse_spanning_tree(self, content: str) -> List[Dict]:
        entries = []
        for line in content.split('\n'):
            m = re.match(r'^\s*VLAN\s+(\d+)', line, re.IGNORECASE)
            if m:
                entries.append({
                    "vlan_instancia": m.group(1),
                    "root_bridge": "",
                    "priority": "",
                })
            m2 = re.match(r'^\s*Instance\s+(\d+)', line, re.IGNORECASE)
            if m2:
                entries.append({
                    "vlan_instancia": f"MST{m2.group(1)}",
                    "root_bridge": "",
                })
        return entries

    def _parse_ip_route(self, content: str) -> List[Dict]:
        routes = []
        for line in content.split('\n'):
            line = line.strip()
            m = re.match(r'^(0\.0\.0\.0/0|default)', line)
            if m:
                routes.append({
                    "protocolo": "S",
                    "destino": "0.0.0.0/0",
                    "next_hop": "",
                    "tipo": "default",
                })
            m2 = re.match(r'^[OSBDER]\s+\S', line)
            if m2:
                parts = line.split()
                if len(parts) >= 4:
                    routes.append({
                        "protocolo": parts[0],
                        "destino": parts[1],
                        "next_hop": parts[-1],
                        "tipo": "dynamic",
                    })
        return routes
