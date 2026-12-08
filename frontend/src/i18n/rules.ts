/** Textos del editor de reglas (ayudas y placeholders del escritorio, copiados textualmente). */

export const CATEGORIES = ['Seguridad', 'Interfaces', 'STP', 'Routing', 'Hardware', 'Inventario', 'Monitoreo', 'Wireless'] as const
export const LEVELS = ['Alta', 'Media', 'Baja'] as const

export type CondType = 'regex' | 'absence' | 'parsed_field' | 'threshold' | 'comparison'

export const COND_TYPES: Array<{ value: CondType; label: string }> = [
  { value: 'regex', label: 'Buscar texto o patrón' },
  { value: 'absence', label: 'Verificar ausencia' },
  { value: 'parsed_field', label: 'Evaluar campo estructurado' },
  { value: 'threshold', label: 'Comparar con umbral numérico' },
  { value: 'comparison', label: 'Comparar dos campos' },
]

export const COND_DESCS: Record<CondType, string> = {
  regex:
    "Función interna: regex\nBusca un patrón de texto o expresión regular en la salida del comando. El hallazgo se genera si el patrón SE ENCUENTRA.\nEj: patrón 'transport input (?:.*\\btelnet\\b|all)' → detecta Telnet habilitado.",
  absence:
    "Función interna: absence\nDetecta que una configuración obligatoria NO existe en el equipo. El hallazgo se genera si el patrón NO SE ENCUENTRA.\nEj: patrón 'aaa new-model' → activa cuando AAA no está configurado.",
  parsed_field:
    "Función interna: parsed_field\nCompara un campo ya extraído del análisis contra un valor usando un operador. Aplica a datos estructurados (WLANs, APs, etc.).\nEj: sección=wlans, campo=seguridad, op='Contiene el texto', valor='Open'.",
  threshold:
    "Función interna: threshold\nActiva cuando un contador o porcentaje supera (o no alcanza) un límite numérico definido.\nEj: sección=interfaces, campo=crc_errors, op='Mayor que (>)', umbral=10.",
  comparison:
    "Función interna: comparison\nCompara dos campos del mismo equipo entre sí. Activa cuando la comparación resulta verdadera.\nEj: sección=routing, campo_a=admin_distance, campo_b=expected_distance, op='Igual a (=)'.",
}

export interface OpOption {
  label: string
  value: string
  desc: string
}

export const PARSED_OPS: OpOption[] = [
  { label: 'Es igual a', value: 'eq', desc: "Operador: eq  —  El campo debe ser exactamente igual al valor.\nEj: campo='estado', valor='Disconnect'." },
  { label: 'Es distinto de', value: 'neq', desc: "Operador: neq  —  El campo es diferente del valor.\nEj: campo='seguridad', valor='WPA2' → activa si NO es WPA2." },
  { label: 'Contiene el texto', value: 'contains', desc: "Operador: contains  —  El campo incluye el texto del valor.\nEj: campo='seguridad', valor='Open' → activa si contiene 'Open'." },
  { label: 'No contiene el texto', value: 'not_contains', desc: "Operador: not_contains  —  El campo NO contiene el texto.\nEj: campo='seguridad', valor='WPA2' → activa si WPA2 no está." },
  { label: 'Coincide con expresión regular', value: 'regex', desc: "Operador: regex  —  El campo coincide con la expresión del valor.\nEj: valor='WEP|TKIP|Open'." },
  { label: 'Es verdadero (True)', value: 'is_true', desc: "Operador: is_true  —  El campo es True, 1, 'yes', 'on', etc.\nEj: campo='broadcast_ssid'." },
  { label: 'Es falso (False)', value: 'is_false', desc: "Operador: is_false  —  El campo es False, 0, 'no', 'off', etc.\nEj: campo='habilitado'." },
]

export const THRESHOLD_OPS: OpOption[] = [
  { label: 'Mayor que (>)', value: 'gt', desc: 'Operador: gt  —  Activa si el valor SUPERA el umbral.\nEj: umbral=10 → activa cuando crc_errors > 10.' },
  { label: 'Mayor o igual que (≥)', value: 'gte', desc: 'Operador: gte  —  Activa si el valor es igual o mayor al umbral.\nEj: umbral=30 → activa cuando clientes_conectados ≥ 30.' },
  { label: 'Menor que (<)', value: 'lt', desc: 'Operador: lt  —  Activa si el valor está por debajo del umbral.\nEj: umbral=20 → activa cuando memoria_libre < 20%.' },
  { label: 'Menor o igual que (≤)', value: 'lte', desc: 'Operador: lte  —  Activa si el valor es igual o menor al umbral.\nEj: umbral=5 → activa cuando interfaces_activas ≤ 5.' },
  { label: 'Igual al umbral (=)', value: 'eq', desc: 'Operador: eq  —  Activa si el valor es exactamente igual al umbral.\nEj: umbral=0 → activa cuando output_drops = 0.' },
]

export const COMPARISON_OPS: OpOption[] = [
  { label: 'Igual a (=)', value: 'eq', desc: 'Operador: eq  —  Activa si campo_a es igual a campo_b.' },
  { label: 'Distinto de (≠)', value: 'neq', desc: 'Operador: neq  —  Activa si campo_a es diferente de campo_b.' },
  { label: 'Mayor que (>)', value: 'gt', desc: 'Operador: gt  —  Activa si campo_a es mayor que campo_b.' },
  { label: 'Mayor o igual que (≥)', value: 'gte', desc: 'Operador: gte  —  Activa si campo_a es mayor o igual que campo_b.' },
  { label: 'Menor que (<)', value: 'lt', desc: 'Operador: lt  —  Activa si campo_a es menor que campo_b.' },
  { label: 'Menor o igual que (≤)', value: 'lte', desc: 'Operador: lte  —  Activa si campo_a es menor o igual que campo_b.' },
]

export const OPS_BY_TYPE: Partial<Record<CondType, OpOption[]>> = {
  parsed_field: PARSED_OPS,
  threshold: THRESHOLD_OPS,
  comparison: COMPARISON_OPS,
}

export const COMMANDS_BY_CATEGORY: Record<string, string[]> = {
  Seguridad: ['show running-config', 'show ip ssh', 'show version', 'show logging', 'show snmp'],
  Interfaces: ['show interfaces', 'show running-config', 'show ip interface brief', 'show interfaces status'],
  STP: ['show running-config', 'show spanning-tree', 'show vlan brief', 'show cdp neighbors'],
  Routing: ['show running-config', 'show ip ospf neighbor', 'show ip route', 'show ip protocols'],
  Hardware: ['show process cpu', 'show memory', 'show environment', 'show version'],
  Inventario: ['show version', 'show inventory'],
  Monitoreo: ['show running-config', 'show logging', 'show clock'],
  Wireless: ['show run-config', 'show ap summary', 'show wlan summary', 'show client summary'],
}

export const ruleText = {
  newTitle: 'Nueva Regla',
  editTitle: 'Editar Regla',
  tabs: ['1  Identificación', '2  Descripción', '3  Condición'],
  hint: 'Completa los 3 pasos.  La Descripción y la Condición son obligatorias.',
  cancel: 'Cancelar',
  save: '  Guardar Regla',
  idGroup: 'Identificación de la regla',
  id: 'ID de regla',
  idPlaceholder: 'Ej: SEC-020',
  idTooltip: 'Identificador único. Formato recomendado: PREFIX-NNN.\nUse el botón para generar uno automáticamente.',
  generateId: 'Generar ID',
  generateIdTooltip: 'Genera el siguiente ID disponible para la categoría seleccionada.',
  state: 'Estado',
  active: 'Regla activa',
  category: 'Categoría',
  subcategory: 'Subcategoría',
  subcategoryPlaceholder: 'Ej: Acceso administrativo, SNMP, Contraseñas…',
  criticality: 'Criticidad',
  criticalityTooltip:
    'Alta: impacto severo en seguridad u operación.\nMedia: impacto moderado, corrección recomendada.\nBaja: mejora de buenas prácticas.',
  confidence: 'Confianza',
  confidenceTooltip:
    'Alta: evidencia directa en la configuración del equipo.\nMedia: inferencia razonable; puede haber falsos positivos.\nBaja: indicio — siempre requiere revisión manual.',
  docGroup: 'Documentación del hallazgo',
  description: 'Descripción',
  descriptionPlaceholder: 'Ej: Telnet habilitado en líneas VTY',
  impact: 'Impacto',
  impactPlaceholder: 'Ej: Credenciales expuestas en texto plano. Riesgo de interceptación.',
  recommendation: 'Recomendación',
  recommendationPlaceholder: "Ej: Reemplazar con 'transport input ssh'. Configurar SSHv2.",
  manualGroup: 'Validación manual',
  manual: 'Requiere revisión antes de incluir en el informe',
  manualTooltip:
    "Active cuando el hallazgo pueda tener falsos positivos. Los hallazgos marcados aparecen en la sección 'Inferidos' y no se consideran confirmados automáticamente.",
  reason: 'Motivo',
  reasonPlaceholder: 'Explique por qué puede requerir revisión…',
  condGroup: 'Condición de detección',
  condType: 'Tipo de condición',
  command: 'Comando',
  pattern: 'Patrón',
  patternPlaceholder: 'Expresión regular Python — Ej: transport input (?:.*\\btelnet\\b|all)',
  patternTip: 'Tip: use (?:...) para grupos sin captura, \\b para límites de palabra.',
  patternOk: '✓ Patrón válido',
  patternBad: (e: string) => `✗ ${e}`,
  section: 'Sección',
  sectionParsedPlaceholder: 'Ej: wlans, aps, interfaces, inventory',
  sectionThresholdPlaceholder: 'Ej: interfaces, aps',
  sectionComparisonPlaceholder: 'Ej: routing, interfaces',
  field: 'Campo',
  fieldParsedPlaceholder: 'Ej: seguridad, broadcast_ssid, estado, clientes_conectados',
  fieldThresholdPlaceholder: 'Ej: crc_errors, input_errors, clientes_conectados',
  fieldA: 'Campo A',
  fieldAPlaceholder: 'Campo A — Ej: admin_distance',
  fieldB: 'Campo B',
  fieldBPlaceholder: 'Campo B — Ej: expected_distance',
  operator: 'Operador',
  value: 'Valor esperado',
  valuePlaceholder: 'Ej: Open, Disconnect, True, WPA2',
  threshold: 'Umbral',
  validationIdRequired: 'El campo ID es obligatorio.',
  validationDescRequired: 'La descripción es obligatoria.',
  invalidPattern: (e: string) => `Patrón regex inválido: ${e}`,
  invalidThreshold: 'El umbral debe ser un entero entre 0 y 9999999.',
  saveError: 'No se pudo guardar la regla.',
} as const
