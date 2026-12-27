#!/usr/bin/env node
// Lean Spec Kit — Auto queue trusted orchestrator.
//
// Runs one unattended queue pass in CI:
//   pick approved Executor: agent specs -> run OpenCode in an isolated copy as an
//   unprivileged user (no push token) -> guard the diff -> independent verification
//   as the unprivileged user -> finalize spec/index on a trusted clone -> push the
//   spec branch and the integration train -> open or update the morning PR.
//
// Zero dependencies, Node 24+. Run as root in CI (it drops to AUTO_AGENT_USER for
// the agent and verification); --dry-run only reads the local working tree.
//
// Usage: node scripts/auto-queue.mjs [--repo <path>] [--dry-run] [--help]

import { spawn, spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// --- CLI & environment ------------------------------------------------------

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(`Usage: node scripts/auto-queue.mjs [--repo <path>] [--dry-run]

Auto queue mode for lean-spec-kit repositories. Real runs must be root on a
throwaway CI runner: the agent and verification run as AUTO_AGENT_USER, without
the GitHub push token.

Environment:
  AUTO_MODEL             OpenCode model, e.g. opencode-go/deepseek-v4.1-flash
  AUTO_AGENT_USER        unprivileged OS user for agent + verification (auto)
  AUTO_CONFIG_HOME       root-owned XDG_CONFIG_HOME with opencode/opencode.json (/opt/auto-queue/config)
  AUTO_OPENCODE_BIN      opencode binary (opencode)
  AUTO_PROMPT_FILE       prompt template, relative to repo (.github/auto-queue/PROMPT.md)
  AUTO_MAX_ATTEMPTS      attempts per spec before blocked (2)
  AUTO_BUDGET_MINUTES    work budget for the run (330)
  AUTO_RESERVE_MINUTES   reserve at the end for commit/push/PR (15)
  AUTO_BOT_NAME / EMAIL  commit identity for auto-queue commits
  GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL
`);
  process.exit(0);
}

const DRY = argv.includes("--dry-run");
const repoFlag = argv.indexOf("--repo");
const REPO = resolve(repoFlag >= 0 ? argv[repoFlag + 1] : process.cwd());
const ENV = process.env;
const MODEL = ENV.AUTO_MODEL || "";
const AGENT_USER = ENV.AUTO_AGENT_USER || "auto";
const CONFIG_HOME = ENV.AUTO_CONFIG_HOME || "/opt/auto-queue/config";
const OPENCODE_BIN = ENV.AUTO_OPENCODE_BIN || "opencode";
const PROMPT_FILE = ENV.AUTO_PROMPT_FILE || ".github/auto-queue/PROMPT.md";
const MAX_ATTEMPTS = Number(ENV.AUTO_MAX_ATTEMPTS || 2);
const BUDGET_MIN = Number(ENV.AUTO_BUDGET_MINUTES || 330);
const RESERVE_MIN = Number(ENV.AUTO_RESERVE_MINUTES || 15);
const BOT_NAME = ENV.AUTO_BOT_NAME || "auto-queue";
const BOT_EMAIL = ENV.AUTO_BOT_EMAIL || "auto-queue@users.noreply.github.com";
const RUN_URL = `https://github.com/${ENV.GITHUB_REPOSITORY || "local/local"}/actions/runs/${ENV.GITHUB_RUN_ID || "0"}`;
const MIN_ATTEMPT_SEC = 180;
const AGENT_TEXT_LIMIT = 600;

// --- Spec parsing & editing --------------------------------------------------

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sectionBody(text, name) {
  const lines = text.split(/\r?\n/);
  const re = new RegExp(`^##\\s+${escapeRegExp(name)}\\s*$`, "i");
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i].trim())) { start = i; break; }
  }
  if (start === -1) return "";
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join("\n");
}

export function verificationCommands(specText) {
  const body = sectionBody(specText, "Verification");
  const commands = [];
  const re = /```[ \t]*(bash|sh|shell|zsh)[ \t]*\r?\n([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(body))) {
    const command = m[2].trim();
    if (command) commands.push(command);
  }
  return commands;
}

export function parseSpecText(text) {
  const meta = {};
  const fields = ["status", "milestone", "covers", "next step", "executor", "kind", "test changes", "date"];
  for (const raw of text.split(/\r?\n/).slice(0, 45)) {
    const line = raw.trim();
    let m = line.match(/^(Status|Milestone|Covers|Next step|Executor|Kind|Test changes|Date):\s*(.*)$/i);
    if (!m) m = line.match(/^-\s+\*\*(Status|Milestone|Covers|Next step|Executor|Kind|Test changes|Date):\*\*\s*(.*)$/i);
    if (m) {
      const key = m[1].toLowerCase().replace(/\s+/g, " ");
      if (meta[key] === undefined) meta[key] = m[2].trim();
    }
  }
  const openQuestions = [];
  for (const line of sectionBody(text, "Open questions").split(/\r?\n/)) {
    const m = line.match(/^\s*-\s*\[(blocking|non-blocking)\]\s+(.+)$/i);
    if (m) openQuestions.push({ blocking: m[1].toLowerCase() === "blocking", text: m[2].trim() });
  }
  const runs = [];
  for (const line of sectionBody(text, "Runs").split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+(\d{4}-\d{2}-\d{2})\s+·\s+(agent|human)\s+·\s+(done|partial|blocked|failed)(?:\s+·\s*(.*))?$/i);
    if (m) runs.push({ date: m[1], by: m[2].toLowerCase(), outcome: m[3].toLowerCase(), details: (m[4] || "").trim() });
  }
  const tasksBody = sectionBody(text, "Tasks");
  const unchecked = tasksBody.split(/\r?\n/).filter((line) => /^\s*-\s*\[ \]\s+/.test(line)).map((line) => line.trim());
  return {
    status: (meta["status"] || "").toLowerCase(),
    milestone: meta["milestone"] || "",
    covers: meta["covers"] || "",
    nextStep: meta["next step"] || "",
    executor: (meta["executor"] || "human").toLowerCase(),
    kind: (meta["kind"] || "").toLowerCase(),
    testChanges: (meta["test changes"] || "denied").toLowerCase(),
    openQuestions,
    blockingQuestions: openQuestions.filter((q) => q.blocking),
    runs,
    unchecked,
    verification: verificationCommands(text),
  };
}

export function replaceMeta(text, field, value) {
  const esc = escapeRegExp(field);
  const bare = new RegExp(`^(${esc}):[ \\t]*.*$`, "mi");
  if (bare.test(text)) return text.replace(bare, (_, f) => `${f}: ${value}`);
  const bullet = new RegExp(`^(\\s*-\\s+\\*\\*${esc}:\\*\\*)[ \\t]*.*$`, "mi");
  if (bullet.test(text)) return text.replace(bullet, (_, f) => `${f} ${value}`);
  if (/^- \*\*Status:\*\*/m.test(text)) {
    return text.replace(/^(- \*\*Status:\*\*.*)$/m, `$1\n- **${field}:** ${value}`);
  }
  const statusLine = text.match(/^Status:.*$/m);
  if (statusLine) return text.replace(statusLine[0], `${statusLine[0]}\n${field}: ${value}`);
  return text;
}

export function appendRun(text, run) {
  const details = run.details ? String(run.details).replace(/\s+/g, " ").trim() : "";
  const line = `- ${run.date} · ${run.by} · ${run.outcome}${details ? ` · ${details}` : ""}`;
  const lines = text.split(/\r?\n/);
  const heading = /^##\s+Runs\s*$/i;
  const idx = lines.findIndex((l) => heading.test(l.trim()));
  if (idx === -1) {
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    lines.push("", "## Runs", "", line, "");
    return lines.join("\n");
  }
  let end = lines.length;
  for (let i = idx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) { end = i; break; }
  }
  let insertAt = end;
  while (insertAt > idx + 1 && lines[insertAt - 1].trim() === "") insertAt--;
  lines.splice(insertAt, 0, line);
  return lines.join("\n");
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|");
}

export function setIndexStatus(readme, specFile, status) {
  const lines = readme.split(/\r?\n/);
  let header = -1;
  let statusCol = -1;
  let specCol = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("|")) continue;
    const cells = splitTableRow(line).map((c) => c.toLowerCase().trim());
    const s = cells.indexOf("status");
    const sp = cells.findIndex((c) => c.includes("spec"));
    if (s >= 0 && sp >= 0) { header = i; statusCol = s; specCol = sp; break; }
  }
  if (header < 0) throw new Error("specs/README.md: index table with Spec and Status columns not found");
  for (let i = header + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) break;
    const cells = splitTableRow(lines[i]);
    if (cells.length <= Math.max(statusCol, specCol)) continue;
    if (cells[specCol].includes(specFile)) {
      cells[statusCol] = ` ${status} `;
      lines[i] = `|${cells.join("|")}|`;
      return lines.join("\n");
    }
  }
  throw new Error(`specs/README.md: no index row links to ${specFile}`);
}

export function testWeakeningIssues(baseText, candidateText) {
  const issues = [];
  const counts = (text) => ({
    cases: (text.match(/\b(?:it|test)(?:\.(?:each|concurrent))?\s*\(/g) || []).length,
    skipped: (text.match(/\b(?:it|test|describe)\.(?:skip|only|todo)\s*\(|\b(?:xit|xtest|xdescribe)\s*\(/g) || []).length,
    assertions: (text.match(/\bexpect\s*\(|\bassert(?:\.\w+)?\s*\(/g) || []).length,
  });
  const before = counts(baseText);
  const after = counts(candidateText);
  if (after.cases < before.cases) issues.push(`test cases reduced (${before.cases} -> ${after.cases})`);
  if (after.skipped > before.skipped) issues.push("added skipped/focused test");
  if (after.assertions < before.assertions) issues.push(`assertions reduced (${before.assertions} -> ${after.assertions})`);
  return issues;
}

function isTestFile(path) {
  return (
    /\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/i.test(path) ||
    /(^|\/)(?:__tests__|tests?)\/[^/]+\.(?:[cm]?[jt]sx?)$/i.test(path)
  );
}

function isForbiddenPath(path) {
  return (
    path === "AGENTS.md" ||
    path === "specs/TEMPLATE.md" ||
    /^\.github\//.test(path) ||
    /^\.opencode\//.test(path) ||
    /^\.trail\//.test(path) ||
    /^opencode\.jsonc?$/.test(path) ||
    /^scripts\/auto-queue(?:\.mjs|\/)/.test(path)
  );
}

function romeDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function clip(text, max = AGENT_TEXT_LIMIT) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

// --- Process & git helpers ---------------------------------------------------

const ctx = {
  repo: REPO,
  askpass: null,
  agent: null,
  train: null,
  workBranch: null,
  deadlineMs: 0,
  runStartMs: Date.now(),
  outcomes: [],
  logLines: [],
};

function runSync(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: opts.cwd ?? ctx.repo,
    env: opts.env ?? process.env,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    uid: opts.uid,
    gid: opts.gid,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !opts.allowFail) {
    const detail = `${(result.stderr || result.stdout || "").trim().slice(0, 3000)}`;
    throw new Error(`${cmd} ${args.join(" ")} failed (exit ${result.status}): ${detail}`);
  }
  return { code: result.status, out: (result.stdout || "").trim(), err: (result.stderr || "").trim() };
}

function git(args, opts = {}) {
  return runSync("git", ["-c", "safe.directory=*", ...args], {
    ...opts,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...(opts.env || {}) },
  });
}

function gitNet(args, opts = {}) {
  return git(args, {
    ...opts,
    env: {
      GIT_ASKPASS: ctx.askpass,
      GITHUB_TOKEN: ENV.GITHUB_TOKEN,
      ...(opts.env || {}),
    },
  });
}

function botGit(args, opts = {}) {
  return git(["-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`, ...args], opts);
}

function agentEnv() {
  const a = ctx.agent;
  const base = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
  return {
    PATH: base,
    HOME: a.home,
    USER: a.name,
    LOGNAME: a.name,
    LANG: "C.UTF-8",
    TMPDIR: "/tmp",
    XDG_CONFIG_HOME: CONFIG_HOME,
    XDG_CACHE_HOME: join(a.home, ".cache"),
    XDG_DATA_HOME: join(a.home, ".local", "share"),
    XDG_STATE_HOME: join(a.home, ".local", "state"),
  };
}

function agentGit(args, opts = {}) {
  return runSync("git", ["-c", "safe.directory=*", ...args], {
    cwd: opts.cwd,
    uid: ctx.agent.uid,
    gid: ctx.agent.gid,
    env: { ...agentEnv(), GIT_TERMINAL_PROMPT: "0", ...(opts.env || {}) },
    allowFail: opts.allowFail,
  });
}

function resolveAgent(name) {
  const uid = Number(runSync("id", ["-u", name], { cwd: "/" }).out);
  const gid = Number(runSync("id", ["-g", name], { cwd: "/" }).out);
  let home = `/home/${name}`;
  const passwd = runSync("getent", ["passwd", name], { cwd: "/", allowFail: true });
  if (passwd.code === 0) {
    const parts = passwd.out.split(":");
    if (parts[5]) home = parts[5];
  }
  return { name, uid, gid, home };
}

function installAskpass() {
  const path = join(tmpdir(), `auto-queue-askpass-${process.pid}.sh`);
  writeFileSync(
    path,
    '#!/bin/sh\ncase "$1" in\n  Username*) printf "%s\\n" "x-access-token" ;;\n  Password*) printf "%s\\n" "$GITHUB_TOKEN" ;;\nesac\n',
    { mode: 0o755 },
  );
  ctx.askpass = path;
}

function runProcess(cmd, args, opts = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env,
      uid: opts.uid,
      gid: opts.gid,
      detached: true,
      stdio: "inherit",
    });
    let timedOut = false;
    let timer = null;
    let killTimer = null;
    if (opts.timeoutSec && opts.timeoutSec > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        try { process.kill(-child.pid, "SIGTERM"); } catch {}
        killTimer = setTimeout(() => {
          try { process.kill(-child.pid, "SIGKILL"); } catch {}
        }, 15000);
      }, opts.timeoutSec * 1000);
    }
    const done = (code, signal, error) => {
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolvePromise({ code, signal, timedOut, error });
    };
    child.on("error", (error) => done(-1, null, error));
    child.on("exit", (code, signal) => done(code, signal));
  });
}

function chownAgent(path) {
  runSync("chown", ["-R", `${ctx.agent.uid}:${ctx.agent.gid}`, path], { cwd: "/" });
}

function remainingSec() {
  return Math.floor((ctx.deadlineMs - Date.now()) / 1000);
}

function log(message) {
  console.log(`[auto-queue] ${message}`);
}

// --- Git helpers on the trusted clone ---------------------------------------

function revParse(ref) {
  return git(["rev-parse", ref]).out;
}

function headSha() {
  return revParse("HEAD");
}

function checkout(branch, startPoint) {
  if (startPoint) git(["checkout", "-B", branch, startPoint]);
  else git(["checkout", branch]);
}

function pushBranch(branch) {
  if (!/^(auto|feature|fix)\//.test(branch)) throw new Error(`refusing to push unexpected branch ${branch}`);
  gitNet(["push", "origin", `refs/heads/${branch}:refs/heads/${branch}`]);
}

function readSpecAt(ref, specFile) {
  const path = specFile.startsWith("specs/") ? specFile : `specs/${specFile}`;
  return git(["show", `${ref}:${path}`]).out;
}

function listSpecFiles() {
  const dir = join(ctx.repo, "specs");
  return readdirSync(dir)
    .filter((name) => /^\d{4}-[a-z0-9][a-z0-9-]*\.md$/.test(name))
    .sort();
}

function collectSpecStates() {
  const states = new Map();
  for (const file of listSpecFiles()) {
    const text = readFileSync(join(ctx.repo, "specs", file), "utf8");
    states.set(file, { file, text, ...parseSpecText(text) });
  }
  return states;
}

function listRemoteAutoBranches() {
  try {
    return git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/auto/"]).out
      .split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function chooseTrain() {
  const remoteAutos = listRemoteAutoBranches();
  const open = [];
  for (const ref of remoteAutos) {
    // Merged trains are ancestors of origin/main: skip them.
    const merged = git(["merge-base", "--is-ancestor", ref, "origin/main"], { allowFail: true });
    if (merged.code !== 0) open.push(ref.replace(/^origin\//, ""));
  }
  if (open.length) {
    open.sort();
    return open[open.length - 1];
  }
  const base = `auto/${romeDate()}`;
  const taken = new Set(remoteAutos.map((r) => r.replace(/^origin\//, "")));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  }
  throw new Error("could not allocate an integration branch name");
}

function listAgentWipBranches() {
  const refs = git([
    "for-each-ref", "--sort=-committerdate", "--format=%(refname:short)",
    "refs/remotes/origin/feature/", "refs/remotes/origin/fix/",
  ], { allowFail: true }).out.split("\n").filter(Boolean);
  const map = new Map();
  for (const ref of refs) {
    const branch = ref.replace(/^origin\//, "");
    const m = branch.match(/^(?:feature|fix)\/(\d{4}-[a-z0-9][a-z0-9-]*)$/);
    if (!m) continue;
    const specFile = `${m[1]}.md`;
    let text;
    try { text = readSpecAt(ref, `specs/${specFile}`); } catch { continue; }
    const meta = parseSpecText(text);
    if (meta.executor === "agent" && meta.status === "doing" && !map.has(specFile)) {
      map.set(specFile, { branch, ref, text, meta });
    }
  }
  return map;
}

function globalConfigReady() {
  return existsSync(join(CONFIG_HOME, "opencode", "opencode.json")) ||
    existsSync(join(CONFIG_HOME, "opencode", "opencode.jsonc"));
}

// --- Queue selection ---------------------------------------------------------

function buildQueue(states, wip) {
  const resume = [];
  for (const [file, wipInfo] of wip) {
    const trainSpec = states.get(file);
    // A WIP branch survives a blocked run for inspection; the train status is
    // the source of truth. Only an approved/doing spec may resume its branch.
    if (!trainSpec || !["approved", "doing"].includes(trainSpec.status)) continue;
    const id = file.slice(0, 4);
    resume.push({ id, file, mode: "resume", branch: wipInfo.branch, baseText: wipInfo.text, meta: trainSpec });
  }
  const fresh = [];
  for (const spec of states.values()) {
    if (spec.executor !== "agent") continue;
    if (spec.status !== "approved") continue;
    const id = spec.file.slice(0, 4);
    if (wip.has(spec.file)) continue;
    if (spec.blockingQuestions.length) {
      log(`skip ${spec.file}: approved with open [blocking] question`);
      continue;
    }
    if (spec.kind !== "feature" && spec.kind !== "fix") {
      log(`skip ${spec.file}: missing Kind: feature|fix`);
      continue;
    }
    if (!spec.verification.length) {
      log(`skip ${spec.file}: Verification has no bash/sh code block`);
      continue;
    }
    fresh.push({ id, file: spec.file, mode: "new", branch: null, kind: spec.kind, baseText: spec.text, meta: spec });
  }
  resume.sort((a, b) => a.id.localeCompare(b.id));
  fresh.sort((a, b) => a.id.localeCompare(b.id));
  return [...resume, ...fresh];
}

// --- Guard -------------------------------------------------------------------

function guardCandidate({ base, candidate, specFile, baseSpecText }) {
  const violations = [];
  const baseMeta = parseSpecText(baseSpecText);
  if (!baseMeta.verification.length) {
    return [{ path: specFile, reason: "approved spec has no runnable Verification block" }];
  }
  let candidateSpecText;
  try {
    candidateSpecText = readSpecAt(candidate, specFile);
  } catch {
    return [{ path: specFile, reason: "spec file missing at candidate" }];
  }
  if (sectionBody(baseSpecText, "Verification").trim() !== sectionBody(candidateSpecText, "Verification").trim()) {
    violations.push({ path: specFile, reason: "Verification section changed" });
  }
  const candidateMeta = parseSpecText(candidateSpecText);
  if (candidateMeta.executor !== baseMeta.executor) {
    violations.push({ path: specFile, reason: "Executor changed" });
  }
  if (candidateMeta.kind !== baseMeta.kind) {
    violations.push({ path: specFile, reason: "Kind changed" });
  }

  const changed = git(["diff", "--name-status", "-M", base, candidate]).out
    .split("\n").filter(Boolean)
    .map((line) => {
      const parts = line.split("\t");
      return { status: parts[0], oldPath: parts[1], newPath: parts[2] || parts[1] };
    });
  const trainStates = collectSpecStates();
  for (const change of changed) {
    const paths = [change.oldPath, change.newPath].filter(Boolean);
    for (const path of paths) {
      if (isForbiddenPath(path)) {
        violations.push({ path, reason: "forbidden path" });
      }
      if (path === specFile && change.status.startsWith("D")) {
        violations.push({ path, reason: "spec file deleted" });
      }
      const specMatch = path.match(/^specs\/(.+\.md)$/);
      if (specMatch) {
        const state = trainStates.get(specMatch[1]);
        if (state && (state.status === "verified" || state.status === "dropped")) {
          violations.push({ path, reason: `frozen spec edited (${state.status})` });
        }
      }
    }

    const deleted = change.status.startsWith("D");
    const added = change.status.startsWith("A");
    const oldPath = change.oldPath;
    const newPath = change.newPath;
    const touchesTests = isTestFile(oldPath) || isTestFile(newPath);
    if (!touchesTests) continue;
    if (deleted && isTestFile(oldPath)) {
      violations.push({ path: oldPath, reason: "test file deleted" });
      continue;
    }
    if (added) continue;
    if (isTestFile(oldPath) && !isTestFile(newPath)) {
      violations.push({ path: newPath, reason: "test file converted to a non-test file" });
      continue;
    }
    // Evaluate both sides of a rename; same path for M.
    let before = "";
    let after = "";
    try { before = git(["show", `${base}:${oldPath}`]).out; } catch {}
    try { after = git(["show", `${candidate}:${newPath}`]).out; } catch {}
    if (baseMeta.testChanges !== "allowed") {
      for (const issue of testWeakeningIssues(before, after)) {
        violations.push({ path: newPath, reason: issue });
      }
    } else {
      const addedSkip = testWeakeningIssues(before, after).filter((i) => i.includes("skipped/focused"));
      for (const issue of addedSkip) violations.push({ path: newPath, reason: issue });
    }
  }
  return violations;
}

// --- Agent workspace & runs --------------------------------------------------

function makeAgentWorkspace() {
  const dir = join(tmpdir(), `auto-queue-work-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  runSync("cp", ["-a", `${ctx.repo}/.`, dir], { cwd: "/" });
  runSync("chown", ["-R", `${ctx.agent.uid}:${ctx.agent.gid}`, dir], { cwd: "/" });
  agentGit(["remote", "remove", "origin"], { cwd: dir, allowFail: true });
  agentGit(["config", "user.name", BOT_NAME], { cwd: dir });
  agentGit(["config", "user.email", BOT_EMAIL], { cwd: dir });
  return dir;
}

function dropAgentWorkspace(dir) {
  if (dir) rmSync(dir, { recursive: true, force: true });
}

function commitAgentWip(dir, id, attempt) {
  agentGit(["add", "-A"], { cwd: dir });
  const status = agentGit(["status", "--porcelain"], { cwd: dir }).out;
  if (status) {
    agentGit([
      "-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`,
      "commit", "-m", `wip(spec ${id}): auto attempt ${attempt}`,
    ], { cwd: dir });
  }
  return agentGit(["rev-parse", "HEAD"], { cwd: dir }).out;
}

function fetchCandidateFromWorkspace(dir, base, refName) {
  const bundleDir = join(tmpdir(), `auto-queue-bundle-${process.pid}`);
  rmSync(bundleDir, { recursive: true, force: true });
  mkdirSync(bundleDir, { recursive: true });
  runSync("chown", ["-R", `${ctx.agent.uid}:${ctx.agent.gid}`, bundleDir], { cwd: "/" });
  const bundle = join(bundleDir, "candidate.bundle");
  const ancestor = agentGit(["merge-base", "--is-ancestor", base, "HEAD"], { cwd: dir, allowFail: true });
  if (ancestor.code !== 0) {
    rmSync(bundleDir, { recursive: true, force: true });
    return { error: "history rewritten: base is not an ancestor of HEAD" };
  }
  agentGit(["bundle", "create", bundle, `${base}..HEAD`], { cwd: dir });
  git(["fetch", "--no-tags", bundle, `HEAD:${refName}`]);
  const sha = revParse(refName);
  rmSync(bundleDir, { recursive: true, force: true });
  return { sha };
}

async function runVerificationBlocks(dir, blocks, timeoutSec) {
  const results = [];
  for (const block of blocks) {
    if (timeoutSec <= 0) {
      results.push({ ok: false, code: -1, timedOut: true, block });
      break;
    }
    log(`verify: ${clip(block, 160)}`);
    const res = await runProcess("/bin/bash", ["-e", "-c", block], {
      cwd: dir,
      env: agentEnv(),
      uid: ctx.agent.uid,
      gid: ctx.agent.gid,
      timeoutSec,
    });
    results.push({ ok: res.code === 0 && !res.timedOut, code: res.code, timedOut: res.timedOut, block });
    if (!results[results.length - 1].ok) break;
  }
  return results;
}

function verificationFailureReason(results) {
  const failed = results.find((r) => !r.ok);
  if (!failed) return "";
  if (failed.timedOut) return "verification timed out";
  return `verification failed (exit ${failed.code}): ${clip(failed.block, 120)}`;
}

function specFilePath(specFile) {
  return join(ctx.repo, "specs", specFile);
}

function writeFinalState(specFile, specText, indexStatus) {
  writeFileSync(specFilePath(specFile), specText);
  const readmePath = join(ctx.repo, "specs", "README.md");
  const readme = readFileSync(readmePath, "utf8");
  writeFileSync(readmePath, setIndexStatus(readme, specFile, indexStatus));
}

function commitFinalState(message) {
  botGit(["add", "--", "specs"]);
  const status = git(["status", "--porcelain", "--untracked-files=no"]).out;
  if (!status) return headSha();
  botGit(["commit", "-m", message]);
  return headSha();
}

// --- Outcomes & train bookkeeping -------------------------------------------

function outcomeEntry(spec, outcome, details) {
  const entry = { id: spec.id, file: spec.file, kind: spec.kind, branch: spec.branch, outcome, details: clip(details, 800) };
  ctx.outcomes.push(entry);
  log(`${spec.file}: ${outcome}${details ? ` — ${clip(details, 300)}` : ""}`);
  return entry;
}

function blockedOnTrain({ specFile, specText, reason, id, kind, branch }) {
  checkout(ctx.train);
  let text = specText;
  text = replaceMeta(text, "Status", "blocked");
  text = replaceMeta(text, "Next step", `blocked — ${clip(reason, 160)}`);
  text = appendRun(text, { date: romeDate(), by: "agent", outcome: "blocked", details: reason });
  writeFinalState(specFile, text, "blocked");
  commitFinalState(`spec(${id}): blocked by auto queue`);
  pushBranch(ctx.train);
  return outcomeEntry({ id, file: specFile, kind, branch }, "blocked", reason);
}

function partialOnBranch({ specFile, specText, base, reason, id, kind, branch }) {
  checkout(branch, base);
  let text = specText;
  text = replaceMeta(text, "Status", "doing");
  text = appendRun(text, { date: romeDate(), by: "agent", outcome: "partial", details: reason });
  writeFinalState(specFile, text, "doing");
  const sha = commitFinalState(`spec(${id}): partial auto queue run`);
  pushBranch(branch);
  checkout(ctx.train);
  return outcomeEntry({ id, file: specFile, kind, branch }, "partial", reason);
}

// --- Per-spec pipeline -------------------------------------------------------

async function processSpec(item) {
  const { id, file: specFile } = item;
  const kind = item.kind || item.meta?.kind || "feature";
  const workBranch = item.mode === "resume" ? item.branch : `${kind}/${specFile.replace(/\.md$/, "")}`;

  // 1. Prepare the base on the spec branch.
  let base;
  let baseSpecText;
  if (item.mode === "resume") {
    if (git(["rev-parse", "--verify", `origin/${workBranch}`], { allowFail: true }).code !== 0) {
      return blockedOnTrain({ specFile, specText: item.baseText, reason: "WIP branch missing", id, kind, branch: workBranch });
    }
    checkout(workBranch, `origin/${workBranch}`);
    const mergeTrain = git(["-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`, "merge", "--no-edit", ctx.train], { allowFail: true });
    if (mergeTrain.code !== 0) {
      git(["merge", "--abort"], { allowFail: true });
      checkout(ctx.train);
      return blockedOnTrain({ specFile, specText: readSpecAt(ctx.train, specFile), reason: "WIP branch conflicts with the auto train", id, kind, branch: workBranch });
    }
    base = headSha();
    baseSpecText = readSpecAt(base, specFile);
  } else {
    if (git(["rev-parse", "--verify", `origin/${workBranch}`], { allowFail: true }).code === 0) {
      return blockedOnTrain({ specFile, specText: item.baseText, reason: `spec branch ${workBranch} already exists`, id, kind, branch: workBranch });
    }
    checkout(workBranch, ctx.train);
    base = headSha();
    baseSpecText = readSpecAt(base, specFile);
  }

  if (!baseSpecText) {
    return blockedOnTrain({ specFile, specText: item.baseText, reason: "spec file missing at base", id, kind, branch: workBranch });
  }
  const baseMeta = parseSpecText(baseSpecText);
  if (!baseMeta.verification.length) {
    checkout(ctx.train);
    return blockedOnTrain({ specFile, specText: baseSpecText, reason: "approved spec has no bash/sh block in Verification", id, kind, branch: workBranch });
  }
  if (baseMeta.blockingQuestions.length) {
    checkout(ctx.train);
    return blockedOnTrain({ specFile, specText: baseSpecText, reason: "blocking open question present", id, kind, branch: workBranch });
  }

  const promptTemplate = readFileSync(join(ctx.repo, PROMPT_FILE), "utf8");
  let currentBase = base;
  let currentSpecText = baseSpecText;
  let lastReason = "no changes";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) {
      checkout(workBranch, currentBase);
    }
    const budgetSec = remainingSec() - RESERVE_MIN * 60;
    if (budgetSec < MIN_ATTEMPT_SEC) {
      // No room for another agent turn: park the WIP as partial.
      if (attempt === 1) {
        checkout(ctx.train);
        return null; // caller stops before starting anything
      }
      return partialOnBranch({
        specFile, specText: currentSpecText, base: currentBase,
        reason: `budget exhausted before attempt ${attempt}`, id, kind, branch: workBranch,
      });
    }

    let workspace;
    try {
      workspace = makeAgentWorkspace();
    } catch (error) {
      checkout(ctx.train);
      return blockedOnTrain({ specFile, specText: currentSpecText, reason: `workspace copy failed: ${error.message}`, id, kind, branch: workBranch });
    }

    if (attempt === 1) {
      const baseline = await runVerificationBlocks(workspace, baseMeta.verification, Math.min(budgetSec, 15 * 60));
      const baselineOk = baseline.every((r) => r.ok);
      log(`${specFile}: baseline ${baselineOk ? "green" : "has failures"} (${baseline.map((r) => (r.ok ? "ok" : "fail")).join(",")})`);
      // Baseline may leave generated files behind; restore the workspace before the agent starts.
      agentGit(["reset", "--hard", currentBase], { cwd: workspace });
      agentGit(["clean", "-fd"], { cwd: workspace });
    }

    const prompt = promptTemplate
      .replaceAll("{{SPEC_FILE}}", specFile)
      .replaceAll("{{SPEC_ID}}", id)
      .replaceAll("{{BRANCH}}", workBranch)
      .replaceAll("{{BASE_SHA}}", currentBase.slice(0, 12))
      .replaceAll("{{BOT_NAME}}", BOT_NAME)
      .replaceAll("{{BOT_EMAIL}}", BOT_EMAIL);
    const opencodeEnv = {
      ...agentEnv(),
      CI: "true",
      OPENCODE_API_KEY: ENV.OPENCODE_API_KEY,
      OPENCODE_DISABLE_AUTOUPDATE: "1",
      OPENCODE_DISABLE_MODELS_FETCH: "1",
      OPENCODE_DISABLE_SHARE: "1",
      OPENCODE_DISABLE_DEFAULT_PLUGINS: "1",
      OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
    };
    log(`${specFile}: attempt ${attempt}/${MAX_ATTEMPTS} — opencode run (${MODEL})`);
    const run = await runProcess(OPENCODE_BIN, [
      "run", "--model", MODEL, "--agent", "build", "--auto", "--title", `auto queue ${id} ${attempt}`, prompt,
    ], {
      cwd: workspace,
      env: opencodeEnv,
      uid: ctx.agent.uid,
      gid: ctx.agent.gid,
      timeoutSec: budgetSec,
    });
    log(`${specFile}: opencode exited code=${run.code} signal=${run.signal || "-"} timedOut=${run.timedOut}`);
    if (run.error) log(`${specFile}: opencode spawn error: ${run.error.message}`);

    let agentHead;
    try {
      agentHead = commitAgentWip(workspace, id, attempt);
    } catch (error) {
      dropAgentWorkspace(workspace);
      lastReason = `could not commit agent work: ${error.message}`;
      continue;
    }
    if (agentHead === currentBase) {
      dropAgentWorkspace(workspace);
      lastReason = run.timedOut ? "timed out before any change" : "agent made no changes";
      continue;
    }

    const fetched = fetchCandidateFromWorkspace(workspace, currentBase, `refs/auto-candidates/${id}-${attempt}`);
    if (fetched.error) {
      dropAgentWorkspace(workspace);
      return blockedOnTrain({
        specFile, specText: readSpecAt(ctx.train, specFile), reason: fetched.error, id, kind, branch: workBranch,
      });
    }
    const candidate = fetched.sha;

    const violations = guardCandidate({ base: currentBase, candidate, specFile, baseSpecText: currentSpecText });
    if (violations.length) {
      dropAgentWorkspace(workspace);
      try { git(["update-ref", "-d", `refs/auto-candidates/${id}-${attempt}`]); } catch {}
      const why = violations.slice(0, 4).map((v) => `${v.path}: ${v.reason}`).join("; ");
      checkout(ctx.train);
      return blockedOnTrain({
        specFile, specText: readSpecAt(ctx.train, specFile), reason: `guard refused: ${why}`, id, kind, branch: workBranch,
      });
    }

    let candidateSpecText;
    try { candidateSpecText = readSpecAt(candidate, specFile); } catch { candidateSpecText = currentSpecText; }
    const candidateMeta = parseSpecText(candidateSpecText);

    if (candidateMeta.status === "blocked") {
      dropAgentWorkspace(workspace);
      checkout(workBranch, candidate);
      pushBranch(workBranch);
      const reason = candidateMeta.runs.at(-1)?.details || candidateMeta.nextStep || "agent reported blocked";
      checkout(ctx.train);
      return blockedOnTrain({
        specFile, specText: candidateSpecText, reason: `agent blocked: ${reason}`, id, kind, branch: workBranch,
      });
    }

    // Independent verification, as the unprivileged user, on the candidate.
    const verifyBudget = Math.max(60, remainingSec() - RESERVE_MIN * 60 - 30);
    const verification = await runVerificationBlocks(workspace, baseMeta.verification, verifyBudget);
    dropAgentWorkspace(workspace);
    const verifyOk = verification.every((r) => r.ok);
    const tasksOk = candidateMeta.unchecked.length === 0;

    if (verifyOk && tasksOk) {
      checkout(workBranch, candidate);
      let finalText = readSpecAt(candidate, specFile);
      finalText = replaceMeta(finalText, "Status", "verified");
      finalText = replaceMeta(finalText, "Next step", `done — verified by Auto queue (${RUN_URL})`);
      finalText = appendRun(finalText, {
        date: romeDate(), by: "agent", outcome: "done",
        details: `verification passed · branch ${workBranch} · run ${RUN_URL}`,
      });
      writeFinalState(specFile, finalText, "verified");
      const finalSha = commitFinalState(`spec(${id}): verified by auto queue`);
      pushBranch(workBranch);
      checkout(ctx.train);
      const ff = botGit(["merge", "--ff-only", finalSha], { allowFail: true });
      if (ff.code !== 0) {
        // Should not happen: finalSha descends from train through base.
        botGit(["merge", "--no-edit", "-m", `spec(${id}): merge auto queue work`, finalSha]);
      }
      pushBranch(ctx.train);
      return outcomeEntry({ id, file: specFile, kind, branch: workBranch }, "done", "verification passed");
    }

    const reasonParts = [];
    if (!verifyOk) reasonParts.push(verificationFailureReason(verification));
    if (!tasksOk) reasonParts.push(`${candidateMeta.unchecked.length} unchecked task(s)`);
    if (run.timedOut) reasonParts.push("agent timed out");
    lastReason = reasonParts.join("; ") || "verification incomplete";
    log(`${specFile}: attempt ${attempt} failed: ${lastReason}`);

    // Keep the candidate as the new base for a retry.
    currentBase = candidate;
    currentSpecText = candidateSpecText;

    const timeLeft = remainingSec() - RESERVE_MIN * 60;
    if (run.timedOut || timeLeft < MIN_ATTEMPT_SEC) {
      return partialOnBranch({
        specFile, specText: candidateSpecText, base: candidate,
        reason: `${lastReason}${attempt < MAX_ATTEMPTS ? " · will resume next run" : ""}`,
        id, kind, branch: workBranch,
      });
    }
    if (attempt === MAX_ATTEMPTS) {
      checkout(workBranch, candidate);
      pushBranch(workBranch);
      checkout(ctx.train);
      return blockedOnTrain({
        specFile, specText: candidateSpecText,
        reason: `${lastReason} after ${MAX_ATTEMPTS} attempt(s)`, id, kind, branch: workBranch,
      });
    }
  }

  // All attempts ended without changes.
  checkout(ctx.train);
  return blockedOnTrain({
    specFile, specText: readSpecAt(ctx.train, specFile), reason: lastReason, id, kind, branch: workBranch,
  });
}

// --- Summary & PR ------------------------------------------------------------

function summaryMarkdown(outcomes, note) {
  const rows = outcomes.map((o) => `| ${o.file} | ${o.outcome} | ${o.details.replace(/\|/g, "\\|")} |`);
  const lines = [
    `### Auto queue run`,
    ``,
    note ? `${note}` : `Run: ${RUN_URL}`,
    ``,
    `| Spec | Outcome | Details |`,
    `|---|---|---|`,
    ...(rows.length ? rows : [`| — | — | queue empty |`]),
    ``,
  ];
  return lines.join("\n");
}

async function api(path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${ENV.GITHUB_REPOSITORY}${path}`, {
    method: opts.method || "GET",
    headers: {
      Authorization: `Bearer ${ENV.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "lean-spec-auto-queue",
      ...(opts.headers || {}),
    },
    body: opts.body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`GitHub API ${opts.method || "GET"} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

async function ensurePr(outcomes) {
  if (!ENV.GITHUB_TOKEN || !ENV.GITHUB_REPOSITORY) return null;
  const owner = ENV.GITHUB_REPOSITORY.split("/")[0];
  const body = `${summaryMarkdown(outcomes, `Run: ${RUN_URL}`)}\n\nMerging this pull request is a human decision: review the verified specs and fold-back changes, and resolve any blocked entries recorded in the specs' \`Runs\` sections.`;
  const existing = await api(`/pulls?head=${encodeURIComponent(`${owner}:${ctx.train}`)}&state=open`);
  if (existing.length) {
    await api(`/pulls/${existing[0].number}`, { method: "PATCH", body: JSON.stringify({ body }) });
    return existing[0].html_url;
  }
  const ahead = git(["rev-list", "--count", `origin/main..${ctx.train}`]).out;
  if (!ahead || ahead === "0") return null;
  const created = await api("/pulls", {
    method: "POST",
    body: JSON.stringify({
      title: `Auto queue — ${romeDate()}`,
      head: ctx.train,
      base: "main",
      body,
    }),
  });
  return created.html_url;
}

// --- Entry point -------------------------------------------------------------

async function main() {
  if (!existsSync(join(REPO, "specs", "README.md"))) {
    throw new Error(`${REPO} has no specs/README.md`);
  }
  const readme = readFileSync(join(REPO, "specs", "README.md"), "utf8");
  if (!/^##\s+Auto queue\s*$/im.test(readme)) {
    throw new Error("specs/README.md has no `## Auto queue` section: this repo has not opted in to Auto queue");
  }

  if (DRY) {
    const states = collectSpecStates();
    const queue = buildQueue(states, new Map());
    console.log(`[auto-queue] dry run — repo ${REPO}`);
    console.log(`[auto-queue] agent specs approved and eligible: ${queue.length}`);
    for (const item of queue) {
      console.log(`  - ${item.file} (${item.meta.kind}, verification blocks: ${item.meta.verification.length})`);
    }
    return;
  }

  if (!MODEL) throw new Error("AUTO_MODEL is required");
  if (!ENV.OPENCODE_API_KEY) throw new Error("OPENCODE_API_KEY is required in the orchestrator environment");
  if (!ENV.GITHUB_TOKEN || !ENV.GITHUB_REPOSITORY) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
  if (process.getuid?.() !== 0) throw new Error("real Auto queue runs must be executed as root (it drops to AUTO_AGENT_USER)");
  if (!existsSync(PROMPT_FILE_ABS())) throw new Error(`missing prompt template ${PROMPT_FILE}`);
  if (!globalConfigReady()) throw new Error(`missing root-owned OpenCode config under ${CONFIG_HOME}/opencode/`);
  if (git(["status", "--porcelain", "--untracked-files=no"]).out) throw new Error("working tree has tracked changes; refusing to run");

  ctx.agent = resolveAgent(AGENT_USER);
  installAskpass();
  ctx.deadlineMs = Date.now() + BUDGET_MIN * 60 * 1000;

  gitNet(["fetch", "origin", "--prune", "--no-tags"]);

  const trainName = chooseTrain();
  ctx.train = trainName;
  const trainExisted = git(["rev-parse", "--verify", `origin/${trainName}`], { allowFail: true }).code === 0;
  if (trainExisted) checkout(trainName, `origin/${trainName}`);
  else checkout(trainName, "origin/main");
  const initialTrain = headSha();

  const wip = listAgentWipBranches();
  let states = collectSpecStates();
  const queue = buildQueue(states, wip);

  if (!queue.length) {
    const md = summaryMarkdown([], "Queue empty — no approved `Executor: agent` specs.");
    if (ENV.GITHUB_STEP_SUMMARY) writeFileSync(ENV.GITHUB_STEP_SUMMARY, md, { flag: "a" });
    log("queue empty");
    rmSync(ctx.askpass, { force: true });
    return;
  }

  for (const item of queue) {
    if (remainingSec() - RESERVE_MIN * 60 < MIN_ATTEMPT_SEC) {
      log(`budget nearly spent; stopping before ${item.file}`);
      break;
    }
    // The spec might have been changed by an earlier outcome in this same run.
    states = collectSpecStates();
    const fresh = states.get(item.file);
    if (item.mode === "new" && fresh && fresh.status !== "approved") continue;
    const outcome = await processSpec(item);
    if (!outcome) {
      log(`no room to start ${item.file}`);
      break;
    }
    if (outcome.outcome === "partial") {
      log("partial run: stopping the loop for this run");
      break;
    }
  }

  let prUrl = null;
  if (ctx.outcomes.some((o) => ["done", "blocked"].includes(o.outcome))) {
    prUrl = await ensurePr(ctx.outcomes);
  }
  const md = summaryMarkdown(ctx.outcomes, prUrl ? `Run: ${RUN_URL} · PR: ${prUrl}` : `Run: ${RUN_URL}`);
  if (ENV.GITHUB_STEP_SUMMARY) writeFileSync(ENV.GITHUB_STEP_SUMMARY, md, { flag: "a" });
  console.log(md);
  rmSync(ctx.askpass, { force: true });
}

function PROMPT_FILE_ABS() {
  return join(REPO, PROMPT_FILE);
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[auto-queue] fatal: ${error.stack || error.message}`);
    if (ctx.askpass) rmSync(ctx.askpass, { force: true });
    process.exit(1);
  });
}