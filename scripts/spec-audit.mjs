#!/usr/bin/env node
// Lean Spec Kit audit: mechanical checks for the docs/specs workflow.
// Zero dependencies, Node 18+. Usage:
//   node scripts/spec-audit.mjs [repo-root] [--strict]
// Exits 1 on errors; --strict also fails on warnings.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: node scripts/spec-audit.mjs [repo-root] [--strict]\n\nChecks the Lean Spec Kit docs/specs workflow: index vs files, one active spec,\npending rows, Covers and coverage map, frozen verified/dropped specs (git),\nReading the docs table and local Markdown links. --strict fails on warnings too.");
  process.exit(0);
}
const strict = args.includes("--strict");
const rootArg = args.find((arg) => !arg.startsWith("-"));
const root = resolve(rootArg || ".");
const errors = [];
const warnings = [];

const fail = (file, message) => errors.push({ file, message });
// Status may carry a trailing parenthetical annotation in older specs ("verified (notes)").
const normalizeStatus = (value) => String(value || "").toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim();
// Spec ids in a coverage-map Covered by cell: ignore years in dates and pixel/unit numbers.
const specIdsIn = (text) => {
  const ids = [];
  for (const m of String(text).matchAll(/(?<![\d-])\b(\d{4})\b(?![\d-]|\s?(?:px|ms|fps|kb|mb|gb|s|%)\b)/gi)) ids.push(m[1]);
  return ids;
};
const warn = (file, message) => warnings.push({ file, message });
const rel = (abs) => relative(root, abs).split(sep).join("/");
const read = (abs) => readFileSync(abs, "utf8");
const relPath = (file) => rel(join(root, file));

if (!existsSync(join(root, "PRODUCT.md")) && !existsSync(join(root, "docs"))) {
  console.error(`error: ${root} does not look like a Lean Spec Kit repo (no PRODUCT.md or docs/ at the root)`);
  process.exit(2);
}

// --- Markdown helpers -------------------------------------------------------

function parseTables(content) {
  const lines = content.split(/\r?\n/);
  const tables = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) continue;
    const next = lines[i + 1] || "";
    if (!/^\s*\|?\s*:?-{2,}/.test(next) || !next.includes("|")) continue;
    const headers = splitRow(lines[i]);
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && lines[j].trim().startsWith("|"); j++) {
      rows.push(splitRow(lines[j]));
    }
    tables.push({ headers, rows });
    i = j - 1;
  }
  return tables;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}

function stripFences(content) {
  let fenced = false;
  return content
    .split(/\r?\n/)
    .filter((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return false;
      }
      return !fenced;
    })
    .join("\n");
}

function existsRef(token, baseDir = root) {
  const clean = token.replace(/^\.\//, "").replace(/\/$/, "");
  const candidates = [
    join(root, clean),
    join(root, "docs", clean),
    join(root, "specs", clean),
    join(baseDir, clean),
  ];
  return candidates.some((candidate) => existsSync(candidate));
}

function backtickedTokens(text) {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
}

function stripParentheticals(text) {
  return text.replace(/\([^()]*\)/g, " ");
}

function docRefs(text) {
  return backtickedTokens(stripParentheticals(text)).filter((token) =>
    /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\/?$/.test(token) &&
    (token.endsWith(".md") || token.endsWith("/"))
  );
}

// --- Specs index and coverage map ------------------------------------------

const specsDir = join(root, "specs");
const specsReadme = join(specsDir, "README.md");
if (!existsSync(specsReadme)) {
  fail("specs/README.md", "missing specs/README.md");
}
// Auto queue is opt-in per repository: only repos whose specs/README.md
// declares a "## Auto queue" section get the extra rules and the blocked status.
const autoQueue = existsSync(specsReadme) && /^##\s+Auto queue\s*$/im.test(read(specsReadme));
const parseRunLine = (line) => {
  const m = line.match(/^- (\d{4}-\d{2}-\d{2}) · (agent|human) · (done|partial|blocked|failed)(?: · (.+))?$/);
  return m ? { date: m[1], by: m[2], outcome: m[3], details: m[4] || "" } : null;
};
const parseOpenQuestions = (content) => {
  const m = content.match(/^##\s+Open questions\s*$/im);
  if (!m) return { found: false, items: [] };
  const rest = content.slice(m.index + m[0].length);
  const end = rest.search(/^##\s+/m);
  const body = end === -1 ? rest : rest.slice(0, end);
  const items = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith("- ")) continue;
    const tagged = line.match(/^- \[(blocking|non-blocking)\]\s+\S/);
    items.push({ raw: line, tag: tagged ? tagged[1] : null });
  }
  return { found: true, items };
};
const hasFencedCommands = (content) => {
  const m = content.match(/^##\s+Verification\s*$/im);
  if (!m) return false;
  const rest = content.slice(m.index + m[0].length);
  const end = rest.search(/^##\s+/m);
  const body = end === -1 ? rest : rest.slice(0, end);
  return /\`\`\`[ \t]*(bash|sh|shell|zsh)[ \t]*\r?\n[\s\S]*?\S[\s\S]*?\`\`\`/i.test(body);
};

const indexRows = new Map();
const pendingNames = new Set();
const coveredIds = new Set();
let coverageTableFound = false;

if (existsSync(specsReadme)) {
  const content = read(specsReadme);
  const tables = parseTables(content);

  const indexTable = tables.find((t) => {
    const lower = t.headers.map((h) => h.toLowerCase());
    return lower.includes("spec") && lower.includes("status");
  });
  if (!indexTable) {
    fail("specs/README.md", "missing index table (Spec | Status | Milestone | Covers)");
  } else {
    const col = (name) =>
      indexTable.headers.findIndex((h) => h.toLowerCase().includes(name));
    const specCol = col("spec");
    const statusCol = col("status");
    indexTable.rows.forEach((row, idx) => {
      const cell = row[specCol] || "";
      const id = (cell.match(/\b(\d{4})\b/) || [])[1];
      const status = (row[statusCol] || "").trim().toLowerCase();
      const link = cell.match(/\[[^\]]*\]\(([^)]+)\)/);
      const valid = ["pending", "draft", "approved", "doing", "verified", "dropped", ...(autoQueue ? ["blocked"] : [])];
      if (!id) {
        if (status === "pending" && !link) {
          const name = cell.replace(/^`|`$/g, "").trim();
          if (name) pendingNames.add(name);
          return;
        }
        warn("specs/README.md", `index row ${idx + 1} has no 4-digit spec id: "${cell}"`);
        return;
      }
      if (indexRows.has(id)) {
        fail("specs/README.md", `duplicate spec id ${id} in the index`);
        return;
      }
      if (!valid.includes(status)) {
        fail("specs/README.md", `spec ${id} has invalid status "${status}" in the index`);
      }
      indexRows.set(id, {
        id,
        status,
        file: link ? link[1].trim() : null,
        name: cell.replace(/\[([^\]]*)\]\([^)]+\)/, "$1").trim(),
      });
    });
  }

  const coverageTables = tables.filter((t) => {
    const lower = t.headers.map((h) => h.toLowerCase());
    return lower.some((h) => h.includes("truth")) && lower.some((h) => h.includes("covered"));
  });
  if (!coverageTables.length) {
    warn("specs/README.md", "missing coverage map table (Truth | Covered by)");
  } else {
    coverageTableFound = true;
    for (const coverageTable of coverageTables) {
      const truthCol = coverageTable.headers.findIndex((h) =>
        h.toLowerCase().includes("truth")
      );
      const coveredCol = coverageTable.headers.findIndex((h) =>
        h.toLowerCase().includes("covered")
      );
      coverageTable.rows.forEach((row) => {
        const truth = row[truthCol] || "";
        const covered = row[coveredCol] || "";
        for (const token of docRefs(truth)) {
          if (!existsRef(token)) {
            fail("specs/README.md", `coverage map references missing doc "${token}"`);
          }
        }
        const ids = specIdsIn(covered);
        const named = [...pendingNames].some((name) =>
          new RegExp(`(^|[^A-Za-z0-9_-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9_-]|$)`).test(covered)
        );
        const intentionalPending = /\b(?:pending|no spec yet|not yet planned)\b/i.test(covered);
        if (!ids.length && !named && !intentionalPending) {
          warn("specs/README.md", `coverage row "${truth.slice(0, 60)}" has no spec reference`);
        }
        for (const id of ids) coveredIds.add(id);
      });
    }
  }

  for (const id of coveredIds) {
    if (!indexRows.has(id) && !existsSync(join(specsDir, id))) {
      fail("specs/README.md", `coverage map references spec ${id} that is not in the index`);
    }
  }
}

// --- Spec files -------------------------------------------------------------

const specFiles = existsSync(specsDir)
  ? readdirSync(specsDir).filter(
      (name) =>
        name.endsWith(".md") &&
        !/^(README|TEMPLATE)\.md$/i.test(name) &&
        statSync(join(specsDir, name)).isFile()
    )
  : [];
const specById = new Map();
const activeSpecs = [];
const doingSpecs = [];
const approvedSpecs = [];

for (const name of specFiles) {
  const abs = join(specsDir, name);
  const content = read(abs);
  const label = rel(abs);
  const id = (name.match(/^(\d{4})/) || [])[1];
  if (!id) {
    warn(label, "spec filename does not start with a 4-digit number (NNNN-slug.md)");
    continue;
  }
  if (!/^\d{4}-[a-z0-9]+(?:[.-][a-z0-9]+)*\.md$/.test(name)) {
    warn(label, "spec filename should be kebab-case NNNN-slug.md");
  }
  const head = content.split(/\r?\n/).slice(0, 45).join("\n");
  // Metadata is accepted either as bare `Status: ...` lines or as
  // `- **Status:** ...` bullets (the style used by newer specs in some repos).
  const field = (name) => {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const bare = head.match(new RegExp(`^${esc}:\\s*(.+)$`, "im"));
    if (bare) return bare[1].trim();
    const bullet = head.match(new RegExp(`^-\\s+\\*\\*${esc}:\\*\\*\\s*(.+)$`, "im"));
    return bullet ? bullet[1].trim() : "";
  };
  const rawStatus = field("Status");
  const status = normalizeStatus(rawStatus);
  const covers = field("Covers");
  const nextStep = field("Next step");
  const frozenSpec = status === "verified" || status === "dropped";
  const validStatuses = ["draft", "approved", "doing", "verified", "dropped", ...(autoQueue ? ["blocked"] : [])];
  if (!status) {
    fail(label, "missing Status header");
  } else if (!validStatuses.includes(status)) {
    fail(label, `invalid Status "${rawStatus}"`);
  }
  const executor = (field("Executor") || "human").toLowerCase();
  const kind = field("Kind").toLowerCase();
  if (autoQueue && !["human", "agent", "mixed"].includes(executor)) {
    fail(label, `invalid Executor "${executor}" (human|agent|mixed)`);
  }
  // Verified/dropped specs are frozen history: never require them to match the
  // current template or to keep linking files that were removed later.
  if (!frozenSpec) {
    if (!covers) {
      fail(label, "missing Covers header");
    } else if (!/^none\b/i.test(covers.trim())) {
      const refs = docRefs(covers);
      if (!refs.length) {
        fail(label, "Covers must cite at least one doc (in backticks) or say None");
      }
      for (const token of refs) {
        if (!existsRef(token)) {
          fail(label, `Covers references missing doc "${token}"`);
        }
      }
    }
    if (!nextStep) {
      if (status === "approved" || status === "doing") {
        fail(label, "active spec is missing Next step");
      } else {
        warn(label, "missing Next step header");
      }
    }
    for (const section of [
      "Goal",
      "Scope",
      "Out of scope",
      "Contract delta",
      "Approach",
      "Tasks",
      "Verification",
      "Findings",
    ]) {
      if (!new RegExp(`^##\\s+${section}\\s*$`, "im").test(content)) {
        warn(label, `missing section "## ${section}"`);
      }
    }
  }
  if (status === "approved" || status === "doing") activeSpecs.push(label);
  if (autoQueue) {
    if (status === "approved") approvedSpecs.push({ label, executor });
    if (status === "doing") doingSpecs.push({ label, executor });

    const openQuestions = parseOpenQuestions(content);
    if (openQuestions.found) {
      for (const item of openQuestions.items) {
        if (!item.tag) warn(label, `open question is not tagged [blocking] or [non-blocking]: "${item.raw.slice(2, 60)}"`);
      }
    }
    if (executor === "agent") {
      if (!["feature", "fix"].includes(kind)) {
        fail(label, 'Executor: agent requires "Kind: feature | fix"');
      }
      const runs = [];
      const runsHeading = content.match(/^##\s+Runs\s*$/im);
      if (runsHeading) {
        const rest = content.slice(runsHeading.index + runsHeading[0].length);
        const end = rest.search(/^##\s+/m);
        const body = end === -1 ? rest : rest.slice(0, end);
        for (const raw of body.split(/\r?\n/)) {
          const line = raw.trim();
          if (!line || line.startsWith("<!--")) continue;
          if (!line.startsWith("- ")) continue;
          const run = parseRunLine(line);
          if (!run) fail(label, `malformed Runs line: "${line.slice(0, 80)}"`);
          else runs.push(run);
        }
      }
      if (["doing", "blocked", "verified"].includes(status) && !runs.length) {
        fail(label, `Executor: agent with Status ${status} needs at least one Runs entry`);
      }
      if (status === "verified" && runs.length && runs[runs.length - 1].outcome !== "done") {
        fail(label, "agent-verified spec must end with a done Runs entry");
      }
      if (status === "blocked" && runs.length && runs[runs.length - 1].outcome !== "blocked") {
        fail(label, "blocked agent spec must end with a blocked Runs entry");
      }
      if (status === "approved") {
        const blocking = openQuestions.items.filter((item) => item.tag === "blocking");
        if (blocking.length) {
          fail(label, "approved agent spec still has an open [blocking] question");
        }
        if (!hasFencedCommands(content)) {
          fail(label, "approved agent spec needs a fenced bash/sh block under Verification");
        }
      }
    }
  }

  specById.set(id, { id, name, abs, label, status, content });

  const row = indexRows.get(id);
  if (!row) {
    fail(label, "spec file is not listed in specs/README.md index");
  } else {
    if (row.status === "pending") {
      fail(label, "spec file exists but the index row is still pending");
    } else if (row.status !== status) {
      fail(
        "specs/README.md",
        `index status "${row.status}" for ${id} does not match spec Status "${status}"`
      );
    }
    if (row.file && row.file !== name) {
      fail("specs/README.md", `index link for ${id} points to "${row.file}" but the file is "${name}"`);
    }
  }
}

if (autoQueue) {
  if (doingSpecs.length > 1) {
    fail("specs/README.md", `more than one doing spec: ${doingSpecs.map((s) => s.label).join(", ")}`);
  }
  const humanApproved = approvedSpecs.filter((s) => s.executor !== "agent");
  if (humanApproved.length > 1) {
    fail("specs/README.md", `more than one approved spec without Executor: agent: ${humanApproved.map((s) => s.label).join(", ")}`);
  }
  if (humanApproved.length && (approvedSpecs.length > 1 || doingSpecs.length)) {
    fail("specs/README.md", `non-agent approved spec cannot coexist with other active specs: ${humanApproved.map((s) => s.label).join(", ")}`);
  }
} else if (activeSpecs.length > 1) {
  fail("specs/README.md", `more than one active spec (approved/doing): ${activeSpecs.join(", ")}`);
}

for (const row of indexRows.values()) {
  if (row.status === "pending") {
    if (specById.has(row.id)) {
      fail("specs/README.md", `pending row ${row.id} already has a spec file`);
    }
    continue;
  }
  if (!specById.has(row.id)) {
    if (row.status === "dropped") {
      // A dropped row that never opened a spec file is complete as a row.
      continue;
    }
    fail("specs/README.md", `row ${row.id} (${row.status}) has no spec file`);
  }
  if (coverageTableFound && !coveredIds.has(row.id)) {
    warn("specs/README.md", `spec ${row.id} (${row.status}) is not referenced in the coverage map`);
  }
}

// --- Frozen verified/dropped specs (git) -----------------------------------

// Optional, explicit legacy acknowledgement: specs/audit-exceptions.json
//   { "frozenEdits": [ { "spec": "0018-foo.md", "commit": "15e2970", "reason": "..." } ] }
// Only listed spec+commit pairs are accepted; malformed or unused entries fail or warn.
const exceptionsPath = join(specsDir, "audit-exceptions.json");
const frozenEditExceptions = [];
if (existsSync(exceptionsPath)) {
  try {
    const data = JSON.parse(read(exceptionsPath));
    if (!Array.isArray(data.frozenEdits)) {
      fail("specs/audit-exceptions.json", 'expected { "frozenEdits": [ ... ] }');
    } else {
      data.frozenEdits.forEach((entry, idx) => {
        const okEntry =
          entry &&
          typeof entry.spec === "string" &&
          /^\d{4}-[a-z0-9][a-z0-9-]*\.md$/.test(entry.spec) &&
          typeof entry.commit === "string" &&
          /^[0-9a-f]{7,40}$/i.test(entry.commit) &&
          typeof entry.reason === "string" &&
          entry.reason.trim().length > 0;
        if (!okEntry) {
          fail("specs/audit-exceptions.json", `frozenEdits[${idx}] needs spec (NNNN-slug.md), commit (7-40 hex) and reason`);
          return;
        }
        frozenEditExceptions.push({
          spec: entry.spec.toLowerCase(),
          commit: entry.commit.toLowerCase(),
          reason: entry.reason.trim(),
          used: false,
        });
      });
    }
  } catch (error) {
    fail("specs/audit-exceptions.json", `invalid JSON: ${error.message}`);
  }
}

function git(argsList, cwd) {
  return execFileSync("git", argsList, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

let gitRoot = null;
try {
  gitRoot = git(["rev-parse", "--show-toplevel"], root).trim();
} catch {
  warn(".", "not a git repository: skipping the frozen-spec history check");
}

if (gitRoot) {
  const frozen = ["verified", "dropped"];
  for (const spec of specById.values()) {
    if (!frozen.includes(spec.status)) continue;
    const gitRel = relative(gitRoot, spec.abs).split(sep).join("/");
    try {
      const dirty = git(["status", "--porcelain", "--", gitRel], gitRoot).trim();
      if (dirty) {
        fail(spec.label, "verified/dropped spec has uncommitted edits (frozen history)");
      }
    } catch {
      // ignore status errors
    }
    let commits = [];
    try {
      commits = git(["log", "--format=%H", "--", gitRel], gitRoot).split("\n").filter(Boolean);
    } catch {
      continue;
    }
    if (commits.length < 2) continue;
    const statusAt = (hash) => {
      try {
        const blob = git(["show", `${hash}:${gitRel}`], gitRoot);
        const match = blob.match(/^(?:-\s+\*\*)?Status(?::\*\*|:)\s*(.+)$/im);
        return match ? normalizeStatus(match[1]) : "";
      } catch {
        return "";
      }
    };
    let firstNonFrozen = -1;
    for (let i = 0; i < commits.length; i++) {
      if (!frozen.includes(statusAt(commits[i]))) {
        firstNonFrozen = i;
        break;
      }
    }
    const transitionIndex = firstNonFrozen === -1 ? commits.length - 1 : firstNonFrozen - 1;
    for (let i = 0; i < transitionIndex; i++) {
      const commit = commits[i];
      const exception = frozenEditExceptions.find(
        (entry) => entry.spec === spec.name.toLowerCase() && commit.toLowerCase().startsWith(entry.commit)
      );
      if (exception) {
        exception.used = true;
        continue;
      }
      fail(
        spec.label,
        `verified/dropped spec was edited after freezing in commit ${commit.slice(0, 7)}`
      );
    }
  }
  for (const exception of frozenEditExceptions) {
    if (!exception.used) {
      warn(
        "specs/audit-exceptions.json",
        `unused frozenEdits exception for ${exception.spec} ${exception.commit}`
      );
    }
  }
}

// --- Reading the docs table ------------------------------------------------

let readingTableFound = false;
for (const agentName of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
  const agentPath = join(root, agentName);
  if (!existsSync(agentPath)) continue;
  const tables = parseTables(read(agentPath));
  for (const table of tables) {
    const lower = table.headers.map((h) => h.toLowerCase());
    const fileCol = lower.findIndex((h) => h === "file" || h === "files");
    const topicCol = lower.findIndex((h) => h === "topic");
    if (fileCol === -1 || topicCol === -1) continue;
    readingTableFound = true;
    for (const row of table.rows) {
      const cell = row[fileCol] || "";
      const tokens = [
        ...backtickedTokens(cell),
        ...cell
          .split(/[\s,;()]+/)
          .filter((t) => /^(?:docs|specs)\/[A-Za-z0-9_./-]+$/.test(t) || /^(PRODUCT|README|AGENTS|CLAUDE|GEMINI)\.md$/.test(t)),
      ];
      for (const token of tokens) {
        const clean = token.replace(/[.,;:]+$/, "");
        if (!clean.endsWith(".md") && !clean.endsWith("/")) continue;
        if (!existsRef(clean)) {
          fail(agentName, `Reading the docs table references missing file "${clean}"`);
        }
      }
    }
  }
}
if (!readingTableFound) {
  warn(".", "no 'Reading the docs' table (Topic | File) found in AGENTS.md, CLAUDE.md or GEMINI.md");
}

// --- Local markdown links ---------------------------------------------------

function markdownFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(abs));
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(abs);
  }
  return out;
}

const linkTargets = [
  ...(existsSync(join(root, "PRODUCT.md")) ? [join(root, "PRODUCT.md")] : []),
  ...markdownFiles(join(root, "docs")),
  ...(existsSync(specsReadme) ? [specsReadme] : []),
  ...specFiles.map((name) => join(specsDir, name)),
];

for (const abs of linkTargets) {
  const content = stripFences(read(abs));
  const label = rel(abs);
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
    let target = match[1].trim();
    if (/^(https?:|mailto:|tel:|#)/.test(target)) continue;
    if (target.startsWith("<") || target.includes("<")) continue;
    target = target.split("#")[0];
    if (!target) continue;
    try {
      target = decodeURIComponent(target);
    } catch {
      // keep raw target
    }
    const resolved = target.startsWith("/")
      ? join(root, target.slice(1))
      : resolve(dirname(abs), target);
    if (!existsSync(resolved)) {
      fail(label, `broken local link: ${match[1]}`);
    }
  }
}

// --- Report -----------------------------------------------------------------

const printGroup = (title, items) => {
  if (!items.length) return;
  console.log(`\n${title} (${items.length})`);
  for (const item of items) {
    console.log(`  ${item.file}: ${item.message}`);
  }
};

console.log(`spec-audit: ${relPath("specs/README.md") || "specs/README.md"} — ${specFiles.length} spec file(s), ${indexRows.size} index row(s)`);
printGroup("Errors", errors);
printGroup("Warnings", warnings);
if (!errors.length && !warnings.length) {
  console.log("\nNo issues found.");
} else {
  console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
}
if (errors.length || (strict && warnings.length)) process.exit(1);
