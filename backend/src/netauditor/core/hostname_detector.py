import re
import logging
from typing import Optional, Tuple

logger = logging.getLogger(__name__)


class HostnameDetector:
    STRATEGIES = [
        "hostname_command",
        "prompt_pattern",
        "uptime_line",
        "syslog_header",
        "config_line",
        "hostname_banner",
    ]

    @staticmethod
    def normalize(raw: str) -> str:
        raw = raw.strip()
        raw = re.sub(r'[#>].*', '', raw)
        raw = raw.strip()
        raw = re.sub(r'\s+', '', raw)
        # Strip domain suffix (everything after first dot) for FQDNs
        dot_pos = raw.find('.')
        if dot_pos > 0 and not re.match(r'^\d+\.\d+\.\d+\.\d+$', raw):
            raw = raw[:dot_pos]
        return raw

    @staticmethod
    def detect(content: str) -> Tuple[str, str, str, str, str]:
        strategies = [
            ("alta", HostnameDetector._from_hostname_command, content),
            ("alta", HostnameDetector._from_prompt_pattern, content),
            ("alta", HostnameDetector._from_uptime_line, content),
            ("media", HostnameDetector._from_syslog_header, content),
            ("media", HostnameDetector._from_config_line, content),
            ("baja", HostnameDetector._from_banner, content),
        ]

        for confidence, strategy_fn, source in strategies:
            result = strategy_fn(source)
            if result:
                raw_hostname, evidence = result
                normalized = HostnameDetector.normalize(raw_hostname)
                if normalized and HostnameDetector._is_valid(normalized):
                    logger.debug("Detected hostname=%s (norm=%s, conf=%s, strategy=%s)",
                                 raw_hostname, normalized, confidence, strategy_fn.__name__)
                    return normalized, confidence, strategy_fn.__name__, evidence, raw_hostname

        return "unknown", "baja", "none", "", ""

    @staticmethod
    def _is_valid(name: str) -> bool:
        if len(name) < 2:
            return False
        if re.match(r'^\d+$', name):
            return False
        if name.lower() in ("unknown", "none", "null", "default", "cisco"):
            return False
        return True

    @staticmethod
    def _from_hostname_command(content: str) -> Optional[Tuple[str, str]]:
        m = re.search(r'^hostname\s+(\S+)', content, re.MULTILINE)
        if m:
            return m.group(1), f"hostname {m.group(1)}"
        return None

    @staticmethod
    def _from_prompt_pattern(content: str) -> Optional[Tuple[str, str]]:
        lines = content.split('\n')
        for line in lines:
            line = line.strip()
            m = re.match(r'^([\w\-]+)[#>]', line)
            if m:
                prompt = m.group(1)
                if prompt:
                    return prompt, f"Prompt: {line}"
        return None

    @staticmethod
    def _from_uptime_line(content: str) -> Optional[Tuple[str, str]]:
        m = re.search(r'^([\w\-]+)\s+uptime\s+is', content, re.MULTILINE)
        if m:
            return m.group(1), f"{m.group(1)} uptime is ..."
        return None

    @staticmethod
    def _from_syslog_header(content: str) -> Optional[Tuple[str, str]]:
        m = re.search(r'^([\w\-]+)\s+\d+:\d+:\d+\.\d+\s+\w+:', content, re.MULTILINE)
        if m:
            return m.group(1), f"syslog: {m.group(0)}"
        return None

    @staticmethod
    def _from_config_line(content: str) -> Optional[Tuple[str, str]]:
        m = re.search(r'^(\S+)#(?:show|conf|copy|wr|ping|telnet|ssh)', content, re.MULTILINE)
        if m:
            return m.group(1), f"config prompt: {m.group(0)}"
        return None

    @staticmethod
    def _from_banner(content: str) -> Optional[Tuple[str, str]]:
        m = re.search(r'banner\s+(\w+)\s+\^C\s*([\w\-]+)', content, re.I)
        if m:
            return m.group(2), f"banner: {m.group(0)}"
        return None
