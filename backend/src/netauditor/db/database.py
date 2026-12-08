import sqlite3
import os
import logging
from typing import Optional
from datetime import datetime

from ..settings import get_db_path

logger = logging.getLogger(__name__)


class Database:
    _instance: Optional["Database"] = None

    def __new__(cls, db_path: str = ""):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    @classmethod
    def reset_instance(cls) -> None:
        """Olvida el singleton para que el siguiente Database(path) use otra ruta."""
        cls._instance = None

    def __init__(self, db_path: str = ""):
        if hasattr(self, "_initialized") and self._initialized:
            return
        self._initialized = True
        self.db_path = db_path or str(get_db_path())
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._create_tables()

    def get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def _create_tables(self):
        conn = self.get_connection()
        try:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS audits (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre TEXT NOT NULL,
                    cliente TEXT DEFAULT '',
                    fecha TEXT DEFAULT '',
                    descripcion TEXT DEFAULT '',
                    zip_path TEXT DEFAULT '',
                    estado TEXT DEFAULT 'pendiente',
                    created_at TEXT DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS clients (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre TEXT NOT NULL,
                    nombre_norm TEXT NOT NULL UNIQUE,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS files (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    nombre TEXT NOT NULL,
                    tamano INTEGER DEFAULT 0,
                    hash TEXT DEFAULT '',
                    encoding TEXT DEFAULT 'utf-8',
                    comando_detectado TEXT DEFAULT '',
                    es_duplicado INTEGER DEFAULT 0,
                    fecha_carga TEXT DEFAULT '',
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS devices (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    hostname TEXT DEFAULT '',
                    hostname_original TEXT DEFAULT '',
                    plataforma TEXT DEFAULT 'unknown',
                    tipo_equipo TEXT DEFAULT 'unknown',
                    confianza_hostname TEXT DEFAULT 'baja',
                    fuente_hostname TEXT DEFAULT '',
                    evidencia_hostname TEXT DEFAULT '',
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS command_outputs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    file_id INTEGER,
                    comando TEXT DEFAULT '',
                    contenido TEXT DEFAULT '',
                    confianza TEXT DEFAULT 'media',
                    linea_inicio INTEGER DEFAULT 0,
                    linea_fin INTEGER DEFAULT 0,
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_inventory (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL UNIQUE,
                    modelo TEXT DEFAULT '',
                    serial TEXT DEFAULT '',
                    version_software TEXT DEFAULT '',
                    imagen_boot TEXT DEFAULT '',
                    uptime TEXT DEFAULT '',
                    licencia TEXT DEFAULT '',
                    memoria TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_interfaces (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    nombre TEXT DEFAULT '',
                    descripcion TEXT DEFAULT '',
                    estado_admin TEXT DEFAULT '',
                    estado_oper TEXT DEFAULT '',
                    speed TEXT DEFAULT '',
                    duplex TEXT DEFAULT '',
                    vlan TEXT DEFAULT '',
                    modo TEXT DEFAULT '',
                    crc_errors INTEGER DEFAULT 0,
                    input_errors INTEGER DEFAULT 0,
                    output_errors INTEGER DEFAULT 0,
                    drops INTEGER DEFAULT 0,
                    resets INTEGER DEFAULT 0,
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_vlans (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    vlan_id TEXT DEFAULT '',
                    nombre TEXT DEFAULT '',
                    estado TEXT DEFAULT '',
                    puertos TEXT DEFAULT '',
                    native_vlan TEXT DEFAULT '',
                    allowed_vlans TEXT DEFAULT '',
                    mode TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_stp (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    vlan_instancia TEXT DEFAULT '',
                    root_bridge TEXT DEFAULT '',
                    puertos_bloqueados INTEGER DEFAULT 0,
                    priority TEXT DEFAULT '',
                    topo_changes INTEGER DEFAULT 0,
                    root_port TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_routing (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    protocolo TEXT DEFAULT '',
                    destino TEXT DEFAULT '',
                    next_hop TEXT DEFAULT '',
                    tipo TEXT DEFAULT '',
                    metric TEXT DEFAULT '',
                    neighbors TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_security (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL UNIQUE,
                    vty_lines TEXT DEFAULT '',
                    transport_input TEXT DEFAULT '',
                    ssh_version TEXT DEFAULT '',
                    telnet_enabled INTEGER DEFAULT 0,
                    snmp_communities TEXT DEFAULT '',
                    snmp_version TEXT DEFAULT '',
                    aaa_enabled INTEGER DEFAULT 0,
                    ntp_servers TEXT DEFAULT '',
                    logging_servers TEXT DEFAULT '',
                    http_server INTEGER DEFAULT 0,
                    https_server INTEGER DEFAULT 0,
                    banners TEXT DEFAULT '',
                    acl_vty TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_health (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL UNIQUE,
                    cpu TEXT DEFAULT '',
                    memoria_uso TEXT DEFAULT '',
                    temperatura TEXT DEFAULT '',
                    fuente_poder TEXT DEFAULT '',
                    ventiladores TEXT DEFAULT '',
                    logs_criticos TEXT DEFAULT '',
                    reloads TEXT DEFAULT '',
                    hardware_errors TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_wireless_aps (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    nombre TEXT DEFAULT '',
                    modelo TEXT DEFAULT '',
                    serial TEXT DEFAULT '',
                    direccion_ip TEXT DEFAULT '',
                    direccion_mac TEXT DEFAULT '',
                    estado TEXT DEFAULT '',
                    canal_24ghz TEXT DEFAULT '',
                    potencia_24ghz TEXT DEFAULT '',
                    canal_5ghz TEXT DEFAULT '',
                    potencia_5ghz TEXT DEFAULT '',
                    clientes_conectados INTEGER DEFAULT 0,
                    version_software TEXT DEFAULT '',
                    pais TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_wireless_wlans (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    wlan_id TEXT DEFAULT '',
                    ssid TEXT DEFAULT '',
                    estado TEXT DEFAULT '',
                    seguridad TEXT DEFAULT '',
                    wpa_version TEXT DEFAULT '',
                    broadcast_ssid INTEGER DEFAULT 1,
                    vlan_id TEXT DEFAULT '',
                    max_clientes INTEGER DEFAULT 0,
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS parsed_neighbors (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    device_id INTEGER NOT NULL,
                    local_hostname TEXT DEFAULT '',
                    local_interface TEXT DEFAULT '',
                    neighbor_hostname TEXT DEFAULT '',
                    neighbor_ip TEXT DEFAULT '',
                    neighbor_platform TEXT DEFAULT '',
                    neighbor_interface TEXT DEFAULT '',
                    protocol TEXT DEFAULT 'cdp',
                    vlan TEXT DEFAULT '',
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS findings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    device_id INTEGER,
                    hostname TEXT DEFAULT '',
                    regla_id TEXT DEFAULT '',
                    categoria TEXT DEFAULT '',
                    subcategoria TEXT DEFAULT '',
                    criticidad TEXT DEFAULT 'Media',
                    hallazgo TEXT DEFAULT '',
                    impacto TEXT DEFAULT '',
                    evidencia TEXT DEFAULT '',
                    comando_origen TEXT DEFAULT '',
                    recomendacion TEXT DEFAULT '',
                    confianza TEXT DEFAULT 'Media',
                    requiere_validacion_manual INTEGER DEFAULT 0,
                    motivo_validacion TEXT DEFAULT '',
                    regla_origen TEXT DEFAULT '',
                    objeto TEXT DEFAULT '',
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS finding_triage (
                    finding_id INTEGER PRIMARY KEY REFERENCES findings(id) ON DELETE CASCADE,
                    estado TEXT NOT NULL CHECK(estado IN ('aceptado','falso_positivo','corregido')),
                    nota TEXT NOT NULL DEFAULT '',
                    heredado INTEGER NOT NULL DEFAULT 0,
                    origen_audit_id INTEGER,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS coverage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    device_id INTEGER NOT NULL,
                    comando TEXT DEFAULT '',
                    encontrado INTEGER DEFAULT 0,
                    confianza TEXT DEFAULT '',
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE,
                    FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS topology_node_positions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    node_key TEXT NOT NULL,
                    x REAL DEFAULT 0.0,
                    y REAL DEFAULT 0.0,
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE,
                    UNIQUE(audit_id, node_key)
                );

                CREATE TABLE IF NOT EXISTS exports (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id INTEGER NOT NULL,
                    tipo TEXT DEFAULT '',
                    ruta TEXT DEFAULT '',
                    fecha TEXT DEFAULT '',
                    FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE
                );

            """)
            # migrate existing DBs: add hostname_original column if missing
            try:
                conn.execute("ALTER TABLE devices ADD COLUMN hostname_original TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                conn.execute("ALTER TABLE parsed_health ADD COLUMN clientes_totales TEXT DEFAULT ''")
            except Exception:
                pass
            try:
                conn.execute("ALTER TABLE parsed_health ADD COLUMN broadcast_mode TEXT DEFAULT ''")
            except Exception:
                pass
            cols = {row[1] for row in conn.execute("PRAGMA table_info(devices)")}
            fcols = {row[1] for row in conn.execute("PRAGMA table_info(findings)")}
            if "objeto" not in fcols:
                conn.execute("ALTER TABLE findings ADD COLUMN objeto TEXT DEFAULT ''")
            acols = {row[1] for row in conn.execute("PRAGMA table_info(audits)")}
            if "client_id" not in acols:
                conn.execute("ALTER TABLE audits ADD COLUMN client_id INTEGER REFERENCES clients(id)")
            self._link_clients(conn)
            if "tipo_visual" not in cols:
                conn.execute("ALTER TABLE devices ADD COLUMN tipo_visual TEXT DEFAULT 'unknown'")
            conn.execute(
                "CREATE TABLE IF NOT EXISTS topology_layer_overrides ("
                "audit_id INTEGER, node_key TEXT, layer TEXT, "
                "PRIMARY KEY(audit_id, node_key))"
            )
            conn.execute(
                "CREATE TABLE IF NOT EXISTS audit_notes ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                "audit_id INTEGER NOT NULL, "
                "tipo TEXT NOT NULL CHECK(tipo IN ('limitacion','archivo_descartado')), "
                "texto TEXT NOT NULL DEFAULT '', "
                "FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE)"
            )
            conn.commit()
            logger.info("Database tables created successfully at %s", self.db_path)
        except Exception as e:
            logger.error("Error creating tables: %s", e)
            raise
        finally:
            conn.close()

    @staticmethod
    def _link_clients(conn: sqlite3.Connection) -> None:
        """Migracion idempotente: enlaza auditorias con cliente de texto a la tabla clients."""
        from ..core.clients import normalize_client

        rows = conn.execute(
            "SELECT id, cliente FROM audits WHERE client_id IS NULL AND TRIM(COALESCE(cliente, '')) != '' "
            "ORDER BY id"
        ).fetchall()
        for audit_id, cliente in ((r[0], r[1]) for r in rows):
            limpio, norm = normalize_client(cliente)
            if not norm:
                continue
            row = conn.execute("SELECT id, nombre FROM clients WHERE nombre_norm=?", (norm,)).fetchone()
            if row is None:
                cur = conn.execute(
                    "INSERT INTO clients (nombre, nombre_norm, created_at) VALUES (?, ?, ?)",
                    (limpio, norm, datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
                )
                client_id, nombre = cur.lastrowid, limpio
            else:
                client_id, nombre = row[0], row[1]
            # el texto de la auditoria queda igual al nombre limpio del cliente enlazado
            conn.execute("UPDATE audits SET client_id=?, cliente=? WHERE id=?", (client_id, nombre, audit_id))

    def execute(self, query: str, params: tuple = ()):
        conn = self.get_connection()
        try:
            cur = conn.execute(query, params)
            conn.commit()
            return cur
        except Exception as e:
            logger.error("DB error: %s | Query: %s", e, query)
            raise
        finally:
            conn.close()

    def fetchone(self, query: str, params: tuple = ()):
        conn = self.get_connection()
        try:
            cur = conn.execute(query, params)
            return cur.fetchone()
        finally:
            conn.close()

    def fetchall(self, query: str, params: tuple = ()):
        conn = self.get_connection()
        try:
            cur = conn.execute(query, params)
            return cur.fetchall()
        finally:
            conn.close()

    def delete_audit(self, audit_id: int):
        self.execute("DELETE FROM audit_notes WHERE audit_id = ?", (audit_id,))
        self.execute("DELETE FROM audits WHERE id = ?", (audit_id,))

    def backup(self, max_backups: int = 30) -> str:
        """Create a timestamped sqlite backup and keep a rolling window."""
        backup_dir = os.path.join(os.path.dirname(self.db_path), "backups")
        os.makedirs(backup_dir, exist_ok=True)

        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        dst = os.path.join(backup_dir, f"auditor_{stamp}.db")

        src_conn = self.get_connection()
        dst_conn = sqlite3.connect(dst)
        try:
            src_conn.backup(dst_conn)
            dst_conn.commit()
        finally:
            dst_conn.close()
            src_conn.close()

        files = [
            os.path.join(backup_dir, f)
            for f in os.listdir(backup_dir)
            if f.lower().endswith(".db")
        ]
        files.sort(key=lambda p: os.path.getmtime(p), reverse=True)
        for old in files[max_backups:]:
            try:
                os.remove(old)
            except OSError:
                pass

        logger.info("Database backup created at %s", dst)
        return dst
