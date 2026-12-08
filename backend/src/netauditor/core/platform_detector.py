import re
import logging
from typing import Tuple

logger = logging.getLogger(__name__)


class PlatformDetector:
    PLATFORM_PATTERNS = {
        "Cisco NX-OS": [
            r'Cisco Nexus Operating System \(NX-OS\)',
            r'NX-OS[:\s]',
            r'cisco Nexus\d',
            r'show vpc',
            r'show feature',
            r'feature\s+\w+',
            r'N5K|N6K|N7K|N9K',
            r'Nexus \d+',
        ],
        "Cisco IOS-XE": [
            r'Cisco IOS XE Software',
            r'Cisco IOS-XE[:\s]',
            r'packages\.conf',
            r'INSTALL mode',
            r'iosxe',
            r'C9\d{3}',
            r'Catalyst 9\d{2,3}',
            r'ASR100[012]',
            r'ISR44[0-9]\d|ISR45[0-9]\d',
            r'CSR1000V',
        ],
        "Cisco IOS": [
            r'Cisco IOS Software',
            r'Cisco Internetwork Operating System',
            r'ROM:.*IOS',
            r'System image file is.*\.bin',
            r'cisco\s+\S+\s+\(.*\)',
        ],
        "Cisco WLC": [
            r'Cisco Controller',
            r'Cisco Wireless Controller',
            r'WLC\s+\d+',
            r'Air CTV',
            r'Boot Version.*WLC',
            r'AP Policies',
            r'Number of APs',
            r'WLAN ID',
        ],
    }

    SWITCH_PATTERNS = [
        r'Switch Ports',
        r'vlan\s+\d+',
        r'show vlan',
        r'Port-channel',
        r'show interfaces trunk',
        r'Catalyst\s+\d+',
        r'WS-C',
        r'C9\d{3}',
        r'show mac address-table',
        r'spanning-tree',
    ]

    WLC_PATTERNS = PLATFORM_PATTERNS["Cisco WLC"]

    ROUTER_PATTERNS = [
        r'router ospf',
        r'router bgp',
        r'router eigrp',
        r'show ip route',
        r'ip route\s+',
        r'ISR\d{4}',
        r'ASR\d{3,4}',
        r'redistribute',
        r'neighbor\s+\d+\.\d+\.\d+\.\d+',
        r'ip forward-protocol',
    ]

    @staticmethod
    def detect(content: str, hostname: str = "") -> Tuple[str, str, str]:
        for plat, patterns in PlatformDetector.PLATFORM_PATTERNS.items():
            for pat in patterns:
                if re.search(pat, content, re.IGNORECASE):
                    logger.debug("Platform %s detected via pattern: %s", plat, pat)
                    return plat, "alta", pat

        if re.search(r'Cisco', content, re.IGNORECASE):
            return "Cisco IOS", "media", "generic_cisco"

        if re.search(r'(?:Device ID|Interface:\s*\S+,\s*Port ID)', content, re.IGNORECASE):
            return "Cisco IOS", "media", "cdp_content"

        return "unknown", "baja", "none"

    @staticmethod
    def detect_device_type(content: str, platform: str = "") -> Tuple[str, str]:
        if "NX-OS" in platform:
            wlc_hints = PlatformDetector._count_patterns(content, PlatformDetector.WLC_PATTERNS)
            if wlc_hints >= 3:
                return "WLC", "media"
            switch_hints = PlatformDetector._count_patterns(content, PlatformDetector.SWITCH_PATTERNS)
            router_hints = PlatformDetector._count_patterns(content, PlatformDetector.ROUTER_PATTERNS)
            if "vpc" in content.lower() or "feature" in content.lower():
                switch_hints += 2
            if router_hints > switch_hints:
                return "router", "media"
            return "switch", "alta" if switch_hints > 0 else "media"

        wlc_score = PlatformDetector._count_patterns(content, PlatformDetector.WLC_PATTERNS)
        if wlc_score >= 3:
            return "WLC", "alta"

        switch_score = PlatformDetector._count_patterns(content, PlatformDetector.SWITCH_PATTERNS)
        router_score = PlatformDetector._count_patterns(content, PlatformDetector.ROUTER_PATTERNS)

        if switch_score > router_score and switch_score > 0:
            return "switch", "alta" if switch_score >= 3 else "media"
        elif router_score > switch_score:
            return "router", "alta" if router_score >= 3 else "media"
        elif switch_score > 0 and router_score > 0:
            return "router/switch", "media"

        return "unknown", "baja"

    @staticmethod
    def _count_patterns(content: str, patterns: list) -> int:
        count = 0
        for pat in patterns:
            try:
                if re.search(pat, content, re.IGNORECASE):
                    count += 1
            except re.error:
                continue
        return count
