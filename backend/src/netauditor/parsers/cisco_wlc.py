import re
import logging
from typing import Dict, List
from .base import BaseParser

logger = logging.getLogger(__name__)


class CiscoWLCParser(BaseParser):
    def parse(self, comando: str, contenido: str) -> Dict:
        cmd_lower = comando.lower()
        result = {}

        if "show sysinfo" in cmd_lower:
            result["inventory"] = self._parse_sysinfo(contenido)

        elif "show run-config" in cmd_lower or "show config" in cmd_lower:
            result["security"] = self._parse_config(contenido)

        elif "show ap summary" in cmd_lower:
            result["aps"] = self._parse_ap_summary(contenido)

        elif "show wlan summary" in cmd_lower:
            result["wlans"] = self._parse_wlan_summary(contenido)

        elif "show client summary" in cmd_lower or "show client" in cmd_lower:
            result["health"] = result.get("health") or {}
            total = self._extract_field(contenido, r'Number of Clients\s*:\s*(\d+)')
            if total:
                result["health"]["clientes_totales"] = total

        elif "show advanced" in cmd_lower:
            result["health"] = result.get("health") or {}
            bcast = self._extract_field(contenido, r'Broadcast\s*:\s*(.+)')
            if bcast:
                result["health"]["broadcast_mode"] = bcast

        elif "show ap inventory all" in cmd_lower or "show ap inventory" in cmd_lower:
            result["aps"] = self._parse_ap_inventory(contenido)

        return result

    def _parse_sysinfo(self, content: str) -> Dict:
        model = self._extract_field(content, r'System Name\s*:\s*(.+)')
        if not model:
            model = self._extract_field(content, r'Model\s*:\s*(.+)')
        serial = self._extract_field(content, r'Serial Number\s*:\s*(\S+)')
        version = self._extract_field(content, r'Software Version\s*:\s*(.+)')
        if not version:
            version = self._extract_field(content, r'Product Version\s*:\s*(.+)')
        uptime = self._extract_field(content, r'System Up Time\s*:\s*(.+)')
        if not uptime:
            uptime = self._extract_field(content, r'Up Time\s*:\s*(.+)')
        return {
            "modelo": model or "",
            "serial": serial or "",
            "version_software": version or "",
            "uptime": uptime or "",
        }

    def _parse_config(self, content: str) -> Dict:
        telnet = bool(re.search(r'telnet\s+enable', content, re.IGNORECASE))
        ssh = self._extract_field(content, r'ssh\s+version\s+(\d+)', flags=re.IGNORECASE)
        snmp_comms = '; '.join(self._extract_all_fields(
            content, r'(?:snmp-server community|snmp community)\s+(\S+)', re.IGNORECASE
        ))
        aaa = bool(re.search(r'aaa authentication', content, re.IGNORECASE))
        ntp = '; '.join(self._extract_all_fields(
            content, r'ntp server\s+(\S+)', re.IGNORECASE
        ))
        logging_serv = '; '.join(self._extract_all_fields(
            content, r'logging\s+\d+\.\d+\.\d+\.\d+', re.IGNORECASE
        ))
        return {
            "ssh_version": ssh or "",
            "telnet_enabled": telnet,
            "snmp_communities": snmp_comms,
            "aaa_enabled": aaa,
            "ntp_servers": ntp,
            "logging_servers": logging_serv,
        }

    def _parse_ap_summary(self, content: str) -> List[Dict]:
        aps = []
        lines = content.split('\n')
        header_found = False
        for line in lines:
            if re.search(r'AP\s+Name|Name\s+Model', line, re.IGNORECASE):
                header_found = True
                continue
            if not header_found:
                continue
            stripped = line.strip()
            if not stripped or re.match(r'^[-=]+$', stripped):
                continue
            parts = stripped.split()
            if len(parts) >= 4:
                ap = {"nombre": parts[0], "estado": ""}
                for p in parts[1:]:
                    if re.match(r'^\d+\.\d+\.\d+\.\d+$', p):
                        ap["direccion_ip"] = p
                    elif re.match(r'^[0-9a-fA-F]{4}\.[0-9a-fA-F]{4}\.[0-9a-fA-F]{4}$', p):
                        ap["direccion_mac"] = p
                    elif re.match(r'^\d+$', p):
                        ap["clientes_conectados"] = int(p)
                if re.search(r'Registered|Enabled|Up', stripped, re.IGNORECASE):
                    ap["estado"] = "Registered"
                elif re.search(r'Disconnect|Down|Offline', stripped, re.IGNORECASE):
                    ap["estado"] = "Disconnected"
                aps.append(ap)
        return aps

    def _parse_wlan_summary(self, content: str) -> List[Dict]:
        wlans = []
        lines = content.split('\n')
        header_found = False
        for line in lines:
            if re.search(r'WLAN\s+ID|WLAN\s+Profile|SSID', line, re.IGNORECASE):
                header_found = True
                continue
            if not header_found:
                continue
            stripped = line.strip()
            if not stripped or re.match(r'^[-=]+$', stripped):
                continue
            m_id = re.match(r'^(\d+)\s', stripped)
            if not m_id:
                continue
            wlan = {
                "wlan_id": m_id.group(1),
                "ssid": "",
                "estado": "",
                "seguridad": "",
                "vlan_id": "",
                "broadcast_ssid": True,
            }
            rest = stripped[m_id.end():].strip()
            parts = rest.split()
            if parts:
                wlan["ssid"] = parts[0]
            if "Enabled" in stripped or "Up" in stripped:
                wlan["estado"] = "Enabled"
            elif "Disabled" in stripped or "Down" in stripped:
                wlan["estado"] = "Disabled"
            if "WPA2" in stripped:
                wlan["seguridad"] = "WPA2"
            elif "WPA3" in stripped:
                wlan["seguridad"] = "WPA3"
            elif "WPA" in stripped:
                wlan["seguridad"] = "WPA"
            elif "802.1X" in stripped or "dot1x" in stripped:
                wlan["seguridad"] = "802.1X"
            elif "Open" in stripped:
                wlan["seguridad"] = "Open"
            if "Broadcast" in stripped or "SSID" in stripped:
                wlan["broadcast_ssid"] = "Broadcast" in stripped or "SSID" in stripped
            vlan_m = re.search(r'VLAN\s*ID\s*(\d+)', stripped, re.IGNORECASE)
            if vlan_m:
                wlan["vlan_id"] = vlan_m.group(1)
            wlans.append(wlan)
        return wlans

    def _parse_ap_inventory(self, content: str) -> List[Dict]:
        aps = []
        for block in re.split(r'\n\s*\n', content):
            name = self._extract_field(block, r'(?:AP|Name)\s*:\s*(.+)', flags=re.IGNORECASE)
            if not name:
                continue
            ap = {
                "nombre": name,
                "modelo": self._extract_field(block, r'Model\s*:\s*(.+)', flags=re.IGNORECASE),
                "serial": self._extract_field(block, r'Serial\s*:\s*(\S+)', flags=re.IGNORECASE),
                "direccion_ip": self._extract_field(block, r'IP\s*:\s*(\S+)', flags=re.IGNORECASE),
                "direccion_mac": self._extract_field(block, r'MAC\s*:\s*(\S+)', flags=re.IGNORECASE),
                "version_software": self._extract_field(block, r'Version\s*:\s*(.+)', flags=re.IGNORECASE),
                "pais": self._extract_field(block, r'Country\s*:\s*(.+)', flags=re.IGNORECASE),
            }
            aps.append(ap)
        return aps
