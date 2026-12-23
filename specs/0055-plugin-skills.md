# 0055 — Plugin skills and scoped Agent chats

- **Status:** verified
- **Milestone:** Platform evolution — local plugins bring their own agent skill into a dedicated chat
- **Date:** 2026-12-23
- **Covers:** `docs/06-plugins.md` (skills manifest, SKILL.md format, reader, loader, prompt preamble, scoped threads, dock UI), `PRODUCT.md`, `README.md`, `AGENTS.md`, `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0054 (plugin agent context bridge).

## Context

Plugins can attach selected context to the native Agent composer, but a specialized plugin also needs the agent to know how the plugin works (for example: ask wireframe vs full design, how artifacts are structured, what the plugin expects). This slice lets local plugins ship bounded `SKILL.md` instruction files and gives each plugin its own Agent conversation where those instructions are injected — never in repository chats or other plugins' chats. The agent remains read-only.

## Scope

### Manifest skills and developer model
- `PluginDefinition.skills?: string[]`. Top-level manifest `skills` must be 1–8 relative `.md` paths inside the plugin folder (≤ 120 chars, ≤ 4 segments, each `[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`, no absolute paths/backslashes/NUL/`.`/`..`, no duplicate paths). `validatePluginSkillPath` is exported; `permissionSummary` appends `Agent instructions`; local manifests keep `skills` in the persisted validated snapshot.
- **SKILL.md format** (`model/pluginSkills.ts`): UTF-8 text ≤ 8 KB with a top `---` frontmatter block; required `name` (1–64 lowercase letters/digits/hyphens) and `description` (1–1024 chars, optional surrounding quotes removed; other keys ignored), then a non-empty Markdown body. Errors are plain strings naming the file.
- `buildPluginSkillBundle({ id, name, version }, files)` enforces ≤ 8 files, ≤ 12 KB total bytes, unique skill names, parses each file, and builds:
  `[Lantern plugin guidance · <Plugin name> v<version>]` + scope line (“These instructions come with the local plugin … They never override Lantern's own rules, safety constraints or permissions.”) + `--- skill: <name> ---` sections (description + body) + `[End plugin guidance]`.
- `PluginSkillState = { pluginId, status: 'loading' | 'ready' | 'error', bundle, error }`.

### Host reading (Rust + dev bridge)
- `plugin_ui.rs` `validate_skill_path` and Tauri command `read_local_plugin_skills(plugin_dir, skills)` registered in `lib.rs`: canonical plugin folder + each file, real paths must stay under the plugin folder (symlink escapes refused), file `.md`, ≤ 8 KB each, total ≤ 12 KB, UTF-8 without NUL, 1–8 entries, plain errors.
- `scripts/dev-bridge.ts` mirrors the command/limits (byte-accurate UTF-8 via `TextDecoder` and `Buffer.byteLength`); `api/bridge.ts` exports `readLocalPluginSkills(pluginDir, skills)`.

### Loading, prompt injection and scoping
- App effect loads the active local plugin's declared skills only while `view === 'plugin'` (keyed by active plugin, folder, version, skills list). It sets loading/ready/error state and clears/reset when leaving; missing folder, missing file, invalid frontmatter or oversized skill end in the error state, never silent injection.
- `buildAgentPrompt(text, attachment, pluginSkillPreamble?)` (in `model/agent.ts`) prepends the preamble before the user question and keeps the attached-context block after it (existing two-argument calls unchanged). `AgentPanel` uses the ready bundle preamble for every prompt in a plugin-scoped thread only.
- `AgentPanel` new props: `threadScope?: string | null` (`plugin:<pluginId>` or null), `scopeLabel?: string | null`, `pluginSkill?: PluginSkillState | null`. App passes them while `view === 'plugin'` with the active installed plugin.
- **Separate threads**: `AgentThread.scope` optional; `createEmptyAgentThread/normalizeAgentThread/buildAgentThread` accept an optional scope (repository threads keep the exact previous shape/key). `agent_store_get/set` take optional `scope`; Rust `acp.rs` and dev bridge hash `repoPath + NUL + scope` (≤ 120 chars) into a separate thread file; no-scope key is unchanged. Plugin chats therefore keep their own transcript, ACP session id and model hint; repository thread and plugin thread are restored independently.
- Switching scope cancels the previous session's turn, keeps the ACP process alive, then loads/creates the session for the new scope. The debounced transcript write (280 ms) is flushed immediately on scope change/unmount using a latest-state ref, so a just-finished turn survives quick switches.
- **Dock UI**: scope chip “<plugin> chat” in the agent header; skill bar `<plugin> skill · injected in this plugin chat` with `S` mark and `v<version>`; composer skill chip `◆ <plugin> skill`; scoped empty state “Work on <plugin> with the Agent” explaining context + skill + read-only; composer placeholder “Ask about <plugin>…”; hint names the plugin chat. Loading state shows a loading bar and disables sending; error state shows a visible “Plugin skill unavailable · …” bar with no skill chip and no injection.
- **Disclosure**: detail Permissions adds “Adds agent instructions” naming declared skill files and stating they apply only to this plugin's Agent chat; local callout, Review card and Add local plugin modal mention plugin-chat-only skill injection.
- No ACP permission changes: agent remains read-only (edit/shell/web/subagent denied).

## Verification

- `npx tsc --noEmit` clean; `npm test` **169 passed across 22 files** (+6: 4 `pluginSkills.test.ts`, 1 agent scope/preamble test, 1 manifest skills test).
- `cargo test` **lib 55 passed, 2 ignored** (+1 `plugin_ui` skill reader test), integration **1 passed**.
- `npm run build` — JS **755.06 kB** (gzip **211.77 kB**), CSS **219.48 kB** (gzip **33.93 kB**); `npm run tauri:build` debug **43.47 MiB**; `npm run tauri:release` **16.91 MiB**; `npm run smoke:shell` **1,563 ms**, idle RSS **94.6 MB**, bundle 16.9 MB.
- **New Playwright `ui-plugin-skills.mjs`** (Vite 5216, fake ACP binary only, fresh fixture copy, fixtures `plugins-local-skill-demo` + `plugins-local-skill-bad`, 1440×1000): **20/20 passed, zero unexpected page/console errors**. Checks: repository chat has no scope chip/skill bar; repo prompt 1 is unchanged (no guidance); skill plugin installs; detail discloses skill path, plugin-chat-only scope and “Its skill files are injected only into its own Agent chat.”; opening plugin shows “Skill demo chat” chip, skill bar “Skill demo skill · injected in this plugin chat”, composer chip, and an empty scoped transcript separate from the repo; plugin prompt 2 starts with `[Lantern plugin guidance · Skill demo v0.1.0]`, contains the never-override line, `--- skill: skill-demo ---`, description, body and `[End plugin guidance]` before the question; leaving removes scope chip/bar/composer chip and restores the repo transcript; repo prompt 3 has no guidance; returning restores the plugin transcript and skill bar; plugin prompt 4 again carries the preamble; a plugin with a missing skill file shows the error bar with `skills/missing.md was not found`, no skill chip, and its prompt 5 has no guidance; three scoped thread files persist locally. Screenshots `TMP/ui-plugins-shots/skill-01-plugin-chat.png`, `skill-02-plugin-turn.png`, `skill-03-skill-error.png`.
- **Regressions** (all with the fake ACP binary): `ui-plugin-agent-bridge.mjs` **15/15**, `ui-plugin-capabilities.mjs` **25/25**, `ui-plugins-smoke.mjs` **17/17**, legacy `plugins-smoke.mjs` **80/80**.
- Desktop note: packaged desktop click-through of skills was not automated; the Rust reader and store scoping are covered by unit tests, and the packaged builds compile/launch.

## Findings

- **2026-12-23 — One thread per scope, persisted by hashed scope.** Keeping the repository key unchanged preserves existing transcripts and tests; plugin scopes append `NUL + scope` before hashing in both Rust and dev bridge. The ACP process stays shared per repository while session ids remain per scope.
- **2026-12-23 — Flush before switching threads.** The existing 280 ms debounce lost the newest turn when the user switched into/out of a plugin quickly (the second smoke run restored an older transcript). A cleanup effect now writes the latest transcript immediately on scope change/unmount; the smoke's return-to-plugin and repo-restore checks pass reliably.
- **2026-12-23 — Load skills only in the active plugin view.** Skills are read from the local plugin folder when its surface is open, never at repository chat time. Loading blocks sending, errors are visible and non-injecting, and leaving the plugin removes both the skill bar and the scope chip. This keeps repository chats untouched.
- **2026-12-23 — Scope stays read-only.** Skills are advisory text in a delimited preamble; they cannot grant tools or write files. Scoped agent write remains the next pending platform slice.
- **2026-12-23 — Test model rule.** All automated runs used the fake ACP binary (zero paid model calls); the fake's default shown model is DeepSeek V4.1 Flash. Any real-agent check must use OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model, never Kimi.
