import dataclasses
import os
import re
import logging
import traceback
from typing import Dict, List, Tuple
from datetime import datetime

from .zip_loader import ZipLoader
from .file_reader import FileReader
from .file_classifier import FileClassifier
from .command_splitter import CommandSplitter
from .parser_engine import ParserEngine
from .rule_engine import RuleEngine
from ..topology.device_type import classify_device
from .hostname_detector import HostnameDetector
from .topology_inferrer import TopologyInferrer
from ..db.repository import Repository
from .triage import inherit_triage
from ..i18n import t
from ..db.models import (
    Audit, AuditFile, Device, CommandOutput,
    ParsedInventory, ParsedInterface, ParsedVlan,
    ParsedStp, ParsedRouting, ParsedSecurity,
    ParsedHealth, ParsedWirelessAp, ParsedWirelessWlan, ParsedNeighbor,
    Finding, CoverageEntry
)

logger = logging.getLogger(__name__)


def _build(cls, data: dict, **extra):
    """Instantiate a Parsed* dataclass, ignoring keys that are not fields (e.g. hostname)."""
    names = {f.name for f in dataclasses.fields(cls)}
    unknown = set(data) - names
    if unknown:
        logger.debug("%s: ignoring unknown keys %s", cls.__name__, sorted(unknown))
    return cls(**{k: v for k, v in data.items() if k in names}, **extra)


class AuditRunner:
    def __init__(self, audit: Audit, zip_path: str, config: dict = None, temp_dir: str | None = None,
                 rules_user_dir: str | None = None):
        self.audit = audit
        self.zip_path = zip_path
        self.config = config or {}
        self.repo = Repository()
        self.zip_loader = ZipLoader(temp_dir)
        self.parser_engine = ParserEngine()
        self.rule_engine = RuleEngine(user_rules_dir=rules_user_dir)
        self.audit_id = 0
        self.devices: Dict[str, Device] = {}
        self.commands_by_device: Dict[str, List[Dict]] = {}
        self.limitations: List[str] = []
        self.invalid_files: List[str] = []
        self._cancelled = False
        self._total_files = 0
        self._valid_files = 0
        self._hint_to_host: Dict[str, str] = {}
        self._ip_to_host: Dict[str, str] = {}
        self._mac_to_host: Dict[str, str] = {}
        self._apply_config()

    def _apply_config(self):
        rules_config = self.config.get("rules", {})
        self._rule_filter = {}
        for key in ("security", "interfaces", "stp", "routing", "hardware", "inventory", "logging"):
            self._rule_filter[key] = rules_config.get(key, True)
        self._rule_filter["wireless"] = rules_config.get("wireless", True)

        cov = self.config.get("coverage", {})
        self._expected_commands = cov.get("expected_commands", [
            "show version", "show running-config", "show interfaces status",
            "show ip interface brief", "show vlan brief", "show interfaces trunk",
            "show spanning-tree", "show logging",
        ])

    def cancel(self):
        self._cancelled = True

    def _finish_cancelled(self) -> bool:
        """Persiste el estado 'cancelado' (la auditoria ya existe en BD) y devuelve False."""
        self.audit.estado = "cancelado"
        self.repo.update_audit_status(self.audit)
        return False

    def run(self, progress_callback=None, log_callback=None) -> bool:
        extract_dir = ""
        try:
            if log_callback:
                log_callback(t("job_log_start", "es"))
            self.audit_id = self.repo.create_audit(self.audit)
            self.audit.id = self.audit_id  # update_audit_status filtra por audit.id

            if progress_callback:
                progress_callback(5, t("job_extract", "es"))
            extract_dir, files_info = self.zip_loader.extract(self.zip_path)
            self.audit.zip_path = self.zip_path
            self._total_files = len(files_info)

            if log_callback:
                log_callback(t("zip_extracted", "es", n=self._total_files))

            if self._cancelled:
                return self._finish_cancelled()

            if progress_callback:
                progress_callback(15, t("job_classify", "es"))
            self._process_files(files_info, extract_dir, log_callback)

            if self._cancelled:
                return self._finish_cancelled()

            if progress_callback:
                progress_callback(40, t("job_split", "es"))
            self._split_commands()

            if self._cancelled:
                return self._finish_cancelled()

            if progress_callback:
                progress_callback(55, t("job_parse", "es"))
            self._parse_all()
            self._classify_visual_types()

            if self._cancelled:
                return self._finish_cancelled()

            if progress_callback:
                progress_callback(70, t("job_rules", "es"))
            self._evaluate_rules()

            if self._cancelled:
                return self._finish_cancelled()

            if progress_callback:
                progress_callback(85, t("job_coverage", "es"))
            self._calculate_coverage()

            if self._cancelled:
                return self._finish_cancelled()

            self._inherit_triage(log_callback)

            if log_callback:
                if self._valid_files > 0:
                    log_callback(t("files_processed", "es", valid=self._valid_files, total=self._total_files))
                if self.invalid_files:
                    log_callback(t("files_discarded", "es", n=len(self.invalid_files)))

            self.audit.estado = "completado"
            self.repo.update_audit_status(self.audit)
            try:
                self.repo.db.backup()
            except Exception as e:
                logger.warning("No se pudo crear backup de DB: %s", e)

            if progress_callback:
                progress_callback(100, t("job_completed", "es"))
            return True

        except Exception as e:
            tb = traceback.format_exc()
            logger.error("Audit failed: %s\n%s", e, tb)
            self.audit.estado = "error"
            self.repo.update_audit_status(self.audit)
            if log_callback:
                log_callback(f"ERROR: {e}")
                log_callback(f"DETALLE: {tb[:500]}")
            return False
        finally:
            if self.audit.id:
                try:
                    self.repo.save_audit_notes(self.audit.id, self.limitations, self.invalid_files)
                except Exception as e:
                    logger.warning("No se pudieron guardar las notas de la auditoria: %s", e)
            if extract_dir:
                try:
                    self.zip_loader.cleanup(extract_dir)
                except Exception:
                    pass

    def _inherit_triage(self, log_callback=None) -> None:
        """Herencia de triage del cliente; si falla se registra y la auditoria sigue."""
        try:
            n = inherit_triage(self.repo, self.audit_id)
        except Exception as e:
            logger.warning("No se pudo heredar el triage de la auditoria %s: %s", self.audit_id, e, exc_info=True)
            return
        if n and log_callback:
            log_callback(t("triage_inherited", "es", n=n))

    def _process_files(self, files_info: List[Dict], extract_dir: str, log_callback=None):
        staged = []

        # Fase 1: clasificar/guardar archivos y preparar datos
        for finfo in files_info:
            if self._cancelled:
                return
            try:
                existing = self.repo.get_file_by_hash(self.audit_id, finfo["hash"])
                if existing:
                    self.limitations.append(t("dup_file", "es", name=finfo["name"]))
                    continue

                content = FileReader.read_file(finfo["path"])
                if not content:
                    if log_callback:
                        log_callback(t("empty_file", "es", name=finfo["name"]))
                    continue

                classification = FileClassifier.classify(content, finfo["name"])

                if not classification.get("es_archivo_valido", True):
                    reason = classification.get("motivo_invalido", "")
                    self.invalid_files.append(f"{finfo['name']}: {reason}")
                    if log_callback:
                        log_callback(t("file_discarded_log", "es", name=finfo["name"], reason=reason))
                    af = AuditFile(
                        audit_id=self.audit_id,
                        nombre=finfo["name"],
                        tamano=finfo["size"],
                        hash=finfo["hash"],
                        encoding="utf-8",
                        comando_detectado=classification.get("comando_detectado", "invalido"),
                        es_duplicado=False,
                        fecha_carga=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    )
                    self.repo.save_file(af)
                    continue

                self._valid_files += 1
                af = AuditFile(
                    audit_id=self.audit_id,
                    nombre=finfo["name"],
                    tamano=finfo["size"],
                    hash=finfo["hash"],
                    encoding="utf-8",
                    comando_detectado=classification.get("comando_detectado", ""),
                    es_duplicado=False,
                    fecha_carga=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                )
                file_id = self.repo.save_file(af)
                staged.append({
                    "file": finfo,
                    "content": content,
                    "classification": classification,
                    "file_id": file_id,
                })

            except Exception as e:
                logger.error("Error processing file %s: %s", finfo["name"], e, exc_info=True)
                self.limitations.append(t("file_error", "es", name=finfo["name"], error=e))

        # Fase 2: sembrar mapa de identidad confiable por hostname/ip/mac + hint de archivo
        for item in staged:
            finfo = item["file"]
            content = item["content"]
            classification = item["classification"]
            host = HostnameDetector.normalize(classification.get("hostname", "unknown"))
            if not self._is_reliable_hostname(host, classification):
                continue

            hint = self._extract_filename_host_hint(finfo["name"])
            ip_hint, mac_hint = self._extract_identity_ip_mac(content)

            if hint and hint.lower() != host.lower():
                self._hint_to_host.setdefault(hint.lower(), host)
            if ip_hint:
                self._ip_to_host.setdefault(ip_hint, host)
            if mac_hint:
                self._mac_to_host.setdefault(mac_hint, host)

        # Fase 3: resolver identidad final por archivo y asociar a equipo
        reliable_seed_exists = bool(self._hint_to_host or self._ip_to_host or self._mac_to_host)
        for item in staged:
            finfo = item["file"]
            content = item["content"]
            classification = item["classification"]
            file_id = item["file_id"]

            hostname, method = self._resolve_hostname_for_file(
                classification=classification,
                filename=finfo["name"],
                content=content,
                allow_filename_bootstrap=(not reliable_seed_exists and len(self.devices) == 0),
            )

            if not hostname:
                logger.debug(f"local_device_skipped filename={finfo['name']} reason=identity_not_resolved")
                if log_callback:
                    log_callback(f"OK: {finfo['name']} -> sin_equipo ({classification.get('comando_detectado', '?')})")
                continue

            original = classification.get("hostname_original", hostname) or hostname
            if method in ("hint_map", "ip_map", "mac_map"):
                classification["fuente_hostname"] = f"identity_{method}"
                if classification.get("confianza_hostname") == "baja":
                    classification["confianza_hostname"] = "media"
            elif method == "filename_hint":
                classification["fuente_hostname"] = "filename_hint"
                classification["confianza_hostname"] = "baja"

            logger.debug(f"local_device_resolved filename={finfo['name']} localDevice={hostname} method={classification.get('fuente_hostname','?')}")

            # Case-insensitive lookup: prevent the same device from appearing twice
            # when different files detect the hostname with different casing.
            existing_key = self._find_device_key(hostname)
            if not existing_key:
                plat = classification.get("plataforma", "unknown")
                tipo = classification.get("tipo_equipo", "unknown")
                device = Device(
                    audit_id=self.audit_id,
                    hostname=hostname,
                    hostname_original=original,
                    plataforma=plat,
                    tipo_equipo=tipo,
                    confianza_hostname=classification.get("confianza_hostname", "baja"),
                    fuente_hostname=classification.get("fuente_hostname", ""),
                    evidencia_hostname=classification.get("evidencia_hostname", ""),
                )
                dev_id = self.repo.save_device(device)
                device.id = dev_id
                self.devices[hostname] = device
            else:
                hostname = existing_key  # adopt canonical key for all subsequent ops
                existing_dev = self.devices[hostname]
                new_plat = classification.get("plataforma", "unknown")
                new_tipo = classification.get("tipo_equipo", "unknown")
                if existing_dev.plataforma == "unknown" and new_plat != "unknown":
                    existing_dev.plataforma = new_plat
                    self.repo.db.execute(
                        "UPDATE devices SET plataforma=? WHERE id=?",
                        (new_plat, existing_dev.id)
                    )
                if existing_dev.tipo_equipo == "unknown" and new_tipo != "unknown":
                    existing_dev.tipo_equipo = new_tipo
                    self.repo.db.execute(
                        "UPDATE devices SET tipo_equipo=? WHERE id=?",
                        (new_tipo, existing_dev.id)
                    )
                if not existing_dev.hostname_original:
                    existing_dev.hostname_original = original
                    self.repo.db.execute(
                        "UPDATE devices SET hostname_original=? WHERE id=?",
                        (original, existing_dev.id)
                    )

            hint = self._extract_filename_host_hint(finfo["name"])
            ip_hint, mac_hint = self._extract_identity_ip_mac(content)
            if hint:
                self._hint_to_host.setdefault(hint.lower(), hostname)
            if ip_hint:
                self._ip_to_host.setdefault(ip_hint, hostname)
            if mac_hint:
                self._mac_to_host.setdefault(mac_hint, hostname)

            if hostname not in self.commands_by_device:
                self.commands_by_device[hostname] = []
            self.commands_by_device[hostname].append({
                "comando": classification.get("comando_detectado", ""),
                "contenido": content,
                "file_id": file_id,
                "confianza": classification.get("confianza_clasificacion", "baja"),
            })

            if log_callback:
                log_callback(f"OK: {finfo['name']} -> {hostname} ({classification.get('comando_detectado', '?')})")

        if len(self.devices) == 0:
            self.limitations.append(t("no_devices", "es"))

    def _find_device_key(self, hostname: str) -> str:
        """Case-insensitive lookup of an existing device key. Returns the canonical
        key already stored in self.devices, or empty string if not found."""
        h_lower = hostname.lower()
        for k in self.devices:
            if k.lower() == h_lower:
                return k
        return ""

    def _fallback_hostname_from_filename(self, filename: str) -> str:
        hint = self._extract_filename_host_hint(filename)
        return hint or ""

    def _resolve_hostname_for_file(self, classification: Dict, filename: str, content: str,
                                   allow_filename_bootstrap: bool = False) -> Tuple[str, str]:
        source = classification.get("fuente_hostname", "")
        host = HostnameDetector.normalize(classification.get("hostname", "unknown"))
        hint = self._extract_filename_host_hint(filename)
        ip_hint, mac_hint = self._extract_identity_ip_mac(content)

        # 1) Hostname directo confiable
        if self._is_usable_hostname(host) and not (source == "filename_fallback" and self._is_generic_hostname(host)):
            return host, "hostname"

        # 2) Resolver por MAC/IP/hint previamente mapeados
        if mac_hint and mac_hint in self._mac_to_host:
            return self._mac_to_host[mac_hint], "mac_map"
        if ip_hint and ip_hint in self._ip_to_host:
            return self._ip_to_host[ip_hint], "ip_map"
        if hint and hint.lower() in self._hint_to_host:
            return self._hint_to_host[hint.lower()], "hint_map"

        # 3) Bootstrap por hint solo si no hay identidad previa
        if allow_filename_bootstrap and self._is_usable_hostname(hint):
            return hint, "filename_hint"

        return "", "none"

    def _is_reliable_hostname(self, host: str, classification: Dict) -> bool:
        if not self._is_usable_hostname(host):
            return False
        source = classification.get("fuente_hostname", "")
        confidence = classification.get("confianza_hostname", "baja")
        strong_sources = {
            "_from_hostname_command", "_from_prompt_pattern", "_from_uptime_line",
            "_from_syslog_header", "_from_config_line", "prompt_fallback"
        }
        if source in strong_sources:
            return True
        return confidence in ("alta", "media") and source != "filename_fallback"

    def _is_usable_hostname(self, value: str) -> bool:
        if not value:
            return False
        if value == "unknown":
            return False
        if self._is_generic_hostname(value):
            return False
        return HostnameDetector._is_valid(value)

    def _is_generic_hostname(self, value: str) -> bool:
        v = (value or "").strip().lower()
        generic = {
            "show", "sh", "interfaces", "interface", "status", "trunk", "logging",
            "spanning-tree", "spanning", "tree", "vlan", "vlans", "running-config",
            "running", "config", "version", "brief", "output", "tech", "support", "ip", "int"
        }
        return v in generic

    def _extract_filename_host_hint(self, filename: str) -> str:
        stem = os.path.splitext(os.path.basename(filename))[0]
        tokens = re.split(r"[_\s]+", stem)
        skip = {
            "show", "sh", "interfaces", "interface", "status", "trunk", "logging",
            "spanning-tree", "spanning", "tree", "vlan", "vlans", "running-config",
            "running", "startup", "config", "tech", "tech-support", "support", "output",
            "log", "backup", "version", "brief", "ip", "int", "cdp", "lldp", "neighbors", "neighbor"
        }
        candidates = []
        for token in tokens:
            t = token.strip()
            if not t:
                continue
            if t.lower() in skip:
                continue
            if re.match(r"^[A-Za-z][A-Za-z0-9\-]{1,40}$", t):
                candidates.append(t)
        if not candidates:
            return ""
        return candidates[-1]

    def _extract_identity_ip_mac(self, content: str) -> Tuple[str, str]:
        ip = ""
        mac = ""

        ip_patterns = [
            r'Management(?:\s+Address(?:es)?)?\s*:\s*(\d+\.\d+\.\d+\.\d+)',
            r'System\s+IP\s+Address\s*:\s*(\d+\.\d+\.\d+\.\d+)',
            r'IP\s+address\s*:\s*(\d+\.\d+\.\d+\.\d+)',
            r'Internet\s+address\s+is\s+(\d+\.\d+\.\d+\.\d+)',
        ]
        for pat in ip_patterns:
            m = re.search(pat, content, re.IGNORECASE)
            if m:
                candidate = m.group(1).strip()
                if re.match(r'^\d+\.\d+\.\d+\.\d+$', candidate) and not candidate.startswith("0."):
                    ip = candidate
                    break

        mac_patterns = [
            r'Base\s+ethernet\s+MAC\s+Address\s*[:=]?\s*([0-9A-Fa-f\.:-]{12,17})',
            r'System\s+MAC\s+Address\s*[:=]?\s*([0-9A-Fa-f\.:-]{12,17})',
            r'Chassis\s+id\s*:\s*([0-9A-Fa-f\.:-]{12,17})',
        ]
        for pat in mac_patterns:
            m = re.search(pat, content, re.IGNORECASE)
            if m:
                mac = self._normalize_mac(m.group(1))
                if mac:
                    break

        return ip, mac

    def _normalize_mac(self, raw: str) -> str:
        v = (raw or "").strip().lower()
        if not v:
            return ""
        if re.match(r'^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$', v):
            return v
        hex_only = re.sub(r'[^0-9a-f]', '', v)
        if len(hex_only) != 12:
            return ""
        return f"{hex_only[0:4]}.{hex_only[4:8]}.{hex_only[8:12]}"

    def _split_commands(self):
        for hostname, blocks in self.commands_by_device.items():
            device = self.devices.get(hostname)
            new_blocks = []
            for block in blocks:
                content = block.get("contenido", "")
                original_cmd = block.get("comando", "")
                if not content:
                    continue
                if original_cmd == "show tech-support":
                    try:
                        split_blocks = CommandSplitter.split(content, hostname)
                        if len(split_blocks) > 1:
                            new_blocks.extend(split_blocks)
                            continue
                    except Exception:
                        pass
                try:
                    split_blocks = CommandSplitter.split(content, hostname)
                    # Preserve original command in split blocks that have no command
                    for sb in split_blocks:
                        if not sb.get("comando") and original_cmd:
                            sb["comando"] = original_cmd
                    new_blocks.extend(split_blocks)
                except Exception as e:
                    logger.error("Error splitting commands for %s: %s", hostname, e)
                    new_blocks.append(block)
            self.commands_by_device[hostname] = new_blocks

            # Save command outputs to DB for tooltip context lookup
            if device:
                for nb in new_blocks:
                    cmd = nb.get("comando", "")
                    cnt = nb.get("contenido", "")
                    if cmd and cnt:
                        cmd_out = CommandOutput(
                            device_id=device.id,
                            file_id=nb.get("file_id", 0),
                            comando=cmd,
                            contenido=cnt,
                            confianza=nb.get("confianza", "media"),
                        )
                        self.repo.save_command_output(cmd_out)

    def _parse_all(self):
        all_parsed = {}
        neighbors_by_device: Dict[str, List[ParsedNeighbor]] = {}
        for hostname, device in self.devices.items():
            blocks = self.commands_by_device.get(hostname, [])
            try:
                parsed = self.parser_engine.parse_all(device.plataforma, blocks)
                all_parsed[hostname] = parsed

                if parsed["inventory"]:
                    inv = _build(ParsedInventory, parsed["inventory"], device_id=device.id)
                    self.repo.save_inventory(inv)

                if parsed["interfaces"]:
                    interfaces = [_build(ParsedInterface, i) for i in parsed["interfaces"]]
                    self.repo.save_interfaces(device.id, interfaces)

                if parsed["vlans"]:
                    vlans = [_build(ParsedVlan, v) for v in parsed["vlans"]]
                    self.repo.save_vlans(device.id, vlans)

                if parsed["stp"]:
                    stp_entries = [_build(ParsedStp, s) for s in parsed["stp"]]
                    self.repo.save_stp(device.id, stp_entries)

                if parsed["routing"]:
                    routes = [_build(ParsedRouting, r) for r in parsed["routing"]]
                    self.repo.save_routing(device.id, routes)

                if parsed["security"]:
                    sec = _build(ParsedSecurity, parsed["security"], device_id=device.id)
                    self.repo.save_security(sec)

                if parsed["health"]:
                    health = _build(ParsedHealth, parsed["health"], device_id=device.id)
                    self.repo.save_health(health)

                if parsed.get("aps"):
                    aps = [_build(ParsedWirelessAp, a) for a in parsed["aps"]]
                    self.repo.save_aps(device.id, aps)

                if parsed.get("wlans"):
                    wlans = [_build(ParsedWirelessWlan, w) for w in parsed["wlans"]]
                    self.repo.save_wlans(device.id, wlans)

                if parsed.get("neighbors"):
                    device_neighbors = []
                    for n_data in parsed["neighbors"]:
                        n_data["local_hostname"] = hostname
                        device_neighbors.append(_build(ParsedNeighbor, n_data))
                        logger.debug(f"neighbor_record localDevice={hostname} localInterface={n_data.get('local_interface','')} remoteDevice={n_data.get('neighbor_hostname','')} remoteInterface={n_data.get('neighbor_interface','')} protocol={n_data.get('protocol','')}")
                    neighbors_by_device[hostname] = device_neighbors
                    logger.debug(f"neighbors_parsed filename={hostname} count={len(device_neighbors)}")

            except Exception as e:
                logger.error("Error parsing data for %s: %s", hostname, e, exc_info=True)
                self.limitations.append(t("parse_error", "es", host=hostname, error=e))

        # ─── Inferred links from descriptions, STP, etc. ───
        if all_parsed:
            try:
                inferrer = TopologyInferrer()
                inferred = inferrer.infer_all(all_parsed)
                for link in inferred:
                    local = link.get("local_hostname", "")
                    pn = ParsedNeighbor(
                        local_hostname=local,
                        local_interface=link.get("local_interface", ""),
                        neighbor_hostname=link.get("neighbor_hostname", ""),
                        neighbor_interface=link.get("neighbor_interface", ""),
                        protocol=link.get("protocol", "inferred"),
                    )
                    if local not in neighbors_by_device:
                        neighbors_by_device[local] = []
                    neighbors_by_device[local].append(pn)
            except Exception as e:
                logger.warning("Topology inference error: %s", e)

        # ─── Save all neighbors per device ───
        total_n = 0
        for hostname, pns in neighbors_by_device.items():
            device = self.devices.get(hostname)
            if device:
                self.repo.save_neighbors(device.id, pns)
                total_n += len(pns)
        logger.debug(f"neighbors_saved count={total_n} devices={list(neighbors_by_device.keys())}")
        if total_n > 0:
            self.limitations.append(t("topo_neighbors_saved", "es", n=total_n, devices=len(neighbors_by_device)))
        else:
            self.limitations.append(t("topo_no_neighbors", "es"))

    def _classify_visual_types(self):
        """Calcula devices.tipo_visual (solo presentacion; no toca tipo_equipo)."""
        for hostname, device in self.devices.items():
            inv = self.repo.get_inventory(device.id)
            modelo = (inv.modelo if inv else "") or ""
            blocks = self.commands_by_device.get(hostname, [])
            cfg_parts = [
                b.get("contenido", "") for b in blocks
                if "show version" in (b.get("comando") or "").lower()
                or "show running-config" in (b.get("comando") or "").lower()
            ]
            tipo = classify_device(device.plataforma, device.tipo_equipo, modelo,
                                   "\n".join(cfg_parts))
            self.repo.update_device_visual_type(device.id, tipo)

    def _evaluate_rules(self):
        all_findings = []
        for hostname, device in self.devices.items():
            try:
                blocks = self.commands_by_device.get(hostname, [])
                parsed_data = self._get_parsed_data_for_device(device.id)

                findings = self.rule_engine.evaluate(
                    parsed_data, {hostname: blocks}, self.audit_id,
                    hostname, device.tipo_equipo, device.id,
                    rule_filter=self._rule_filter
                )

                for f in findings:
                    f["hostname"] = hostname
                    finding = Finding(**f)
                    self.repo.save_finding(finding)
                    all_findings.append(finding)

            except Exception as e:
                logger.error("Error evaluating rules for %s: %s", hostname, e, exc_info=True)

        if not all_findings:
            logger.info("No findings generated for audit %d", self.audit_id)
        else:
            logger.info("Generated %d findings for audit %d", len(all_findings), self.audit_id)

        # Generate limitations for missing commands per device
        for hostname, device in self.devices.items():
            try:
                dev_blocks = {hostname: self.commands_by_device.get(hostname, [])}
                lims = self.rule_engine.generate_limitations(dev_blocks, device.tipo_equipo)
                self.limitations.extend(lims)
            except Exception as e:
                logger.warning("Error generating limitations for %s: %s", hostname, e)

    def _get_parsed_data_for_device(self, device_id: int) -> Dict:
        inv = self.repo.get_inventory(device_id)
        ifaces = self.repo.get_interfaces(device_id)
        vlans = self.repo.get_vlans(device_id)
        aps = self.repo.get_aps(device_id)
        wlans = self.repo.get_wlans(device_id)

        return {
            "inventory": vars(inv) if inv else {},
            "interfaces": [vars(i) for i in ifaces],
            "vlans": [vars(v) for v in vlans],
            "aps": [vars(a) for a in aps],
            "wlans": [vars(w) for w in wlans],
        }

    def _calculate_coverage(self):
        for hostname, device in self.devices.items():
            blocks = self.commands_by_device.get(hostname, [])
            found_commands = set()
            for block in blocks:
                cmd = block.get("comando", "")
                if cmd:
                    found_commands.add(cmd)

            expected = self._default_expected()
            for exp_cmd in expected:
                encontrado = any(exp_cmd in fc for fc in found_commands)
                ce = CoverageEntry(
                    audit_id=self.audit_id,
                    device_id=device.id,
                    comando=exp_cmd,
                    encontrado=encontrado,
                    confianza="alta" if encontrado else "baja",
                )
                self.repo.save_coverage(ce)

    def _default_expected(self) -> List[str]:
        return getattr(self, '_expected_commands', [
            "show version", "show running-config", "show interfaces status",
            "show ip interface brief", "show vlan brief", "show interfaces trunk",
            "show spanning-tree", "show logging",
        ])

    def get_limitations(self) -> List[str]:
        return self.limitations

    def get_invalid_files(self) -> List[str]:
        return self.invalid_files

    def get_summary_stats(self) -> Dict:
        return {
            "total_files": self._total_files,
            "valid_files": self._valid_files,
            "invalid_files": len(self.invalid_files),
            "devices": len(self.devices),
        }
