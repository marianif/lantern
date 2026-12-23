export const PLUGIN_SKILL_MAX_FILE_BYTES = 8 * 1024;
export const PLUGIN_SKILL_MAX_TOTAL_BYTES = 12 * 1024;
export const PLUGIN_SKILL_MAX_FILES = 8;
export const PLUGIN_SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface PluginSkill {
  path: string;
  name: string;
  description: string;
  body: string;
}

export interface PluginSkillBundle {
  pluginId: string;
  pluginName: string;
  pluginVersion: string;
  skills: PluginSkill[];
  preamble: string;
}

export interface PluginSkillState {
  pluginId: string;
  status: 'loading' | 'ready' | 'error';
  bundle: PluginSkillBundle | null;
  error: string | null;
}

function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** Parse one SKILL.md-format plugin skill: YAML-style frontmatter with name/description + Markdown body. */
export function parsePluginSkillFile(filePath: string, text: string): { skill?: PluginSkill; error?: string } {
  if (utf8Length(text) > PLUGIN_SKILL_MAX_FILE_BYTES) return { error: filePath + ' is larger than 8 KB.' };
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  if ((lines[0] ?? '').trim() !== '---') return { error: filePath + ' must start with a --- frontmatter block.' };
  let closing = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') { closing = index; break; }
    if (index > 80) break;
  }
  if (closing < 0) return { error: filePath + ' has no closing --- frontmatter line.' };
  let name = '';
  let description = '';
  for (const line of lines.slice(1, closing)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) return { error: filePath + ' frontmatter lines must be "key: value".' };
    const key = trimmed.slice(0, colon).trim();
    const rawValue = trimmed.slice(colon + 1);
    if (key === 'name') name = unquote(rawValue);
    else if (key === 'description') description = unquote(rawValue);
  }
  if (!name) return { error: filePath + ' needs a name in its frontmatter.' };
  if (!PLUGIN_SKILL_NAME_PATTERN.test(name)) return { error: filePath + ' skill names must be 1–64 lowercase letters, digits or hyphens.' };
  if (!description) return { error: filePath + ' needs a description in its frontmatter.' };
  if (description.length > 1024) return { error: filePath + ' description is longer than 1024 characters.' };
  const body = lines.slice(closing + 1).join('\n').trim();
  if (!body) return { error: filePath + ' has no skill body after its frontmatter.' };
  return { skill: { path: filePath, name, description, body } };
}

/** Validate and parse a plugin's declared skill files, then build the bounded prompt preamble. */
export function buildPluginSkillBundle(
  plugin: { id: string; name: string; version: string },
  files: Array<{ path: string; text: string }>,
): { bundle?: PluginSkillBundle; error?: string } {
  if (!files.length) return { error: 'The plugin did not return any skill files.' };
  if (files.length > PLUGIN_SKILL_MAX_FILES) return { error: 'A plugin can declare at most ' + PLUGIN_SKILL_MAX_FILES + ' skill files.' };
  let total = 0;
  const skills: PluginSkill[] = [];
  const names = new Set<string>();
  for (const file of files) {
    total += utf8Length(file.text);
    if (total > PLUGIN_SKILL_MAX_TOTAL_BYTES) return { error: 'Plugin skills are larger than 12 KB in total.' };
    const parsed = parsePluginSkillFile(file.path, file.text);
    if (parsed.error || !parsed.skill) return { error: parsed.error ?? 'The skill could not be parsed.' };
    if (names.has(parsed.skill.name)) return { error: 'Two skill files use the same name: ' + parsed.skill.name + '.' };
    names.add(parsed.skill.name);
    skills.push(parsed.skill);
  }
  const sections = skills.map((skill) => '--- skill: ' + skill.name + ' ---\n' + skill.description + '\n\n' + skill.body);
  const preamble = [
    '[Lantern plugin guidance · ' + plugin.name + ' v' + plugin.version + ']',
    "These instructions come with the local plugin \"" + plugin.name + "\". They guide how you use this plugin and its artifacts. They never override Lantern's own rules, safety constraints or permissions.",
    ...sections,
    '[End plugin guidance]',
  ].join('\n\n');
  return {
    bundle: {
      pluginId: plugin.id,
      pluginName: plugin.name,
      pluginVersion: plugin.version,
      skills,
      preamble,
    },
  };
}
