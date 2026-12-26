import { describe, expect, it } from 'vitest';
import { buildPluginSkillBundle, findPluginSkill, isCompactCommandName, parsePluginSkillFile, pluginSkillPreamble, pluginSkillSignature } from './pluginSkills';

const SKILL = `---
name: flow-canvas
description: Use the Flow canvas studio for artifact work.
license: MIT
---
# Flow canvas

Ask the user whether they want a wireframe or a full design.
`;

describe('plugin skills', () => {
  it('parses SKILL.md frontmatter and markdown body', () => {
    const parsed = parsePluginSkillFile('skills/flow/SKILL.md', SKILL);
    expect(parsed.error).toBeUndefined();
    expect(parsed.skill?.name).toBe('flow-canvas');
    expect(parsed.skill?.description).toBe('Use the Flow canvas studio for artifact work.');
    expect(parsed.skill?.body).toContain('Ask the user whether they want a wireframe');
    const quoted = parsePluginSkillFile('s.md', '---\nname: "flow"\ndescription: \'Quoted desc\'\n---\nBody');
    expect(quoted.skill?.name).toBe('flow');
    expect(quoted.skill?.description).toBe('Quoted desc');
  });

  it('rejects malformed skills and oversized files', () => {
    expect(parsePluginSkillFile('a.md', 'no frontmatter').error).toContain('frontmatter');
    expect(parsePluginSkillFile('a.md', '---\nname: flow\n---\nBody').error).toContain('description');
    expect(parsePluginSkillFile('a.md', '---\nname: Flow Canvas\ndescription: x\n---\nBody').error).toContain('lowercase');
    expect(parsePluginSkillFile('a.md', '---\nname: flow\ndescription: x\n---\n').error).toContain('body');
    expect(parsePluginSkillFile('a.md', '---\nname: flow\ndescription: x\nBody').error).toContain('closing');
    expect(parsePluginSkillFile('a.md', '---\nname: flow\ndescription: ' + 'x'.repeat(1025) + '\n---\nBody').error).toContain('1024');
    expect(parsePluginSkillFile('a.md', 'x'.repeat(8 * 1024 + 1)).error).toContain('8 KB');
  });

  it('builds the default preamble from the first skill and one-skill preambles on demand', () => {
    const second = `---\nname: design-system\ndescription: Build the design system.\n---\n# Design system\n\nWrite tokens.json and tokens.css.\n`;
    const result = buildPluginSkillBundle({ id: 'flow-canvas', name: 'Flow canvas', version: '0.2.3' }, [
      { path: 'skills/flow/SKILL.md', text: SKILL },
      { path: 'skills/design-system/SKILL.md', text: second },
    ]);
    expect(result.error).toBeUndefined();
    const bundle = result.bundle!;
    expect(bundle.skills.map((skill) => skill.name)).toEqual(['flow-canvas', 'design-system']);
    const preamble = bundle.preamble;
    expect(preamble.startsWith('[Lantern plugin guidance · Flow canvas v0.2.3]')).toBe(true);
    expect(preamble).toContain('never override Lantern');
    expect(preamble).toContain('--- skill: flow-canvas ---');
    expect(preamble).toContain('Ask the user whether they want a wireframe');
    expect(preamble).not.toContain('Write tokens.json');
    expect(preamble.endsWith('[End plugin guidance]')).toBe(true);
    const selected = pluginSkillPreamble(bundle, 'design-system');
    expect(selected).toContain('--- skill: design-system ---');
    expect(selected).toContain('Write tokens.json and tokens.css.');
    expect(selected).not.toContain('Ask the user whether they want a wireframe');
    expect(pluginSkillPreamble(bundle, 'unknown')).toContain('--- skill: flow-canvas ---');
    expect(findPluginSkill(bundle, 'design-system')?.name).toBe('design-system');
    expect(findPluginSkill(bundle, null)?.name).toBe('flow-canvas');
    expect(pluginSkillSignature(bundle, 'design-system')).toBe('flow-canvas:design-system:0.2.3:0983eaa8');
    expect(pluginSkillSignature(bundle, null)).toBe('flow-canvas:flow-canvas:0.2.3:3a5a5897');
    expect(pluginSkillSignature({ pluginId: 'p', pluginVersion: '1', skills: [] }, null)).toBeNull();
    expect(isCompactCommandName('compact')).toBe(true);
    expect(isCompactCommandName(' COMPACT ')).toBe(true);
    expect(isCompactCommandName('init')).toBe(false);
    expect(isCompactCommandName(null)).toBe(false);
  });

  it('changes the signature when only the skill content is edited without a version bump', () => {
    const original = buildPluginSkillBundle({ id: 'flow-canvas', name: 'Flow canvas', version: '0.2.3' }, [
      { path: 'skills/flow/SKILL.md', text: SKILL },
    ]).bundle!;
    const editedText = SKILL.replace('a full design.', 'a full mockup.');
    const edited = buildPluginSkillBundle({ id: 'flow-canvas', name: 'Flow canvas', version: '0.2.3' }, [
      { path: 'skills/flow/SKILL.md', text: editedText },
    ]).bundle!;
    expect(pluginSkillSignature(original, 'flow-canvas')).toBe('flow-canvas:flow-canvas:0.2.3:3a5a5897');
    expect(pluginSkillSignature(edited, 'flow-canvas')).toBe('flow-canvas:flow-canvas:0.2.3:86f7430c');
    expect(pluginSkillSignature(edited, 'flow-canvas')).not.toBe(pluginSkillSignature(original, 'flow-canvas'));
    expect(pluginSkillSignature(original, 'flow-canvas')).toMatch(/^[^:]+:[^:]+:[^:]+:[0-9a-f]{8}$/);
  });

  it('enforces total size, count and unique names', () => {
    const file = (name: string, size = 20) => '---\nname: ' + name + '\ndescription: d\n---\n' + 'x'.repeat(size);
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, []).error).toContain('did not return');
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, [{ path: 'a.md', text: file('one', 7000) }, { path: 'b.md', text: file('two', 7000) }]).error).toBeUndefined();
    const big = Array.from({ length: 6 }, (_, i) => ({ path: 'b' + i + '.md', text: file('big' + i, 7900) }));
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, big).error).toContain('40 KB');
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, [{ path: 'a.md', text: file('one') }, { path: 'b.md', text: file('one') }]).error).toContain('same name');
    const nine = Array.from({ length: 9 }, (_, i) => ({ path: 's' + i + '.md', text: file('s' + i) }));
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, nine).error).toContain('at most 8');
  });
});
