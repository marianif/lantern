use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

const MAX_DIGEST_CHARS: usize = 28_000;
const MAX_CACHE_FILES: usize = 24;
const MAX_PART_FILES: usize = 5;
const MAX_PART_SYMBOLS: usize = 5;
const MAX_CACHE_EXCERPT_LINES: usize = 14;
const MAX_SUMMARY_CHARS: usize = 900;
const MAX_DOCS: usize = 4;
const MAX_DOC_CHARS: usize = 700;
const MAX_LEARNINGS: usize = 6;
const MAX_LEARNING_CHARS: usize = 220;
const MAX_HOTSPOTS: usize = 12;
const MAX_ENTRY_POINTS: usize = 12;
const MAX_FILE_INDEX: usize = 300;
const MAX_READING_BYTES: usize = 512 * 1024;
const MAX_MAP_DIRS: usize = 24;
const MAX_DIGEST_CACHE: usize = 8;
const MAX_NARRATIONS: usize = 12;
const MAX_NARRATION_BYTES: usize = 512 * 1024;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DigestLimits {
    max_chars: usize,
    max_cache_files: usize,
    max_cache_excerpt_lines: usize,
    max_docs: usize,
    max_learnings: usize,
    max_file_index: usize,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DigestManifest {
    files: usize,
    parts: usize,
    dirs: usize,
    summaries: usize,
    docs: usize,
    learnings: usize,
    hotspots: usize,
    chars: usize,
    truncated: bool,
    limits: DigestLimits,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReadingDigest {
    repo_path: String,
    repo_name: String,
    graph_stamp: String,
    generated_at: u64,
    engine: String,
    totals: Value,
    parts: Value,
    scopes: Value,
    map_dirs: usize,
    map_dropped: usize,
    summaries: Value,
    docs: Value,
    learnings: Value,
    hotspots: Value,
    entry_points: Value,
    files: Value,
    manifest: DigestManifest,
    text: String,
}

fn truncate_chars(input: &str, max: usize) -> String {
    if input.chars().count() <= max {
        return input.to_string();
    }
    let mut out: String = input.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn clip_chars(input: &str, max: usize) -> String {
    if input.chars().count() <= max {
        return input.to_string();
    }
    input.chars().take(max).collect()
}

fn is_support_path(file_path: &str) -> bool {
    let clean = file_path.trim_start_matches("./");
    if clean.starts_with("tests/") || clean.starts_with("test/") || clean.starts_with("scripts/") {
        return true;
    }
    let name = clean.rsplit('/').next().unwrap_or(clean);
    if (name.starts_with("test_") && name.ends_with(".py")) || name.ends_with("_test.py") {
        return true;
    }
    if name.contains(".test.") || name.contains(".spec.") {
        return [".ts", ".tsx", ".js", ".jsx"].iter().any(|ext| name.ends_with(ext));
    }
    false
}

fn part_id_for_path(file_path: &str) -> String {
    let segments: Vec<&str> = file_path
        .trim_start_matches("./")
        .split('/')
        .filter(|segment| !segment.is_empty())
        .collect();
    if segments.is_empty() {
        return "(root)".into();
    }
    let first = segments[0];
    if (first == "apps" || first == "packages") && segments.len() > 1 {
        let second = segments[1];
        if !second.contains('.') && !is_support_path(&format!("{first}/{second}/x")) {
            return format!("{first}/{second}");
        }
        return first.into();
    }
    if segments.len() == 1 {
        return "(root)".into();
    }
    first.into()
}

fn part_kind(part_id: &str) -> &'static str {
    if part_id == "tests" || part_id == "scripts" || part_id == "test" {
        return "support";
    }
    if part_id.starts_with("apps/") {
        return "app";
    }
    if part_id.starts_with("packages/") || part_id == "apps" || part_id == "packages" {
        return "package";
    }
    "other"
}

fn part_layer_order(kind: &str) -> u8 {
    match kind {
        "app" => 0,
        "package" => 1,
        "other" => 2,
        "support" => 3,
        _ => 4,
    }
}

fn language_for_path(path: &str) -> String {
    let lower = path.to_lowercase();
    let name = lower.rsplit('/').next().unwrap_or(&lower);
    let ext = lower.rsplit_once('.').map(|(_, ext)| ext).unwrap_or("");
    let language = match ext {
        "py" | "pyi" => "python",
        "ts" | "tsx" | "mts" | "cts" => "typescript",
        "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "json" | "jsonl" => "json",
        "md" | "mdx" => "markdown",
        "css" | "scss" => "css",
        "html" | "htm" | "xml" | "svg" => "html",
        "yml" | "yaml" => "yaml",
        "toml" => "toml",
        "sql" => "sql",
        "sh" | "bash" | "zsh" => "shell",
        "rs" => "rust",
        "go" => "go",
        "txt" => "plaintext",
        _ if name == "dockerfile" || name == "makefile" => "plaintext",
        _ => return "plaintext".into(),
    };
    language.into()
}

fn entry_reason(path: &str) -> Option<(&'static str, u8)> {
    let name = path.rsplit('/').next().unwrap_or(path);
    match name {
        "main.py" => Some(("Python entry module", 1)),
        "main.tsx" | "main.ts" => Some(("UI bootstrap module", 2)),
        "App.tsx" => Some(("UI root component", 3)),
        "routes.py" => Some(("HTTP route module", 4)),
        "__main__.py" => Some(("CLI entry module", 5)),
        _ => None,
    }
}

fn collect_cache_markdown(root: &Path) -> HashMap<String, PathBuf> {
    let cache_root = root.join(".trail").join("cache");
    let mut out = HashMap::new();
    fn visit(dir: &Path, rel: &str, out: &mut HashMap<String, PathBuf>) {
        let Ok(entries) = fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name == ".graph" || name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            let rel_next = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if path.is_dir() {
                visit(&path, &rel_next, out);
            } else if name.ends_with(".md") && name != "INDEX.md" {
                // Cache cards mirror source paths with the extension replaced by .md:
                // `apps/api/x/routes.py` -> `apps/api/x/routes.md`.
                if let Some(stem) = rel_next.strip_suffix(".md") {
                    out.insert(stem.to_string(), path);
                }
            }
        }
    }
    visit(&cache_root, "", &mut out);
    out
}

fn cache_card_for<'a>(file_path: &str, cards: &'a HashMap<String, PathBuf>) -> Option<&'a PathBuf> {
    let stem = file_path.rsplit_once('.').map(|(head, _)| head).unwrap_or(file_path);
    cards.get(stem)
}

fn excerpt_cache_card(path: &Path) -> (String, bool) {
    let Ok(raw) = fs::read_to_string(path) else {
        return (String::new(), false);
    };
    let mut heading = String::new();
    let mut symbol_lines: Vec<String> = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if heading.is_empty() && trimmed.starts_with("# ") {
            heading = trimmed.to_string();
            continue;
        }
        if trimmed.starts_with("- ") {
            symbol_lines.push(clip_chars(trimmed, 150));
        }
    }
    let truncated = symbol_lines.len() > MAX_CACHE_EXCERPT_LINES;
    let mut text = String::new();
    if !heading.is_empty() {
        text.push_str(&heading);
        text.push('\n');
    }
    for line in symbol_lines.iter().take(MAX_CACHE_EXCERPT_LINES) {
        text.push_str(line);
        text.push('\n');
    }
    let text = truncate_chars(text.trim_end(), MAX_SUMMARY_CHARS);
    (text, truncated)
}

fn excerpt_doc(path: &Path, max_chars: usize) -> (String, bool) {
    let Ok(raw) = fs::read_to_string(path) else {
        return (String::new(), false);
    };
    let mut lines: Vec<&str> = Vec::new();
    let mut total = 0usize;
    let mut truncated = false;
    for line in raw.lines() {
        let trimmed = line.trim_end();
        if trimmed.trim().is_empty() {
            continue;
        }
        total += trimmed.chars().count() + 1;
        if total > max_chars || lines.len() >= 16 {
            truncated = true;
            break;
        }
        lines.push(trimmed);
    }
    let joined = lines.join("\n");
    let clipped = truncate_chars(&joined, max_chars);
    let was_clipped = clipped.chars().count() < joined.chars().count();
    (clipped, truncated || was_clipped)
}

fn excerpt_learning(path: &Path, max_chars: usize) -> (String, String) {
    let Ok(raw) = fs::read_to_string(path) else {
        return (String::new(), String::new());
    };
    let mut title = String::new();
    let mut excerpt = String::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if title.is_empty() && trimmed.starts_with('#') {
            title = trimmed.trim_start_matches('#').trim().to_string();
            continue;
        }
        if excerpt.is_empty() {
            excerpt = truncate_chars(trimmed, max_chars);
            break;
        }
    }
    (title, excerpt)
}

fn trail_map_json(root: &Path) -> Option<Value> {
    let trail = crate::resolve_trail()?;
    let output = Command::new(&trail)
        .args(["map", "--json", "--no-refresh", "--max-dirs", &MAX_MAP_DIRS.to_string()])
        .current_dir(root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", crate::env_with_trail_path(&trail))
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    serde_json::from_slice::<Value>(&output.stdout).ok()
}

#[derive(Default)]
struct PartAccumulator {
    files: Vec<(String, usize, usize)>,
    symbols: Vec<(String, String, String, String, usize)>,
    languages: BTreeSet<String>,
    symbol_count: usize,
    node_count: usize,
}

fn digest_cache() -> &'static Mutex<HashMap<String, (String, ReadingDigest)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (String, ReadingDigest)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

#[tauri::command]
pub(crate) async fn reading_digest(repo_path: String) -> Result<ReadingDigest, String> {
    tauri::async_runtime::spawn_blocking(move || reading_digest_blocking(repo_path))
        .await
        .map_err(|error| format!("reading_digest failed: {error}"))?
}

pub(crate) fn reading_digest_blocking(repo_path: String) -> Result<ReadingDigest, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    crate::trail::ensure_trail_ready(&root)?;
    let repo_name = root
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "repository".into());
    let wiring_path = root.join(".trail").join("cache").join(".graph").join("wiring.json");
    let raw = fs::read(&wiring_path)
        .map_err(|_| "No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build first.".to_string())?;
    let graph: Value = serde_json::from_slice(&raw)
        .map_err(|_| "The Trail code map could not be parsed.".to_string())?;
    let nodes = graph
        .get("nodes")
        .and_then(Value::as_array)
        .ok_or_else(|| "The Trail code map has no nodes.".to_string())?;
    let edges = graph
        .get("edges")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if nodes.is_empty() {
        return Err("The Trail code map contains no readable nodes. Run trail build first.".into());
    }
    let stamp_hex: String = Sha256::digest(&raw).iter().map(|byte| format!("{byte:02x}")).collect();
    let graph_stamp: String = stamp_hex.chars().take(16).collect();
    let cache_key = root.to_string_lossy().to_string();
    if let Ok(cache) = digest_cache().lock() {
        if let Some((stamp, digest)) = cache.get(&cache_key) {
            if stamp == &graph_stamp {
                return Ok(digest.clone());
            }
        }
    }

    let mut incoming: HashMap<String, usize> = HashMap::new();
    for edge in &edges {
        let relation = edge.get("relation").and_then(Value::as_str).unwrap_or("");
        if matches!(relation, "calls" | "references" | "extends") {
            if let Some(target) = edge.get("target").and_then(Value::as_str) {
                *incoming.entry(target.to_string()).or_insert(0) += 1;
            }
        }
    }

    let mut file_spans: HashMap<String, String> = HashMap::new();
    let mut file_symbols: HashMap<String, usize> = HashMap::new();
    let mut file_nodes: HashMap<String, usize> = HashMap::new();
    let mut parts: BTreeMap<String, PartAccumulator> = BTreeMap::new();
    let mut set_languages: BTreeSet<String> = BTreeSet::new();
    let mut symbol_total = 0usize;

    for node in nodes {
        let kind = node.get("kind").and_then(Value::as_str).unwrap_or("");
        let path = node.get("path").and_then(Value::as_str).unwrap_or("");
        if path.is_empty() {
            continue;
        }
        let part_id = part_id_for_path(path);
        let accumulator = parts.entry(part_id).or_default();
        accumulator.node_count += 1;
        *file_nodes.entry(path.to_string()).or_insert(0) += 1;
        accumulator.languages.insert(language_for_path(path));
        set_languages.insert(language_for_path(path));
        if kind == "file" {
            let span = node.get("span").and_then(Value::as_str).unwrap_or("").to_string();
            file_spans.insert(path.to_string(), span);
        } else {
            symbol_total += 1;
            accumulator.symbol_count += 1;
            *file_symbols.entry(path.to_string()).or_insert(0) += 1;
            let name = node.get("name").and_then(Value::as_str).unwrap_or("").to_string();
            let span = node.get("span").and_then(Value::as_str).unwrap_or("").to_string();
            let id = node.get("id").and_then(Value::as_str).unwrap_or("");
            let degree = incoming.get(id).copied().unwrap_or(0);
            accumulator.symbols.push((name, kind.to_string(), path.to_string(), span, degree));
        }
    }
    for (path, symbols) in &file_symbols {
        let part_id = part_id_for_path(path);
        if let Some(accumulator) = parts.get_mut(&part_id) {
            let nodes_for_file = file_nodes.get(path).copied().unwrap_or(1);
            accumulator.files.push((path.clone(), *symbols, nodes_for_file));
        }
    }
    // Files with zero symbols still belong in their part listing.
    for path in file_spans.keys() {
        if !file_symbols.contains_key(path) {
            let part_id = part_id_for_path(path);
            if let Some(accumulator) = parts.get_mut(&part_id) {
                let nodes_for_file = file_nodes.get(path).copied().unwrap_or(1);
                accumulator.files.push((path.clone(), 0, nodes_for_file));
            }
        }
    }

    let mut part_values: Vec<(u8, String, Value)> = Vec::new();
    for (part_id, mut accumulator) in parts {
        accumulator.files.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        accumulator.symbols.sort_by(|a, b| b.4.cmp(&a.4).then_with(|| a.0.cmp(&b.0)));
        let kind = part_kind(&part_id);
        let top_files: Vec<Value> = accumulator
            .files
            .iter()
            .take(MAX_PART_FILES)
            .map(|(path, symbols, nodes)| json!({ "path": path, "symbolCount": symbols, "nodeCount": nodes }))
            .collect();
        let top_symbols: Vec<Value> = accumulator
            .symbols
            .iter()
            .take(MAX_PART_SYMBOLS)
            .map(|(name, kind, path, span, degree)| {
                json!({ "name": name, "kind": kind, "path": path, "span": span, "incoming": degree })
            })
            .collect();
        part_values.push((
            part_layer_order(kind),
            part_id.clone(),
            json!({
                "id": part_id,
                "kind": kind,
                "fileCount": accumulator.files.len(),
                "symbolCount": accumulator.symbol_count,
                "nodeCount": accumulator.node_count,
                "languages": accumulator.languages.iter().cloned().collect::<Vec<_>>(),
                "topFiles": top_files,
                "topSymbols": top_symbols,
            }),
        ));
    }
    part_values.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let parts_json: Vec<Value> = part_values.into_iter().map(|(_, _, value)| value).collect();

    let mut sorted_files: Vec<(String, usize, usize)> = file_nodes
        .iter()
        .map(|(path, nodes)| {
            let symbols = file_symbols.get(path).copied().unwrap_or(0);
            (path.clone(), symbols, *nodes)
        })
        .collect();
    sorted_files.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

    let cards = collect_cache_markdown(&root);
    let mut summaries: Vec<Value> = Vec::new();
    let mut any_truncated = false;
    for (path, _, _) in sorted_files.iter() {
        if summaries.len() >= MAX_CACHE_FILES {
            break;
        }
        if let Some(card_path) = cache_card_for(path, &cards) {
            let (excerpt, truncated) = excerpt_cache_card(card_path);
            if excerpt.is_empty() {
                continue;
            }
            if truncated {
                any_truncated = true;
            }
            summaries.push(json!({ "path": path, "excerpt": excerpt, "truncated": truncated }));
        }
    }

    // Docs: README, PRODUCT, then docs/*.md (bounded count).
    let mut doc_candidates: Vec<PathBuf> = Vec::new();
    for name in ["README.md", "PRODUCT.md"] {
        let candidate = root.join(name);
        if candidate.is_file() {
            doc_candidates.push(candidate);
        }
    }
    if let Ok(entries) = fs::read_dir(root.join("docs")) {
        let mut doc_files: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.is_file() && path.extension().map(|ext| ext == "md").unwrap_or(false))
            .collect();
        doc_files.sort();
        doc_candidates.extend(doc_files);
    }
    let mut docs: Vec<Value> = Vec::new();
    for candidate in doc_candidates.into_iter().take(MAX_DOCS) {
        let rel = candidate
            .strip_prefix(&root)
            .map(|path| path.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let (excerpt, truncated) = excerpt_doc(&candidate, MAX_DOC_CHARS);
        if excerpt.is_empty() {
            continue;
        }
        if truncated {
            any_truncated = true;
        }
        docs.push(json!({ "path": rel, "excerpt": excerpt, "truncated": truncated }));
    }

    let mut learnings: Vec<Value> = Vec::new();
    if let Ok(entries) = fs::read_dir(root.join(".trail").join("learnings")) {
        let mut files: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.is_file() && path.extension().map(|ext| ext == "md").unwrap_or(false))
            .collect();
        files.sort();
        for path in files.into_iter().take(MAX_LEARNINGS) {
            let name = path.file_name().map(|name| name.to_string_lossy().to_string()).unwrap_or_default();
            let rel = format!(".trail/learnings/{name}");
            let (title, excerpt) = excerpt_learning(&path, MAX_LEARNING_CHARS);
            if title.is_empty() && excerpt.is_empty() {
                continue;
            }
            learnings.push(json!({ "path": rel, "title": title, "excerpt": excerpt }));
        }
    }

    let mut hotspots_vec: Vec<(usize, String, String, String, String)> = Vec::new();
    for node in nodes {
        let kind = node.get("kind").and_then(Value::as_str).unwrap_or("");
        if kind == "file" {
            continue;
        }
        let id = node.get("id").and_then(Value::as_str).unwrap_or("");
        let degree = incoming.get(id).copied().unwrap_or(0);
        if degree == 0 {
            continue;
        }
        hotspots_vec.push((
            degree,
            node.get("name").and_then(Value::as_str).unwrap_or("").to_string(),
            kind.to_string(),
            node.get("path").and_then(Value::as_str).unwrap_or("").to_string(),
            node.get("span").and_then(Value::as_str).unwrap_or("").to_string(),
        ));
    }
    hotspots_vec.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let hotspots: Vec<Value> = hotspots_vec
        .iter()
        .take(MAX_HOTSPOTS)
        .map(|(incoming_count, name, kind, path, span)| {
            json!({ "name": name, "kind": kind, "path": path, "span": span, "incoming": incoming_count })
        })
        .collect();

    let mut entry_vec: Vec<(u8, String, String, String)> = Vec::new();
    for path in file_spans.keys() {
        if let Some((reason, priority)) = entry_reason(path) {
            let span = file_spans.get(path).cloned().unwrap_or_default();
            entry_vec.push((priority, path.clone(), reason.to_string(), span));
        }
    }
    entry_vec.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let entry_points: Vec<Value> = entry_vec
        .iter()
        .take(MAX_ENTRY_POINTS)
        .map(|(_, path, reason, span)| json!({ "path": path, "reason": reason, "span": span }))
        .collect();

    // Trail map scopes/dirs.
    let map_value = trail_map_json(&root);
    let mut scopes: Vec<Value> = Vec::new();
    let mut map_dirs = 0usize;
    let mut map_dropped = 0usize;
    if let Some(map) = &map_value {
        map_dropped = map.get("dropped").and_then(Value::as_u64).unwrap_or(0) as usize;
        if let Some(scope_list) = map.get("scopes").and_then(Value::as_array) {
            for scope in scope_list {
                let dirs = scope.get("dirs").and_then(Value::as_array).cloned().unwrap_or_default();
                let mut rendered_dirs: Vec<Value> = Vec::new();
                for dir in dirs {
                    map_dirs += 1;
                    let hubs = dir
                        .get("hubs")
                        .and_then(Value::as_array)
                        .map(|hubs| hubs.iter().take(3).cloned().collect::<Vec<_>>())
                        .unwrap_or_default();
                    rendered_dirs.push(json!({
                        "path": dir.get("path").cloned().unwrap_or(json!("")),
                        "files": dir.get("files").cloned().unwrap_or(json!(0)),
                        "symbols": dir.get("symbols").cloned().unwrap_or(json!(0)),
                        "languages": dir.get("languages").cloned().unwrap_or(json!([])),
                        "hubs": hubs,
                    }));
                }
                scopes.push(json!({
                    "scope": scope.get("scope").cloned().unwrap_or(json!(scope.get("path").cloned().unwrap_or(json!("")))),
                    "dirs": rendered_dirs,
                    "dropped": scope.get("dropped").cloned().unwrap_or(json!(0)),
                }));
            }
        }
    }

    let repo_files_all = crate::walk_repo_files(&root);
    let file_index_total = repo_files_all.len();
    let files: Vec<String> = repo_files_all.into_iter().take(MAX_FILE_INDEX).collect();

    let totals = json!({
        "files": file_spans.len(),
        "symbols": symbol_total,
        "edges": edges.len(),
        "languages": set_languages.iter().cloned().collect::<Vec<_>>(),
    });

    // Build the bounded digest text.
    let mut sections: Vec<String> = Vec::new();
    let mut push_section = |title: &str, body: String| {
        sections.push(format!("## {title}\n{body}\n"));
    };

    let mut header = String::new();
    header.push_str(&format!("# Trail digest — {repo_name}\n"));
    header.push_str("Every path and fact below comes from the local Trail code map, Trail cache or repository docs. Do not invent files, paths or spans.\n");
    header.push_str(&format!("Graph stamp: {graph_stamp}\n"));
    header.push_str(&format!(
        "Totals: {} files, {} symbols, {} edges · languages: {}\n",
        file_spans.len(),
        symbol_total,
        edges.len(),
        set_languages.iter().cloned().collect::<Vec<_>>().join(", ")
    ));
    push_section("Header", header.trim_end().to_string());

    let mut map_text = String::new();
    if scopes.is_empty() {
        map_text.push_str("Trail map output unavailable; use derived path groups and file outlines below.\n");
    } else {
        for scope in &scopes {
            let scope_label = scope.get("scope").and_then(Value::as_str).unwrap_or("");
            map_text.push_str(&format!("Scope {}:\n", if scope_label.is_empty() { "(repo root)" } else { scope_label }));
            if let Some(dirs) = scope.get("dirs").and_then(Value::as_array) {
                for dir in dirs {
                    let path = dir.get("path").and_then(Value::as_str).unwrap_or("");
                    let files_count = dir.get("files").and_then(Value::as_u64).unwrap_or(0);
                    let symbols_count = dir.get("symbols").and_then(Value::as_u64).unwrap_or(0);
                    let languages = dir.get("languages").and_then(Value::as_array).map(|list| list.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("/")).unwrap_or_default();
                    let hubs = dir.get("hubs").and_then(Value::as_array).map(|list| {
                        list.iter().filter_map(|hub| {
                            let name = hub.get("name").and_then(Value::as_str)?;
                            let kind = hub.get("kind").and_then(Value::as_str).unwrap_or("");
                            let hub_path = hub.get("path").and_then(Value::as_str).unwrap_or("");
                            let span = hub.get("span").and_then(Value::as_str).unwrap_or("");
                            let degree = hub.get("inDegree").and_then(Value::as_u64).unwrap_or(0);
                            Some(format!("{name} ({kind}, {hub_path} {span}, in {degree})"))
                        }).collect::<Vec<_>>().join("; ")
                    }).unwrap_or_default();
                    map_text.push_str(&format!("- {path} — {files_count} files, {symbols_count} symbols [{languages}]; hubs: {}\n", if hubs.is_empty() { "none".into() } else { hubs }));
                }
            }
            let dropped = scope.get("dropped").and_then(Value::as_u64).unwrap_or(0);
            if dropped > 0 {
                map_text.push_str(&format!("  ({dropped} more directories dropped by the map budget)\n"));
            }
        }
    }
    push_section("Trail map — directory clusters", map_text.trim_end().to_string());

    let mut parts_text = String::new();
    for part in &parts_json {
        let id = part.get("id").and_then(Value::as_str).unwrap_or("");
        let kind = part.get("kind").and_then(Value::as_str).unwrap_or("");
        let file_count = part.get("fileCount").and_then(Value::as_u64).unwrap_or(0);
        let symbol_count = part.get("symbolCount").and_then(Value::as_u64).unwrap_or(0);
        let node_count = part.get("nodeCount").and_then(Value::as_u64).unwrap_or(0);
        let top_files = part.get("topFiles").and_then(Value::as_array).map(|files| {
            files.iter().filter_map(|file| file.get("path").and_then(Value::as_str)).collect::<Vec<_>>().join(", ")
        }).unwrap_or_default();
        let top_symbols = part.get("topSymbols").and_then(Value::as_array).map(|symbols| {
            symbols.iter().filter_map(|symbol| {
                let name = symbol.get("name").and_then(Value::as_str)?;
                let kind = symbol.get("kind").and_then(Value::as_str).unwrap_or("");
                let path = symbol.get("path").and_then(Value::as_str).unwrap_or("");
                let span = symbol.get("span").and_then(Value::as_str).unwrap_or("");
                Some(format!("{name} ({kind}, {path} {span})"))
            }).collect::<Vec<_>>().join("; ")
        }).unwrap_or_default();
        parts_text.push_str(&format!(
            "- {id} [{kind}] — {file_count} files, {node_count} nodes, {symbol_count} symbols; top files: {top_files}; top symbols: {top_symbols}\n"
        ));
    }
    push_section("Derived path groups", parts_text.trim_end().to_string());

    let mut summaries_text = String::new();
    for summary in &summaries {
        let path = summary.get("path").and_then(Value::as_str).unwrap_or("");
        let excerpt = summary.get("excerpt").and_then(Value::as_str).unwrap_or("");
        summaries_text.push_str(&format!("### {path}\n{excerpt}\n\n"));
    }
    if summaries_text.is_empty() {
        summaries_text.push_str("No Trail cache outlines found for the files in this graph.\n");
    }
    let mut docs_text = String::new();
    for doc in &docs {
        let path = doc.get("path").and_then(Value::as_str).unwrap_or("");
        let excerpt = doc.get("excerpt").and_then(Value::as_str).unwrap_or("");
        docs_text.push_str(&format!("### {path}\n{excerpt}\n\n"));
    }
    if docs_text.is_empty() {
        docs_text.push_str("No README, PRODUCT or docs markdown files found.\n");
    }
    push_section("Repository docs", docs_text.trim_end().to_string());

    let mut learnings_text = String::new();
    for learning in &learnings {
        let path = learning.get("path").and_then(Value::as_str).unwrap_or("");
        let title = learning.get("title").and_then(Value::as_str).unwrap_or("");
        let excerpt = learning.get("excerpt").and_then(Value::as_str).unwrap_or("");
        learnings_text.push_str(&format!("- {title} ({path}) — {excerpt}\n"));
    }
    if learnings_text.is_empty() {
        learnings_text.push_str("No Trail learnings in this repository.\n");
    }
    push_section("Trail learnings", learnings_text.trim_end().to_string());

    let mut entries_text = String::new();
    for entry in &entry_points {
        let path = entry.get("path").and_then(Value::as_str).unwrap_or("");
        let reason = entry.get("reason").and_then(Value::as_str).unwrap_or("");
        let span = entry.get("span").and_then(Value::as_str).unwrap_or("");
        entries_text.push_str(&format!("- {path} {span} — {reason}\n"));
    }
    if entries_text.is_empty() {
        entries_text.push_str("No entry candidates matched the filename rules.\n");
    }
    push_section("Entry candidates", entries_text.trim_end().to_string());

    let mut hotspots_text = String::new();
    for spot in &hotspots {
        let name = spot.get("name").and_then(Value::as_str).unwrap_or("");
        let kind = spot.get("kind").and_then(Value::as_str).unwrap_or("");
        let path = spot.get("path").and_then(Value::as_str).unwrap_or("");
        let span = spot.get("span").and_then(Value::as_str).unwrap_or("");
        let incoming_count = spot.get("incoming").and_then(Value::as_u64).unwrap_or(0);
        hotspots_text.push_str(&format!("- {name} ({kind}) {path} {span} — {incoming_count} incoming\n"));
    }
    if hotspots_text.is_empty() {
        hotspots_text.push_str("No resolved incoming calls or references in this graph.\n");
    }
    push_section("Hotspots (resolved incoming calls/references)", hotspots_text.trim_end().to_string());

    push_section("Trail cache outlines (ranked files)", summaries_text.trim_end().to_string());

    push_section(
        "File index (real repository files)",
        format!("{}\n", files.join("\n")),
    );

    let mut text = sections.join("\n");
    if text.chars().count() > MAX_DIGEST_CHARS {
        text = clip_chars(&text, MAX_DIGEST_CHARS.saturating_sub(48));
        text.push_str("\n\n[digest truncated at 28000 characters]");
        any_truncated = true;
    }
    let chars = text.chars().count();
    let manifest = DigestManifest {
        files: file_index_total,
        parts: parts_json.len(),
        dirs: map_dirs,
        summaries: summaries.len(),
        docs: docs.len(),
        learnings: learnings.len(),
        hotspots: hotspots.len(),
        chars,
        truncated: any_truncated,
        limits: DigestLimits {
            max_chars: MAX_DIGEST_CHARS,
            max_cache_files: MAX_CACHE_FILES,
            max_cache_excerpt_lines: MAX_CACHE_EXCERPT_LINES,
            max_docs: MAX_DOCS,
            max_learnings: MAX_LEARNINGS,
            max_file_index: MAX_FILE_INDEX,
        },
    };

    let digest = ReadingDigest {
        repo_path: root.to_string_lossy().to_string(),
        repo_name,
        graph_stamp: graph_stamp.clone(),
        generated_at: crate::now_millis(),
        engine: "lantern-reading-digest/v1".into(),
        totals,
        parts: Value::Array(parts_json),
        scopes: Value::Array(scopes),
        map_dirs,
        map_dropped,
        summaries: Value::Array(summaries),
        docs: Value::Array(docs),
        learnings: Value::Array(learnings),
        hotspots: Value::Array(hotspots),
        entry_points: Value::Array(entry_points),
        files: Value::Array(files.into_iter().map(Value::String).collect()),
        manifest,
        text,
    };
    if let Ok(mut cache) = digest_cache().lock() {
        let same_stamp = cache.get(&cache_key).map(|(stamp, _)| stamp == &graph_stamp).unwrap_or(false);
        if !same_stamp {
            while cache.len() >= MAX_DIGEST_CACHE {
                let oldest = cache.keys().next().cloned();
                match oldest {
                    Some(key) => {
                        cache.remove(&key);
                    }
                    None => break,
                }
            }
            cache.insert(cache_key, (graph_stamp, digest.clone()));
        }
    }
    Ok(digest)
}

fn store_key(repo_path: &str) -> String {
    let digest = Sha256::digest(repo_path.as_bytes());
    digest.iter().take(8).map(|byte| format!("{byte:02x}")).collect()
}

fn store_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("readings"))
}

fn store_path(app: &AppHandle, repo_path: &str) -> Result<PathBuf, String> {
    Ok(store_dir(app)?.join(format!("{}.json", store_key(repo_path))))
}

fn checkpoint_path(app: &AppHandle, repo_path: &str) -> Result<PathBuf, String> {
    Ok(store_dir(app)?.join(format!("checkpoint-{}.json", store_key(repo_path))))
}

/// Write through a sibling temp file and rename so a crash never leaves half a JSON file.
fn write_atomic(path: &Path, payload: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create reading store: {error}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, payload).map_err(|error| format!("Could not write reading: {error}"))?;
    fs::rename(&tmp, path).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        format!("Could not move reading into place: {error}")
    })
}

#[tauri::command]
pub fn reading_store_get(app: AppHandle, repo_path: String) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = store_path(&app, &root.to_string_lossy())?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(None);
    };
    if text.len() > MAX_READING_BYTES {
        return Ok(None);
    }
    Ok(serde_json::from_str::<Value>(&text).ok())
}

#[tauri::command]
pub fn reading_store_set(app: AppHandle, repo_path: String, record: Value) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = store_path(&app, &root.to_string_lossy())?;
    let payload = serde_json::to_string_pretty(&record).map_err(|error| format!("Could not encode reading: {error}"))?;
    if payload.len() > MAX_READING_BYTES {
        return Err("Reading record is too large to store locally.".into());
    }
    write_atomic(&path, &(payload + "\n"))
}

#[tauri::command]
pub fn reading_checkpoint_get(app: AppHandle, repo_path: String) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = checkpoint_path(&app, &root.to_string_lossy())?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(None);
    };
    if text.len() > MAX_READING_BYTES {
        return Ok(None);
    }
    Ok(serde_json::from_str::<Value>(&text).ok())
}

#[tauri::command]
pub fn reading_checkpoint_set(app: AppHandle, repo_path: String, record: Value) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = checkpoint_path(&app, &root.to_string_lossy())?;
    let payload = serde_json::to_string(&record).map_err(|error| format!("Could not encode checkpoint: {error}"))?;
    if payload.len() > MAX_READING_BYTES {
        return Err("Reading checkpoint is too large to store locally.".into());
    }
    write_atomic(&path, &payload)
}

#[tauri::command]
pub fn reading_checkpoint_clear(app: AppHandle, repo_path: String) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = checkpoint_path(&app, &root.to_string_lossy())?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not clear reading checkpoint: {error}")),
    }
}

fn narration_path(app: &AppHandle, repo_path: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("narrations");
    Ok(dir.join(format!("{}.json", store_key(repo_path))))
}

fn load_narrations(path: &Path) -> serde_json::Map<String, Value> {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default()
}

#[tauri::command]
pub fn narration_store_get(app: AppHandle, repo_path: String, fingerprint: String) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = narration_path(&app, &root.to_string_lossy())?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(None);
    };
    if text.len() > MAX_NARRATION_BYTES {
        return Ok(None);
    }
    let map = load_narrations(&path);
    Ok(map.get(&fingerprint).cloned())
}

#[tauri::command]
pub fn narration_store_set(app: AppHandle, repo_path: String, fingerprint: String, record: Value) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = narration_path(&app, &root.to_string_lossy())?;
    let mut map = load_narrations(&path);
    map.insert(fingerprint, record);
    while map.len() > MAX_NARRATIONS {
        let first = map.keys().next().cloned();
        match first {
            Some(key) => {
                map.remove(&key);
            }
            None => break,
        }
    }
    let payload = serde_json::to_string(&Value::Object(map)).map_err(|error| format!("Could not encode narration store: {error}"))?;
    if payload.len() > MAX_NARRATION_BYTES {
        return Err("Narration store is too large to store locally.".into());
    }
    write_atomic(&path, &payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn storyroom() -> Option<PathBuf> {
        let raw = std::env::var("LANTERN_SMOKE_REPO").unwrap_or_else(|_| "~/Developer/storyroom".into());
        let path = crate::expand_repo_path(&raw).ok()?;
        if path.join(".trail").join("cache").join(".graph").join("wiring.json").is_file() {
            Some(path)
        } else {
            None
        }
    }

    #[test]
    fn part_ids_match_frontend_rules() {
        assert_eq!(part_id_for_path("apps/api/main.py"), "apps/api");
        assert_eq!(part_id_for_path("packages/operators/lut.py"), "packages/operators");
        assert_eq!(part_id_for_path("tests/test_api.py"), "tests");
        assert_eq!(part_id_for_path("README.md"), "(root)");
        assert_eq!(part_id_for_path("docs/01-flow.md"), "docs");
        assert_eq!(part_kind("apps/api"), "app");
        assert_eq!(part_kind("tests"), "support");
        assert_eq!(part_kind("docs"), "other");
    }

    #[test]
    fn store_key_is_stable_16_hex() {
        let key = store_key("/Users/someone/Developer/storyroom");
        assert_eq!(key.len(), 16);
        assert!(key.chars().all(|ch| ch.is_ascii_hexdigit()));
        assert_eq!(key, store_key("/Users/someone/Developer/storyroom"));
        assert_ne!(key, store_key("/Users/someone/Developer/other"));
    }

    #[test]
    fn digest_on_storyroom_is_bounded_and_sourced() {
        let Some(root) = storyroom() else {
            eprintln!("Skipping digest smoke: no Story Room code map");
            return;
        };
        let digest = reading_digest_blocking(root.to_string_lossy().to_string()).expect("digest should build");
        assert_eq!(digest.engine, "lantern-reading-digest/v1");
        assert_eq!(digest.graph_stamp.len(), 16);
        assert!(digest.manifest.files > 50, "repo files indexed");
        assert!(digest.manifest.parts > 3, "parts present");
        assert!(digest.manifest.summaries > 5, "cache outlines included");
        assert!(digest.manifest.docs >= 2, "README/PRODUCT docs included");
        assert!(digest.manifest.chars <= MAX_DIGEST_CHARS);
        assert_eq!(digest.manifest.chars, digest.text.chars().count());
        assert!(digest.text.contains("# Trail digest"));
        assert!(digest.text.contains("README.md"));
        assert!(digest.text.contains("apps/api/storyroom_api/journey/routes.py"));
        let parts = digest.parts.as_array().expect("parts array");
        assert!(parts.iter().any(|part| part.get("id").and_then(Value::as_str) == Some("apps/api")));
    }

    #[test]
    fn digest_is_memoized_for_the_same_graph_stamp() {
        let Some(root) = storyroom() else {
            eprintln!("Skipping digest memo smoke: no Story Room code map");
            return;
        };
        let first = reading_digest_blocking(root.to_string_lossy().to_string()).expect("first digest");
        std::thread::sleep(std::time::Duration::from_millis(5));
        let second = reading_digest_blocking(root.to_string_lossy().to_string()).expect("second digest");
        assert_eq!(first.graph_stamp, second.graph_stamp);
        assert_eq!(first.generated_at, second.generated_at, "second call must come from the memo");
        assert_eq!(first.text, second.text);
    }

    #[test]
    fn write_atomic_replaces_existing_file_without_leftover_tmp() {
        let dir = std::env::temp_dir().join(format!("lantern-reading-atomic-{}-{}", std::process::id(), crate::now_millis()));
        let path = dir.join("record.json");
        write_atomic(&path, "{\"v\":1}").expect("first write");
        write_atomic(&path, "{\"v\":2}").expect("replace");
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"v\":2}");
        assert!(!path.with_extension("json.tmp").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
