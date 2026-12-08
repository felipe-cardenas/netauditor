import re
import logging
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)


class Redactor:
    # type7_keys va primero: "password 7 <hash>" debe redactarse completo antes de que
    # el patron generico de passwords consuma solo el "7".
    SENSITIVE_PATTERNS = {
        "type7_keys": [
            # <secret|password> <tipo 0-9> <hash>: se enmascara tipo y hash completos.
            (r'(\b(?:secret|password)\s+)\d\s+\S+', r'\1<REDACTED>'),
            # Claves de autenticacion con tipo opcional: se enmascara el tipo y el secreto.
            (r'(\bkey-string[ \t]+)(?:\d[ \t]+)?\S+', r'\1<REDACTED>'),
            (r'(\bmessage-digest-key[ \t]+\d+[ \t]+md5[ \t]+)(?:\d[ \t]+)?\S+', r'\1<REDACTED>'),
            (r'(\bospf[ \t]+authentication-key[ \t]+)(?:\d[ \t]+)?\S+', r'\1<REDACTED>'),
            (r'(\b(?:tacacs|radius)-server[ \t]+(?:host[ \t]+\S+[ \t]+)?key[ \t]+)(?:\d[ \t]+)?\S+',
             r'\1<REDACTED>'),
            (r'(\bserver-private[ \t]+\S+(?:[ \t]+(?!key\b)\S+)*?[ \t]+key[ \t]+)(?:\d[ \t]+)?\S+',
             r'\1<REDACTED>'),
            # "key [tipo] <secreto>" suelto en bloques tacacs/radius; no toca "key chain" ni "key <id>".
            (r'(?m)(^[ \t]*key[ \t]+)(?:\d[ \t]+\S+|(?!chain\b)(?!\d+[ \t]*\r?$)\S+)', r'\1<REDACTED>'),
        ],
        "snmp_communities": [
            (r'(snmp-server community\s+)\S+(\s+(?:RO|RW)(?:\s+\d+)?)', r'\1<REDACTED>\2'),
            (r'(snmp community\s+)\S+', r'\1<REDACTED>'),
            (r'(\bsnmp-server\s+user\b[^\n]*?\bauth\s+\S+\s+)\S+', r'\1<REDACTED>'),
            (r'(\bsnmp-server\s+user\b[^\n]*?\bpriv\s+\S+\s+(?:(?:128|192|256)\s+)?)\S+', r'\1<REDACTED>'),
            (r'(\bsnmp-server\s+host\s+\S+\s+(?:(?:informs|traps)\s+)?'
             r'(?:version\s+\S+\s+(?:(?:auth|noauth|priv)\s+)?)?)(?!version\b)\S+', r'\1<REDACTED>'),
        ],
        "passwords": [
            (r'(password\s+)(\S+)', r'\1<REDACTED>'),
            (r'(enable secret\s+)\S+', r'\1<REDACTED>'),
            (r'(enable password\s+)\S+', r'\1<REDACTED>'),
            (r'(username\s+\S+\s+password\s+)\S+', r'\1<REDACTED>'),
            (r'(username\s+\S+\s+secret\s+)\S+', r'\1<REDACTED>'),
            (r'((?<![\w-])key[ \t]+)\d+[ \t]+\S+', r'\1<REDACTED>'),
        ],
        "preshared_keys": [
            (r'(\bwpa-psk\s+(?:ascii|hex)\s+(?:\d\s+)?)\S+', r'\1<REDACTED>'),
            (r'(pre-shared-key\s+)\S+', r'\1<REDACTED>'),
            (r'(crypto\s+isakmp\s+key\s+)(?:\d\s+)?\S+', r'\1<REDACTED>'),
            (r'((?<![\w-])psk\s+)\S+', r'\1<REDACTED>'),
            (r'(key ring.*\n\s*key\s+)\S+', r'\1<REDACTED>'),
        ],
        "community_strings": [
            (r'(community\s+)\S+', r'\1<REDACTED>'),
        ],
    }

    def __init__(self, enabled_fields: Optional[List[str]] = None):
        if enabled_fields is None:
            self.enabled_fields = list(self.SENSITIVE_PATTERNS.keys())
        else:
            self.enabled_fields = enabled_fields

    def redact_text(self, text: str) -> str:
        result = text
        for field in self.enabled_fields:
            patterns = self.SENSITIVE_PATTERNS.get(field, [])
            for pattern, replacement in patterns:
                try:
                    result = re.sub(pattern, replacement, result, flags=re.IGNORECASE)
                except Exception as e:
                    logger.warning("Redaction error for %s: %s", field, e)
        return result

    def redact_finding(self, finding: Dict) -> Dict:
        finding = finding.copy()
        # Solo campos derivados del dispositivo; el texto de las reglas no se toca.
        for field in ("evidencia", "evidencia_rep"):
            if field in finding and isinstance(finding[field], str):
                finding[field] = self.redact_text(finding[field])
        return finding

    def redact_findings(self, findings: List[Dict]) -> List[Dict]:
        return [self.redact_finding(f) for f in findings]
