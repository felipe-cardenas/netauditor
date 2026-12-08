"""Plantillas de mensajes es/en y reconocimiento de texto espanol guardado."""
import re
from typing import Any

from netauditor.i18n.lang import Lang

MESSAGES: dict[str, dict[Lang, str]] = {
    "cmd_not_found": {
        "es": "Comando '{cmd}' no encontrado o sin coincidencia",
        "en": "Command '{cmd}' not found or no match",
    },
    "cmd_missing_reason": {
        "es": "No se encontró {cmd}; {reason}",
        "en": "{cmd} not found; {reason}",
    },
    "reason_no_running_config": {
        "es": "no fue posible validar AAA, NTP, SNMP, VTY ni logging",
        "en": "AAA, NTP, SNMP, VTY and logging could not be validated",
    },
    "reason_no_version": {
        "es": "no fue posible validar versión de software ni modelo",
        "en": "software version and model could not be validated",
    },
    "reason_no_stp": {
        "es": "no fue posible validar STP ni topología",
        "en": "STP and topology could not be validated",
    },
    "dup_file": {
        "es": "Archivo duplicado omitido: {name}",
        "en": "Duplicate file skipped: {name}",
    },
    "file_error": {
        "es": "Error procesando {name}: {error}",
        "en": "Error processing {name}: {error}",
    },
    "parse_error": {
        "es": "Error parseando {host}: {error}",
        "en": "Error parsing {host}: {error}",
    },
    "no_devices": {
        "es": "No se pudo identificar ningún equipo en los archivos cargados",
        "en": "No device could be identified in the uploaded files",
    },
    "empty_file": {
        "es": "Archivo vacío: {name}",
        "en": "Empty file: {name}",
    },
    "lines_detected": {
        "es": "Línea(s) detectada(s):",
        "en": "Detected line(s):",
    },
    "lines_detected_noctx": {
        "es": "Línea(s) detectada(s) (sin contexto disponible):",
        "en": "Detected line(s) (no context available):",
    },
    "context_extracted": {
        "es": "Contexto extraído ({n} línea(s) detectada(s)):",
        "en": "Extracted context ({n} detected line(s)):",
    },
    "same_audit": {
        "es": "Seleccione dos auditorías diferentes.",
        "en": "Select two different audits.",
    },
    "no_cmd_info": {
        "es": "No hay información de comando original para este hallazgo.",
        "en": "There is no original command information for this finding.",
    },
    "device_not_found": {
        "es": "No se encontró el equipo {hostname} en la base de datos.",
        "en": "Device {hostname} was not found in the database.",
    },
    "output_not_found": {
        "es": "No se encontró la salida del comando '{cmd}' para {hostname}.",
        "en": "Output of command '{cmd}' for {hostname} was not found.",
    },
    "job_log_start": {
        "es": "Iniciando auditoría...",
        "en": "Starting audit...",
    },
    "job_start": {
        "es": "Iniciando...",
        "en": "Starting...",
    },
    "job_extract": {
        "es": "Extrayendo archivos ZIP...",
        "en": "Extracting ZIP files...",
    },
    "job_classify": {
        "es": "Clasificando archivos...",
        "en": "Classifying files...",
    },
    "job_split": {
        "es": "Separando comandos...",
        "en": "Splitting commands...",
    },
    "job_parse": {
        "es": "Parseando información...",
        "en": "Parsing information...",
    },
    "job_rules": {
        "es": "Evaluando reglas...",
        "en": "Evaluating rules...",
    },
    "job_coverage": {
        "es": "Calculando cobertura...",
        "en": "Calculating coverage...",
    },
    "job_completed": {
        "es": "Auditoría completada.",
        "en": "Audit completed.",
    },
    "job_done": {
        "es": "Auditoria completada.",
        "en": "Audit completed.",
    },
    "job_failed": {
        "es": "Error",
        "en": "Error",
    },
    "finding_not_found": {
        "es": "Hallazgo no encontrado",
        "en": "Finding not found",
    },
    "no_match": {
        "es": "No se encontró coincidencia",
        "en": "No match found",
    },
    "topo_no_neighbors": {
        "es": "Topología: No se encontraron vecinos CDP/LLDP ni se infirieron enlaces",
        "en": "Topology: No CDP/LLDP neighbors were found and no links were inferred",
    },
    "topo_neighbors_saved": {
        "es": "Topología: {n} vecinos guardados para {devices} equipos",
        "en": "Topology: {n} neighbors saved for {devices} devices",
    },
    "zip_extracted": {
        "es": "Extraídos {n} archivos del ZIP",
        "en": "Extracted {n} files from the ZIP",
    },
    "files_processed": {
        "es": "Procesados {valid} archivos válidos de {total}",
        "en": "Processed {valid} valid files out of {total}",
    },
    "files_discarded": {
        "es": "Descartados {n} archivos no válidos",
        "en": "Discarded {n} invalid files",
    },
    "audit_not_found": {
        "es": "Auditoria no encontrada",
        "en": "Audit not found",
    },
    "client_exists": {
        "es": "Ya existe un cliente con ese nombre.",
        "en": "A client with that name already exists.",
    },
    "name_empty": {
        "es": "El nombre no puede estar vacío.",
        "en": "The name cannot be empty.",
    },
    "triage_finding_not_in_audit": {
        "es": "Algún hallazgo no pertenece a esta auditoría",
        "en": "Some finding does not belong to this audit",
    },
    "triage_inherited": {
        "es": "Triage: {n} hallazgos heredaron su estado de auditorías anteriores del cliente",
        "en": "Triage: {n} findings inherited their status from the client's previous audits",
    },
    "client_not_found": {
        "es": "Cliente no encontrado",
        "en": "Client not found",
    },
    "device_not_in_audit": {
        "es": "Equipo no encontrado en la auditoria",
        "en": "Device not found in the audit",
    },
    "job_not_found": {
        "es": "Trabajo no encontrado",
        "en": "Job not found",
    },
    "node_not_found": {
        "es": "Nodo no encontrado en la topologia",
        "en": "Node not found in the topology",
    },
    "file_too_large": {
        "es": "El archivo excede el tamano maximo",
        "en": "The file exceeds the maximum size",
    },
    "invalid_zip": {
        "es": "El archivo no es un ZIP valido",
        "en": "The file is not a valid ZIP",
    },
    "origin_forbidden": {
        "es": "Origen no permitido",
        "en": "Origin not allowed",
    },
    "rule_exists": {
        "es": "Ya existe una regla con id {rule_id}",
        "en": "A rule with id {rule_id} already exists",
    },
    "job_cancelled": {
        "es": "Cancelado",
        "en": "Cancelled",
    },
    "job_failed_default": {
        "es": "La auditoria fallo",
        "en": "The audit failed",
    },
    "reason_solarwinds": {
        "es": "Log operativo de SolarWinds, no salida de equipo Cisco",
        "en": "SolarWinds operational log, not Cisco device output",
    },
    "reason_non_cisco": {
        "es": "Fabricante no Cisco detectado en contenido",
        "en": "Non-Cisco vendor detected in content",
    },
    "reason_no_platform": {
        "es": "No se detecto plataforma Cisco ni comando conocido",
        "en": "No Cisco platform or known command detected",
    },
    "note_solarwinds": {
        "es": "{name}: Log operativo de SolarWinds, no salida de equipo Cisco",
        "en": "{name}: SolarWinds operational log, not Cisco device output",
    },
    "note_non_cisco": {
        "es": "{name}: Fabricante no Cisco detectado en contenido",
        "en": "{name}: Non-Cisco vendor detected in content",
    },
    "note_no_platform": {
        "es": "{name}: No se detecto plataforma Cisco ni comando conocido",
        "en": "{name}: No Cisco platform or known command detected",
    },
    "file_discarded_log": {
        "es": "Descartado: {name} ({reason})",
        "en": "Discarded: {name} ({reason})",
    },
    "file_read_error": {
        "es": "No se pudo leer el archivo: {error}",
        "en": "The file could not be read: {error}",
    },
    "rules_store_unreadable": {
        "es": "No se pudo leer {file}; corrijalo o restablezca las reglas ({error})",
        "en": "Could not read {file}; fix it or reset the rules ({error})",
    },
    "rules_store_bad_format": {
        "es": "{file} tiene un formato invalido; corrijalo o restablezca las reglas",
        "en": "{file} has an invalid format; fix it or reset the rules",
    },
    "rule_not_object": {
        "es": "La regla debe ser un objeto",
        "en": "The rule must be an object",
    },
    "rule_bad_regex": {
        "es": "Patrón regex inválido: {error}",
        "en": "Invalid regex pattern: {error}",
    },
    "rule_bad_threshold": {
        "es": "umbral inválido: {value}",
        "en": "invalid threshold: {value}",
    },
    "import_needs_id": {
        "es": "El archivo debe contener una columna 'id'.",
        "en": "The file must contain an 'id' column.",
    },
    "import_row_no_id": {
        "es": "Fila {number}: id vacío",
        "en": "Row {number}: empty id",
    },
}

_PLACEHOLDER = re.compile(r"\{(\w+)\}")


def _compile(template: str) -> re.Pattern[str]:
    parts = _PLACEHOLDER.split(template)  # texto, nombre, texto, nombre, ...
    out = []
    for i, part in enumerate(parts):
        out.append(f"(?P<{part}>.+?)" if i % 2 else re.escape(part))
    return re.compile("^" + "".join(out) + "$", re.DOTALL)


_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (key, _compile(langs["es"])) for key, langs in MESSAGES.items()
]


def t(key: str, lang: Lang, **kw: Any) -> str:
    """Renderiza la plantilla `key` en `lang` con los valores `kw`."""
    return MESSAGES[key][lang].format(**kw)


def translate_stored(text: str, lang: Lang) -> str:
    """Re-renderiza en `lang` un texto espanol guardado si calza con una plantilla."""
    if lang == "es":
        return text
    for key, pattern in _PATTERNS:
        m = pattern.match(text)
        if not m:
            continue
        values = m.groupdict()
        if "reason" in values:
            values["reason"] = translate_stored(values["reason"], lang)
        return t(key, lang, **values)
    return text


# Textos de entregables (encabezados, hojas, titulos, nombres de archivo). Aparte de MESSAGES
# porque son etiquetas sueltas que no deben reconocerse como texto guardado (translate_stored).
_DOC_PAIRS: dict[str, tuple[str, str]] = {
    # nombres de archivo
    "fn_json": ("auditoria_consolidada", "consolidated_audit"),
    "fn_excel": ("hallazgos_preliminares", "preliminary_findings"),
    "fn_md": ("resumen_auditoria", "audit_summary"),
    "fn_zip": ("paquete_auditoria_completo", "full_audit_package"),
    "fn_compare": ("Comparacion", "Comparison"),
    "fn_topology": ("topologia", "topology"),
    "fn_rules": ("reglas_auditoria", "audit_rules"),
    # Excel de auditoria
    "sh_summary": ("Resumen", "Summary"),
    "sh_inventory": ("Inventario", "Inventory"),
    "sh_confirmed": ("Hallazgos_Confirmados", "Confirmed_Findings"),
    "sh_inferred": ("Hallazgos_Inferidos", "Inferred_Findings"),
    "sh_limitations": ("Limitaciones", "Limitations"),
    "sh_detail": ("Hallazgos_Detalle", "Findings_Detail"),
    "sh_coverage": ("Cobertura", "Coverage"),
    "m_metric": ("Métrica", "Metric"),
    "m_value": ("Valor", "Value"),
    "m_devices": ("Total Equipos", "Total Devices"),
    "m_confirmed": ("Hallazgos Confirmados", "Confirmed Findings"),
    "m_inferred": ("Hallazgos Inferidos", "Inferred Findings"),
    "m_limitations": ("Limitaciones", "Limitations"),
    "m_completeness": ("Completitud Global", "Global Completeness"),
    "h_limitation": ("Limitación", "Limitation"),
    "sh_accepted": ("Riesgos aceptados", "Accepted risks"),
    "acc_device": ("Equipo", "Device"),
    "acc_rule": ("Regla", "Rule"),
    "acc_object": ("Objeto", "Object"),
    "acc_criticality": ("Criticidad", "Criticality"),
    "acc_finding": ("Hallazgo", "Finding"),
    "acc_note": ("Nota", "Note"),
    "acc_none": ("Sin riesgos aceptados", "No accepted risks"),
    "est_abierto": ("abierto", "Open"),
    "est_aceptado": ("aceptado", "Accepted"),
    "est_falso_positivo": ("falso_positivo", "False positive"),
    "est_corregido": ("corregido", "Fixed"),
    "col_estado": ("Estado", "Status"),
    "col_nota": ("Nota", "Note"),
    "cov_device": ("Equipo", "Device"),
    "cov_score": ("Score", "Percentage"),
    "cov_found": ("Encontrados", "Found"),
    "cov_possible": ("Posibles", "Possible"),
    # columnas crudas de equipos y hallazgos (es = nombre de la clave)
    "col_id": ("id", "ID"),
    "col_audit_id": ("audit_id", "Audit ID"),
    "col_device_id": ("device_id", "Device ID"),
    "col_hostname": ("hostname", "Hostname"),
    "col_hostname_original": ("hostname_original", "Original hostname"),
    "col_plataforma": ("plataforma", "Platform"),
    "col_tipo_equipo": ("tipo_equipo", "Device type"),
    "col_confianza_hostname": ("confianza_hostname", "Hostname confidence"),
    "col_fuente_hostname": ("fuente_hostname", "Hostname source"),
    "col_evidencia_hostname": ("evidencia_hostname", "Hostname evidence"),
    "col_tipo_visual": ("tipo_visual", "Visual type"),
    "col_regla_id": ("regla_id", "Rule ID"),
    "col_categoria": ("categoria", "Category"),
    "col_subcategoria": ("subcategoria", "Subcategory"),
    "col_criticidad": ("criticidad", "Criticality"),
    "col_hallazgo": ("hallazgo", "Finding"),
    "col_impacto": ("impacto", "Impact"),
    "col_evidencia": ("evidencia", "Evidence"),
    "col_comando_origen": ("comando_origen", "Source command"),
    "col_recomendacion": ("recomendacion", "Recommendation"),
    "col_confianza": ("confianza", "Confidence"),
    "col_requiere_validacion_manual": ("requiere_validacion_manual", "Requires manual validation"),
    "col_motivo_validacion": ("motivo_validacion", "Validation reason"),
    "col_regla_origen": ("regla_origen", "Rule origin"),
    "col_objeto": ("objeto", "Object"),
    "col_cantidad": ("cantidad", "Count"),
    "col_equipos": ("equipos", "Devices"),
    "col_evidencia_rep": ("evidencia_rep", "Sample evidence"),
    # Markdown
    "md_title": ("Auditoría: {name}", "Audit: {name}"),
    "md_client": ("**Cliente:** {v}", "**Client:** {v}"),
    "md_date": ("**Fecha:** {v}", "**Date:** {v}"),
    "md_summary": ("## Resumen", "## Summary"),
    "md_devices": ("- Equipos: {n}", "- Devices: {n}"),
    "md_confirmed": ("- Hallazgos confirmados: {n}", "- Confirmed findings: {n}"),
    "md_inferred": ("- Hallazgos inferidos: {n}", "- Inferred findings: {n}"),
    "md_limitations": ("- Limitaciones: {n}", "- Limitations: {n}"),
    "md_completeness": ("- Completitud: {n}%", "- Completeness: {n}%"),
    "md_h_limitations": ("## Limitaciones", "## Limitations"),
    "md_h_accepted": ("## Riesgos aceptados", "## Accepted risks"),
    "md_accepted_item": ("- **{host}** {rule}{obj}: {finding}", "- **{host}** {rule}{obj}: {finding}"),
    "md_accepted_note": ("  - Nota: {v}", "  - Note: {v}"),
    "md_h_confirmed": ("## Hallazgos Confirmados", "## Confirmed Findings"),
    "md_criticality": ("- Criticidad: {v}", "- Criticality: {v}"),
    "md_recommendation": ("- Recomendación: {v}", "- Recommendation: {v}"),
    "md_footer": ("*Generado por NetAuditor*", "*Generated by NetAuditor*"),
    # Excel de comparacion
    "cx_summary": ("Resumen", "Summary"),
    "cx_severity": ("Criticidad", "Severity"),
    "cx_categories": ("Categorías", "Categories"),
    "cx_new": ("Nuevos", "New"),
    "cx_resolved": ("Resueltos", "Resolved"),
    "cx_persistent": ("Persistentes", "Persistent"),
    "cx_devices": ("Equipos", "Devices"),
    "cx_total_a": ("Total hallazgos A", "Total findings A"),
    "cx_total_b": ("Total hallazgos B", "Total findings B"),
    "cx_devices_a": ("Equipos A", "Devices A"),
    "cx_devices_b": ("Equipos B", "Devices B"),
    "cx_new_b": ("Hallazgos nuevos en B", "New findings in B"),
    "cx_resolved_n": ("Hallazgos resueltos", "Resolved findings"),
    "cx_persistent_n": ("Hallazgos persistentes", "Persistent findings"),
    "cx_devices_new": ("Equipos nuevos en B", "New devices in B"),
    "cx_devices_removed": ("Equipos eliminados de A", "Devices removed from A"),
    "cx_col_severity": ("Criticidad", "Severity"),
    "cx_col_category": ("Categoría", "Category"),
    "cx_audit_a": ("Auditoría A", "Audit A"),
    "cx_audit_b": ("Auditoría B", "Audit B"),
    "cx_diff": ("Diferencia", "Difference"),
    "cx_device": ("Equipo", "Device"),
    "cx_status": ("Estado", "Status"),
    "cx_status_new": ("Nuevo en B", "New in B"),
    "cx_status_removed": ("Eliminado de A", "Removed from A"),
    "cx_hostname": ("Hostname", "Hostname"),
    "cx_finding": ("Hallazgo", "Finding"),
    "cx_recommendation": ("Recomendación", "Recommendation"),
    "cx_command": ("Comando", "Command"),
    "cx_evidence": ("Evidencia", "Evidence"),
    # Visio
    "vdx_title": ("Topología de Red", "Network Topology"),
    "vdx_page": ("Topología", "Topology"),
    "vdx_creator": ("Auditor de Redes", "Network Auditor"),
    # Excel generico (tablas de la interfaz)
    "xl_yes": ("Sí", "Yes"),
    "xl_no": ("No", "No"),
    "xl_sheet": ("Datos", "Data"),
    "xl_file": ("Tabla", "Table"),
    # plantilla de reglas
    "rules_sheet": ("Reglas", "Rules"),
    "rcol_id": ("id", "ID"),
    "rcol_enabled": ("enabled", "Enabled"),
    "rcol_categoria": ("categoria", "Category"),
    "rcol_subcategoria": ("subcategoria", "Subcategory"),
    "rcol_criticidad": ("criticidad", "Criticality"),
    "rcol_descripcion": ("descripcion", "Description"),
    "rcol_impacto": ("impacto", "Impact"),
    "rcol_recomendacion": ("recomendacion", "Recommendation"),
    "rcol_confianza": ("confianza", "Confidence"),
    "rcol_requiere_validacion_manual": ("requiere_validacion_manual", "Requires manual validation"),
    "rcol_motivo_validacion": ("motivo_validacion", "Validation reason"),
    "rcol_condicion_tipo": ("condicion_tipo", "Condition type"),
    "rcol_condicion_comando": ("condicion_comando", "Condition command"),
    "rcol_condicion_patron": ("condicion_patron", "Condition pattern"),
    "rcol_condicion_section": ("condicion_section", "Condition section"),
    "rcol_condicion_field": ("condicion_field", "Condition field"),
    "rcol_condicion_operator": ("condicion_operator", "Condition operator"),
    "rcol_condicion_value": ("condicion_value", "Condition value"),
    "rcol_condicion_threshold": ("condicion_threshold", "Condition threshold"),
    "rcol_condicion_field_a": ("condicion_field_a", "Condition field A"),
    "rcol_condicion_field_b": ("condicion_field_b", "Condition field B"),
}
DOC: dict[str, dict[Lang, str]] = {k: {"es": es, "en": en} for k, (es, en) in _DOC_PAIRS.items()}


def doc(key: str, lang: Lang, **kw: Any) -> str:
    """Texto de entregable `key` en `lang`."""
    return DOC[key][lang].format(**kw)


def doc_or(key: str, lang: Lang, default: str) -> str:
    """Como `doc`, pero devuelve `default` si la clave no existe (columnas desconocidas)."""
    entry = DOC.get(key)
    return entry[lang] if entry else default
