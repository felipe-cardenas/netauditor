import re
import logging
from typing import Dict, List
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)


class BaseParser(ABC):
    @abstractmethod
    def parse(self, comando: str, contenido: str) -> Dict:
        pass

    def merge(self, result: Dict, parsed: Dict):
        for key in ("inventory", "security", "health"):
            if parsed.get(key) and not result.get(key):
                result[key] = parsed[key]
            elif parsed.get(key) and result.get(key):
                result[key].update(parsed[key])

        for key in ("interfaces", "vlans", "stp", "routing", "aps", "wlans", "neighbors"):
            if parsed.get(key):
                if key not in result:
                    result[key] = []
                existing_identifiers = set()
                for item in result[key]:
                    if "nombre" in item:
                        existing_identifiers.add(item["nombre"])
                    elif "wlan_id" in item:
                        existing_identifiers.add(item["wlan_id"])
                    elif "neighbor_hostname" in item:
                        existing_identifiers.add(item["neighbor_hostname"] + "|" + item.get("local_interface", ""))
                    elif "vlan_id" in item:
                        existing_identifiers.add(item["vlan_id"])

                for item in parsed[key]:
                    if "neighbor_hostname" in item:
                        identifier = item["neighbor_hostname"] + "|" + item.get("local_interface", "")
                    else:
                        identifier = item.get("nombre") or item.get("wlan_id") or item.get("vlan_id") or ""
                    if identifier not in existing_identifiers:
                        result[key].append(item)
                        existing_identifiers.add(identifier)

    def _extract_field(self, content: str, pattern: str, group: int = 1, flags=re.MULTILINE | re.IGNORECASE) -> str:
        m = re.search(pattern, content, flags)
        if m:
            return m.group(group).strip()
        return ""

    def _extract_all_fields(self, content: str, pattern: str, flags=re.MULTILINE | re.IGNORECASE) -> List[str]:
        return re.findall(pattern, content, flags)
