import logging
import sqlite3
from datetime import datetime
from typing import Optional, List, Tuple, Dict
from ..core.clients import normalize_client
from .database import Database
from .models import (
    Audit, AuditFile, Client, Device, CommandOutput,
    ParsedInventory, ParsedInterface, ParsedVlan,
    ParsedStp, ParsedRouting, ParsedSecurity,
    ParsedHealth, ParsedWirelessAp, ParsedWirelessWlan, ParsedNeighbor,
    Finding, CoverageEntry, ExportRecord, TriageRow
)

logger = logging.getLogger(__name__)


class Repository:
    def __init__(self):
        self.db = Database()

    # --- Audits ---
    def create_audit(self, audit: Audit) -> int:
        cur = self.db.execute(
            "INSERT INTO audits (nombre, cliente, fecha, descripcion, zip_path, estado, created_at, client_id) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (audit.nombre, audit.cliente, audit.fecha, audit.descripcion,
             audit.zip_path, audit.estado, audit.created_at, audit.client_id)
        )
        return cur.lastrowid

    def update_audit(self, audit: Audit):
        self.db.execute(
            "UPDATE audits SET nombre=?, cliente=?, fecha=?, descripcion=?, "
            "zip_path=?, estado=?, client_id=? WHERE id=?",
            (audit.nombre, audit.cliente, audit.fecha, audit.descripcion,
             audit.zip_path, audit.estado, audit.client_id, audit.id)
        )

    def update_audit_status(self, audit: Audit) -> None:
        """Persiste solo los campos de proceso (estado, zip_path): el runner no pisa nombre/cliente editados."""
        self.db.execute("UPDATE audits SET estado=?, zip_path=? WHERE id=?", (audit.estado, audit.zip_path, audit.id))

    def mark_interrupted_audits(self) -> int:
        """Marca como interrumpidas las auditorias que quedaron pendientes (sin trabajo vivo)."""
        cur = self.db.execute("UPDATE audits SET estado='interrumpido' WHERE estado='pendiente'")
        return cur.rowcount

    def get_audit(self, audit_id: int) -> Optional[Audit]:
        row = self.db.fetchone("SELECT * FROM audits WHERE id=?", (audit_id,))
        if row:
            return Audit(**dict(row))
        return None

    def list_audits(self) -> List[Audit]:
        rows = self.db.fetchall("SELECT * FROM audits ORDER BY created_at DESC")
        return [Audit(**dict(r)) for r in rows]

    def delete_audit(self, audit_id: int):
        self.db.delete_audit(audit_id)

    def previous_audits(self, audit: Audit) -> List[Audit]:
        """Auditorias completadas del mismo cliente, estrictamente anteriores por (fecha, id), mas recientes primero."""
        if audit.client_id is None:
            return []
        rows = self.db.fetchall(
            "SELECT * FROM audits WHERE client_id=? AND estado='completado' "
            "AND (fecha < ? OR (fecha = ? AND id < ?)) ORDER BY fecha DESC, id DESC",
            (audit.client_id, audit.fecha, audit.fecha, audit.id))
        return [Audit(**dict(r)) for r in rows]

    # --- Clients ---
    def list_clients(self) -> List[Client]:
        rows = self.db.fetchall("SELECT * FROM clients ORDER BY nombre_norm")
        return [Client(**dict(r)) for r in rows]

    def get_client(self, client_id: int) -> Optional[Client]:
        row = self.db.fetchone("SELECT * FROM clients WHERE id=?", (client_id,))
        return Client(**dict(row)) if row else None

    def get_client_by_norm(self, norm: str) -> Optional[Client]:
        row = self.db.fetchone("SELECT * FROM clients WHERE nombre_norm=?", (norm,))
        return Client(**dict(row)) if row else None

    def create_client(self, nombre: str) -> int:
        limpio, norm = normalize_client(nombre)
        cur = self.db.execute(
            "INSERT INTO clients (nombre, nombre_norm, created_at) VALUES (?, ?, ?)",
            (limpio, norm, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
        return cur.lastrowid

    def rename_client(self, client_id: int, nombre: str) -> None:
        limpio, norm = normalize_client(nombre)
        other = self.get_client_by_norm(norm)
        if other is not None and other.id != client_id:
            raise ValueError("client_exists")
        conn = self.db.get_connection()
        try:
            conn.execute("UPDATE clients SET nombre=?, nombre_norm=? WHERE id=?", (limpio, norm, client_id))
            conn.execute("UPDATE audits SET cliente=? WHERE client_id=?", (limpio, client_id))
            conn.commit()
        except sqlite3.IntegrityError as exc:
            raise ValueError("client_exists") from exc
        finally:
            conn.close()

    def client_stats(self) -> Dict[int, Tuple[int, Optional[str]]]:
        """client_id -> (cantidad de auditorias, fecha de la mas reciente)."""
        rows = self.db.fetchall(
            "SELECT client_id, COUNT(*) AS n, MAX(fecha) AS ultima FROM audits "
            "WHERE client_id IS NOT NULL GROUP BY client_id")
        return {r["client_id"]: (r["n"], r["ultima"]) for r in rows}

    # --- Audit notes ---
    def save_audit_notes(self, audit_id: int, limitations: List[str], invalid_files: List[str]) -> None:
        """Reemplaza las notas (limitaciones y archivos descartados) de la auditoria."""
        conn = self.db.get_connection()
        try:
            conn.execute("DELETE FROM audit_notes WHERE audit_id=?", (audit_id,))
            conn.executemany(
                "INSERT INTO audit_notes (audit_id, tipo, texto) VALUES (?, ?, ?)",
                [(audit_id, "limitacion", t) for t in limitations]
                + [(audit_id, "archivo_descartado", t) for t in invalid_files],
            )
            conn.commit()
        finally:
            conn.close()

    def get_audit_notes(self, audit_id: int) -> Dict[str, List[str]]:
        rows = self.db.fetchall(
            "SELECT tipo, texto FROM audit_notes WHERE audit_id=? ORDER BY id", (audit_id,))
        return {
            "limitaciones": [r["texto"] for r in rows if r["tipo"] == "limitacion"],
            "archivos_descartados": [r["texto"] for r in rows if r["tipo"] == "archivo_descartado"],
        }

    # --- Files ---
    def save_file(self, f: AuditFile) -> int:
        cur = self.db.execute(
            "INSERT INTO files (audit_id, nombre, tamano, hash, encoding, comando_detectado, es_duplicado, fecha_carga) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (f.audit_id, f.nombre, f.tamano, f.hash, f.encoding,
             f.comando_detectado, int(f.es_duplicado), f.fecha_carga)
        )
        return cur.lastrowid

    def get_files_by_audit(self, audit_id: int) -> List[AuditFile]:
        rows = self.db.fetchall("SELECT * FROM files WHERE audit_id=?", (audit_id,))
        return [AuditFile(**dict(r)) for r in rows]

    def get_file_by_hash(self, audit_id: int, file_hash: str) -> Optional[AuditFile]:
        row = self.db.fetchone(
            "SELECT * FROM files WHERE audit_id=? AND hash=?",
            (audit_id, file_hash)
        )
        if row:
            return AuditFile(**dict(row))
        return None

    # --- Devices ---
    def save_device(self, d: Device) -> int:
        cur = self.db.execute(
            "INSERT INTO devices (audit_id, hostname, hostname_original, plataforma, tipo_equipo, "
            "confianza_hostname, fuente_hostname, evidencia_hostname) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (d.audit_id, d.hostname, d.hostname_original, d.plataforma, d.tipo_equipo,
             d.confianza_hostname, d.fuente_hostname, d.evidencia_hostname)
        )
        return cur.lastrowid

    def get_devices_by_audit(self, audit_id: int) -> List[Device]:
        rows = self.db.fetchall("SELECT * FROM devices WHERE audit_id=?", (audit_id,))
        return [self._device_from_row(r) for r in rows]

    @staticmethod
    def _device_from_row(row) -> Device:
        data = dict(row)
        data["tipo_visual"] = data.get("tipo_visual") or "unknown"
        return Device(**data)

    def update_device_visual_type(self, device_id: int, tipo_visual: str) -> None:
        self.db.execute("UPDATE devices SET tipo_visual=? WHERE id=?", (tipo_visual, device_id))

    def save_layer_override(self, audit_id: int, node_key: str, layer: Optional[str]) -> None:
        if layer is None:
            self.db.execute(
                "DELETE FROM topology_layer_overrides WHERE audit_id=? AND node_key=?",
                (audit_id, node_key))
        else:
            self.db.execute(
                "INSERT OR REPLACE INTO topology_layer_overrides (audit_id, node_key, layer) "
                "VALUES (?, ?, ?)", (audit_id, node_key, layer))

    def load_layer_overrides(self, audit_id: int) -> Dict[str, str]:
        rows = self.db.fetchall(
            "SELECT node_key, layer FROM topology_layer_overrides WHERE audit_id=?", (audit_id,))
        return {r["node_key"]: r["layer"] for r in rows}

    def find_device_by_hostname(self, audit_id: int, hostname: str) -> Optional[Device]:
        row = self.db.fetchone(
            "SELECT * FROM devices WHERE audit_id=? AND hostname=?",
            (audit_id, hostname)
        )
        if row:
            return self._device_from_row(row)
        return None

    # --- Command Outputs ---
    def save_command_output(self, co: CommandOutput) -> int:
        cur = self.db.execute(
            "INSERT INTO command_outputs (device_id, file_id, comando, contenido, "
            "confianza, linea_inicio, linea_fin) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (co.device_id, co.file_id, co.comando, co.contenido,
             co.confianza, co.linea_inicio, co.linea_fin)
        )
        return cur.lastrowid

    def get_commands_by_device(self, device_id: int) -> List[CommandOutput]:
        rows = self.db.fetchall(
            "SELECT * FROM command_outputs WHERE device_id=?", (device_id,)
        )
        return [CommandOutput(**dict(r)) for r in rows]

    def find_command_output(self, device_id: int, comando: str) -> Optional[CommandOutput]:
        """Exact command first (case/space-insensitive), then prefix, then substring."""
        rows = self.db.fetchall(
            "SELECT * FROM command_outputs WHERE device_id=? AND comando LIKE ? ORDER BY id",
            (device_id, f"%{comando.strip()}%")
        )
        wanted = comando.strip().lower()

        def rank(row) -> int:
            cmd = (row["comando"] or "").strip().lower()
            return 0 if cmd == wanted else 1 if cmd.startswith(wanted) else 2

        if rows:
            return CommandOutput(**dict(min(rows, key=rank)))
        return None

    # --- Parsed Data ---
    def save_inventory(self, inv: ParsedInventory):
        existing = self.db.fetchone(
            "SELECT id FROM parsed_inventory WHERE device_id=?", (inv.device_id,)
        )
        if existing:
            self.db.execute(
                "UPDATE parsed_inventory SET modelo=?, serial=?, version_software=?, "
                "imagen_boot=?, uptime=?, licencia=?, memoria=? WHERE device_id=?",
                (inv.modelo, inv.serial, inv.version_software, inv.imagen_boot,
                 inv.uptime, inv.licencia, inv.memoria, inv.device_id)
            )
        else:
            self.db.execute(
                "INSERT INTO parsed_inventory (device_id, modelo, serial, version_software, "
                "imagen_boot, uptime, licencia, memoria) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (inv.device_id, inv.modelo, inv.serial, inv.version_software,
                 inv.imagen_boot, inv.uptime, inv.licencia, inv.memoria)
            )

    def get_inventory(self, device_id: int) -> Optional[ParsedInventory]:
        row = self.db.fetchone(
            "SELECT * FROM parsed_inventory WHERE device_id=?", (device_id,)
        )
        if row:
            return ParsedInventory(**dict(row))
        return None

    def save_interfaces(self, device_id: int, interfaces: List[ParsedInterface]):
        self.db.execute("DELETE FROM parsed_interfaces WHERE device_id=?", (device_id,))
        for iface in interfaces:
            iface.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_interfaces (device_id, nombre, descripcion, estado_admin, "
                "estado_oper, speed, duplex, vlan, modo, crc_errors, input_errors, "
                "output_errors, drops, resets) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (iface.device_id, iface.nombre, iface.descripcion, iface.estado_admin,
                 iface.estado_oper, iface.speed, iface.duplex, iface.vlan, iface.modo,
                 iface.crc_errors, iface.input_errors, iface.output_errors,
                 iface.drops, iface.resets)
            )

    def get_interfaces(self, device_id: int) -> List[ParsedInterface]:
        rows = self.db.fetchall(
            "SELECT * FROM parsed_interfaces WHERE device_id=?", (device_id,)
        )
        return [ParsedInterface(**dict(r)) for r in rows]

    def save_vlans(self, device_id: int, vlans: List[ParsedVlan]):
        self.db.execute("DELETE FROM parsed_vlans WHERE device_id=?", (device_id,))
        for v in vlans:
            v.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_vlans (device_id, vlan_id, nombre, estado, puertos, "
                "native_vlan, allowed_vlans, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (v.device_id, v.vlan_id, v.nombre, v.estado, v.puertos,
                 v.native_vlan, v.allowed_vlans, v.mode)
            )

    def get_vlans(self, device_id: int) -> List[ParsedVlan]:
        rows = self.db.fetchall(
            "SELECT * FROM parsed_vlans WHERE device_id=?", (device_id,)
        )
        return [ParsedVlan(**dict(r)) for r in rows]

    def save_stp(self, device_id: int, stp_entries: List[ParsedStp]):
        self.db.execute("DELETE FROM parsed_stp WHERE device_id=?", (device_id,))
        for s in stp_entries:
            s.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_stp (device_id, vlan_instancia, root_bridge, "
                "puertos_bloqueados, priority, topo_changes, root_port) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (s.device_id, s.vlan_instancia, s.root_bridge, s.puertos_bloqueados,
                 s.priority, s.topo_changes, s.root_port)
            )

    def save_routing(self, device_id: int, routes: List[ParsedRouting]):
        self.db.execute("DELETE FROM parsed_routing WHERE device_id=?", (device_id,))
        for r in routes:
            r.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_routing (device_id, protocolo, destino, next_hop, "
                "tipo, metric, neighbors) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (r.device_id, r.protocolo, r.destino, r.next_hop,
                 r.tipo, r.metric, r.neighbors)
            )

    def save_security(self, sec: ParsedSecurity):
        existing = self.db.fetchone(
            "SELECT id FROM parsed_security WHERE device_id=?", (sec.device_id,)
        )
        if existing:
            self.db.execute(
                "UPDATE parsed_security SET vty_lines=?, transport_input=?, ssh_version=?, "
                "telnet_enabled=?, snmp_communities=?, snmp_version=?, aaa_enabled=?, "
                "ntp_servers=?, logging_servers=?, http_server=?, https_server=?, "
                "banners=?, acl_vty=? WHERE device_id=?",
                (sec.vty_lines, sec.transport_input, sec.ssh_version,
                 int(sec.telnet_enabled), sec.snmp_communities, sec.snmp_version,
                 int(sec.aaa_enabled), sec.ntp_servers, sec.logging_servers,
                 int(sec.http_server), int(sec.https_server), sec.banners,
                 sec.acl_vty, sec.device_id)
            )
        else:
            self.db.execute(
                "INSERT INTO parsed_security (device_id, vty_lines, transport_input, ssh_version, "
                "telnet_enabled, snmp_communities, snmp_version, aaa_enabled, ntp_servers, "
                "logging_servers, http_server, https_server, banners, acl_vty) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (sec.device_id, sec.vty_lines, sec.transport_input, sec.ssh_version,
                 int(sec.telnet_enabled), sec.snmp_communities, sec.snmp_version,
                 int(sec.aaa_enabled), sec.ntp_servers, sec.logging_servers,
                 int(sec.http_server), int(sec.https_server), sec.banners, sec.acl_vty)
            )

    def save_health(self, health: ParsedHealth):
        existing = self.db.fetchone(
            "SELECT id FROM parsed_health WHERE device_id=?", (health.device_id,)
        )
        if existing:
            self.db.execute(
                "UPDATE parsed_health SET cpu=?, memoria_uso=?, temperatura=?, "
                "fuente_poder=?, ventiladores=?, logs_criticos=?, reloads=?, "
                "hardware_errors=? WHERE device_id=?",
                (health.cpu, health.memoria_uso, health.temperatura,
                 health.fuente_poder, health.ventiladores, health.logs_criticos,
                 health.reloads, health.hardware_errors, health.device_id)
            )
        else:
            self.db.execute(
                "INSERT INTO parsed_health (device_id, cpu, memoria_uso, temperatura, "
                "fuente_poder, ventiladores, logs_criticos, reloads, hardware_errors) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (health.device_id, health.cpu, health.memoria_uso, health.temperatura,
                 health.fuente_poder, health.ventiladores, health.logs_criticos,
                 health.reloads, health.hardware_errors)
            )

    # --- Wireless APs ---
    def save_aps(self, device_id: int, aps: List[ParsedWirelessAp]):
        self.db.execute("DELETE FROM parsed_wireless_aps WHERE device_id=?", (device_id,))
        for ap in aps:
            ap.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_wireless_aps (device_id, nombre, modelo, serial, "
                "direccion_ip, direccion_mac, estado, canal_24ghz, potencia_24ghz, "
                "canal_5ghz, potencia_5ghz, clientes_conectados, version_software, pais) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (ap.device_id, ap.nombre, ap.modelo, ap.serial, ap.direccion_ip,
                 ap.direccion_mac, ap.estado, ap.canal_24ghz, ap.potencia_24ghz,
                 ap.canal_5ghz, ap.potencia_5ghz, ap.clientes_conectados,
                 ap.version_software, ap.pais)
            )

    def get_aps(self, device_id: int) -> List[ParsedWirelessAp]:
        rows = self.db.fetchall(
            "SELECT * FROM parsed_wireless_aps WHERE device_id=?", (device_id,)
        )
        return [ParsedWirelessAp(**dict(r)) for r in rows]

    # --- Wireless WLANs ---
    def save_wlans(self, device_id: int, wlans: List[ParsedWirelessWlan]):
        self.db.execute("DELETE FROM parsed_wireless_wlans WHERE device_id=?", (device_id,))
        for wlan in wlans:
            wlan.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_wireless_wlans (device_id, wlan_id, ssid, estado, "
                "seguridad, wpa_version, broadcast_ssid, vlan_id, max_clientes) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (wlan.device_id, wlan.wlan_id, wlan.ssid, wlan.estado,
                 wlan.seguridad, wlan.wpa_version, int(wlan.broadcast_ssid),
                 wlan.vlan_id, wlan.max_clientes)
            )

    def get_wlans(self, device_id: int) -> List[ParsedWirelessWlan]:
        rows = self.db.fetchall(
            "SELECT * FROM parsed_wireless_wlans WHERE device_id=?", (device_id,)
        )
        return [ParsedWirelessWlan(**dict(r)) for r in rows]

    # --- Neighbors ---
    def save_neighbors(self, device_id: int, neighbors: List[ParsedNeighbor]):
        self.db.execute("DELETE FROM parsed_neighbors WHERE device_id=?", (device_id,))
        for n in neighbors:
            n.device_id = device_id
            self.db.execute(
                "INSERT INTO parsed_neighbors (device_id, local_hostname, local_interface, "
                "neighbor_hostname, neighbor_ip, neighbor_platform, neighbor_interface, "
                "protocol, vlan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (n.device_id, n.local_hostname, n.local_interface,
                 n.neighbor_hostname, n.neighbor_ip, n.neighbor_platform,
                 n.neighbor_interface, n.protocol, n.vlan)
            )

    def get_neighbors(self, device_id: int) -> List[ParsedNeighbor]:
        rows = self.db.fetchall(
            "SELECT * FROM parsed_neighbors WHERE device_id=?", (device_id,)
        )
        return [ParsedNeighbor(**dict(r)) for r in rows]

    def get_all_neighbors(self, audit_id: int) -> List[ParsedNeighbor]:
        rows = self.db.fetchall("""
            SELECT n.* FROM parsed_neighbors n
            JOIN devices d ON d.id = n.device_id
            WHERE d.audit_id = ?
        """, (audit_id,))
        return [ParsedNeighbor(**dict(r)) for r in rows]

    # --- Findings ---
    def save_finding(self, f: Finding) -> int:
        cur = self.db.execute(
            "INSERT INTO findings (audit_id, device_id, hostname, regla_id, categoria, "
            "subcategoria, criticidad, hallazgo, impacto, evidencia, comando_origen, "
            "recomendacion, confianza, requiere_validacion_manual, motivo_validacion, regla_origen, objeto) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (f.audit_id, f.device_id, f.hostname, f.regla_id, f.categoria,
             f.subcategoria, f.criticidad, f.hallazgo, f.impacto, f.evidencia,
             f.comando_origen, f.recomendacion, f.confianza,
             int(f.requiere_validacion_manual), f.motivo_validacion, f.regla_origen, f.objeto)
        )
        return cur.lastrowid

    def get_findings_by_audit(self, audit_id: int) -> List[Finding]:
        rows = self.db.fetchall("SELECT * FROM findings WHERE audit_id=?", (audit_id,))
        return [Finding(**dict(r)) for r in rows]

    def get_findings_grouped(self, audit_id: int, exclude_ids: Optional[set[int]] = None) -> List[dict]:
        """Hallazgos agrupados por regla; `exclude_ids` omite instancias (p. ej. falsos positivos)."""
        excl = sorted(exclude_ids or ())
        skip = f" AND id NOT IN ({','.join('?' * len(excl))})" if excl else ""
        rows = self.db.fetchall(f"""
            SELECT regla_id, categoria, subcategoria, criticidad, hallazgo,
                   recomendacion, COUNT(*) as cantidad,
                   GROUP_CONCAT(DISTINCT hostname) as equipos,
                   MAX(evidencia) as evidencia_rep,
                   MAX(requiere_validacion_manual) AS requiere_validacion_manual,
                   GROUP_CONCAT(DISTINCT comando_origen) as comando_origen
            FROM findings WHERE audit_id=?{skip}
            GROUP BY regla_id, hallazgo
            ORDER BY criticidad, categoria
        """, (audit_id, *excl))
        result = []
        for r in rows:
            d = dict(r)
            d["equipos"] = d["equipos"].split(",") if d["equipos"] else []
            d["cantidad"] = d["cantidad"]
            result.append(d)
        return result

    def finding_ids(self, audit_id: int) -> set[int]:
        rows = self.db.fetchall("SELECT id FROM findings WHERE audit_id=?", (audit_id,))
        return {r["id"] for r in rows}

    # --- Triage ---
    def get_triage(self, audit_id: int) -> Dict[int, TriageRow]:
        """finding_id -> fila de triage de los hallazgos de la auditoria (sin fila = abierto)."""
        rows = self.db.fetchall(
            "SELECT t.* FROM finding_triage t JOIN findings f ON f.id = t.finding_id WHERE f.audit_id=?",
            (audit_id,))
        return {r["finding_id"]: TriageRow(
            finding_id=r["finding_id"], estado=r["estado"], nota=r["nota"], heredado=bool(r["heredado"]),
            origen_audit_id=r["origen_audit_id"], updated_at=r["updated_at"]) for r in rows}

    def set_triage(self, finding_ids: List[int], estado: str, nota: Optional[str]) -> int:
        """Estado manual: 'abierto' borra las filas (Revertir); otro estado hace upsert y reemplaza al heredado.

        nota=None conserva la nota existente. Devuelve cuantos hallazgos quedaron en el estado pedido.
        """
        ids = sorted(set(finding_ids))
        conn = self.db.get_connection()
        try:
            if estado == "abierto":
                conn.executemany("DELETE FROM finding_triage WHERE finding_id=?", [(i,) for i in ids])
            else:
                now = datetime.now().isoformat(timespec="microseconds")
                conn.executemany(
                    "INSERT INTO finding_triage (finding_id, estado, nota, heredado, origen_audit_id, updated_at) "
                    "VALUES (?, ?, COALESCE(?, ''), 0, NULL, ?) "
                    "ON CONFLICT(finding_id) DO UPDATE SET estado=excluded.estado, "
                    "nota=COALESCE(?, finding_triage.nota), heredado=0, origen_audit_id=NULL, "
                    "updated_at=excluded.updated_at",
                    [(i, estado, nota, now, nota) for i in ids])
            conn.commit()
        finally:
            conn.close()
        return len(ids)

    def insert_inherited_triage(self, rows: List[Tuple[int, str, str, int]]) -> int:
        """Inserta (finding_id, estado, nota, origen_audit_id) con heredado=1; nunca pisa una fila existente."""
        now = datetime.now().isoformat(timespec="microseconds")
        conn = self.db.get_connection()
        try:
            before = conn.total_changes
            conn.executemany(
                "INSERT OR IGNORE INTO finding_triage "
                "(finding_id, estado, nota, heredado, origen_audit_id, updated_at) VALUES (?, ?, ?, 1, ?, ?)",
                [(fid, estado, nota, origen, now) for fid, estado, nota, origen in rows])
            conn.commit()
            return conn.total_changes - before
        finally:
            conn.close()

    def triage_counts(self, audit_id: int) -> Tuple[int, int, int]:
        """(hallazgos vigentes, falsos positivos, heredados) de la auditoria."""
        row = self.db.fetchone(
            "SELECT COUNT(*) AS n, "
            "COALESCE(SUM(t.estado = 'falso_positivo'), 0) AS fp, "
            "COALESCE(SUM(t.heredado = 1), 0) AS her "
            "FROM findings f LEFT JOIN finding_triage t ON t.finding_id = f.id WHERE f.audit_id=?",
            (audit_id,))
        return int(row["n"]) - int(row["fp"]), int(row["fp"]), int(row["her"])

    # --- Coverage ---
    def save_coverage(self, c: CoverageEntry):
        self.db.execute(
            "INSERT INTO coverage (audit_id, device_id, comando, encontrado, confianza) "
            "VALUES (?, ?, ?, ?, ?)",
            (c.audit_id, c.device_id, c.comando, int(c.encontrado), c.confianza)
        )

    def get_coverage(self, audit_id: int) -> List[CoverageEntry]:
        rows = self.db.fetchall("SELECT * FROM coverage WHERE audit_id=?", (audit_id,))
        return [CoverageEntry(**dict(r)) for r in rows]

    def get_coverage_matrix(self, audit_id: int) -> Dict[str, Dict[str, dict]]:
        rows = self.db.fetchall("""
            SELECT d.hostname, c.comando, c.encontrado, c.confianza
            FROM coverage c
            JOIN devices d ON d.id = c.device_id
            WHERE c.audit_id = ?
            ORDER BY d.hostname, c.comando
        """, (audit_id,))
        matrix = {}
        for r in rows:
            host = r["hostname"]
            if host not in matrix:
                matrix[host] = {}
            matrix[host][r["comando"]] = {
                "encontrado": bool(r["encontrado"]),
                "confianza": r["confianza"]
            }
        return matrix

    # --- Topology Node Positions ---
    def save_topology_positions(self, audit_id: int, positions: Dict[str, Tuple[float, float]]):
        """Reemplaza las posiciones del audit en una sola transaccion (UPSERT, sin carreras)."""
        conn = self.db.get_connection()
        conn.isolation_level = None  # control manual de la transaccion
        try:
            conn.execute("BEGIN IMMEDIATE")  # serializa escritores concurrentes
            try:
                conn.execute("CREATE TEMP TABLE IF NOT EXISTS _keep_keys (k TEXT PRIMARY KEY)")
                conn.execute("DELETE FROM _keep_keys")
                conn.executemany("INSERT INTO _keep_keys (k) VALUES (?)", [(k,) for k in positions])
                conn.execute(
                    "DELETE FROM topology_node_positions WHERE audit_id=? "
                    "AND node_key NOT IN (SELECT k FROM _keep_keys)",
                    (audit_id,),
                )
                conn.executemany(
                    "INSERT INTO topology_node_positions (audit_id, node_key, x, y) VALUES (?, ?, ?, ?) "
                    "ON CONFLICT(audit_id, node_key) DO UPDATE SET x=excluded.x, y=excluded.y",
                    [(audit_id, key, x, y) for key, (x, y) in positions.items()],
                )
                conn.execute("COMMIT")
            except BaseException:
                conn.execute("ROLLBACK")
                raise
        finally:
            conn.close()

    def load_topology_positions(self, audit_id: int) -> Dict[str, Tuple[float, float]]:
        rows = self.db.fetchall(
            "SELECT node_key, x, y FROM topology_node_positions WHERE audit_id=?", (audit_id,)
        )
        return {r["node_key"]: (r["x"], r["y"]) for r in rows}

    # --- Exports ---
    def save_export(self, e: ExportRecord) -> int:
        cur = self.db.execute(
            "INSERT INTO exports (audit_id, tipo, ruta, fecha) VALUES (?, ?, ?, ?)",
            (e.audit_id, e.tipo, e.ruta, e.fecha)
        )
        return cur.lastrowid

    def get_exports(self, audit_id: int) -> List[ExportRecord]:
        rows = self.db.fetchall("SELECT * FROM exports WHERE audit_id=?", (audit_id,))
        return [ExportRecord(**dict(r)) for r in rows]
