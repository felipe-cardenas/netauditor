import type { CondType, OpOption, ruleText } from './rules'
import type { DeepWiden } from './en'

export type RuleText = DeepWiden<typeof ruleText>

export const COND_TYPES_EN: Array<{ value: CondType; label: string }> = [
  { value: 'regex', label: 'Search for text or pattern' },
  { value: 'absence', label: 'Check for absence' },
  { value: 'parsed_field', label: 'Evaluate structured field' },
  { value: 'threshold', label: 'Compare with numeric threshold' },
  { value: 'comparison', label: 'Compare two fields' },
]

export const COND_DESCS_EN: Record<CondType, string> = {
  regex:
    "Internal function: regex\nSearches for a text pattern or regular expression in the command output. The finding is generated if the pattern IS FOUND.\nE.g. pattern 'transport input (?:.*\\btelnet\\b|all)' → detects Telnet enabled.",
  absence:
    "Internal function: absence\nDetects that a required configuration does NOT exist on the device. The finding is generated if the pattern IS NOT FOUND.\nE.g. pattern 'aaa new-model' → triggers when AAA is not configured.",
  parsed_field:
    "Internal function: parsed_field\nCompares an already extracted field against a value using an operator. Applies to structured data (WLANs, APs, etc.).\nE.g. section=wlans, field=seguridad, op='Contains the text', value='Open'.",
  threshold:
    "Internal function: threshold\nTriggers when a counter or percentage exceeds (or falls short of) a defined numeric limit.\nE.g. section=interfaces, field=crc_errors, op='Greater than (>)', threshold=10.",
  comparison:
    "Internal function: comparison\nCompares two fields of the same device with each other. Triggers when the comparison is true.\nE.g. section=routing, field_a=admin_distance, field_b=expected_distance, op='Equal to (=)'.",
}

export const PARSED_OPS_EN: OpOption[] = [
  { label: 'Is equal to', value: 'eq', desc: "Operator: eq  —  The field must be exactly equal to the value.\nE.g. field='estado', value='Disconnect'." },
  { label: 'Is not equal to', value: 'neq', desc: "Operator: neq  —  The field is different from the value.\nE.g. field='seguridad', value='WPA2' → triggers if it is NOT WPA2." },
  { label: 'Contains the text', value: 'contains', desc: "Operator: contains  —  The field includes the value's text.\nE.g. field='seguridad', value='Open' → triggers if it contains 'Open'." },
  { label: 'Does not contain the text', value: 'not_contains', desc: "Operator: not_contains  —  The field does NOT contain the text.\nE.g. field='seguridad', value='WPA2' → triggers if WPA2 is absent." },
  { label: 'Matches regular expression', value: 'regex', desc: "Operator: regex  —  The field matches the value's expression.\nE.g. value='WEP|TKIP|Open'." },
  { label: 'Is true (True)', value: 'is_true', desc: "Operator: is_true  —  The field is True, 1, 'yes', 'on', etc.\nE.g. field='broadcast_ssid'." },
  { label: 'Is false (False)', value: 'is_false', desc: "Operator: is_false  —  The field is False, 0, 'no', 'off', etc.\nE.g. field='habilitado'." },
]

export const THRESHOLD_OPS_EN: OpOption[] = [
  { label: 'Greater than (>)', value: 'gt', desc: 'Operator: gt  —  Triggers if the value EXCEEDS the threshold.\nE.g. threshold=10 → triggers when crc_errors > 10.' },
  { label: 'Greater than or equal to (≥)', value: 'gte', desc: 'Operator: gte  —  Triggers if the value is equal to or greater than the threshold.\nE.g. threshold=30 → triggers when clientes_conectados ≥ 30.' },
  { label: 'Less than (<)', value: 'lt', desc: 'Operator: lt  —  Triggers if the value is below the threshold.\nE.g. threshold=20 → triggers when memoria_libre < 20%.' },
  { label: 'Less than or equal to (≤)', value: 'lte', desc: 'Operator: lte  —  Triggers if the value is equal to or less than the threshold.\nE.g. threshold=5 → triggers when interfaces_activas ≤ 5.' },
  { label: 'Equal to threshold (=)', value: 'eq', desc: 'Operator: eq  —  Triggers if the value is exactly equal to the threshold.\nE.g. threshold=0 → triggers when output_drops = 0.' },
]

export const COMPARISON_OPS_EN: OpOption[] = [
  { label: 'Equal to (=)', value: 'eq', desc: 'Operator: eq  —  Triggers if field_a is equal to field_b.' },
  { label: 'Not equal to (≠)', value: 'neq', desc: 'Operator: neq  —  Triggers if field_a is different from field_b.' },
  { label: 'Greater than (>)', value: 'gt', desc: 'Operator: gt  —  Triggers if field_a is greater than field_b.' },
  { label: 'Greater than or equal to (≥)', value: 'gte', desc: 'Operator: gte  —  Triggers if field_a is greater than or equal to field_b.' },
  { label: 'Less than (<)', value: 'lt', desc: 'Operator: lt  —  Triggers if field_a is less than field_b.' },
  { label: 'Less than or equal to (≤)', value: 'lte', desc: 'Operator: lte  —  Triggers if field_a is less than or equal to field_b.' },
]

export const OPS_BY_TYPE_EN: Partial<Record<CondType, OpOption[]>> = {
  parsed_field: PARSED_OPS_EN,
  threshold: THRESHOLD_OPS_EN,
  comparison: COMPARISON_OPS_EN,
}

export const ruleTextEn: RuleText = {
  newTitle: 'New Rule',
  editTitle: 'Edit Rule',
  tabs: ['1  Identification', '2  Description', '3  Condition'],
  hint: 'Complete the 3 steps.  Description and Condition are required.',
  cancel: 'Cancel',
  save: '  Save Rule',
  idGroup: 'Rule identification',
  id: 'Rule ID',
  idPlaceholder: 'E.g. SEC-020',
  idTooltip: 'Unique identifier. Recommended format: PREFIX-NNN.\nUse the button to generate one automatically.',
  generateId: 'Generate ID',
  generateIdTooltip: 'Generates the next available ID for the selected category.',
  state: 'Status',
  active: 'Active rule',
  category: 'Category',
  subcategory: 'Subcategory',
  subcategoryPlaceholder: 'E.g. Administrative access, SNMP, Passwords…',
  criticality: 'Severity',
  criticalityTooltip:
    'High: severe impact on security or operations.\nMedium: moderate impact, correction recommended.\nLow: best-practice improvement.',
  confidence: 'Confidence',
  confidenceTooltip:
    'High: direct evidence in the device configuration.\nMedium: reasonable inference; false positives are possible.\nLow: indication only — always needs manual review.',
  docGroup: 'Finding documentation',
  description: 'Description',
  descriptionPlaceholder: 'E.g. Telnet enabled on VTY lines',
  impact: 'Impact',
  impactPlaceholder: 'E.g. Credentials exposed in clear text. Risk of interception.',
  recommendation: 'Recommendation',
  recommendationPlaceholder: "E.g. Replace with 'transport input ssh'. Configure SSHv2.",
  manualGroup: 'Manual validation',
  manual: 'Needs review before inclusion in the report',
  manualTooltip:
    "Enable when the finding may produce false positives. Flagged findings appear in the 'Inferred' section and are not automatically considered confirmed.",
  reason: 'Reason',
  reasonPlaceholder: 'Explain why it may need review…',
  condGroup: 'Detection condition',
  condType: 'Condition type',
  command: 'Command',
  pattern: 'Pattern',
  patternPlaceholder: 'Python regular expression — E.g. transport input (?:.*\\btelnet\\b|all)',
  patternTip: 'Tip: use (?:...) for non-capturing groups, \\b for word boundaries.',
  patternOk: '✓ Valid pattern',
  patternBad: (e: string) => `✗ ${e}`,
  section: 'Section',
  sectionParsedPlaceholder: 'E.g. wlans, aps, interfaces, inventory',
  sectionThresholdPlaceholder: 'E.g. interfaces, aps',
  sectionComparisonPlaceholder: 'E.g. routing, interfaces',
  field: 'Field',
  fieldParsedPlaceholder: 'E.g. seguridad, broadcast_ssid, estado, clientes_conectados',
  fieldThresholdPlaceholder: 'E.g. crc_errors, input_errors, clientes_conectados',
  fieldA: 'Field A',
  fieldAPlaceholder: 'Field A — E.g. admin_distance',
  fieldB: 'Field B',
  fieldBPlaceholder: 'Field B — E.g. expected_distance',
  operator: 'Operator',
  value: 'Expected value',
  valuePlaceholder: 'E.g. Open, Disconnect, True, WPA2',
  threshold: 'Threshold',
  validationIdRequired: 'The ID field is required.',
  validationDescRequired: 'The description is required.',
  invalidPattern: (e: string) => `Invalid regex pattern: ${e}`,
  invalidThreshold: 'The threshold must be an integer between 0 and 9999999.',
  saveError: 'Could not save the rule.',
}
