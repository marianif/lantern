use serde::Serialize;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::http::{Request, Response, StatusCode};
use tauri::AppHandle;

pub const PLUGIN_ASSET_SCHEME: &str = "lantern-asset";

const STORAGE_MAX_TOTAL_BYTES: usize = 1024 * 1024;
const STORAGE_MAX_VALUE_BYTES: usize = 256 * 1024;
const STORAGE_MAX_KEYS: usize = 200;
const STORAGE_KEY_MAX_CHARS: usize = 128;
const MAX_WORKSPACE_FILES: usize = 5000;
const MAX_WORKSPACE_DEPTH: usize = 8;
const MAX_WORKSPACE_READ_BYTES: u64 = 1024 * 1024;
const MAX_WORKSPACE_WRITE_BYTES: usize = 1024 * 1024;
const MAX_ASSET_BYTES: u64 = 4 * 1024 * 1024;
const MAX_ASSET_TOKENS: usize = 64;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceGrantInfo {
    pub granted: bool,
    pub missing: bool,
    pub read: bool,
    pub write: bool,
    pub path: Option<String>,
    pub name: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFileEntry {
    pub path: String,
    pub size: u64,
    pub mtime: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFiles {
    pub files: Vec<WorkspaceFileEntry>,
    pub truncated: bool,
}

#[derive(Clone, Debug)]
struct AssetRoot {
    root: PathBuf,
    web: bool,
    /// Declared network hosts for web artifacts (`Some(vec!["*"])` = wildcard, `None` = no external hosts).
    hosts: Option<Vec<String>>,
}

fn asset_roots() -> &'static Mutex<HashMap<String, AssetRoot>> {
    static ROOTS: OnceLock<Mutex<HashMap<String, AssetRoot>>> = OnceLock::new();
    ROOTS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Scope key (plugin id + repo root + web + network declaration) -> asset token.
fn plugin_asset_tokens() -> &'static Mutex<HashMap<String, String>> {
    static TOKENS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    TOKENS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Insertion order of registered asset tokens (oldest first) for deterministic FIFO eviction.
fn asset_token_order() -> &'static Mutex<VecDeque<String>> {
    static ORDER: OnceLock<Mutex<VecDeque<String>>> = OnceLock::new();
    ORDER.get_or_init(|| Mutex::new(VecDeque::new()))
}

fn validate_plugin_id(id: &str) -> Result<(), String> {
    if id.len() < 2 || id.len() > 48 {
        return Err("Invalid plugin id.".into());
    }
    let bytes = id.as_bytes();
    if !(bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit()) {
        return Err("Invalid plugin id.".into());
    }
    if !bytes.iter().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-') {
        return Err("Invalid plugin id.".into());
    }
    Ok(())
}

fn canonical_repo_root(raw_repo: &str) -> Result<PathBuf, String> {
    let trimmed = raw_repo.trim();
    if trimmed.is_empty() {
        return Err("No repository is open.".into());
    }
    let expanded = crate::expand_repo_path(trimmed).map_err(|_| "The open repository is no longer available.".to_string())?;
    let canonical = fs::canonicalize(&expanded).map_err(|_| "The open repository is no longer available.".to_string())?;
    if !canonical.is_dir() {
        return Err("The open repository is not a folder.".into());
    }
    Ok(canonical)
}

pub(crate) fn ensure_child_dir(parent: &Path, name: &str, label: &str) -> Result<PathBuf, String> {
    let target = parent.join(name);
    match fs::symlink_metadata(&target) {
        Ok(meta) => {
            if meta.file_type().is_symlink() {
                return Err(format!("{label} cannot be a symbolic link."));
            }
            if !meta.is_dir() {
                return Err(format!("{label} is not a folder."));
            }
            let canonical = fs::canonicalize(&target).map_err(|_| format!("Could not resolve {label}."))?;
            if !canonical.starts_with(parent) {
                return Err(format!("{label} is outside the repository."));
            }
            Ok(canonical)
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            fs::create_dir(&target).map_err(|_| format!("Could not create {label}."))?;
            let canonical = fs::canonicalize(&target).map_err(|_| format!("Could not resolve {label}."))?;
            if !canonical.starts_with(parent) {
                return Err(format!("{label} is outside the repository."));
            }
            Ok(canonical)
        }
        Err(_) => Err(format!("Could not read {label}.")),
    }
}

/// Keep `.lantern/.gitignore` containing `*` so plugin workspaces and data are never committed.
/// An existing file (or symlink) is never overwritten or followed.
fn ensure_lantern_gitignore(lantern: &Path) -> Result<(), String> {
    let target = lantern.join(".gitignore");
    match OpenOptions::new().write(true).create_new(true).open(&target) {
        Ok(mut file) => {
            file.write_all(b"*\n")
                .and_then(|_| file.flush())
                .map_err(|error| format!("Could not write .lantern/.gitignore: {error}"))
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        Err(error) => Err(format!("Could not create .lantern/.gitignore: {error}")),
    }
}

/// `<repo>/.lantern`: the internal folder where Lantern keeps plugin workspaces and data.
fn repository_lantern_dir(raw_repo: &str) -> Result<PathBuf, String> {
    let repo = canonical_repo_root(raw_repo)?;
    let lantern = ensure_child_dir(&repo, ".lantern", "The .lantern folder")?;
    ensure_lantern_gitignore(&lantern)?;
    Ok(lantern)
}

/// `<repo>/.lantern/<pluginId>`: the repository-scoped workspace root of one plugin.
pub(crate) fn repository_workspace_root(raw_repo: &str, plugin_id: &str) -> Result<PathBuf, String> {
    validate_plugin_id(plugin_id)?;
    let lantern = repository_lantern_dir(raw_repo)?;
    ensure_child_dir(&lantern, plugin_id, "The plugin workspace folder")
}

/// `<repo>/.lantern/plugin-data/<pluginId>.json`: repository-scoped plugin key/value storage.
fn repository_storage_path(raw_repo: &str, plugin_id: &str) -> Result<PathBuf, String> {
    validate_plugin_id(plugin_id)?;
    let lantern = repository_lantern_dir(raw_repo)?;
    let data_dir = ensure_child_dir(&lantern, "plugin-data", "The plugin data folder")?;
    let path = data_dir.join(format!("{plugin_id}.json"));
    if let Ok(meta) = fs::symlink_metadata(&path) {
        if meta.file_type().is_symlink() {
            return Err("Plugin storage cannot be a symbolic link.".into());
        }
    }
    Ok(path)
}

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

fn unique_temp_path(dir: &Path, base_name: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0);
    let count = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
    dir.join(format!(".{base_name}.tmp-{}-{count}-{nanos}", std::process::id()))
}

fn reject_symlink_target(path: &Path, what: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => Err(format!("{what} cannot be a symbolic link.")),
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not inspect {what}: {error}")),
    }
}

/// Symlink-safe atomic write: creates a unique temp file in the destination directory with
/// O_CREAT|O_EXCL (which fails on existing files, symlinks and dangling symlinks), writes and
/// syncs it, re-checks the destination, then renames it into place. The temp file is removed on
/// any failure.
pub(crate) fn write_atomic_bytes(path: &Path, bytes: &[u8], what: &str) -> Result<(), String> {
    let parent = path.parent().ok_or_else(|| format!("Could not resolve the folder for {what}."))?;
    if !parent.is_dir() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create folder for {what}: {error}"))?;
    }
    reject_symlink_target(path, what)?;
    let base_name = path.file_name().and_then(|name| name.to_str()).unwrap_or("file");
    let mut tmp_and_file = None;
    for _ in 0..32 {
        let tmp = unique_temp_path(parent, base_name);
        match OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Ok(file) => {
                tmp_and_file = Some((tmp, file));
                break;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Could not write {what}: {error}")),
        }
    }
    let Some((tmp, mut file)) = tmp_and_file else {
        return Err(format!("Could not create a temporary file for {what}."));
    };
    let write_result = file
        .write_all(bytes)
        .and_then(|_| file.flush())
        .and_then(|_| file.sync_all());
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Could not write {what}: {error}"));
    }
    let verify = fs::symlink_metadata(&tmp)
        .map(|meta| !meta.file_type().is_symlink() && meta.is_file())
        .unwrap_or(false);
    if !verify {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Could not verify the temporary file for {what}."));
    }
    if let Err(error) = reject_symlink_target(path, what) {
        let _ = fs::remove_file(&tmp);
        return Err(error);
    }
    fs::rename(&tmp, path).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        format!("Could not move {what} into place: {error}")
    })
}

fn write_atomic(path: &Path, payload: &str) -> Result<(), String> {
    write_atomic_bytes(path, payload.as_bytes(), "plugin data")
}

fn storage_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn lock_storage() -> std::sync::MutexGuard<'static, ()> {
    storage_lock().lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn validate_storage_key(key: &str) -> Result<(), String> {
    if key.is_empty() || key.chars().count() > STORAGE_KEY_MAX_CHARS || key.chars().any(|ch| ch.is_control()) {
        return Err(format!("Storage keys must be 1–{STORAGE_KEY_MAX_CHARS} characters without control characters."));
    }
    Ok(())
}

fn read_storage_map(path: &Path) -> Result<Map<String, Value>, String> {
    match fs::read_to_string(path) {
        Ok(text) => {
            if text.len() > STORAGE_MAX_TOTAL_BYTES + 16 * 1024 {
                return Err("Plugin storage is larger than 1 MB.".into());
            }
            match serde_json::from_str::<Value>(&text) {
                Ok(Value::Object(map)) => Ok(map),
                _ => Err("Plugin storage is unreadable.".into()),
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
        Err(error) => Err(format!("Could not read plugin storage: {error}")),
    }
}

fn write_storage_map(path: &Path, map: &Map<String, Value>) -> Result<(), String> {
    if map.len() > STORAGE_MAX_KEYS {
        return Err(format!("Plugin storage can keep at most {STORAGE_MAX_KEYS} keys."));
    }
    let payload = serde_json::to_string(&Value::Object(map.clone())).map_err(|error| format!("Could not encode plugin storage: {error}"))?;
    if payload.len() > STORAGE_MAX_TOTAL_BYTES {
        return Err("Plugin storage would exceed 1 MB.".into());
    }
    write_atomic(path, &(payload + "\n"))
}

fn storage_get_at(repo_path: &str, plugin_id: &str, key: &str) -> Result<Option<Value>, String> {
    validate_storage_key(key)?;
    let path = repository_storage_path(repo_path, plugin_id)?;
    let map = read_storage_map(&path)?;
    Ok(map.get(key).cloned())
}

fn storage_set_at(repo_path: &str, plugin_id: &str, key: &str, value: Value) -> Result<(), String> {
    validate_storage_key(key)?;
    let value_bytes = serde_json::to_string(&value).map_err(|error| format!("Could not encode stored value: {error}"))?.len();
    if value_bytes > STORAGE_MAX_VALUE_BYTES {
        return Err("A stored value is larger than 256 KB.".into());
    }
    let _guard = lock_storage();
    let path = repository_storage_path(repo_path, plugin_id)?;
    let mut map = read_storage_map(&path)?;
    map.insert(key.to_string(), value);
    write_storage_map(&path, &map)
}

fn storage_delete_at(repo_path: &str, plugin_id: &str, key: &str) -> Result<(), String> {
    validate_storage_key(key)?;
    let _guard = lock_storage();
    let path = repository_storage_path(repo_path, plugin_id)?;
    let mut map = read_storage_map(&path)?;
    if map.remove(key).is_none() {
        return Ok(());
    }
    write_storage_map(&path, &map)
}

fn storage_list_at(repo_path: &str, plugin_id: &str) -> Result<Vec<String>, String> {
    let path = repository_storage_path(repo_path, plugin_id)?;
    let map = read_storage_map(&path)?;
    let mut keys: Vec<String> = map.keys().cloned().collect();
    keys.sort();
    Ok(keys)
}

fn storage_clear_at(repo_path: &str, plugin_id: &str) -> Result<(), String> {
    let _guard = lock_storage();
    let path = repository_storage_path(repo_path, plugin_id)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not clear plugin storage: {error}")),
    }
}

/// Run a blocking filesystem helper off the main thread.
async fn run_blocking<T, F>(task: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|error| format!("Background task failed: {error}"))?
}

#[tauri::command]
pub async fn plugin_storage_get(app: AppHandle, plugin_id: String, key: String, repo_path: String) -> Result<Option<Value>, String> {
    drop(app);
    run_blocking(move || storage_get_at(&repo_path, &plugin_id, &key)).await
}

#[tauri::command]
pub async fn plugin_storage_set(app: AppHandle, plugin_id: String, key: String, value: Value, repo_path: String) -> Result<(), String> {
    drop(app);
    run_blocking(move || storage_set_at(&repo_path, &plugin_id, &key, value)).await
}

#[tauri::command]
pub async fn plugin_storage_delete(app: AppHandle, plugin_id: String, key: String, repo_path: String) -> Result<(), String> {
    drop(app);
    run_blocking(move || storage_delete_at(&repo_path, &plugin_id, &key)).await
}

#[tauri::command]
pub async fn plugin_storage_list(app: AppHandle, plugin_id: String, repo_path: String) -> Result<Vec<String>, String> {
    drop(app);
    run_blocking(move || storage_list_at(&repo_path, &plugin_id)).await
}

#[tauri::command]
pub async fn plugin_storage_clear(app: AppHandle, plugin_id: String, repo_path: String) -> Result<(), String> {
    drop(app);
    run_blocking(move || storage_clear_at(&repo_path, &plugin_id)).await
}

fn repo_workspace_info(raw_repo: &str, plugin_id: &str) -> Result<WorkspaceGrantInfo, String> {
    let root = repository_workspace_root(raw_repo, plugin_id)?;
    Ok(WorkspaceGrantInfo {
        granted: true,
        missing: false,
        read: true,
        write: true,
        name: Some(plugin_id.to_string()),
        path: Some(root.to_string_lossy().to_string()),
    })
}

#[tauri::command]
pub async fn plugin_workspace_info(app: AppHandle, plugin_id: String, repo_path: String) -> Result<WorkspaceGrantInfo, String> {
    drop(app);
    run_blocking(move || repo_workspace_info(&repo_path, &plugin_id)).await
}

#[tauri::command]
pub async fn plugin_data_clear(app: AppHandle, plugin_id: String, repo_path: String) -> Result<(), String> {
    drop(app);
    run_blocking(move || storage_clear_at(&repo_path, &plugin_id)).await
}

pub(crate) fn normalize_rel_path(raw: &str, allow_empty: bool) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        if allow_empty {
            return Ok(String::new());
        }
        return Err("A relative path is required.".into());
    }
    if trimmed.len() > 240 || trimmed.starts_with('/') || trimmed.contains('\\') || trimmed.contains('\0') {
        return Err("Invalid relative path.".into());
    }
    let mut parts: Vec<&str> = Vec::new();
    for part in trimmed.split('/') {
        if part.is_empty() || part == "." || part == ".." || part.chars().any(|ch| ch.is_control()) {
            return Err("Invalid relative path.".into());
        }
        parts.push(part);
    }
    if parts.len() > 12 {
        return Err("Path is too deep.".into());
    }
    Ok(parts.join("/"))
}

fn resolve_existing_dir(root: &Path, raw_subpath: &str) -> Result<PathBuf, String> {
    let rel = normalize_rel_path(raw_subpath, true)?;
    let candidate = if rel.is_empty() { root.to_path_buf() } else { root.join(&rel) };
    let canonical = fs::canonicalize(&candidate).map_err(|_| format!("Folder not found: {}", if rel.is_empty() { "." } else { &rel }))?;
    if !canonical.starts_with(root) {
        return Err("Folder is outside the workspace folder.".into());
    }
    if !canonical.is_dir() {
        return Err("Not a folder.".into());
    }
    Ok(canonical)
}

fn modified_millis(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| u64::try_from(duration.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

fn collect_workspace_files(root: &Path, dir: &Path, rel: &str, depth: usize, out: &mut Vec<WorkspaceFileEntry>, truncated: &mut bool) {
    if out.len() >= MAX_WORKSPACE_FILES {
        *truncated = true;
        return;
    }
    if depth > MAX_WORKSPACE_DEPTH {
        *truncated = true;
        return;
    }
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<fs::DirEntry> = read.flatten().collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        if out.len() >= MAX_WORKSPACE_FILES {
            *truncated = true;
            return;
        }
        let name_os = entry.file_name();
        let Some(name) = name_os.to_str() else {
            continue;
        };
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let child_rel = if rel.is_empty() { name.to_string() } else { format!("{rel}/{name}") };
        if meta.is_dir() {
            collect_workspace_files(root, &path, &child_rel, depth + 1, out, truncated);
        } else if meta.is_file() {
            out.push(WorkspaceFileEntry { path: child_rel, size: meta.len(), mtime: modified_millis(&meta) });
        }
    }
    let _ = root;
}

fn workspace_files_at(repo_path: &str, plugin_id: &str, subpath: &str) -> Result<WorkspaceFiles, String> {
    let root = repository_workspace_root(repo_path, plugin_id)?;
    let start = resolve_existing_dir(&root, subpath)?;
    let rel = normalize_rel_path(subpath, true)?;
    let mut files = Vec::new();
    let mut truncated = false;
    collect_workspace_files(&root, &start, &rel, 0, &mut files, &mut truncated);
    Ok(WorkspaceFiles { files, truncated })
}

fn workspace_read_text_at(repo_path: &str, plugin_id: &str, raw_path: &str) -> Result<String, String> {
    let root = repository_workspace_root(repo_path, plugin_id)?;
    let rel = normalize_rel_path(raw_path, false)?;
    let candidate = root.join(&rel);
    let canonical = fs::canonicalize(&candidate).map_err(|_| format!("File not found: {rel}"))?;
    if !canonical.starts_with(&root) {
        return Err("File is outside the workspace folder.".into());
    }
    let meta = fs::metadata(&canonical).map_err(|_| format!("File not found: {rel}"))?;
    if !meta.is_file() {
        return Err("Not a file.".into());
    }
    if meta.len() > MAX_WORKSPACE_READ_BYTES {
        return Err("File is larger than 1 MB.".into());
    }
    let bytes = fs::read(&canonical).map_err(|_| format!("Could not read file: {rel}"))?;
    if bytes.contains(&0) {
        return Err("Binary files cannot be read as text.".into());
    }
    String::from_utf8(bytes).map_err(|_| "File is not valid UTF-8 text.".to_string())
}

fn workspace_write_text_at(repo_path: &str, plugin_id: &str, raw_path: &str, text: &str) -> Result<(), String> {
    let root = repository_workspace_root(repo_path, plugin_id)?;
    if text.len() > MAX_WORKSPACE_WRITE_BYTES {
        return Err("Text is larger than 1 MB.".into());
    }
    let rel = normalize_rel_path(raw_path, false)?;
    let parts: Vec<&str> = rel.split('/').collect();
    let mut current = root.clone();
    for part in &parts[..parts.len() - 1] {
        current = ensure_child_dir(&current, part, "The workspace folder")?;
    }
    let last = parts.last().copied().unwrap_or("");
    let target = current.join(last);
    if let Ok(meta) = fs::symlink_metadata(&target) {
        if meta.file_type().is_symlink() {
            return Err("Path leaves the workspace folder.".into());
        }
        if !meta.is_file() {
            return Err("Not a file.".into());
        }
    }
    write_atomic_bytes(&target, text.as_bytes(), "file")
}

#[tauri::command]
pub async fn plugin_workspace_files(app: AppHandle, plugin_id: String, subpath: Option<String>, repo_path: String) -> Result<WorkspaceFiles, String> {
    drop(app);
    run_blocking(move || workspace_files_at(&repo_path, &plugin_id, subpath.as_deref().unwrap_or(""))).await
}

#[tauri::command]
pub async fn plugin_workspace_read_text(app: AppHandle, plugin_id: String, path: String, repo_path: String) -> Result<String, String> {
    drop(app);
    run_blocking(move || workspace_read_text_at(&repo_path, &plugin_id, &path)).await
}

#[tauri::command]
pub async fn plugin_workspace_write_text(app: AppHandle, plugin_id: String, path: String, text: String, repo_path: String) -> Result<(), String> {
    drop(app);
    run_blocking(move || workspace_write_text_at(&repo_path, &plugin_id, &path, &text)).await
}

/// Normalize a plugin's declared network permission for a web-enabled artifact.
/// `None` keeps the legacy wildcard behaviour; an explicit empty/invalid list grants no hosts.
fn normalize_network_hosts(web: bool, network: Option<&[String]>) -> Option<Vec<String>> {
    if !web {
        return None;
    }
    let Some(list) = network else {
        return Some(vec!["*".to_string()]);
    };
    let mut hosts: Vec<String> = Vec::new();
    for raw in list {
        let host = raw.trim().to_ascii_lowercase();
        if host == "*" {
            return Some(vec!["*".to_string()]);
        }
        if host.is_empty() {
            continue;
        }
        let bytes = host.as_bytes();
        let first_ok = bytes.first().is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit());
        let last_ok = bytes.last().is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit());
        let body_ok = bytes
            .iter()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'.' || *byte == b'-');
        if !(first_ok && last_ok && body_ok) {
            continue;
        }
        if !hosts.contains(&host) {
            hosts.push(host);
        }
    }
    if hosts.is_empty() {
        None
    } else {
        Some(hosts)
    }
}

fn network_scope_key(web: bool, hosts: Option<&[String]>) -> String {
    if !web {
        return "static".to_string();
    }
    match hosts {
        Some(list) if list.iter().any(|host| host == "*") => "*".to_string(),
        Some(list) => list.join(","),
        None => String::new(),
    }
}

fn asset_scope_key(plugin_id: &str, root: &Path, web: bool, hosts: Option<&[String]>) -> String {
    format!(
        "{plugin_id}\0{}\0{}\0{}",
        root.to_string_lossy(),
        if web { "web" } else { "static" },
        network_scope_key(web, hosts)
    )
}

fn make_asset_token(plugin_id: &str, root: &Path, web: bool, hosts: Option<&[String]>) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"asset\0");
    hasher.update(plugin_id.as_bytes());
    hasher.update([0]);
    hasher.update(root.to_string_lossy().as_bytes());
    if web {
        hasher.update(b"\0web");
        hasher.update(network_scope_key(web, hosts).as_bytes());
    } else {
        hasher.update(b"\0static");
    }
    let digest = hasher.finalize();
    let mut token = String::with_capacity(32);
    for byte in digest.iter().take(16) {
        token.push_str(&format!("{byte:02x}"));
    }
    token
}

fn asset_base_for(token: &str) -> String {
    if cfg!(target_os = "windows") {
        format!("http://{PLUGIN_ASSET_SCHEME}.localhost/{token}/")
    } else {
        format!("{PLUGIN_ASSET_SCHEME}://localhost/{token}/")
    }
}

fn register_asset_root(scope: String, token: String, entry: AssetRoot) {
    // Lock order: tokens -> order -> roots (roots alone is read by the request handler).
    if let Ok(mut tokens) = plugin_asset_tokens().lock() {
        if tokens.get(&scope).map(|existing| existing.as_str()) != Some(token.as_str()) {
            tokens.insert(scope, token.clone());
            if let Ok(mut order) = asset_token_order().lock() {
                if !order.contains(&token) {
                    order.push_back(token.clone());
                }
            }
        }
        if let Ok(mut roots) = asset_roots().lock() {
            while roots.len() >= MAX_ASSET_TOKENS && !roots.contains_key(&token) {
                let oldest = asset_token_order()
                    .lock()
                    .ok()
                    .and_then(|mut order| order.pop_front());
                let Some(oldest) = oldest else {
                    break;
                };
                roots.remove(&oldest);
                tokens.retain(|_, value| value != &oldest);
            }
            roots.insert(token, entry);
        }
    }
}

pub fn workspace_asset_base_with_network(plugin_id: &str, web: bool, network: Option<&[String]>, repo_path: &str) -> Result<Option<String>, String> {
    let root = repository_workspace_root(repo_path, plugin_id)?;
    let hosts = normalize_network_hosts(web, network);
    let token = make_asset_token(plugin_id, &root, web, hosts.as_deref());
    let scope = asset_scope_key(plugin_id, &root, web, hosts.as_deref());
    register_asset_root(scope, token.clone(), AssetRoot { root, web, hosts });
    Ok(Some(asset_base_for(&token)))
}

#[allow(dead_code)]
pub fn plugin_workspace_asset_base_for(app: &AppHandle, plugin_id: &str, web: bool, network: Option<&[String]>, repo_path: &str) -> Result<Option<String>, String> {
    let _ = app;
    workspace_asset_base_with_network(plugin_id, web, network, repo_path)
}

#[tauri::command]
pub async fn plugin_workspace_asset_base(
    app: AppHandle,
    plugin_id: String,
    web: Option<bool>,
    network: Option<Vec<String>>,
    repo_path: String,
) -> Result<Option<String>, String> {
    drop(app);
    run_blocking(move || workspace_asset_base_with_network(&plugin_id, web.unwrap_or(false), network.as_deref(), &repo_path)).await
}

/// Resolve the repository-scoped workspace root (or its declared agent subfolder), creating it on demand.
/// The Agent chat for that plugin receives this folder as its only writable root.
fn workspace_agent_root_at(repo_path: &str, plugin_id: &str, folder: Option<&str>) -> Result<String, String> {
    let root = repository_workspace_root(repo_path, plugin_id)?;
    let Some(raw_folder) = folder else {
        return Ok(root.to_string_lossy().to_string());
    };
    let trimmed = raw_folder.trim();
    if trimmed.is_empty() {
        return Ok(root.to_string_lossy().to_string());
    }
    let rel = normalize_rel_path(trimmed, false)?;
    let parts: Vec<&str> = rel.split('/').collect();
    if parts.len() > 4 {
        return Err("Agent folder is too deep.".into());
    }
    let mut current = root;
    for part in parts {
        current = ensure_child_dir(&current, part, "The agent folder")?;
    }
    Ok(current.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn plugin_workspace_agent_root(app: AppHandle, plugin_id: String, folder: Option<String>, repo_path: String) -> Result<String, String> {
    drop(app);
    run_blocking(move || workspace_agent_root_at(&repo_path, &plugin_id, folder.as_deref())).await
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'%' => {
                if index + 2 >= bytes.len() {
                    return None;
                }
                let hi = (bytes[index + 1] as char).to_digit(16)?;
                let lo = (bytes[index + 2] as char).to_digit(16)?;
                out.push(((hi << 4) | lo) as u8);
                index += 3;
            }
            byte => {
                out.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

fn decode_asset_rel(raw: &str) -> Option<String> {
    if raw.is_empty() || raw.contains('\\') || raw.contains('\0') {
        return None;
    }
    let mut parts: Vec<String> = Vec::new();
    for segment in raw.split('/') {
        if segment.is_empty() {
            continue;
        }
        let decoded = percent_decode(segment)?;
        if decoded.is_empty() || decoded == "." || decoded == ".." || decoded.contains('/') || decoded.contains('\\') || decoded.contains('\0') {
            return None;
        }
        parts.push(decoded);
    }
    if parts.is_empty() || parts.len() > 16 {
        return None;
    }
    Some(parts.join("/"))
}

fn asset_origin() -> &'static str {
    if cfg!(target_os = "windows") {
        "http://lantern-asset.localhost"
    } else {
        "lantern-asset://localhost"
    }
}

fn asset_csp(token: &str) -> String {
    let scope = format!("{}/{token}/", asset_origin());
    format!(
        "sandbox; default-src 'none'; style-src {scope} 'unsafe-inline'; img-src {scope} data: blob:; font-src {scope} data:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    )
}

/// CSP source expressions derived from declared hosts: wildcard => `https:`, host list => `https://host`.
fn declared_network_sources(hosts: Option<&[String]>) -> Option<String> {
    let hosts = hosts?;
    if hosts.is_empty() {
        return None;
    }
    if hosts.iter().any(|host| host == "*") {
        return Some("https:".to_string());
    }
    Some(hosts.iter().map(|host| format!("https://{host}")).collect::<Vec<_>>().join(" "))
}

/// Web-enabled artifact CSP: scripts, forms and external https assets (fonts, CDN styles/images)
/// are limited to the hosts declared by the plugin; the frame stays sandboxed and opaque.
fn asset_web_csp(token: &str, hosts: Option<&[String]>) -> String {
    let scope = format!("{}/{token}/", asset_origin());
    let declared = declared_network_sources(hosts).unwrap_or_else(|| "'none'".to_string());
    let external = if declared == "'none'" { String::new() } else { format!(" {declared}") };
    format!(
        "sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src {scope} 'unsafe-inline' 'unsafe-eval'{external}; style-src {scope} 'unsafe-inline'{external}; img-src {scope} data: blob:{external}; font-src {scope} data:{external}; media-src {scope} data: blob:{external}; connect-src {scope}{external}; frame-src {declared}; object-src 'none'; base-uri 'none'; form-action {declared}"
    )
}

fn asset_csp_for(token: &str, web: bool, hosts: Option<&[String]>) -> String {
    if web {
        asset_web_csp(token, hosts)
    } else {
        asset_csp(token)
    }
}

fn serve_asset_from_with_hosts(root: &Path, token: &str, rel_raw: &str, web: bool, hosts: Option<&[String]>) -> Response<Vec<u8>> {
    let Some(rel) = decode_asset_rel(rel_raw) else {
        return crate::plugin_ui::error_response(StatusCode::BAD_REQUEST, "Invalid workspace asset path.");
    };
    let candidate = root.join(&rel);
    let Ok(canonical) = fs::canonicalize(&candidate) else {
        return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not found.");
    };
    if !canonical.starts_with(root) {
        return crate::plugin_ui::error_response(StatusCode::FORBIDDEN, "Workspace asset is outside the workspace folder.");
    }
    let meta = match fs::metadata(&canonical) {
        Ok(meta) if meta.is_file() => meta,
        _ => return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not found."),
    };
    if meta.len() > MAX_ASSET_BYTES {
        return crate::plugin_ui::error_response(StatusCode::PAYLOAD_TOO_LARGE, "Workspace asset is larger than 4 MB.");
    }
    let bytes = match fs::read(&canonical) {
        Ok(bytes) => bytes,
        Err(_) => return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not readable."),
    };
    let content_type = crate::plugin_ui::content_type_for(&canonical);
    let csp = if content_type.starts_with("text/html") { Some(asset_csp_for(token, web, hosts)) } else { None };
    crate::plugin_ui::response_with(StatusCode::OK, content_type, bytes, csp.as_deref())
}

#[cfg(test)]
fn serve_asset_from(root: &Path, token: &str, rel_raw: &str, web: bool) -> Response<Vec<u8>> {
    let legacy_hosts = if web { Some(vec!["*".to_string()]) } else { None };
    serve_asset_from_with_hosts(root, token, rel_raw, web, legacy_hosts.as_deref())
}

/// Tauri custom-protocol handler for read-only workspace assets shown inside UI plugin previews.
pub fn handle_asset_request(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let method = request.method().as_str();
    if method != "GET" && method != "HEAD" {
        return crate::plugin_ui::error_response(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed.");
    }
    let trimmed = request.uri().path().trim_start_matches('/');
    let mut parts = trimmed.splitn(2, '/');
    let token = percent_decode(parts.next().unwrap_or("")).unwrap_or_default();
    let rel = parts.next().unwrap_or("");
    if token.is_empty() {
        return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not found.");
    }
    let root = asset_roots().lock().ok().and_then(|roots| roots.get(&token).cloned());
    let Some(entry) = root else {
        return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not found.");
    };
    serve_asset_from_with_hosts(&entry.root, &token, rel, entry.web, entry.hosts.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TempDir {
        root: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let unique = SystemTime::now().duration_since(UNIX_EPOCH).map(|value| value.as_nanos()).unwrap_or(0);
            let root = std::env::temp_dir().join(format!("lantern-pdata-{label}-{}-{unique}", std::process::id()));
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn repo_dir(temp: &TempDir, name: &str) -> String {
        let repo = temp.root.join(name);
        fs::create_dir_all(&repo).unwrap();
        fs::canonicalize(&repo).unwrap().to_string_lossy().to_string()
    }

    #[test]
    fn storage_lives_in_the_repo_and_enforces_quotas() {
        let temp = TempDir::new("storage");
        let repo_a = repo_dir(&temp, "repo-a");
        let repo_b = repo_dir(&temp, "repo-b");
        assert_eq!(storage_get_at(&repo_a, "workspace-demo", "layout").unwrap(), None);
        storage_set_at(&repo_a, "workspace-demo", "layout", serde_json::json!({ "x": 1, "y": 2 })).unwrap();
        assert_eq!(storage_get_at(&repo_a, "workspace-demo", "layout").unwrap(), Some(serde_json::json!({ "x": 1, "y": 2 })));
        let stored = Path::new(&repo_a).join(".lantern/plugin-data/workspace-demo.json");
        assert!(stored.is_file(), "storage file lives inside .lantern/plugin-data in the repo");
        assert_eq!(storage_get_at(&repo_b, "workspace-demo", "layout").unwrap(), None, "another repo has its own storage");
        storage_set_at(&repo_a, "workspace-demo", "second", Value::String("two".into())).unwrap();
        assert_eq!(storage_list_at(&repo_a, "workspace-demo").unwrap(), vec!["layout".to_string(), "second".to_string()]);
        storage_delete_at(&repo_a, "workspace-demo", "layout").unwrap();
        assert_eq!(storage_get_at(&repo_a, "workspace-demo", "layout").unwrap(), None);
        assert!(storage_set_at(&repo_a, "workspace-demo", "big", Value::String("x".repeat(260 * 1024))).unwrap_err().contains("256 KB"));
        let mut error = String::new();
        for index in 0..250 {
            if let Err(message) = storage_set_at(&repo_a, "workspace-demo", &format!("key-{index}"), Value::String("v".into())) {
                error = message;
                break;
            }
        }
        assert!(error.contains("200") || error.contains("1 MB"), "unexpected quota error: {error}");
        assert!(storage_get_at(&repo_a, "../escape", "key").is_err());
        assert!(storage_set_at(&repo_a, "workspace-demo", "", Value::Bool(true)).is_err());
        assert!(storage_set_at(&repo_a, "workspace-demo", "bad\nkey", Value::Bool(true)).is_err());
        storage_clear_at(&repo_a, "workspace-demo").unwrap();
        assert_eq!(storage_list_at(&repo_a, "workspace-demo").unwrap(), Vec::<String>::new());
        assert!(!stored.exists());
        assert!(Path::new(&repo_a).join(".lantern/plugin-data").is_dir());
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            let outside = temp.root.join("outside-storage");
            fs::create_dir_all(&outside).unwrap();
            let repo_c = repo_dir(&temp, "repo-c");
            symlink(&outside, Path::new(&repo_c).join(".lantern")).unwrap();
            assert!(storage_set_at(&repo_c, "workspace-demo", "k", Value::Bool(true)).is_err());
            assert!(!outside.join("plugin-data").exists());
        }
    }

    #[test]
    fn workspace_is_scoped_to_the_open_repo_and_blocks_escapes() {
        let temp = TempDir::new("workspace");
        let repo_a = repo_dir(&temp, "repo-a");
        let repo_b = repo_dir(&temp, "repo-b");
        let outside = temp.root.join("outside");
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.txt"), "secret").unwrap();
        let info = repo_workspace_info(&repo_a, "workspace-demo").unwrap();
        assert!(info.granted && info.write && info.read);
        let root_a = Path::new(&repo_a).join(".lantern/workspace-demo");
        assert_eq!(info.path.as_deref(), Some(root_a.to_string_lossy().as_ref()));
        workspace_write_text_at(&repo_a, "workspace-demo", "screens/new.html", "<h1>New</h1>").unwrap();
        assert_eq!(fs::read_to_string(root_a.join("screens/new.html")).unwrap(), "<h1>New</h1>");
        assert_eq!(workspace_read_text_at(&repo_a, "workspace-demo", "screens/new.html").unwrap(), "<h1>New</h1>");
        workspace_write_text_at(&repo_a, "workspace-demo", "screens/new.html", "<h1>Updated</h1>").unwrap();
        assert_eq!(workspace_read_text_at(&repo_a, "workspace-demo", "screens/new.html").unwrap(), "<h1>Updated</h1>");
        let files = workspace_files_at(&repo_a, "workspace-demo", "").unwrap();
        let paths: Vec<&str> = files.files.iter().map(|file| file.path.as_str()).collect();
        assert_eq!(paths, vec!["screens/new.html"]);
        assert!(files.files[0].mtime > 0, "workspace file entries carry an epoch-millisecond mtime");
        let other = workspace_files_at(&repo_b, "workspace-demo", "").unwrap();
        assert!(other.files.is_empty(), "another repo starts with an empty workspace");
        assert!(workspace_read_text_at(&repo_b, "workspace-demo", "screens/new.html").is_err());

        assert!(workspace_read_text_at(&repo_a, "workspace-demo", "../repo-b/.lantern/workspace-demo/x").is_err());
        assert!(workspace_read_text_at(&repo_a, "workspace-demo", "/etc/passwd").is_err());
        assert!(workspace_files_at(&repo_a, "workspace-demo", "../outside").is_err());
        assert!(workspace_write_text_at(&repo_a, "workspace-demo", "../outside/escape.txt", "no").is_err());
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(outside.join("secret.txt"), root_a.join("link.txt")).unwrap();
            assert!(workspace_read_text_at(&repo_a, "workspace-demo", "link.txt").is_err());
            symlink(&outside, root_a.join("escape-dir")).unwrap();
            assert!(workspace_write_text_at(&repo_a, "workspace-demo", "escape-dir/new.txt", "no").is_err());
            let listed = workspace_files_at(&repo_a, "workspace-demo", "").unwrap();
            assert!(!listed.files.iter().any(|file| file.path == "link.txt" || file.path.starts_with("escape-dir/")));

            let repo_c = repo_dir(&temp, "repo-c");
            symlink(&outside, Path::new(&repo_c).join(".lantern")).unwrap();
            assert!(workspace_write_text_at(&repo_c, "workspace-demo", "x.txt", "no").is_err());
            assert!(!outside.join("workspace-demo").exists());
        }
    }

    #[test]
    fn asset_handler_guards_and_sandboxes_previews() {
        let temp = TempDir::new("assets");
        let workspace = temp.root.join("workspace");
        let outside = temp.root.join("outside");
        fs::create_dir_all(workspace.join("screens")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(workspace.join("index.html"), "<!doctype html><link rel=stylesheet href=screens/a.css>").unwrap();
        fs::write(workspace.join("screens/a.css"), "h1 { color: red; }").unwrap();
        fs::write(outside.join("secret.txt"), "secret").unwrap();
        let root = fs::canonicalize(&workspace).unwrap();
        let token = "token123";
        let html = serve_asset_from(&root, token, "index.html", false);
        assert_eq!(html.status(), StatusCode::OK);
        let csp = html.headers().get("content-security-policy").unwrap().to_str().unwrap();
        assert!(csp.starts_with("sandbox;"));
        assert!(csp.contains("script-src 'none'"));
        assert!(csp.contains("connect-src 'none'"));
        assert!(csp.contains("style-src lantern-asset://localhost/token123/ 'unsafe-inline'"));
        let web_html = serve_asset_from(&root, token, "index.html", true);
        let web_csp = web_html.headers().get("content-security-policy").unwrap().to_str().unwrap();
        assert!(web_csp.starts_with("sandbox allow-scripts allow-forms allow-popups;"));
        assert!(web_csp.contains("script-src lantern-asset://localhost/token123/ 'unsafe-inline' 'unsafe-eval' https:"));
        assert!(web_csp.contains("font-src lantern-asset://localhost/token123/ data: https:"));
        let css = serve_asset_from(&root, token, "screens/a.css", false);
        assert_eq!(css.status(), StatusCode::OK);
        assert!(css.headers().get("content-security-policy").is_none());
        assert_eq!(serve_asset_from(&root, token, "../outside/secret.txt", false).status(), StatusCode::BAD_REQUEST);
        assert_eq!(serve_asset_from(&root, token, "%2e%2e/outside/secret.txt", false).status(), StatusCode::BAD_REQUEST);
        assert_eq!(serve_asset_from(&root, token, "missing.html", false).status(), StatusCode::NOT_FOUND);
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(outside.join("secret.txt"), workspace.join("leak.txt")).unwrap();
            assert_eq!(serve_asset_from(&root, token, "leak.txt", false).status(), StatusCode::FORBIDDEN);
        }
    }

    #[test]
    fn agent_root_is_the_repo_workspace_or_its_confined_subfolder() {
        let temp = TempDir::new("agentroot");
        let repo = repo_dir(&temp, "repo");
        let outside = temp.root.join("outside");
        fs::create_dir_all(&outside).unwrap();
        let base = workspace_agent_root_at(&repo, "flow-canvas", None).unwrap();
        let expected_base = fs::canonicalize(Path::new(&repo).join(".lantern/flow-canvas")).unwrap();
        assert_eq!(base, expected_base.to_string_lossy());
        assert!(expected_base.is_dir());
        let created = workspace_agent_root_at(&repo, "flow-canvas", Some("nested/inner")).unwrap();
        let expected = fs::canonicalize(expected_base.join("nested/inner")).unwrap();
        assert_eq!(created, expected.to_string_lossy());
        assert!(expected.is_dir());
        assert_eq!(workspace_agent_root_at(&repo, "flow-canvas", Some("nested/inner")).unwrap(), created);
        assert_eq!(workspace_agent_root_at(&repo, "flow-canvas", Some("")).unwrap(), base);
        assert!(workspace_agent_root_at(&repo, "flow-canvas", Some("../outside")).is_err());
        assert!(workspace_agent_root_at(&repo, "flow-canvas", Some("/abs")).is_err());
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(&outside, expected_base.join("escape")).unwrap();
            assert!(workspace_agent_root_at(&repo, "flow-canvas", Some("escape")).is_err());
            assert!(workspace_agent_root_at(&repo, "flow-canvas", Some("escape/inner")).is_err());
        }
    }

    #[cfg(unix)]
    #[test]
    fn atomic_writes_do_not_follow_planted_temp_symlinks() {
        use std::os::unix::fs::symlink;
        let temp = TempDir::new("symlink-temp");
        let repo = repo_dir(&temp, "repo");
        let outside = temp.root.join("outside.txt");
        fs::write(&outside, "untouched").unwrap();

        // Legacy predictable storage temp path.
        let data_dir = Path::new(&repo).join(".lantern/plugin-data");
        fs::create_dir_all(&data_dir).unwrap();
        let storage_tmp = data_dir.join("flow-canvas.json.tmp");
        symlink(&outside, &storage_tmp).unwrap();
        storage_set_at(&repo, "flow-canvas", "k", Value::String("v".into())).unwrap();
        assert_eq!(fs::read_to_string(&outside).unwrap(), "untouched");
        assert_eq!(storage_get_at(&repo, "flow-canvas", "k").unwrap(), Some(Value::String("v".into())));
        assert!(fs::symlink_metadata(&storage_tmp).unwrap().file_type().is_symlink());

        // Legacy predictable workspace temp path.
        let ws = Path::new(&repo).join(".lantern/workspace-demo");
        fs::create_dir_all(&ws).unwrap();
        let legacy_tmp = ws.join(format!(".page.html.tmp-{}", std::process::id()));
        symlink(&outside, &legacy_tmp).unwrap();
        workspace_write_text_at(&repo, "workspace-demo", "page.html", "<p>ok</p>").unwrap();
        assert_eq!(fs::read_to_string(&outside).unwrap(), "untouched");
        assert_eq!(workspace_read_text_at(&repo, "workspace-demo", "page.html").unwrap(), "<p>ok</p>");
        assert!(fs::symlink_metadata(&legacy_tmp).unwrap().file_type().is_symlink());

        // A symlinked destination target is rejected and never followed.
        let target = ws.join("target.html");
        symlink(&outside, &target).unwrap();
        assert!(workspace_write_text_at(&repo, "workspace-demo", "target.html", "no").is_err());
        assert_eq!(fs::read_to_string(&outside).unwrap(), "untouched");
        let storage_target = data_dir.join("flow-canvas.json");
        fs::remove_file(&storage_target).unwrap();
        symlink(&outside, &storage_target).unwrap();
        assert!(storage_set_at(&repo, "flow-canvas", "k", Value::String("v".into())).unwrap_err().contains("symbolic link"));
        assert_eq!(fs::read_to_string(&outside).unwrap(), "untouched");

        // A symlinked .lantern/.gitignore is never followed or overwritten.
        let repo_c = repo_dir(&temp, "repo-c");
        fs::create_dir_all(Path::new(&repo_c).join(".lantern")).unwrap();
        let ignore = Path::new(&repo_c).join(".lantern/.gitignore");
        symlink(&outside, &ignore).unwrap();
        storage_set_at(&repo_c, "workspace-demo", "k", Value::Bool(true)).unwrap();
        assert_eq!(fs::read_to_string(&outside).unwrap(), "untouched");
        assert!(fs::symlink_metadata(&ignore).unwrap().file_type().is_symlink());
    }

    #[test]
    fn concurrent_storage_mutations_keep_every_key() {
        let temp = TempDir::new("concurrent");
        let repo = repo_dir(&temp, "repo");
        let keys: Vec<String> = (0..12).map(|index| format!("key-{index}")).collect();
        std::thread::scope(|scope| {
            for key in &keys {
                let repo = repo.clone();
                let key = key.clone();
                scope.spawn(move || {
                    storage_set_at(&repo, "workspace-demo", &key, Value::String(key.clone())).unwrap();
                });
            }
        });
        for key in &keys {
            assert_eq!(storage_get_at(&repo, "workspace-demo", key).unwrap(), Some(Value::String(key.clone())));
        }
        assert_eq!(storage_list_at(&repo, "workspace-demo").unwrap().len(), keys.len());
        std::thread::scope(|scope| {
            for key in &keys {
                let repo = repo.clone();
                let key = key.clone();
                scope.spawn(move || {
                    storage_delete_at(&repo, "workspace-demo", &key).unwrap();
                });
            }
        });
        assert!(storage_list_at(&repo, "workspace-demo").unwrap().is_empty());
    }

    #[test]
    fn lantern_gitignore_is_created_once_and_never_overwritten() {
        let temp = TempDir::new("gitignore");
        let repo_a = repo_dir(&temp, "repo-a");
        storage_set_at(&repo_a, "workspace-demo", "k", Value::Bool(true)).unwrap();
        let ignore_a = Path::new(&repo_a).join(".lantern/.gitignore");
        assert_eq!(fs::read_to_string(&ignore_a).unwrap(), "*\n");
        fs::write(&ignore_a, "custom\n").unwrap();
        storage_set_at(&repo_a, "workspace-demo", "k2", Value::Bool(true)).unwrap();
        workspace_write_text_at(&repo_a, "workspace-demo", "a.txt", "x").unwrap();
        assert_eq!(fs::read_to_string(&ignore_a).unwrap(), "custom\n");
        let repo_b = repo_dir(&temp, "repo-b");
        workspace_write_text_at(&repo_b, "workspace-demo", "a.txt", "x").unwrap();
        let ignore_b = Path::new(&repo_b).join(".lantern/.gitignore");
        assert_eq!(fs::read_to_string(&ignore_b).unwrap(), "*\n");
        let files = workspace_files_at(&repo_b, "workspace-demo", "").unwrap();
        let paths: Vec<&str> = files.files.iter().map(|file| file.path.as_str()).collect();
        assert_eq!(paths, vec!["a.txt"]);
    }

    #[test]
    fn network_permissions_are_normalized_for_web_artifacts_only() {
        assert_eq!(normalize_network_hosts(false, Some(&["fonts.googleapis.com".into()])), None);
        assert_eq!(normalize_network_hosts(true, None), Some(vec!["*".to_string()]));
        let list = vec![
            " Fonts.GoogleAPIs.com ".to_string(),
            "bad host".to_string(),
            "../etc/passwd".to_string(),
            "fonts.googleapis.com".to_string(),
            "-bad.example".to_string(),
            "cdn.example.com".to_string(),
        ];
        assert_eq!(
            normalize_network_hosts(true, Some(&list)),
            Some(vec!["fonts.googleapis.com".to_string(), "cdn.example.com".to_string()])
        );
        assert_eq!(normalize_network_hosts(true, Some(&["bad host".into(), "http://x".into()])), None);
        assert_eq!(normalize_network_hosts(true, Some(&[])), None);
        assert_eq!(normalize_network_hosts(true, Some(&["a".into(), "*".into()])), Some(vec!["*".to_string()]));
        assert_eq!(normalize_network_hosts(true, Some(&["a".into(), "b".into()])), Some(vec!["a".to_string(), "b".to_string()]));
    }

    #[test]
    fn asset_csp_is_scoped_to_declared_hosts() {
        let token = "token123";
        let hosts = vec!["fonts.googleapis.com".to_string()];
        let scoped = asset_web_csp(token, Some(&hosts));
        assert!(scoped.starts_with("sandbox allow-scripts allow-forms allow-popups;"));
        assert!(scoped.contains("script-src lantern-asset://localhost/token123/ 'unsafe-inline' 'unsafe-eval' https://fonts.googleapis.com;"));
        let script_sources = scoped.split("; ").find(|part| part.starts_with("script-src ")).unwrap();
        assert!(
            script_sources.split_whitespace().all(|source| source != "https:"),
            "scoped CSP must not keep the bare https: wildcard: {script_sources}"
        );
        assert!(scoped.contains("style-src lantern-asset://localhost/token123/ 'unsafe-inline' https://fonts.googleapis.com;"));
        assert!(scoped.contains("font-src lantern-asset://localhost/token123/ data: https://fonts.googleapis.com;"));
        assert!(scoped.contains("frame-src https://fonts.googleapis.com;"));
        assert!(scoped.contains("form-action https://fonts.googleapis.com"));
        assert!(!scoped.contains("https:;"));

        let wildcard = asset_web_csp(token, Some(&["*".to_string()]));
        assert!(wildcard.contains("script-src lantern-asset://localhost/token123/ 'unsafe-inline' 'unsafe-eval' https:;"));
        assert!(wildcard.contains("style-src lantern-asset://localhost/token123/ 'unsafe-inline' https:;"));
        assert!(wildcard.contains("font-src lantern-asset://localhost/token123/ data: https:;"));
        assert!(wildcard.contains("connect-src lantern-asset://localhost/token123/ https:;"));
        assert!(wildcard.contains("frame-src https:;"));
        assert!(wildcard.contains("form-action https:"));

        let no_hosts = asset_web_csp(token, None);
        assert!(no_hosts.contains("script-src lantern-asset://localhost/token123/ 'unsafe-inline' 'unsafe-eval';"));
        assert!(no_hosts.contains("connect-src lantern-asset://localhost/token123/;"));
        assert!(no_hosts.contains("frame-src 'none';"));
        assert!(no_hosts.contains("object-src 'none'; base-uri 'none'; form-action 'none'"));
        assert!(!no_hosts.contains("https:"));

        let strict = asset_csp(token);
        assert!(strict.starts_with("sandbox;"));
        assert!(strict.contains("script-src 'none';"));
        assert!(strict.contains("connect-src 'none';"));
        assert!(strict.contains("frame-src 'none';"));
        assert!(strict.contains("object-src 'none'; base-uri 'none'; form-action 'none'"));
        assert!(!strict.contains("https:"));

        let temp = TempDir::new("csp-hosts");
        let workspace = temp.root.join("workspace");
        fs::create_dir_all(&workspace).unwrap();
        fs::write(workspace.join("index.html"), "<!doctype html>").unwrap();
        let root = fs::canonicalize(&workspace).unwrap();
        let scoped_html = serve_asset_from_with_hosts(&root, token, "index.html", true, Some(&hosts));
        let header = scoped_html.headers().get("content-security-policy").unwrap().to_str().unwrap();
        assert!(header.contains("script-src lantern-asset://localhost/token123/ 'unsafe-inline' 'unsafe-eval' https://fonts.googleapis.com;"));
        assert!(!header.contains("https:;"));
    }

    fn reset_asset_registry() {
        plugin_asset_tokens().lock().unwrap_or_else(|p| p.into_inner()).clear();
        asset_token_order().lock().unwrap_or_else(|p| p.into_inner()).clear();
        asset_roots().lock().unwrap_or_else(|p| p.into_inner()).clear();
    }

    fn token_from_base(base: &str) -> String {
        base.trim_end_matches('/').rsplit('/').next().unwrap().to_string()
    }

    #[test]
    fn asset_tokens_are_scoped_by_network_and_evict_fifo() {
        static REGISTRY_TEST_LOCK: Mutex<()> = Mutex::new(());
        let _guard = REGISTRY_TEST_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let temp = TempDir::new("asset-tokens");
        let repo = repo_dir(&temp, "repo");
        reset_asset_registry();

        let fonts = vec!["fonts.googleapis.com".to_string()];
        let cdn = vec!["cdn.example.com".to_string()];
        let base_a = workspace_asset_base_with_network("workspace-demo", true, Some(&fonts), &repo).unwrap().unwrap();
        let token_a = token_from_base(&base_a);
        let base_b = workspace_asset_base_with_network("workspace-demo", true, Some(&cdn), &repo).unwrap().unwrap();
        let token_b = token_from_base(&base_b);
        assert_ne!(token_a, token_b, "different network declarations get distinct tokens");
        {
            let roots = asset_roots().lock().unwrap();
            assert!(roots.contains_key(&token_a), "first network variant root stays registered");
            assert!(roots.contains_key(&token_b), "second network variant root coexists");
            assert_eq!(roots.get(&token_a).unwrap().hosts.as_deref(), Some(fonts.as_slice()));
            assert_eq!(roots.get(&token_b).unwrap().hosts.as_deref(), Some(cdn.as_slice()));
        }
        let base_static = workspace_asset_base_with_network("workspace-demo", false, Some(&fonts), &repo).unwrap().unwrap();
        let token_static = token_from_base(&base_static);
        assert_ne!(token_static, token_a);
        assert!(asset_roots().lock().unwrap().contains_key(&token_static));
        assert_eq!(asset_token_order().lock().unwrap().len(), 3);

        // Re-requesting an existing variant keeps both roots and does not duplicate order entries.
        let base_a_again = workspace_asset_base_with_network("workspace-demo", true, Some(&fonts), &repo).unwrap().unwrap();
        assert_eq!(base_a_again, base_a);
        assert!(asset_roots().lock().unwrap().contains_key(&token_b));
        assert_eq!(asset_token_order().lock().unwrap().len(), 3);

        reset_asset_registry();
        let mut tokens = Vec::new();
        for index in 0..70 {
            let hosts = vec![format!("h{index}.example")];
            let base = workspace_asset_base_with_network("workspace-demo", true, Some(&hosts), &repo).unwrap().unwrap();
            tokens.push(token_from_base(&base));
        }
        {
            let roots = asset_roots().lock().unwrap();
            assert_eq!(roots.len(), MAX_ASSET_TOKENS);
            assert_eq!(roots.len(), 64);
            for token in &tokens[..6] {
                assert!(!roots.contains_key(token), "oldest token should be evicted");
            }
            for token in &tokens[6..] {
                assert!(roots.contains_key(token), "newer token should stay registered");
            }
        }
        assert_eq!(plugin_asset_tokens().lock().unwrap().len(), 64);
        assert_eq!(asset_token_order().lock().unwrap().len(), 64);
        reset_asset_registry();
    }
}
