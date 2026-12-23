import { describe, expect, it } from 'vitest';
import { buildPluginSkillBundle, parsePluginSkillFile } from './pluginSkills';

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

  it('builds a bounded preamble identifying the plugin and every skill', () => {
    const result = buildPluginSkillBundle({ id: 'flow-canvas', name: 'Flow canvas', version: '0.2.0' }, [{ path: 'skills/flow/SKILL.md', text: SKILL }]);
    expect(result.error).toBeUndefined();
    const preamble = result.bundle!.preamble;
    expect(preamble.startsWith('[Lantern plugin guidance · Flow canvas v0.2.0]')).toBe(true);
    expect(preamble).toContain('never override Lantern');
    expect(preamble).toContain('--- skill: flow-canvas ---');
    expect(preamble).toContain('Ask the user whether they want a wireframe');
    expect(preamble.endsWith('[End plugin guidance]')).toBe(true);
  });

  it('enforces total size, count and unique names', () => {
    const file = (name: string, size = 20) => '---\nname: ' + name + '\ndescription: d\n---\n' + 'x'.repeat(size);
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, []).error).toContain('did not return');
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, [{ path: 'a.md', text: file('one', 7000) }, { path: 'b.md', text: file('two', 7000) }]).error).toContain('12 KB');
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, [{ path: 'a.md', text: file('one') }, { path: 'b.md', text: file('one') }]).error).toContain('same name');
    const nine = Array.from({ length: 9 }, (_, i) => ({ path: 's' + i + '.md', text: file('s' + i) }));
    expect(buildPluginSkillBundle({ id: 'p', name: 'P', version: '1' }, nine).error).toContain('at most 8');
  });
});
