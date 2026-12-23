use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

mod acp;
mod guide;
mod lsp;
pub mod plugin_host;
mod reading;
mod terminal;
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

fn resolve_trail() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("LANTERN_TRAIL_BIN") {
        let candidate = PathBuf::from(explicit);
        if is_executable_file(&candidate) {
            return Some(candidate);
        }
    }
    let mut candidates: Vec<PathBuf> = path_dirs().iter().map(|dir| dir.join("trail")).collect();
    candidates.extend(extra_bin_dirs().iter().map(|dir| dir.join("trail")));
    candidates.into_iter().find(|candidate| is_executable_file(candidate))
}

fn env_with_trail_path(trail: &Path) -> String {
    let mut parts: Vec<PathBuf> = Vec::new();
    if let Some(parent) = trail.parent() {
        parts.push(parent.to_path_buf());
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

    let Some(trail) = resolve_trail() else {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "Trail CLI not found. Install Trail, make it available on PATH, then try again.".into(),
            false,
        ));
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
    let Ok(raw) = fs::read(&wiring_path) else {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "No readable Trail code map at .trail/cache/.graph/wiring.json. Run trail build or choose another repository.".into(),
            true,
        ));
    };
    let Ok(graph) = serde_json::from_slice::<serde_json::Value>(&raw) else {
        return Ok(unavailable_snapshot(
            &root, repo_name, branch, repo_files, working_tree_changes,
            "The Trail code map at .trail/cache/.graph/wiring.json could not be parsed.".into(),
            true,
        ));
    };
    let nodes = graph.get("nodes").and_then(|value| value.as_array());
    let edges = graph.get("edges").and_then(|value| value.as_array());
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
    let graph_stamp = full_hex.chars().take(16).collect::<String>();

    Ok(RepoSnapshot {
        repo_path: root.to_string_lossy().to_string(),
        repo_name,
        branch,
        repo_files,
        working_tree_changes,
        code_map: CodeMapState {
            status: if in_sync { "in_sync".into() } else { "behind".into() },
            nodes: nodes.len(),
            edges: edges.len(),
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
    let Some(trail) = resolve_trail() else {
        return Err("Trail CLI not found. Install Trail and try again.".into());
    };
    let output = Command::new(&trail)
        .arg("build")
        .current_dir(&root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", env_with_trail_path(&trail))
        .output()
        .map_err(|error| format!("Could not start trail build: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        return Err(format!("trail build failed: {detail}"));
    }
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
            acp::agent_new_session,
            acp::agent_load_session,
            acp::agent_set_config,
            acp::agent_prompt,
            acp::agent_cancel,
            acp::agent_close,
            acp::agent_ask,
            acp::agent_store_get,
            acp::agent_store_set,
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
        assert!(snapshot.graph.is_some());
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
