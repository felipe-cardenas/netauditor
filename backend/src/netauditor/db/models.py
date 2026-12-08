from dataclasses import dataclass
from datetime import datetime


@dataclass
class Audit:
    id: int = 0
    nombre: str = ""
    cliente: str = ""
    fecha: str = ""
    descripcion: str = ""
    zip_path: str = ""
    estado: str = "pendiente"
    created_at: str = ""
    client_id: int | None = None

    def __post_init__(self):
        if not self.fecha:
            self.fecha = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        if not self.created_at:
            self.created_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")


@dataclass
class Client:
    id: int = 0
    nombre: str = ""
    nombre_norm: str = ""
    created_at: str = ""


@dataclass
class AuditFile:
    id: int = 0
    audit_id: int = 0
    nombre: str = ""
    tamano: int = 0
    hash: str = ""
    encoding: str = "utf-8"
    comando_detectado: str = ""
    es_duplicado: bool = False
    fecha_carga: str = ""


@dataclass
class Device:
    id: int = 0
    audit_id: int = 0
    hostname: str = ""
    hostname_original: str = ""
    plataforma: str = "unknown"
    tipo_equipo: str = "unknown"
    confianza_hostname: str = "baja"
    fuente_hostname: str = ""
    evidencia_hostname: str = ""
    tipo_visual: str = "unknown"


@dataclass
class CommandOutput:
    id: int = 0
    device_id: int = 0
    file_id: int = 0
    comando: str = ""
    contenido: str = ""
    confianza: str = "media"
    linea_inicio: int = 0
    linea_fin: int = 0


@dataclass
class ParsedInventory:
    id: int = 0
    device_id: int = 0
    modelo: str = ""
    serial: str = ""
    version_software: str = ""
    imagen_boot: str = ""
    uptime: str = ""
    licencia: str = ""
    memoria: str = ""


@dataclass
class ParsedInterface:
    id: int = 0
    device_id: int = 0
    nombre: str = ""
    descripcion: str = ""
    estado_admin: str = ""
    estado_oper: str = ""
    speed: str = ""
    duplex: str = ""
    vlan: str = ""
    modo: str = ""
    crc_errors: int = 0
    input_errors: int = 0
    output_errors: int = 0
    drops: int = 0
    resets: int = 0


@dataclass
class ParsedVlan:
    id: int = 0
    device_id: int = 0
    vlan_id: str = ""
    nombre: str = ""
    estado: str = ""
    puertos: str = ""
    native_vlan: str = ""
    allowed_vlans: str = ""
    mode: str = ""


@dataclass
class ParsedStp:
    id: int = 0
    device_id: int = 0
    vlan_instancia: str = ""
    root_bridge: str = ""
    puertos_bloqueados: int = 0
    priority: str = ""
    topo_changes: int = 0
    root_port: str = ""


@dataclass
class ParsedRouting:
    id: int = 0
    device_id: int = 0
    protocolo: str = ""
    destino: str = ""
    next_hop: str = ""
    tipo: str = ""
    metric: str = ""
    neighbors: str = ""


@dataclass
class ParsedSecurity:
    id: int = 0
    device_id: int = 0
    vty_lines: str = ""
    transport_input: str = ""
    ssh_version: str = ""
    telnet_enabled: bool = False
    snmp_communities: str = ""
    snmp_version: str = ""
    aaa_enabled: bool = False
    ntp_servers: str = ""
    logging_servers: str = ""
    http_server: bool = False
    https_server: bool = False
    banners: str = ""
    acl_vty: str = ""


@dataclass
class ParsedHealth:
    id: int = 0
    device_id: int = 0
    cpu: str = ""
    memoria_uso: str = ""
    temperatura: str = ""
    fuente_poder: str = ""
    ventiladores: str = ""
    logs_criticos: str = ""
    reloads: str = ""
    hardware_errors: str = ""


@dataclass
class Finding:
    id: int = 0
    audit_id: int = 0
    device_id: int = 0
    hostname: str = ""
    regla_id: str = ""
    categoria: str = ""
    subcategoria: str = ""
    criticidad: str = "Media"
    hallazgo: str = ""
    impacto: str = ""
    evidencia: str = ""
    comando_origen: str = ""
    recomendacion: str = ""
    confianza: str = "Media"
    requiere_validacion_manual: bool = False
    motivo_validacion: str = ""
    regla_origen: str = ""
    objeto: str = ""


@dataclass
class TriageRow:
    """Estado de triage guardado de un hallazgo (sin fila = abierto)."""
    finding_id: int
    estado: str
    nota: str
    heredado: bool
    origen_audit_id: int | None
    updated_at: str


@dataclass
class CoverageEntry:
    id: int = 0
    audit_id: int = 0
    device_id: int = 0
    comando: str = ""
    encontrado: bool = False
    confianza: str = ""


@dataclass
class ParsedWirelessAp:
    id: int = 0
    device_id: int = 0
    nombre: str = ""
    modelo: str = ""
    serial: str = ""
    direccion_ip: str = ""
    direccion_mac: str = ""
    estado: str = ""
    canal_24ghz: str = ""
    potencia_24ghz: str = ""
    canal_5ghz: str = ""
    potencia_5ghz: str = ""
    clientes_conectados: int = 0
    version_software: str = ""
    pais: str = ""


@dataclass
class ParsedWirelessWlan:
    id: int = 0
    device_id: int = 0
    wlan_id: str = ""
    ssid: str = ""
    estado: str = ""
    seguridad: str = ""
    wpa_version: str = ""
    broadcast_ssid: bool = True
    vlan_id: str = ""
    max_clientes: int = 0


@dataclass
class ParsedNeighbor:
    id: int = 0
    device_id: int = 0
    local_hostname: str = ""
    local_interface: str = ""
    neighbor_hostname: str = ""
    neighbor_ip: str = ""
    neighbor_platform: str = ""
    neighbor_interface: str = ""
    protocol: str = "cdp"
    vlan: str = ""


@dataclass
class TopologyNodePosition:
    id: int = 0
    audit_id: int = 0
    node_key: str = ""
    x: float = 0.0
    y: float = 0.0


@dataclass
class ExportRecord:
    id: int = 0
    audit_id: int = 0
    tipo: str = ""
    ruta: str = ""
    fecha: str = ""
