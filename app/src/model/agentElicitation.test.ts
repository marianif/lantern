import { describe, expect, it } from 'vitest';
import {
  buildElicitationContent,
  createInitialElicitationValues,
  parseElicitationForm,
  summarizeElicitationAnswer,
} from './agentElicitation';

describe('agent elicitation forms', () => {
  it('parses single choice with custom answer and validates required answers', () => {
    const schema = {
      type: 'object',
      properties: {
        pm: { type: 'string', title: 'Package manager', description: 'Pick one', oneOf: [{ const: 'bun', title: 'Bun' }, { const: 'npm', title: 'npm' }] },
        pm_custom: { type: 'string', title: 'Other', description: 'Type your own' },
      },
      required: ['pm'],
    };
    const form = parseElicitationForm(schema);
    expect(form.supported).toBe(true);
    expect(form.fields).toHaveLength(1);
    expect(form.fields[0]).toMatchObject({ key: 'pm', kind: 'single', required: true, otherKey: 'pm_custom', otherLabel: 'Other' });
    expect(form.fields[0].options.map((option) => [option.value, option.label])).toEqual([['bun', 'Bun'], ['npm', 'npm']]);

    const values = createInitialElicitationValues(form);
    expect(buildElicitationContent(form, values).errors.pm).toBeTruthy();
    expect(buildElicitationContent(form, { ...values, pm: 'bun' })).toMatchObject({ errors: {}, content: { pm: 'bun' } });
    const custom = buildElicitationContent(form, { ...values, pm: 'npm', pm_custom: ' pnpm ' });
    expect(custom.errors).toEqual({});
    expect(custom.content).toEqual({ pm: 'npm', pm_custom: 'pnpm' });
    const onlyCustom = buildElicitationContent(form, { ...values, pm_custom: 'yarn' });
    expect(onlyCustom.errors).toEqual({});
    expect(onlyCustom.content).toEqual({ pm_custom: 'yarn' });
    expect(buildElicitationContent(form, { ...values, pm: 'yarn' }).errors.pm).toBeTruthy();
    expect(summarizeElicitationAnswer(schema, { pm: 'npm', pm_custom: 'pnpm' })).toContain('Package manager: npm');
    expect(summarizeElicitationAnswer(schema, { pm: 'npm', pm_custom: 'pnpm' })).toContain('Other: pnpm');
  });

  it('parses multi-select questions and optional fields with defaults', () => {
    const schema = {
      type: 'object',
      properties: {
        tools: { type: 'array', title: 'Tools', items: { anyOf: [{ const: 'vitest', title: 'Vitest' }, { const: 'playwright', title: 'Playwright' }] } },
        tools_custom: { type: 'string' },
        notes: { type: 'string', title: 'Notes', maxLength: 20 },
        retries: { type: 'integer', title: 'Retries', default: 2, minimum: 0, maximum: 5 },
        confirm: { type: 'boolean', title: 'Confirm', required: false },
      },
      required: ['tools'],
    };
    const form = parseElicitationForm(schema);
    expect(form.supported).toBe(true);
    expect(form.fields.map((field) => [field.key, field.kind])).toEqual([['tools', 'multi'], ['notes', 'text'], ['retries', 'integer'], ['confirm', 'boolean']]);
    const values = createInitialElicitationValues(form);
    expect(values).toMatchObject({ tools: [], notes: '', retries: '2', confirm: false });
    expect(buildElicitationContent(form, values).errors.tools).toBeTruthy();
    const selected = buildElicitationContent(form, { ...values, tools: ['vitest', 'playwright'], notes: 'hello', retries: '3', confirm: true });
    expect(selected.errors).toEqual({});
    expect(selected.content).toEqual({ tools: ['vitest', 'playwright'], notes: 'hello', retries: 3, confirm: true });
    expect(buildElicitationContent(form, { ...values, tools: ['unknown'] }).errors.tools).toBeTruthy();
    expect(buildElicitationContent(form, { ...values, tools: ['vitest'], retries: '9' }).errors.retries).toBeTruthy();
    expect(buildElicitationContent(form, { ...values, tools: ['vitest'], retries: '1.5' }).errors.retries).toBeTruthy();
    expect(buildElicitationContent(form, { ...values, tools: ['vitest'], notes: 'x'.repeat(21) }).errors.notes).toBeTruthy();
    const customOnly = buildElicitationContent(form, { ...values, tools_custom: 'node test' });
    expect(customOnly.errors).toEqual({});
    expect(customOnly.content).toEqual({ tools_custom: 'node test', retries: 2 });
    expect(summarizeElicitationAnswer(schema, { tools: ['vitest', 'playwright'], retries: 3 })).toBe('Tools: Vitest, Playwright · Retries: 3');
  });

  it('parses Claude AskUserQuestion-shaped schemas (question_n fields)', () => {
    const schema = {
      type: 'object',
      properties: {
        question_0: { type: 'string', title: 'Approach', description: 'How should I refactor?', oneOf: [{ const: 'conservative', title: 'Conservative', description: 'Small changes' }, { const: 'balanced', title: 'Balanced' }] },
        question_0_custom: { type: 'string', title: 'Other' },
        question_1: { type: 'array', title: 'Include tests?', items: { anyOf: [{ const: 'unit', title: 'Unit' }, { const: 'e2e', title: 'E2E' }] } },
        question_1_custom: { type: 'string', title: 'Other' },
      },
    };
    const form = parseElicitationForm(schema);
    expect(form.supported).toBe(true);
    expect(form.fields).toHaveLength(2);
    const values = createInitialElicitationValues(form);
    const result = buildElicitationContent(form, { ...values, question_0: 'balanced', question_1: ['e2e'] });
    expect(result.errors).toEqual({});
    expect(result.content).toEqual({ question_0: 'balanced', question_1: ['e2e'] });
    expect(summarizeElicitationAnswer(schema, result.content)).toBe('Approach: Balanced · Include tests?: E2E');
  });

  it('marks unsupported or malformed forms non-interactive', () => {
    expect(parseElicitationForm(null).supported).toBe(false);
    expect(parseElicitationForm({ type: 'string' }).supported).toBe(false);
    expect(parseElicitationForm({ type: 'object' }).supported).toBe(false);
    const nested = parseElicitationForm({ type: 'object', properties: { payload: { type: 'object', properties: { a: { type: 'string' } } } } });
    expect(nested.supported).toBe(false);
    expect(nested.fields[0].kind).toBe('unsupported');
    const missingRequired = parseElicitationForm({ type: 'object', properties: { a: { type: 'string' } }, required: ['missing'] });
    expect(missingRequired.supported).toBe(false);
    const tooMany = parseElicitationForm({ type: 'object', properties: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['f' + i, { type: 'string' }])) });
    expect(tooMany.supported).toBe(false);
    const built = buildElicitationContent(tooMany, {});
    expect(built.errors._form).toBeTruthy();
    expect(summarizeElicitationAnswer({ type: 'object', properties: {} }, {})).toBe('Answered');
  });
});
