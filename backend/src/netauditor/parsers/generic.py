import re
import logging
from typing import Dict
from .base import BaseParser

logger = logging.getLogger(__name__)


class GenericParser(BaseParser):
    def parse(self, comando: str, contenido: str) -> Dict:
        result = {}

        if "version" in comando.lower():
            result["inventory"] = self._try_parse_generic_version(contenido)

        elif "config" in comando.lower():
            result["security"] = self._try_parse_generic_config(contenido)

        return result

    def _try_parse_generic_version(self, content: str) -> Dict:
        model = self._extract_field(content, r'(?:Model|Product|Chassis)\s*:?\s*(.+)')
        serial = self._extract_field(content, r'(?:Serial|SN)\s*:?\s*(\S+)')
        version = self._extract_field(content, r'(?:Version|Software)\s*:?\s*(.+)')
        uptime = self._extract_field(content, r'(?:Uptime|Up Time)\s*:?\s*(.+)')

        return {
            "modelo": model or "",
            "serial": serial or "",
            "version_software": version or "",
            "uptime": uptime or "",
        }

    def _try_parse_generic_config(self, content: str) -> Dict:
        snmp = '; '.join(self._extract_all_fields(
            content, r'(?:snmp-server community|snmp community)\s+(\S+)', re.IGNORECASE
        ))
        return {
            "snmp_communities": snmp,
        }
