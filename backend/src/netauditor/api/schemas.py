"""Modelos pydantic de la API (declarados explicitamente para el cliente OpenAPI)."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from netauditor.core.triage import EstadoTriage

JobStatus = Literal["queued", "running", "done", "error", "cancelled"]
TERMINAL_STATUSES = ("done", "error", "cancelled")


class AuditCreate(BaseModel):
    nombre: str = Field(min_length=1, max_length=120)
    cliente: str = ""
    descripcion: str = ""
    client_id: int | None = None


class ClientOut(BaseModel):
    id: int
    nombre: str
    audit_count: int
    last_audit_fecha: str | None = None


class ClientCreate(BaseModel):
    nombre: str = Field(max_length=120)


class ClientRename(BaseModel):
    nombre: str = Field(max_length=120)


class AuditPatch(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=120)
    descripcion: str | None = None
    client_id: int | None = None
    cliente: str | None = Field(default=None, max_length=120)


class AuditOut(BaseModel):
    id: int
    nombre: str
    cliente: str
    fecha: str
    descripcion: str
    estado: str
    device_count: int
    finding_count: int
    client_id: int | None = None
    previous_audit_id: int | None = None
    descartados: int
    heredados: int


class AttentionOut(BaseModel):
    audit: AuditOut
    altas: int


class ClientProgressOut(BaseModel):
    client_id: int
    nombre: str
    actual: AuditOut
    anterior: AuditOut | None = None
    abiertos_actual: int
    abiertos_anterior: int | None = None


class DashboardOut(BaseModel):
    atencion: list[AttentionOut]
    progreso_clientes: list[ClientProgressOut]


class JobState(BaseModel):
    job_id: str
    status: JobStatus = "queued"
    progress: int = Field(default=0, ge=0, le=100)
    message: str = ""
    audit_id: int | None = None
    log: list[str] = Field(default_factory=list)
    error: str | None = None


class JobCreated(BaseModel):
    job_id: str


class HealthOut(BaseModel):
    status: str
    version: str


class DeviceOut(BaseModel):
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


class InventoryOut(BaseModel):
    id: int = 0
    device_id: int = 0
    modelo: str = ""
    serial: str = ""
    version_software: str = ""
    imagen_boot: str = ""
    uptime: str = ""
    licencia: str = ""
    memoria: str = ""


class InterfaceOut(BaseModel):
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


class ReappearedOut(BaseModel):
    audit_id: int
    nombre: str


class TriageUpdate(BaseModel):
    finding_ids: list[int] = Field(min_length=1, max_length=1000)
    estado: EstadoTriage
    nota: str | None = Field(default=None, max_length=2000)


class TriageResult(BaseModel):
    updated: int


class FindingOut(BaseModel):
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
    estado: str = "abierto"
    nota: str = ""
    heredado: bool = False
    origen_audit_id: int | None = None
    origen_audit_nombre: str | None = None
    reaparecido_de: ReappearedOut | None = None


class EvidenceLineOut(BaseModel):
    numero: int | None = None
    texto: str
    coincide: bool


class EvidenceOut(BaseModel):
    hostname: str
    comando: str
    encontrado_salida: bool
    mensaje: str | None = None
    lineas: list[EvidenceLineOut]


class DeviceDetail(BaseModel):
    device: DeviceOut
    inventory: InventoryOut | None = None
    interfaces: list[InterfaceOut]
    findings: list[FindingOut]


class CategoriaCount(BaseModel):
    categoria: str
    cantidad: int


class EquipoCount(BaseModel):
    hostname: str
    device_id: int
    cantidad: int
    por_criticidad: dict[str, int]


class ReglaCount(BaseModel):
    regla_id: str
    hallazgo: str
    criticidad: str
    equipos: int
    cantidad: int


class SummaryOut(BaseModel):
    audit: AuditOut
    total_equipos: int
    total_hallazgos: int
    descartados: int
    por_criticidad: dict[str, int]
    por_categoria: list[CategoriaCount]
    top_equipos: list[EquipoCount]
    top_reglas: list[ReglaCount]
    completitud: float | None = None
    limitaciones: list[str]


class CoverageCommand(BaseModel):
    comando: str
    encontrado: bool
    confianza: str = ""


class CoverageEquipo(BaseModel):
    device_id: int
    hostname: str
    porcentaje: float | None = None
    comandos: list[CoverageCommand]


class CoverageGlobal(BaseModel):
    porcentaje: float | None = None
    encontrados: int
    total: int


class CoverageFaltante(BaseModel):
    plataforma: str
    comandos: list[str]
    equipos: list[str]
    reglas_sin_evaluar: list[str]


class CoverageOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    global_: CoverageGlobal = Field(alias="global")
    equipos: list[CoverageEquipo]
    faltantes: list[CoverageFaltante] = []
