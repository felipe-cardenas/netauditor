import re
import logging
from typing import List, Dict

logger = logging.getLogger(__name__)


class CommandSplitter:
    KNOWN_COMMANDS = [
        "show version", "show running-config", "show startup-config",
        "show interfaces", "show interfaces status", "show interfaces description",
        "show interfaces trunk", "show ip interface brief",
        "show vlan brief", "show vlan", "show spanning-tree",
        "show spanning-tree summary", "show cdp neighbors",
        "show cdp neighbors detail", "show lldp neighbors",
        "show logging", "show ip route", "show ip protocols",
        "show ip ospf neighbor", "show ip bgp summary",
        "show ip eigrp neighbors", "show standby",
        "show vrrp", "show inventory", "show module",
        "show environment", "show process cpu",
        "show memory", "show tech-support",
        "show mac address-table", "show mac address-table aging-time",
        "show etherchannel summary", "show lacp neighbor",
        "show pagp neighbor", "show snmp community",
        "show snmp location", "show ntp associations",
        "show ntp status", "show acl", "show ip access-lists",
        "show users", "show line", "show clock",
        "show banner", "show ip ssh", "show ip domain-name",
        "show license", "show redundancy",
        "show sysinfo", "show run-config",
        "show ap summary", "show ap config general", "show ap config",
        "show ap inventory all", "show ap inventory",
        "show wlan summary", "show client summary", "show client",
        "show advanced", "show rf-profile summary",
        "show wireless client summary", "show wireless",
    ]

    SEPARATOR_PATTERNS = [
        r'#####\s*COMMAND:\s*(.+?)\s*#####',
        r'Command:\s*(.+)',
        r'---\s+([\w\[\]\(\)].+?)\s+---',
        r'=====+\s*(.+?)\s*=====+',
        r'\*{5,}\s*(.+?)\s*\*{5,}',
        r'\++\s*(.+?)\s*\++',
        r'={3,}\s*(show\s+\w[\w\s]+?)\s*={3,}',
        r'^#+\s*(show\s+\w.+)',
        r'^\s*(?:[\w\-]+[#>]\s*)(show\s+\w.+)',
    ]

    @staticmethod
    def split(content: str, default_hostname: str = "") -> List[Dict]:
        blocks = []
        lines = content.split('\n')
        current_block = []
        current_cmd = ""
        current_host = default_hostname
        start_line = 0
        hostname = default_hostname

        for i, line in enumerate(lines):
            try:
                cmd = CommandSplitter._detect_command(line)
            except Exception:
                cmd = ""
            try:
                new_host = CommandSplitter._detect_hostname_change(line)
            except Exception:
                new_host = ""

            if cmd or new_host:
                if current_block and current_cmd:
                    blocks.append(CommandSplitter._make_block(
                        current_cmd, current_host, current_block, start_line, i
                    ))
                current_block = []
                start_line = i
                if cmd:
                    current_cmd = cmd
                if new_host:
                    current_host = new_host

            try:
                cleaned = CommandSplitter._clean_prompt(line)
            except Exception:
                cleaned = line
            current_block.append(cleaned)

        if current_block and current_cmd:
            blocks.append(CommandSplitter._make_block(
                current_cmd, current_host, current_block, start_line, len(lines)
            ))

        if not blocks:
            blocks.append(CommandSplitter._make_block(
                "", hostname, lines, 0, len(lines)
            ))

        return blocks

    @staticmethod
    def _make_block(cmd: str, hostname: str, lines: list, start: int, end: int) -> Dict:
        return {
            "comando": cmd,
            "hostname": hostname,
            "contenido": '\n'.join(lines),
            "linea_inicio": start,
            "linea_fin": end - 1,
            "confianza": "alta" if cmd else "baja",
        }

    @staticmethod
    def _detect_command(line: str) -> str:
        for pattern in CommandSplitter.SEPARATOR_PATTERNS:
            try:
                m = re.match(pattern, line.strip(), re.IGNORECASE)
                if m:
                    raw = m.group(1).strip()
                    return CommandSplitter._normalize_command(raw)
            except (re.error, IndexError):
                continue

        lower = line.strip().lower()
        for cmd in CommandSplitter.KNOWN_COMMANDS:
            if cmd in lower:
                return cmd

        return ""

    @staticmethod
    def _normalize_command(raw: str) -> str:
        try:
            cleaned = re.sub(r'^[\w\-]+[#>]\s*', '', raw)
            return cleaned.strip()
        except re.error:
            return raw.strip()

    @staticmethod
    def _clean_prompt(line: str) -> str:
        try:
            return re.sub(r'^[\w\-]+[#>]\s*', '', line)
        except re.error:
            return line

    @staticmethod
    def _detect_hostname_change(line: str) -> str:
        try:
            m = re.match(r'^([\w\-]+)[#>]', line.strip())
            if m:
                return m.group(1)
        except re.error:
            pass
        return ""
