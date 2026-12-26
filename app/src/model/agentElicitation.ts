export type ElicitationScalar = string | number | boolean;

export interface ElicitationOption {
  value: ElicitationScalar;
  label: string;
  description: string | null;
}

export type ElicitationFieldKind = 'single' | 'multi' | 'text' | 'number' | 'integer' | 'boolean' | 'unsupported';

export interface ElicitationFormField {
  key: string;
  label: string;
  description: string | null;
  required: boolean;
  kind: ElicitationFieldKind;
  options: ElicitationOption[];
  otherKey: string | null;
  otherLabel: string | null;
  otherDescription: string | null;
  defaultValue: unknown;
  minLength: number | null;
  maxLength: number | null;
  minimum: number | null;
  maximum: number | null;
}

export interface ElicitationForm {
  supported: boolean;
  fields: ElicitationFormField[];
  error: string | null;
}

export type ElicitationValues = Record<string, unknown>;
export type ElicitationContent = Record<string, unknown>;

const MAX_FIELDS = 40;
const MAX_OPTIONS = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function scalarFrom(value: unknown): ElicitationScalar | null {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function optionLabel(value: ElicitationScalar): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function extractOptions(raw: Record<string, unknown>, type: unknown): ElicitationOption[] {
  const options: ElicitationOption[] = [];
  const add = (value: unknown, label: unknown, description: unknown) => {
    const scalar = scalarFrom(value);
    if (scalar === null) return;
    if (options.some((option) => option.value === scalar)) return;
    const text = asString(label)?.trim();
    options.push({
      value: scalar,
      label: text || optionLabel(scalar),
      description: asString(description)?.trim() || null,
    });
  };
  const union = Array.isArray(raw.oneOf) ? raw.oneOf : Array.isArray(raw.anyOf) ? raw.anyOf : null;
  if (union) {
    for (const member of union.slice(0, MAX_OPTIONS)) {
      if (!isRecord(member)) continue;
      const value = member.const !== undefined ? member.const : member.enum && Array.isArray(member.enum) && member.enum.length === 1 ? member.enum[0] : undefined;
      add(value, member.title ?? member.name, member.description);
    }
    return options;
  }
  if (Array.isArray(raw.enum)) {
    const names = Array.isArray(raw.enumNames) ? raw.enumNames : [];
    raw.enum.slice(0, MAX_OPTIONS).forEach((value, index) => add(value, names[index], null));
  }
  // ACP only emits enums on string properties; accept numeric/boolean enums defensively.
  if (!options.length && type === 'boolean') {
    add(true, 'Yes', null);
    add(false, 'No', null);
  }
  return options;
}

function parseField(
  key: string,
  raw: Record<string, unknown>,
  required: boolean,
): ElicitationFormField {
  const title = asString(raw.title)?.trim() || key;
  const description = asString(raw.description)?.trim() || null;
  const defaultRaw = raw.default;
  const rawType = raw.type;
  const type = typeof rawType === 'string' ? rawType : Array.isArray(rawType) ? rawType.find((item) => typeof item === 'string') : undefined;
  const field: ElicitationFormField = {
    key,
    label: title,
    description,
    required,
    kind: 'unsupported',
    options: [],
    otherKey: null,
    otherLabel: null,
    otherDescription: null,
    defaultValue: defaultRaw,
    minLength: asFiniteNumber(raw.minLength),
    maxLength: asFiniteNumber(raw.maxLength),
    minimum: asFiniteNumber(raw.minimum),
    maximum: asFiniteNumber(raw.maximum),
  };
  if (type === 'string') {
    const options = extractOptions(raw, type);
    if (options.length > 0) {
      field.kind = 'single';
      field.options = options;
    } else {
      field.kind = 'text';
      if (typeof defaultRaw !== 'string') field.defaultValue = undefined;
    }
    return field;
  }
  if (type === 'array') {
    const items = isRecord(raw.items) ? raw.items : null;
    if (!items) return field;
    const itemsType = typeof items.type === 'string' ? items.type : undefined;
    const options = extractOptions(items, itemsType);
    if (options.length > 0) {
      field.kind = 'multi';
      field.options = options;
      if (!Array.isArray(defaultRaw)) field.defaultValue = undefined;
    }
    return field;
  }
  if (type === 'number' || type === 'integer') {
    field.kind = type;
    if (typeof defaultRaw !== 'number' || !Number.isFinite(defaultRaw)) field.defaultValue = undefined;
    return field;
  }
  if (type === 'boolean') {
    field.kind = 'boolean';
    if (typeof defaultRaw !== 'boolean') field.defaultValue = undefined;
    return field;
  }
  return field;
}

export function parseElicitationForm(schema: unknown): ElicitationForm {
  if (!isRecord(schema) || schema.type !== 'object' || !isRecord(schema.properties)) {
    return { supported: false, fields: [], error: 'The agent sent a question format Lantern cannot display as a form.' };
  }
  const rawProperties = schema.properties;
  const keys = Object.keys(rawProperties);
  if (keys.length > MAX_FIELDS) {
    return { supported: false, fields: [], error: 'The question has too many fields to display.' };
  }
  const requiredKeys = new Set(
    Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === 'string') : [],
  );
  const fieldByKey = new Map<string, ElicitationFormField>();
  for (const key of keys) {
    const raw = rawProperties[key];
    if (!isRecord(raw)) continue;
    fieldByKey.set(key, parseField(key, raw, requiredKeys.has(key)));
  }
  // Fold "<key>_custom" companion answer boxes (OpenCode / Claude AskUserQuestion) into their choice field.
  const consumed = new Set<string>();
  for (const key of keys) {
    if (!key.endsWith('_custom')) continue;
    const baseKey = key.slice(0, -'_custom'.length);
    const base = fieldByKey.get(baseKey);
    if (!base || (base.kind !== 'single' && base.kind !== 'multi')) continue;
    const customRaw = rawProperties[key];
    if (!isRecord(customRaw)) continue;
    base.otherKey = key;
    base.otherLabel = asString(customRaw.title)?.trim() || 'Other';
    base.otherDescription = asString(customRaw.description)?.trim() || null;
    consumed.add(key);
  }
  const fields = keys
    .filter((key) => !consumed.has(key) && fieldByKey.has(key))
    .map((key) => fieldByKey.get(key) as ElicitationFormField);
  const unsupported = fields.some((field) => field.kind === 'unsupported');
  const missingRequired = [...requiredKeys].some((key) => {
    if (fieldByKey.has(key)) return false;
    return !keys.some((candidate) => fieldByKey.get(candidate)?.otherKey === key);
  });
  const supported = !unsupported && !missingRequired;
  return {
    supported,
    fields,
    error: supported
      ? null
      : !fields.length
        ? 'The agent asked a question without form fields.'
        : missingRequired
          ? 'The question requires an answer Lantern cannot show as a form.'
          : 'Part of this question uses a format Lantern cannot display as a form.',
  };
}

export function createInitialElicitationValues(form: ElicitationForm): ElicitationValues {
  const values: ElicitationValues = {};
  for (const field of form.fields) {
    if (field.kind === 'multi') {
      values[field.key] = Array.isArray(field.defaultValue) ? [...field.defaultValue] : [];
    } else if (field.kind === 'number' || field.kind === 'integer') {
      values[field.key] = typeof field.defaultValue === 'number' ? String(field.defaultValue) : '';
    } else if (field.kind === 'text') {
      values[field.key] = typeof field.defaultValue === 'string' ? field.defaultValue : '';
    } else if (field.kind === 'boolean') {
      values[field.key] = typeof field.defaultValue === 'boolean' ? field.defaultValue : false;
    } else if (field.kind === 'single') {
      values[field.key] = field.defaultValue !== undefined ? field.defaultValue : undefined;
    }
    if (field.otherKey) values[field.otherKey] = '';
  }
  return values;
}

export function buildElicitationContent(
  form: ElicitationForm,
  values: ElicitationValues,
): { content: ElicitationContent; errors: Record<string, string> } {
  const content: ElicitationContent = {};
  const errors: Record<string, string> = {};
  if (!form.supported) {
    errors._form = form.error || 'This question cannot be answered as a form.';
    return { content, errors };
  }
  for (const field of form.fields) {
    const value = values[field.key];
    const otherRaw = field.otherKey ? values[field.otherKey] : '';
    const other = typeof otherRaw === 'string' ? otherRaw.trim() : '';
    const key = field.key;
    if (field.kind === 'single') {
      const selected = scalarFrom(value);
      const hasSelected = selected !== null && field.options.some((option) => option.value === selected);
      if (selected !== undefined && selected !== null && !hasSelected) {
        errors[key] = 'Choose one of the listed options.';
        continue;
      }
      if (hasSelected) content[key] = selected;
      if (field.otherKey && other) content[field.otherKey] = other;
      if (field.required && !hasSelected && !other) {
        errors[key] = 'Answer this question before submitting.';
      }
      continue;
    }
    if (field.kind === 'multi') {
      const rawSelection = Array.isArray(value) ? value : [];
      const selection = rawSelection.filter((item): item is ElicitationScalar =>
        scalarFrom(item) !== null && field.options.some((option) => option.value === item),
      );
      if (selection.length > 0) content[key] = selection;
      if (field.otherKey && other) content[field.otherKey] = other;
      if (field.required && selection.length === 0 && !other) {
        errors[key] = 'Choose at least one option or add your own answer.';
      }
      continue;
    }
    if (field.kind === 'text') {
      const text = typeof value === 'string' ? value : '';
      if (text.trim()) content[key] = text;
      if (field.required && !text.trim()) errors[key] = 'This answer is required.';
      if (field.minLength !== null && text.length > 0 && text.length < field.minLength) {
        errors[key] = `Use at least ${field.minLength} characters.`;
      }
      if (field.maxLength !== null && text.length > field.maxLength) {
        errors[key] = `Use at most ${field.maxLength} characters.`;
      }
      continue;
    }
    if (field.kind === 'number' || field.kind === 'integer') {
      const rawNumber = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
      if (!rawNumber) {
        if (field.required) errors[key] = 'Enter a number.';
        continue;
      }
      const parsed = Number(rawNumber);
      if (!Number.isFinite(parsed)) {
        errors[key] = 'Enter a valid number.';
        continue;
      }
      if (field.kind === 'integer' && !Number.isInteger(parsed)) {
        errors[key] = 'Enter a whole number.';
        continue;
      }
      if (field.minimum !== null && parsed < field.minimum) {
        errors[key] = `Enter a number of at least ${field.minimum}.`;
        continue;
      }
      if (field.maximum !== null && parsed > field.maximum) {
        errors[key] = `Enter a number of at most ${field.maximum}.`;
        continue;
      }
      content[key] = parsed;
      continue;
    }
    if (field.kind === 'boolean') {
      const checked = value === true;
      if (field.required || field.defaultValue !== undefined || checked) content[key] = checked;
      continue;
    }
  }
  return { content, errors };
}

function describeScalar(value: unknown, options: ElicitationOption[]): string {
  const option = options.find((item) => item.value === value);
  if (option) return option.label;
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value ?? '');
}

export function summarizeElicitationAnswer(schema: unknown, content: unknown): string {
  if (!isRecord(content)) return 'Answered';
  const form = parseElicitationForm(schema);
  const parts: string[] = [];
  const consumed = new Set<string>();
  for (const field of form.fields) {
    const hasBase = Object.prototype.hasOwnProperty.call(content, field.key) && content[field.key] !== undefined && content[field.key] !== null;
    const otherKey = field.otherKey;
    const otherValue = otherKey ? content[otherKey] : undefined;
    const hasOther = Boolean(otherKey && typeof otherValue === 'string' && otherValue.trim());
    if (otherKey) consumed.add(otherKey);
    if (!hasBase && !hasOther) continue;
    let valueText = '';
    if (field.kind === 'single') {
      valueText = hasBase ? describeScalar(content[field.key], field.options) : '';
    } else if (field.kind === 'multi') {
      const list = Array.isArray(content[field.key]) ? (content[field.key] as unknown[]) : [];
      valueText = list.map((item) => describeScalar(item, field.options)).join(', ');
    } else if (field.kind === 'text') {
      valueText = String(content[field.key] ?? '');
    } else if (field.kind === 'number' || field.kind === 'integer') {
      valueText = String(content[field.key] ?? '');
    } else if (field.kind === 'boolean') {
      valueText = content[field.key] === true ? 'Yes' : 'No';
    } else if (hasBase) {
      valueText = JSON.stringify(content[field.key]);
    }
    if (hasOther) {
      const otherText = String(otherValue).trim();
      valueText = valueText ? `${valueText} · ${field.otherLabel || 'Other'}: ${otherText}` : `${field.otherLabel || 'Other'}: ${otherText}`;
    }
    if (valueText) parts.push(`${field.label}: ${valueText}`);
  }
  // Keep any unexpected keys visible rather than silently dropping an accepted answer.
  for (const [key, value] of Object.entries(content)) {
    if (consumed.has(key) || form.fields.some((field) => field.key === key)) continue;
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  }
  const summary = parts.join(' · ');
  if (!summary) return 'Answered';
  return summary.length > 320 ? summary.slice(0, 319) + '…' : summary;
}

export function elicitationSchemaSummary(schema: unknown): string {
  const form = parseElicitationForm(schema);
  if (!form.supported) return form.error || 'Question';
  const count = form.fields.length;
  return count === 1 ? form.fields[0].label : `${count} questions`;
}

export function isElicitationSchemaObject(value: unknown): value is Record<string, unknown> {
  return isRecord(value);
}
