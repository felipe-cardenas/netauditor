import logging
import re
from typing import Dict, List

from ..parsers.base import BaseParser
from ..parsers.cisco_ios import CiscoIOSParser
from ..parsers.cisco_iosxe import CiscoIOSXEParser
from ..parsers.cisco_nxos import CiscoNXOSParser
from ..parsers.cisco_wlc import CiscoWLCParser
from ..parsers.generic import GenericParser

logger = logging.getLogger(__name__)


class ParserEngine:
    PARSER_MAP = {
        "Cisco IOS": CiscoIOSParser,
        "Cisco IOS-XE": CiscoIOSXEParser,
        "Cisco NX-OS": CiscoNXOSParser,
        "Cisco WLC": CiscoWLCParser,
    }

    def __init__(self):
        self.parsers = {}

    def get_parser(self, plataforma: str) -> BaseParser:
        if plataforma not in self.parsers:
            parser_cls = self.PARSER_MAP.get(plataforma, GenericParser)
            self.parsers[plataforma] = parser_cls()
        return self.parsers[plataforma]

    def parse_command(self, plataforma: str, comando: str, contenido: str) -> Dict:
        parser = self.get_parser(plataforma)
        parsed = parser.parse(comando, contenido)
        logger.debug("Parsed %s (%s): %d fields", comando, plataforma, len(parsed))
        return parsed

    def parse_all(self, platform: str, command_blocks: List[Dict]) -> Dict:
        parser = self.get_parser(platform)
        cdp_lldp_fallback = CiscoIOSParser()
        result = {
            "inventory": None,
            "interfaces": [],
            "vlans": [],
            "stp": [],
            "routing": [],
            "security": None,
            "health": None,
            "aps": [],
            "wlans": [],
            "neighbors": [],
        }

        for block in command_blocks:
            cmd = block.get("comando", "")
            content = block.get("contenido", "")

            if cmd:
                parsed = parser.parse(cmd, content)
                parser.merge(result, parsed)

            # Fallback: parse CDP/LLDP by content even when command detection fails
            # or when platform parser does not implement neighbors parsing.
            content_lower = content.lower()
            has_cdp_detail = bool(re.search(r"device[ \t]+id[ \t]*:", content, re.IGNORECASE))
            has_cdp_table = bool(re.search(r"device[ \t]+id.*capability", content, re.IGNORECASE))
            has_lldp_detail = bool(re.search(r"system[ \t]+name[ \t]*:", content, re.IGNORECASE) and
                                   re.search(r"local[ \t]+intf[ \t]*:", content, re.IGNORECASE))
            has_lldp_table = bool(re.search(r"device[ \t]+id.*local[ \t]+intf.*port[ \t]+id", content_lower, re.IGNORECASE))

            if has_cdp_detail or has_cdp_table:
                parser.merge(result, {"neighbors": cdp_lldp_fallback._parse_cdp_neighbors(content)})
            if has_lldp_detail or has_lldp_table:
                parser.merge(result, {"neighbors": cdp_lldp_fallback._parse_lldp_neighbors(content)})

        return result
