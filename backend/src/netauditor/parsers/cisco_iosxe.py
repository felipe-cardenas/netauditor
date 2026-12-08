import re
import logging
from typing import Dict, List
from .cisco_ios import CiscoIOSParser

logger = logging.getLogger(__name__)


class CiscoIOSXEParser(CiscoIOSParser):
    def _parse_show_version(self, content: str) -> Dict:
        base_inv = super()._parse_show_version(content)
        xe_version = self._extract_field(
            content, r'Cisco IOS XE Software, Version\s+([\d\.\(\)\w]+)'
        )
        if xe_version:
            base_inv["version_software"] = f"IOS-XE {xe_version}"
        license_ = self._extract_field(content, r'license level:\s*(\S+)', flags=re.IGNORECASE)
        if not license_:
            license_ = self._extract_field(content, r'Technology Package:\s*(\S+)', flags=re.IGNORECASE)
        if license_:
            base_inv["licencia"] = license_
        return base_inv

    def _parse_security_from_config(self, content: str) -> Dict:
        base_sec = super()._parse_security_from_config(content)
        zone_based = bool(re.search(r'zone security', content, re.IGNORECASE))
        if zone_based:
            base_sec["aaa_enabled"] = base_sec["aaa_enabled"] or zone_based
        return base_sec

    def parse(self, comando: str, contenido: str) -> Dict:
        cmd_lower = comando.lower()
        result = super().parse(comando, contenido)

        if "show license" in cmd_lower:
            result["inventory"] = result.get("inventory") or {}
            lic = self._extract_field(contenido, r'License Type:\s*(\S+)', flags=re.IGNORECASE)
            if lic:
                result["inventory"]["licencia"] = lic

        # Embedded wireless on Catalyst 9000
        if "show ap summary" in cmd_lower or "show ap" in cmd_lower:
            result["aps"] = self._parse_xe_ap_summary(contenido)

        if "show wlan summary" in cmd_lower:
            result["wlans"] = self._parse_xe_wlan_summary(contenido)

        if "show wireless client summary" in cmd_lower:
            result["health"] = result.get("health") or {}
            total = self._extract_field(contenido, r'Total\s+(\d+)')
            if total:
                result["health"]["clientes_totales"] = total

        return result

    def _parse_xe_ap_summary(self, content: str) -> List[Dict]:
        aps = []
        lines = content.split('\n')
        started = False
        for line in lines:
            if re.search(r'AP\s+Name|Name\s+Model', line, re.IGNORECASE):
                started = True
                continue
            if not started:
                continue
            stripped = line.strip()
            if not stripped or re.match(r'^[-=]+$', stripped):
                continue
            parts = stripped.split()
            if len(parts) >= 3:
                ap = {"nombre": parts[0], "estado": ""}
                for p in parts:
                    if re.match(r'^\d+\.\d+\.\d+\.\d+$', p):
                        ap["direccion_ip"] = p
                    if re.match(r'^[0-9a-fA-F]{4}\.[0-9a-fA-F]{4}\.[0-9a-fA-F]{4}$', p):
                        ap["direccion_mac"] = p
                if "Registered" in stripped or "Enabled" in stripped:
                    ap["estado"] = "Registered"
                elif "Disconnect" in stripped or "Down" in stripped:
                    ap["estado"] = "Disconnected"
                aps.append(ap)
        return aps

    def _parse_xe_wlan_summary(self, content: str) -> List[Dict]:
        wlans = []
        lines = content.split('\n')
        started = False
        for line in lines:
            if re.search(r'WLAN\s+ID|ID\s+Profile', line, re.IGNORECASE):
                started = True
                continue
            if not started:
                continue
            stripped = line.strip()
            if not stripped or re.match(r'^[-=]+$', stripped):
                continue
            m = re.match(r'^(\d+)\s+(\S+)', stripped)
            if m:
                wlan = {
                    "wlan_id": m.group(1),
                    "ssid": m.group(2),
                    "estado": "Enabled" if "Up" in stripped else "Disabled",
                    "seguridad": "",
                }
                if "WPA2" in stripped:
                    wlan["seguridad"] = "WPA2"
                elif "WPA3" in stripped:
                    wlan["seguridad"] = "WPA3"
                elif "Open" in stripped:
                    wlan["seguridad"] = "Open"
                wlans.append(wlan)
        return wlans
