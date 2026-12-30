use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

pub mod snapshot;
mod acp;
mod agent_provider;
mod github;
mod guide;
mod lsp;
pub mod plugin_host;
mod plugin_data;
mod plugin_ui;
mod reading;
mod terminal;
mod trail;
mod vcs;

const MAX_READ_BYTES: u64 = 1_000_000;
const MAX_REPO_FILES: usize = 5000;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct RecentRepo {
    path: String,
    name: String,
    last_opened_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AppState {
    theme: String,
    reduce_motion: bool,
    show_support_folders: bool,
    coverage_overlay_on_open: bool,
    refresh_on_open: bool,
    recent_repos: Vec<RecentRepo>,
    /// Local syllabus progress keyed by repository; opaque JSON owned and validated by the frontend.
    #[serde(default)]
    syllabus_progress: serde_json::Value,
    /// Installed plugin records and built-in plugin switches; opaque JSON owned and validated by the frontend.
    #[serde(default)]
    plugins: serde_json::Value,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            theme: "dark".into(),
            reduce_motion: false,
            show_support_folders: true,
            coverage_overlay_on_open: false,
            refresh_on_open: false,
            recent_repos: Vec::new(),
            syllabus_progress: serde_json::json!({}),
            plugins: serde_json::json!({}),
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct CodeMapState {
    status: String,
    nodes: usize,
    edges: usize,
    in_sync: bool,
    graph_stamp: Option<String>,
    message: Option<String>,
    trail_available: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct RepoSnapshot {
    repo_path: String,
    repo_name: String,
    branch: Option<String>,
    repo_files: Vec<String>,
    working_tree_changes: usize,
    code_map: CodeMapState,
    graph: Option<serde_json::Value>,
    fetched_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct RepoFile {
    path: String,
    text: String,
    line_count: usize,
    bytes: usize,
    language: String,
}

pub(crate) fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."))
}

pub(crate) fn is_executable_file(path: &Path) -> bool {
    fs::metadata(path).map(|meta| meta.is_file()).unwrap_or(false)
}

pub(crate) fn path_dirs() -> Vec<PathBuf> {
    std::env::var_os("PATH")
        .map(|value| std::env::split_paths(&value).collect())
        .unwrap_or_default()
}

fn nvm_bin_dirs() -> Vec<PathBuf> {
    let root = home_dir().join(".nvm").join("versions").join("node");
    let mut versions: Vec<(String, PathBuf)> = fs::read_dir(root)
        .map(|entries| {
            entries
                .filter_map(|entry| entry.ok())
                .filter_map(|entry| {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let bin = entry.path().join("bin");
                    if bin.is_dir() { Some((name, bin)) } else { None }
                })
                .collect()
        })
        .unwrap_or_default();
    versions.sort_by(|a, b| b.0.cmp(&a.0));
    versions.into_iter().map(|(_, bin)| bin).collect()
}

pub(crate) fn extra_bin_dirs() -> Vec<PathBuf> {
    let home = home_dir();
    let mut dirs = vec![
        home.join(".local").join("bin"),
        home.join(".bun").join("bin"),
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ];
    dirs.extend(nvm_bin_dirs());
    dirs
}

pub(crate) fn resolve_trail() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("LANTERN_TRAIL_BIN") {
        let candidate = PathBuf::from(explicit);
        if is_executable_file(&candidate) {
            return Some(candidate);
        }
    }
    if let Some(managed) = trail::managed_trail_bin() {
        if is_executable_file(&managed) {
            return Some(managed);
        }
    }
    let mut candidates: Vec<PathBuf> = path_dirs().iter().map(|dir| dir.join("trail")).collect();
    candidates.extend(extra_bin_dirs().iter().map(|dir| dir.join("trail")));
    candidates.into_iter().find(|candidate| is_executable_file(candidate))
}

pub(crate) fn env_with_trail_path(trail: &Path) -> String {
    let mut parts: Vec<PathBuf> = Vec::new();
    if let Some(parent) = trail.parent() {
        parts.push(parent.to_path_buf());
    }
    if let Some(managed) = trail::managed_trail_bin() {
        if let Some(parent) = managed.parent() {
            parts.push(parent.to_path_buf());
        }
    }
    parts.extend(path_dirs());
    parts.extend(extra_bin_dirs());
    std::env::join_paths(parts)
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub(crate) fn expand_repo_path(input: &str) -> Result<PathBuf, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("A repository path is required.".into());
    }
    let home = home_dir();
    let raw = if trimmed == "~" {
        home
    } else if let Some(rest) = trimmed.strip_prefix("~/") {
        home.join(rest)
    } else {
        PathBuf::from(trimmed)
    };
    let canonical = fs::canonicalize(&raw).map_err(|_| format!("Folder not found: {trimmed}"))?;
    if !canonical.is_dir() {
        return Err(format!("Not a folder: {}", canonical.display()));
    }
    Ok(canonical)
}

fn run_git(root: &Path, args: &[&str]) -> Option<String> {
    let output = Command::new("git").arg("-C").arg(root).args(args).output().ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        None
    }
}

const IGNORED_DIRS: &[&str] = &[
    ".git", ".trail", ".venv", "venv", "node_modules", "dist", "build", "out", "__pycache__",
    ".pytest_cache", ".mypy_cache", ".next", ".turbo", "coverage", ".intraview", "handoffs",
    "target", "vendor", "Pods", ".gradle", ".dart_tool", ".cache", "tmp",
];

const BINARY_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "ico", "icns", "pdf", "zip", "gz", "tgz", "tar", "bz2",
    "mp4", "mov", "webm", "avi", "mkv", "mp3", "wav", "ogg", "flac", "woff", "woff2", "ttf", "otf",
    "eot", "sqlite", "db", "pyc", "pyo", "so", "dylib", "dll", "exe", "wasm", "class", "jar", "bin",
    "lockb", "heic", "tiff", "bmp", "psd", "ai",
];

fn walk_repo_files(root: &Path) -> Vec<String> {
    fn visit(dir: &Path, rel: &str, files: &mut Vec<String>) {
        if files.len() >= MAX_REPO_FILES {
            return;
        }
        let Ok(entries) = fs::read_dir(dir) else { return };
        let mut paths: Vec<PathBuf> = entries.filter_map(|entry| entry.ok().map(|entry| entry.path())).collect();
        paths.sort();
        for path in paths {
            if files.len() >= MAX_REPO_FILES {
                return;
            }
            let Some(name) = path.file_name().map(|name| name.to_string_lossy().to_string()) else { continue };
            if name.starts_with('.') {
                continue;
            }
            let Ok(file_type) = fs::symlink_metadata(&path).map(|meta| meta.file_type()) else { continue };
            if file_type.is_symlink() {
                continue;
            }
            let child_rel = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if file_type.is_dir() {
                if IGNORED_DIRS.contains(&name.as_str()) {
                    continue;
                }
                visit(&path, &child_rel, files);
            } else if file_type.is_file() {
                let ext = Path::new(&name)
                    .extension()
                    .map(|ext| ext.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                if BINARY_EXTENSIONS.contains(&ext.as_str()) {
                    continue;
                }
                files.push(child_rel);
            }
        }
    }
    let mut files = Vec::new();
    visit(root, "", &mut files);
    files
}

fn language_for_path(file_path: &str) -> String {
    let lower = file_path.to_lowercase();
    let name = lower.rsplit('/').next().unwrap_or(&lower);
    if name == "dockerfile" || name == "makefile" {
        return "plaintext".into();
    }
    let ext = lower.rsplit_once('.').map(|(_, ext)| ext).unwrap_or("");
    let language = match ext {
        "py" | "pyi" => "python",
        "ts" | "tsx" | "mts" | "cts" => "typescript",
        "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "json" | "jsonl" => "json",
        "md" | "mdx" => "markdown",
        "css" | "less" => "css",
        "scss" => "scss",
        "html" | "htm" | "xml" | "svg" => "html",
        "yml" | "yaml" => "yaml",
        "toml" => "toml",
        "ini" | "cfg" => "ini",
        "sh" | "bash" | "zsh" => "shell",
        "sql" => "sql",
        "rs" => "rust",
        "go" => "go",
        "txt" => "plaintext",
        _ => "plaintext",
    };
    language.into()
}

fn unavailable_snapshot(
    root: &Path,
    repo_name: String,
    branch: Option<String>,
    repo_files: Vec<String>,
    working_tree_changes: usize,
    message: String,
    trail_available: bool,
) -> RepoSnapshot {
    RepoSnapshot {
        repo_path: root.to_string_lossy().to_string(),
        repo_name,
        branch,
        repo_files,
        working_tree_changes,
        code_map: CodeMapState {
            status: "unavailable".into(),
            nodes: 0,
            edges: 0,
            in_sync: false,
            graph_stamp: None,
            message: Some(message),
            trail_available,
        },
        graph: None,
        fetched_at: now_millis(),
    }
}

#[tauri::command]
async fn open_repo(path: String) -> Result<RepoSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || open_repo_blocking(path))
        .await
        .map_err(|error| format!("open_repo failed: {error}"))?
}

struct GraphCacheEntry {
    signature: (u128, u64, i64),
    graph_stamp: String,
    node_count: usize,
    edge_count: usize,
    graph: serde_json::Value,
}

fn graph_cache() -> &'static Mutex<HashMap<String, GraphCacheEntry>> {
    static CACHE: OnceLock<Mutex<HashMap<String, GraphCacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn graph_file_signature(meta: &fs::Metadata) -> (u128, u64, i64) {
    let modified = meta
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|span| span.as_nanos())
        .unwrap_or(0);
    #[cfg(unix)]
    let ctime = {
        use std::os::unix::fs::MetadataExt;
        meta.ctime()
    };
    #[cfg(not(unix))]
    let ctime = 0i64;
    (modified, meta.len(), ctime)
}

/// Compact projection of wiring.json: keep only the fields the workbench reads.
fn compact_graph_value(graph: &serde_json::Value) -> serde_json::Value {
    let nodes = graph.get("nodes").and_then(serde_json::Value::as_array).cloned().unwrap_or_default();
    let edges = graph.get("edges").and_then(serde_json::Value::as_array).cloned().unwrap_or_default();
    let compact_nodes: Vec<serde_json::Value> = nodes
        .iter()
        .map(|node| {
            let mut out = serde_json::Map::new();
            for key in ["id", "name", "kind", "path", "span", "signature", "body_hash"] {
                if let Some(value) = node.get(key) {
                    if !value.is_null() {
                        out.insert(key.to_string(), value.clone());
                    }
                }
            }
            serde_json::Value::Object(out)
        })
        .collect();
    let compact_edges: Vec<serde_json::Value> = edges
        .iter()
        .map(|edge| {
            let mut out = serde_json::Map::new();
            for key in ["source", "target", "relation"] {
                if let Some(value) = edge.get(key) {
                    if !value.is_null() {
                        out.insert(key.to_string(), value.clone());
                    }
                }
            }
            serde_json::Value::Object(out)
        })
        .collect();
    let mut meta = serde_json::Map::new();
    if let Some(source_meta) = graph.get("meta").and_then(serde_json::Value::as_object) {
        for key in ["version", "nodeCount", "edgeCount", "languages"] {
            if let Some(value) = source_meta.get(key) {
                if !value.is_null() {
                    meta.insert(key.to_string(), value.clone());
                }
            }
        }
    }
    serde_json::json!({
        "meta": serde_json::Value::Object(meta),
        "nodes": compact_nodes,
        "edges": compact_edges,
    })
}

fn open_repo_blocking(path: String) -> Result<RepoSnapshot, String> {
    let root = expand_repo_path(&path)?;
    let repo_name = root
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| root.to_string_lossy().to_string());

    let branch = run_git(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty() && value != "HEAD");
    let working_tree_changes = run_git(&root, &["status", "--porcelain"])
        .map(|value| value.lines().filter(|line| !line.trim().is_empty()).count())
        .unwrap_or(0);
    let repo_files = walk_repo_files(&root);

    let trail = match trail::ensure_trail_ready(&root) {
        Ok(trail) => trail,
        Err(message) => {
            return Ok(unavailable_snapshot(
                &root, repo_name, branch, repo_files, working_tree_changes,
                message,
                resolve_trail().is_some(),
            ));
        }
    };

    let status_output = Command::new(&trail)
        .args(["status", "--json"])
        .current_dir(&root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", env_with_trail_path(&trail))
        .output();
    let Ok(status_output) = status_output else {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "Trail could not be started for this repository.".into(),
            true,
        ));
    };
    if !status_output.status.success() {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "trail status did not return a readable code-map state.".into(),
            true,
        ));
    }
    let Ok(status_json) = serde_json::from_slice::<serde_json::Value>(&status_output.stdout) else {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "trail status did not return a readable code-map state.".into(),
            true,
        ));
    };
    let in_sync = status_json.pointer("/codeMap/inSync").and_then(|value| value.as_bool()).unwrap_or(false);

    let wiring_path = root.join(".trail").join("cache").join(".graph").join("wiring.json");
    let cache_key = root.to_string_lossy().to_string();
    let signature = fs::metadata(&wiring_path).ok().map(|meta| graph_file_signature(&meta));
    let cached = if let Some(current_signature) = signature {
        graph_cache()
            .lock()
            .ok()
            .and_then(|cache| cache.get(&cache_key).map(|entry| (entry.signature, entry.graph_stamp.clone(), entry.node_count, entry.edge_count, entry.graph.clone())))
            .filter(|(stored, _, _, _, _)| *stored == current_signature)
    } else {
        None
    };
    let (graph_stamp, node_count, edge_count, graph) = if let Some((_, stamp, nodes, edges, compact)) = cached {
        (stamp, nodes, edges, compact)
    } else {
        let Ok(raw) = fs::read(&wiring_path) else {
            return Ok(unavailable_snapshot(
                &root, repo_name, branch, repo_files, working_tree_changes,
                "No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build or choose another repository.".into(),
                true,
            ));
        };
        let Ok(full_graph) = serde_json::from_slice::<serde_json::Value>(&raw) else {
            return Ok(unavailable_snapshot(
                &root, repo_name, branch, repo_files, working_tree_changes,
                "The Trail code map at .trail/cache/.graph/wiring.json could not be parsed.".into(),
                true,
            ));
        };
        let nodes = full_graph.get("nodes").and_then(serde_json::Value::as_array);
        let edges = full_graph.get("edges").and_then(serde_json::Value::as_array);
        let (Some(nodes), Some(edges)) = (nodes, edges) else {
            return Ok(unavailable_snapshot(
                &root, repo_name, branch, repo_files, working_tree_changes,
                "The Trail code map is missing nodes or edges. Run trail build and try again.".into(),
                true,
            ));
        };
        if nodes.is_empty() {
            return Ok(unavailable_snapshot(
                &root, repo_name, branch, repo_files, working_tree_changes,
                "The Trail code map contains no readable nodes. Run trail build and try again.".into(),
                true,
            ));
        }
        let digest = Sha256::digest(&raw);
        let full_hex: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
        let stamp: String = full_hex.chars().take(16).collect();
        let compact = compact_graph_value(&full_graph);
        let node_count = nodes.len();
        let edge_count = edges.len();
        if let (Some(current_signature), Ok(mut cache)) = (signature, graph_cache().lock()) {
            if cache.len() >= 8 {
                cache.clear();
            }
            cache.insert(
                cache_key,
                GraphCacheEntry {
                    signature: current_signature,
                    graph_stamp: stamp.clone(),
                    node_count,
                    edge_count,
                    graph: compact.clone(),
                },
            );
        }
        (stamp, node_count, edge_count, compact)
    };

    Ok(RepoSnapshot {
        repo_path: root.to_string_lossy().to_string(),
        repo_name,
        branch,
        repo_files,
        working_tree_changes,
        code_map: CodeMapState {
            status: if in_sync { "in_sync".into() } else { "behind".into() },
            nodes: node_count,
            edges: edge_count,
            in_sync,
            graph_stamp: Some(graph_stamp),
            message: None,
            trail_available: true,
        },
        graph: Some(graph),
        fetched_at: now_millis(),
    })
}

#[tauri::command]
async fn refresh_code_map(path: String) -> Result<RepoSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || refresh_code_map_blocking(path))
        .await
        .map_err(|error| format!("refresh_code_map failed: {error}"))?
}

fn refresh_code_map_blocking(path: String) -> Result<RepoSnapshot, String> {
    let root = expand_repo_path(&path)?;
    let trail = trail::ensure_trail_ready(&root)?;
    trail::run_trail_build(&trail, &root)?;
    open_repo_blocking(root.to_string_lossy().to_string())
}

#[tauri::command]
async fn read_repo_file(repo_path: String, rel_path: String) -> Result<RepoFile, String> {
    tauri::async_runtime::spawn_blocking(move || read_repo_file_blocking(repo_path, rel_path))
        .await
        .map_err(|error| format!("read_repo_file failed: {error}"))?
}

fn read_repo_file_blocking(repo_path: String, rel_path: String) -> Result<RepoFile, String> {
    let root = expand_repo_path(&repo_path)?;
    let rel = rel_path.trim_start_matches('/');
    if rel.is_empty() {
        return Err("A file path is required.".into());
    }
    let rel_clean = rel.replace('\\', "/");
    let rel_path_obj = Path::new(&rel_clean);
    let mut safe_components = Vec::new();
    for component in rel_path_obj.components() {
        match component {
            Component::Normal(part) => safe_components.push(part.to_os_string()),
            _ => return Err("Invalid file path.".into()),
        }
    }
    let candidate = safe_components.iter().fold(root.clone(), |acc, part| acc.join(part));
    let canonical = fs::canonicalize(&candidate).map_err(|_| format!("File not found: {rel}"))?;
    if !canonical.starts_with(&root) {
        return Err("File is outside the repository.".into());
    }
    let metadata = fs::metadata(&canonical).map_err(|error| format!("Could not read file metadata: {error}"))?;
    if !metadata.is_file() {
        return Err(format!("Not a file: {rel}"));
    }
    if metadata.len() > MAX_READ_BYTES {
        return Err("File is larger than 1 MB; this read-only stage does not open large files.".into());
    }
    let bytes = fs::read(&canonical).map_err(|error| format!("Could not read file: {error}"))?;
    if bytes.contains(&0) {
        return Err("Binary files cannot be read in the text stage.".into());
    }
    let text = String::from_utf8(bytes.clone()).map_err(|_| "File is not valid UTF-8 text.".to_string())?;
    let line_count = if text.is_empty() { 0 } else { text.lines().count() };
    let language = language_for_path(&rel_clean);
    Ok(RepoFile {
        path: rel_clean,
        text,
        line_count,
        bytes: bytes.len(),
        language,
    })
}

#[tauri::command]
fn read_local_plugin_manifest(folder_path: String) -> Result<String, String> {
    let trimmed = folder_path.trim();
    if trimmed.is_empty() {
        return Err("A plugin folder path is required.".into());
    }
    let root = expand_repo_path(trimmed).map_err(|_| format!("Folder not found: {trimmed}"))?;
    let manifest = root.join("plugin.json");
    let meta = fs::metadata(&manifest).map_err(|_| "No plugin.json found in that folder.".to_string())?;
    if !meta.is_file() {
        return Err("No plugin.json found in that folder.".into());
    }
    if meta.len() > 64 * 1024 {
        return Err("plugin.json is larger than 64 KB.".into());
    }
    fs::read_to_string(&manifest).map_err(|_| "plugin.json is not valid UTF-8 text.".to_string())
}

#[tauri::command]
fn prepare_local_plugin_ui(plugin_dir: String, ui: String) -> Result<plugin_ui::PluginUiTarget, String> {
    plugin_ui::prepare_local_plugin_ui(&plugin_dir, &ui)
}

#[tauri::command]
async fn run_local_plugin_surface(
    plugin_dir: String,
    entry: String,
    repo_path: String,
    repo_files: Vec<String>,
    repo_name: String,
) -> Result<plugin_host::HostResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        plugin_host::run_surface_process(&plugin_dir, &entry, &repo_path, &repo_files, &repo_name)
    })
    .await
    .map_err(|error| format!("Could not run the extension host: {error}"))?
}

fn state_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|error| format!("No app data directory: {error}"))?;
    Ok(dir.join("state.json"))
}

#[tauri::command]
async fn get_app_state(app: tauri::AppHandle) -> Result<AppState, String> {
    tauri::async_runtime::spawn_blocking(move || get_app_state_blocking(app))
        .await
        .map_err(|error| format!("get_app_state failed: {error}"))?
}

fn get_app_state_blocking(app: tauri::AppHandle) -> Result<AppState, String> {
    let path = state_file_path(&app)?;
    let Ok(raw) = fs::read_to_string(&path) else {
        return Ok(AppState::default());
    };
    Ok(serde_json::from_str::<AppState>(&raw).unwrap_or_default())
}

#[tauri::command]
async fn set_app_state(app: tauri::AppHandle, state: AppState) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || set_app_state_blocking(app, state))
        .await
        .map_err(|error| format!("set_app_state failed: {error}"))?
}

fn set_app_state_blocking(app: tauri::AppHandle, state: AppState) -> Result<(), String> {
    let path = state_file_path(&app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create app data directory: {error}"))?;
    }
    let payload = serde_json::to_string_pretty(&state).map_err(|error| format!("Could not serialize settings: {error}"))?;
    fs::write(&path, payload + "\n").map_err(|error| format!("Could not write settings: {error}"))
}

fn find_binary_on_machine(name: &str) -> bool {
    let mut dirs = path_dirs();
    dirs.extend(extra_bin_dirs());
    dirs.iter().any(|dir| is_executable_file(&dir.join(name)))
}

#[tauri::command]
async fn detect_local_agents() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(detect_local_agents_blocking)
        .await
        .unwrap_or_default()
}

fn detect_local_agents_blocking() -> Vec<String> {
    ["opencode", "codex", "claude"]
        .into_iter()
        .filter(|name| find_binary_on_machine(name))
        .map(|name| name.to_string())
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Ok(dir) = app.path().app_data_dir() {
                trail::init_tools_dir(dir.join("tools"));
                agent_provider::set_managed_tools_dir(dir.join("tools"));
            }
            Ok(())
        })
        .register_uri_scheme_protocol(plugin_ui::PLUGIN_UI_SCHEME, |_ctx, request| plugin_ui::handle_protocol_request(request))
        .register_uri_scheme_protocol(plugin_data::PLUGIN_ASSET_SCHEME, |_ctx, request| plugin_data::handle_asset_request(request))
        .manage(lsp::LspManager::default())
        .manage(terminal::TerminalManager::default())
        .manage(acp::AgentManager::default())
        .manage(acp::ReadingRunManager::default())
        .invoke_handler(tauri::generate_handler![
            open_repo,
            refresh_code_map,
            read_repo_file,
            read_local_plugin_manifest,
            run_local_plugin_surface,
            prepare_local_plugin_ui,
            plugin_ui::read_local_plugin_skills,
            plugin_data::plugin_storage_get,
            plugin_data::plugin_storage_set,
            plugin_data::plugin_storage_delete,
            plugin_data::plugin_storage_list,
            plugin_data::plugin_storage_clear,
            plugin_data::plugin_workspace_info,
            plugin_data::plugin_workspace_files,
            plugin_data::plugin_workspace_read_text,
            plugin_data::plugin_workspace_write_text,
            plugin_data::plugin_workspace_asset_base,
            plugin_data::plugin_workspace_agent_root,
            snapshot::plugin_capture_html,
            plugin_data::plugin_data_clear,
            github::plugin_github_status,
            github::plugin_github_workflows,
            github::plugin_github_runs,
            github::plugin_github_run,
            github::plugin_github_log,
            github::plugin_github_dispatch,
            github::plugin_github_rerun,
            github::plugin_github_cancel,
            github::plugin_github_open_run,
            github::plugin_github_pulls,
            github::plugin_github_pull,
            github::plugin_github_issues,
            github::plugin_github_issue,
            github::plugin_github_branches,
            github::plugin_github_open_path,
            get_app_state,
            set_app_state,
            detect_local_agents,
            lsp::lsp_open_file,
            lsp::lsp_diagnostics,
            lsp::lsp_hover,
            lsp::lsp_definition,
            lsp::lsp_shutdown,
            terminal::terminal_start,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_stop,
            guide::guide_ask,
            acp::agent_probe,
            acp::agent_providers,
            acp::agent_new_session,
            acp::agent_load_session,
            acp::agent_set_config,
            acp::agent_prompt,
            acp::agent_cancel,
            acp::agent_close,
            acp::agent_delete_session,
            acp::agent_set_session_grants,
            acp::agent_answer_elicitation,
            acp::agent_answer_permission,
            acp::agent_ask,
            acp::agent_store_get,
            acp::agent_store_set,
            acp::agent_resolve_folder,
            acp::agent_history_list,
            acp::agent_history_get,
            acp::agent_history_save,
            acp::agent_history_set_active,
            acp::agent_history_delete,
            acp::reading_models,
            acp::reading_run_start,
            acp::reading_run_poll,
            acp::reading_run_cancel,
            reading::reading_digest,
            reading::reading_store_get,
            reading::reading_store_set,
            reading::reading_checkpoint_get,
            reading::reading_checkpoint_set,
            reading::reading_checkpoint_clear,
            reading::narration_store_get,
            reading::narration_store_set,
            vcs::read_change_set,
            vcs::read_history,
            vcs::read_commit_detail,
            vcs::read_commit_file_diff
        ])
        .on_page_load(|_webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                && std::env::var_os("LANTERN_SMOKE").is_some()
            {
                eprintln!("LANTERN_PAGE_LOADED");
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Lantern");
    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            app_handle.state::<terminal::TerminalManager>().stop_session();
            app_handle.state::<lsp::LspManager>().shutdown_all();
            app_handle.state::<acp::AgentManager>().stop_all();
            app_handle.state::<acp::ReadingRunManager>().stop_all();
            acp::stop_all_ask_sessions();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compact_graph_keeps_only_used_fields_and_drops_nulls() {
        let full = serde_json::json!({
            "meta": { "version": 1, "nodeCount": 1, "edgeCount": 1, "languages": ["python"], "scopes": [{ "prefix": "app" }] },
            "nodes": [
                { "id": "app/a.py", "name": "a.py", "kind": "file", "path": "app/a.py", "span": "L1-L9", "signature": null, "exported": true, "origin": "ast", "body_hash": "abc", "chars": 42, "summary_state": "pending", "summary": null, "crux": null },
                { "id": "app/a.py#f", "name": "f", "kind": "function", "path": "app/a.py", "span": "L2-L4", "signature": "def f()", "owner": "app/a.py" }
            ],
            "edges": [
                { "source": "app/a.py", "target": "app/a.py#f", "relation": "contains", "confidence": "extracted" }
            ]
        });
        let compact = compact_graph_value(&full);
        let node = &compact["nodes"][0];
        assert_eq!(node["id"], "app/a.py");
        assert_eq!(node["body_hash"], "abc");
        assert!(node.get("signature").is_none(), "null signature must be dropped");
        for dropped in ["chars", "summary_state", "origin", "exported", "summary", "crux", "owner"] {
            assert!(node.get(dropped).is_none(), "{dropped} should not be in the compact node");
        }
        assert_eq!(compact["nodes"][1]["signature"], "def f()");
        assert!(compact["edges"][0].get("confidence").is_none());
        assert_eq!(compact["meta"]["languages"][0], "python");
        assert!(compact["meta"].get("scopes").is_none());
    }

    #[test]
    fn language_mapping_is_stable() {
        assert_eq!(language_for_path("apps/api/main.py"), "python");
        assert_eq!(language_for_path("apps/web/src/App.tsx"), "typescript");
        assert_eq!(language_for_path("README.md"), "markdown");
        assert_eq!(language_for_path("Dockerfile"), "plaintext");
    }

    #[test]
    fn repository_path_expands_home() {
        let expanded = expand_repo_path("~");
        assert!(expanded.is_ok());
        assert!(expanded.unwrap().is_dir());
    }

    fn smoke_repo() -> Option<PathBuf> {
        let raw = std::env::var("LANTERN_SMOKE_REPO").unwrap_or_else(|_| "~/Developer/storyroom".into());
        let path = expand_repo_path(&raw).ok()?;
        if path.join(".trail").join("cache").join(".graph").join("wiring.json").is_file() {
            Some(path)
        } else {
            None
        }
    }

    #[test]
    fn storyroom_snapshot_and_read_are_real() {
        let Some(root) = smoke_repo() else {
            eprintln!("Skipping Story Room smoke: no Trail code map at LANTERN_SMOKE_REPO or ~/Developer/storyroom");
            return;
        };
        let snapshot = open_repo_blocking(root.to_string_lossy().to_string()).expect("open_repo should succeed");
        assert_eq!(snapshot.repo_name, root.file_name().unwrap().to_string_lossy());
        assert!(snapshot.code_map.trail_available, "expected trail CLI to resolve");
        assert!(matches!(snapshot.code_map.status.as_str(), "in_sync" | "behind"));
        assert!(snapshot.code_map.nodes > 100);
        assert!(snapshot.code_map.edges > 100);
        assert_eq!(snapshot.code_map.graph_stamp.as_deref().map(str::len), Some(16));
        let graph = snapshot.graph.as_ref().expect("graph");
        let first_node = graph.get("nodes").and_then(|value| value.as_array()).and_then(|nodes| nodes.first()).expect("node");
        assert!(first_node.get("id").is_some());
        assert!(first_node.get("chars").is_none(), "compact projection must drop chars");
        assert!(first_node.get("summary_state").is_none(), "compact projection must drop summary_state");
        let again = open_repo_blocking(root.to_string_lossy().to_string()).expect("second open_repo");
        assert_eq!(again.code_map.graph_stamp, snapshot.code_map.graph_stamp);
        assert_eq!(again.code_map.nodes, snapshot.code_map.nodes);
        assert!(!snapshot.repo_files.is_empty());
        assert!(snapshot.repo_files.iter().any(|file| file == "README.md"));
        assert!(snapshot.repo_files.iter().all(|file| !file.starts_with("tests/__pycache__")));

        let file = read_repo_file_blocking(
            root.to_string_lossy().to_string(),
            "apps/api/storyroom_api/main.py".into(),
        )
        .expect("read_repo_file should read a real source file");
        assert_eq!(file.language, "python");
        assert!(file.line_count > 50);
        assert!(file.text.contains("FastAPI"));
    }

    #[test]
    fn read_repo_file_rejects_escape_and_missing_files() {
        let Some(root) = smoke_repo() else { return };
        let root_string = root.to_string_lossy().to_string();
        let escape = read_repo_file_blocking(root_string.clone(), "../Cargo.toml".into());
        assert!(escape.is_err(), "parent traversal must be rejected");
        let absolute = read_repo_file_blocking(root_string.clone(), "/etc/passwd".into());
        assert!(absolute.is_err(), "absolute paths must stay inside the repo");
        let missing = read_repo_file_blocking(root_string, "does/not/exist.py".into());
        assert!(missing.is_err());
    }

    #[test]
    fn local_agent_detection_is_deterministic() {
        let found = detect_local_agents_blocking();
        assert!(found.iter().all(|name| matches!(name.as_str(), "opencode" | "codex" | "claude")));
    }

    #[test]
    fn long_lived_child_process_probe() {
        let mut child = Command::new("/bin/sh")
            .args(["-c", "sleep 30"])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .expect("spawn long-lived child process");
        std::thread::sleep(std::time::Duration::from_millis(150));
        let alive = child.try_wait().expect("try_wait on child").is_none();
        let _ = child.kill();
        let _ = child.wait();
        assert!(alive, "long-lived child should stay alive until killed");
    }

    #[test]
    fn pty_probe_through_system_script() {
        let output = Command::new("/usr/bin/script")
            .args(["-q", "/dev/null", "/bin/sh", "-c", "echo PTY_OK"])
            .output()
            .expect("spawn PTY probe via /usr/bin/script");
        assert!(output.status.success());
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        assert!(
            stdout.contains("PTY_OK") || stderr.contains("PTY_OK"),
            "PTY probe should produce PTY_OK output"
        );
    }
}
