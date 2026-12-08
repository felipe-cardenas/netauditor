import re
import logging
from typing import Dict

from .hostname_detector import HostnameDetector
from .platform_detector import PlatformDetector
from .command_splitter import CommandSplitter
from ..i18n import t

logger = logging.getLogger(__name__)


class FileClassifier:
    TECH_SUPPORT_PATTERNS = [
        r'show tech-support',
        r'show tech',
        r'tech-support',
    ]

    RUNNING_CONFIG_PATTERNS = [
        r'^!+\s*$',
        r'^version\s+\d+',
        r'^hostname\s+',
        r'^service\s+',
        r'^interface\s+',
        r'^line (vty|console|aux)',
        r'running-config',
    ]

    MULTI_COMMAND_PATTERNS = [
        r'[\w\-]+#show\s+',
        r'[\w\->]+>\s*show\s+',
        r'COMMAND:\s*show\s+',
        r'---.*show\s+',
    ]

    SOLARWINDS_JOB_PATTERNS = [
        r'Job started at',
        r'SolarWinds',
        r'Network Performance Monitor',
        r'NetPerfMon',
        r'Job finished at',
        r'---SW Job---',
        r'orion job',
    ]

    NON_CISCO_EVIDENCE = [
        r'Juniper',
        r'Huawei',
        r'HP\s+ProCurve',
        r'Arista',
        r'Brocade',
        r'Extreme\s+Networks',
        r'Dell\s+Networking',
        r'Fortinet',
        r'Palo\s+Alto',
        r'Check\s+Point',
        r'Cumulus',
        r'Ubiquiti',
        r'Ruckus',
        r'Alcatel',
    ]

    @staticmethod
    def classify(content: str, filename: str = "") -> Dict:
        result = {
            "hostname": "unknown",
            "hostname_original": "",
            "confianza_hostname": "baja",
            "fuente_hostname": "",
            "evidencia_hostname": "",
            "plataforma": "unknown",
            "confianza_plataforma": "baja",
            "tipo_equipo": "unknown",
            "comando_detectado": "",
            "es_tech_support": False,
            "es_running_config": False,
            "contiene_multiples_comandos": False,
            "confianza_clasificacion": "baja",
            "es_archivo_valido": True,
            "motivo_invalido": "",
        }

        content_lower = content.lower()

        if FileClassifier._is_solarwinds_job_log(content_lower):
            cmd = FileClassifier._detect_embedded_command(content)
            if not cmd:
                result["comando_detectado"] = "solarwinds_job_log"
                result["es_archivo_valido"] = False
                result["motivo_invalido"] = t("reason_solarwinds", "es")
                logger.debug("Classified %s as invalid (solarwinds job log)", filename)
                return result

        if FileClassifier._is_non_cisco(content_lower):
            # Do not discard topology evidence (CDP/LLDP, Cisco prompt, running-config)
            # just because neighboring vendor strings appear in output.
            if not FileClassifier._has_cisco_or_topology_signals(content):
                result["es_archivo_valido"] = False
                result["motivo_invalido"] = t("reason_non_cisco", "es")
                logger.debug("Classified %s as invalid (non-Cisco)", filename)
                return result

        hostname, conf_host, fuente, evidencia, raw_host = HostnameDetector.detect(content)
        logger.debug(f"classified_file filename={filename} detectedCommand={result.get('comando_detectado','')} detectedHostname={hostname} confidence={conf_host} source={fuente}")

        # Fallback: if hostname is unknown, try filename parts aggressively
        SKIP_TOKENS = {"show", "cdp", "lldp", "detail", "details", "neighbor", "neighbors",
                       "log", "txt", "output", "capture", "backup", "config", "running",
                       "startup", "tech", "support", "version", "interface", "interfaces"}
        if hostname == "unknown":
            # 1) Try prompt pattern in content (most reliable)
            prompt_m = re.search(r'^([\w\-]+)[#>]', content, re.MULTILINE)
            if prompt_m:
                candidate = prompt_m.group(1)
                if HostnameDetector._is_valid(candidate):
                    hostname = candidate
                    conf_host, fuente = "media", "prompt_fallback"
                    evidencia = f"Prompt: {content[:80]}..."
                    raw_host = candidate

            # 2) Try filename parts (split on underscore and space ONLY, preserve hyphens in hostnames)
            if hostname == "unknown":
                clean = re.sub(r'\.(txt|log|cfg|conf|csv)$', '', filename, flags=re.IGNORECASE)
                parts = re.split(r'[_\s]+', clean)
                for p in parts:
                    c = p.strip().upper()
                    if not c or c.lower() in SKIP_TOKENS:
                        continue
                    if re.match(r'^[A-Z][A-Z0-9\-]+', c) and len(c) >= 2:
                        hostname = p
                        conf_host, fuente = "baja", "filename_fallback"
                        evidencia = f"filename: {filename}"
                        raw_host = p
                        break

            # 3) CDP/LDP content: use first Device ID (baja confianza, pero preserva datos)
            if hostname == "unknown":
                cdp_dev = re.search(r'Device[ \t]+ID[ \t]*:[ \t]*(\S+)', content, re.IGNORECASE)
                lldp_name = re.search(r'System[ \t]+Name[ \t]*:[ \t]*(\S+)', content, re.IGNORECASE)
                candidate = None
                if cdp_dev:
                    candidate = cdp_dev.group(1).split('.')[0]
                elif lldp_name:
                    candidate = lldp_name.group(1).split('.')[0]
                if candidate and HostnameDetector._is_valid(candidate):
                    hostname = candidate
                    conf_host, fuente = "baja", "cdp_device_id"
                    evidencia = f"Device ID: {candidate}"
                    raw_host = candidate

            # 4) Ultimate fallback: generate hash-based name to preserve CDP data
            if hostname == "unknown" and re.search(r'Device ID|System Name', content, re.IGNORECASE):
                import hashlib
                tag = hashlib.md5(content[:200].encode()).hexdigest()[:6]
                hostname = f"CDP-{tag}"
                conf_host, fuente = "baja", "generated"
                evidencia = "generated"
                raw_host = hostname

        result["hostname"] = hostname
        result["hostname_original"] = raw_host or hostname
        result["confianza_hostname"] = conf_host
        result["fuente_hostname"] = fuente
        result["evidencia_hostname"] = evidencia

        plataforma, conf_plat, _ = PlatformDetector.detect(content, hostname)
        result["plataforma"] = plataforma
        result["confianza_plataforma"] = conf_plat

        tipo_equipo, _ = PlatformDetector.detect_device_type(content, plataforma)
        result["tipo_equipo"] = tipo_equipo

        result["es_tech_support"] = FileClassifier._is_tech_support(content_lower)
        result["es_running_config"] = FileClassifier._is_running_config(content_lower)
        result["contiene_multiples_comandos"] = FileClassifier._has_multiple_commands(content)

        first_lines = content[:2000].lower()
        for cmd in CommandSplitter.KNOWN_COMMANDS:
            if cmd in first_lines:
                result["comando_detectado"] = cmd
                result["confianza_clasificacion"] = "alta"
                break

        if result["es_tech_support"]:
            result["comando_detectado"] = "show tech-support"
            result["confianza_clasificacion"] = "alta"
        elif result["es_running_config"]:
            result["comando_detectado"] = "show running-config"
            result["confianza_clasificacion"] = "alta"

        # CDP/LLDP fallback: detect by content even if command name not in header
        cdp_candidate = re.search(r'Device[ \t]+ID|System[ \t]+Name', content, re.IGNORECASE)
        if cdp_candidate:
            logger.debug(f"cdp_lldp_candidate filename={filename} command={result.get('comando_detectado', '(pending)')}")
        if not result["comando_detectado"]:
            if re.search(r'Device[ \t]+ID\s*:', content, re.IGNORECASE):
                result["comando_detectado"] = "show cdp neighbors detail"
                result["confianza_clasificacion"] = "alta"
            elif re.search(r'Device[ \t]+ID\s+\S+\s+\S+\s+\d+\s+\S+', content):
                result["comando_detectado"] = "show cdp neighbors"
                result["confianza_clasificacion"] = "alta"
            elif re.search(r'System Name\s*:', content, re.IGNORECASE) and re.search(r'Local Intf\s*:', content, re.IGNORECASE):
                result["comando_detectado"] = "show lldp neighbors detail"
                result["confianza_clasificacion"] = "alta"

        # Force Cisco IOS platform for CDP/LLDP content (Cisco protocol)
        if result["plataforma"] == "unknown" and re.search(r'Device ID\s*:\s*\S+', content):
            result["plataforma"] = "Cisco IOS"
            result["confianza_plataforma"] = "media"
        if result["plataforma"] == "unknown" and re.search(r'System Name\s*:\s*\S+', content):
            result["plataforma"] = "Cisco IOS"
            result["confianza_plataforma"] = "media"

        if result["plataforma"] == "unknown" and not result["comando_detectado"]:
            result["es_archivo_valido"] = False
            result["motivo_invalido"] = t("reason_no_platform", "es")

        logger.debug(f"classify_final filename={filename} cmd={result['comando_detectado']} host={result['hostname']} plat={result['plataforma']} valid={result['es_archivo_valido']} src={result['fuente_hostname']}")
        logger.debug("Classified file=%s as cmd=%s host=%s plat=%s valid=%s",
                     filename, result["comando_detectado"], result["hostname"],
                     result["plataforma"], result["es_archivo_valido"])
        return result

    @staticmethod
    def _is_solarwinds_job_log(content_lower: str) -> bool:
        for pat in FileClassifier.SOLARWINDS_JOB_PATTERNS:
            if pat.lower() in content_lower:
                return True
        return False

    @staticmethod
    def _is_non_cisco(content_lower: str) -> bool:
        for pat in FileClassifier.NON_CISCO_EVIDENCE:
            if pat.lower() in content_lower:
                return True
        return False

    @staticmethod
    def _has_cisco_or_topology_signals(content: str) -> bool:
        signals = [
            r'\bCisco\b',
            r'^[\w\-]+[#>]\s*show\s+',
            r'^hostname\s+\S+',
            r'Device[ \t]+ID',
            r'Port[ \t]+ID',
            r'Local[ \t]+Intf',
            r'System[ \t]+Name',
            r'show\s+cdp\s+neighbors',
            r'show\s+lldp\s+neighbors',
        ]
        for pat in signals:
            if re.search(pat, content, re.IGNORECASE | re.MULTILINE):
                return True
        return False

    @staticmethod
    def _detect_embedded_command(content: str) -> str:
        first_lines = content[:2000].lower()
        for cmd in CommandSplitter.KNOWN_COMMANDS:
            if cmd in first_lines:
                return cmd
        return ""

    @staticmethod
    def _is_tech_support(content_lower: str) -> bool:
        for pat in FileClassifier.TECH_SUPPORT_PATTERNS:
            if pat.lower() in content_lower:
                return True
        return False

    @staticmethod
    def _is_running_config(content_lower: str) -> bool:
        score = 0
        for pat in FileClassifier.RUNNING_CONFIG_PATTERNS:
            try:
                if re.search(pat, content_lower, re.MULTILINE):
                    score += 1
            except re.error:
                continue
        return score >= 3

    @staticmethod
    def _has_multiple_commands(content: str) -> bool:
        count = 0
        for pat in FileClassifier.MULTI_COMMAND_PATTERNS:
            try:
                matches = re.findall(pat, content, re.MULTILINE | re.IGNORECASE)
                count += len(matches)
            except re.error:
                continue
        return count > 1
