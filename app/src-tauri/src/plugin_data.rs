use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::http::{Request, Response, StatusCode};
use tauri::{AppHandle, Manager};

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

impl WorkspaceGrantInfo {
    fn none() -> Self {
        Self { granted: false, missing: false, read: false, write: false, path: None, name: None }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct StoredGrant {
    path: String,
    #[serde(default)]
    write: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
struct GrantsFile {
    #[serde(default)]
    workspaces: HashMap<String, StoredGrant>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFileEntry {
    pub path: String,
    pub size: u64,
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
}

fn asset_roots() -> &'static Mutex<HashMap<String, AssetRoot>> {
    static ROOTS: OnceLock<Mutex<HashMap<String, AssetRoot>>> = OnceLock::new();
    ROOTS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn plugin_asset_tokens() -> &'static Mutex<HashMap<String, String>> {
    static TOKENS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    TOKENS.get_or_init(|| Mutex::new(HashMap::new()))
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

fn plugin_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))
        .map(|dir| dir.join("plugin-data"))
}

fn storage_file(dir: &Path, plugin_id: &str) -> PathBuf {
    dir.join("storage").join(format!("{plugin_id}.json"))
}

fn grants_file(dir: &Path) -> PathBuf {
    dir.join("grants.json")
}

fn write_atomic(path: &Path, payload: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create plugin data folder: {error}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, payload).map_err(|error| format!("Could not write plugin data: {error}"))?;
    fs::rename(&tmp, path).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        format!("Could not move plugin data into place: {error}")
    })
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

fn storage_get_at(dir: &Path, plugin_id: &str, key: &str) -> Result<Option<Value>, String> {
    validate_plugin_id(plugin_id)?;
    validate_storage_key(key)?;
    let map = read_storage_map(&storage_file(dir, plugin_id))?;
    Ok(map.get(key).cloned())
}

fn storage_set_at(dir: &Path, plugin_id: &str, key: &str, value: Value) -> Result<(), String> {
    validate_plugin_id(plugin_id)?;
    validate_storage_key(key)?;
    let value_bytes = serde_json::to_string(&value).map_err(|error| format!("Could not encode stored value: {error}"))?.len();
    if value_bytes > STORAGE_MAX_VALUE_BYTES {
        return Err("A stored value is larger than 256 KB.".into());
    }
    let path = storage_file(dir, plugin_id);
    let mut map = read_storage_map(&path)?;
    map.insert(key.to_string(), value);
    write_storage_map(&path, &map)
}

fn storage_delete_at(dir: &Path, plugin_id: &str, key: &str) -> Result<(), String> {
    validate_plugin_id(plugin_id)?;
    validate_storage_key(key)?;
    let path = storage_file(dir, plugin_id);
    let mut map = read_storage_map(&path)?;
    if map.remove(key).is_none() {
        return Ok(());
    }
    write_storage_map(&path, &map)
}

fn storage_list_at(dir: &Path, plugin_id: &str) -> Result<Vec<String>, String> {
    validate_plugin_id(plugin_id)?;
    let map = read_storage_map(&storage_file(dir, plugin_id))?;
    let mut keys: Vec<String> = map.keys().cloned().collect();
    keys.sort();
    Ok(keys)
}

fn storage_clear_at(dir: &Path, plugin_id: &str) -> Result<(), String> {
    validate_plugin_id(plugin_id)?;
    let path = storage_file(dir, plugin_id);
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not clear plugin storage: {error}")),
    }
}

#[tauri::command]
pub fn plugin_storage_get(app: AppHandle, plugin_id: String, key: String) -> Result<Option<Value>, String> {
    let dir = plugin_data_dir(&app)?;
    storage_get_at(&dir, &plugin_id, &key)
}

#[tauri::command]
pub fn plugin_storage_set(app: AppHandle, plugin_id: String, key: String, value: Value) -> Result<(), String> {
    let dir = plugin_data_dir(&app)?;
    storage_set_at(&dir, &plugin_id, &key, value)
}

#[tauri::command]
pub fn plugin_storage_delete(app: AppHandle, plugin_id: String, key: String) -> Result<(), String> {
    let dir = plugin_data_dir(&app)?;
    storage_delete_at(&dir, &plugin_id, &key)
}

#[tauri::command]
pub fn plugin_storage_list(app: AppHandle, plugin_id: String) -> Result<Vec<String>, String> {
    let dir = plugin_data_dir(&app)?;
    storage_list_at(&dir, &plugin_id)
}

#[tauri::command]
pub fn plugin_storage_clear(app: AppHandle, plugin_id: String) -> Result<(), String> {
    let dir = plugin_data_dir(&app)?;
    storage_clear_at(&dir, &plugin_id)
}

fn load_grants(dir: &Path) -> Result<GrantsFile, String> {
    let path = grants_file(dir);
    match fs::read_to_string(&path) {
        Ok(text) => {
            if text.len() > 1024 * 1024 {
                return Err("Plugin grants file is too large.".into());
            }
            serde_json::from_str::<GrantsFile>(&text).map_err(|_| "Plugin grants file is unreadable.".to_string())
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(GrantsFile::default()),
        Err(error) => Err(format!("Could not read plugin grants: {error}")),
    }
}

fn save_grants(dir: &Path, grants: &GrantsFile) -> Result<(), String> {
    let payload = serde_json::to_string_pretty(grants).map_err(|error| format!("Could not encode plugin grants: {error}"))?;
    write_atomic(&grants_file(dir), &(payload + "\n"))
}

fn invalidate_asset_token(plugin_id: &str) {
    let token = plugin_asset_tokens().lock().ok().and_then(|mut tokens| tokens.remove(plugin_id));
    if let Some(token) = token {
        if let Ok(mut roots) = asset_roots().lock() {
            roots.remove(&token);
        }
    }
}

fn grant_info(entry: Option<&StoredGrant>) -> WorkspaceGrantInfo {
    let Some(entry) = entry else {
        return WorkspaceGrantInfo::none();
    };
    let stored_path = entry.path.clone();
    let resolved = fs::canonicalize(&stored_path).ok().filter(|path| path.is_dir());
    match resolved {
        Some(path) => WorkspaceGrantInfo {
            granted: true,
            missing: false,
            read: true,
            write: entry.write,
            path: Some(path.to_string_lossy().to_string()),
            name: path.file_name().and_then(|name| name.to_str()).map(|name| name.to_string()),
        },
        None => WorkspaceGrantInfo {
            granted: false,
            missing: true,
            read: true,
            write: entry.write,
            path: Some(stored_path),
            name: None,
        },
    }
}

fn workspace_info_at(dir: &Path, plugin_id: &str) -> Result<WorkspaceGrantInfo, String> {
    validate_plugin_id(plugin_id)?;
    let grants = load_grants(dir)?;
    Ok(grant_info(grants.workspaces.get(plugin_id)))
}

fn workspace_grant_at(dir: &Path, plugin_id: &str, raw_path: &str, write: bool) -> Result<WorkspaceGrantInfo, String> {
    validate_plugin_id(plugin_id)?;
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("A folder path is required.".into());
    }
    let expanded = crate::expand_repo_path(trimmed).map_err(|_| format!("Folder not found: {trimmed}"))?;
    let canonical = fs::canonicalize(&expanded).map_err(|_| format!("Folder not found: {trimmed}"))?;
    if !canonical.is_dir() {
        return Err(format!("Not a folder: {trimmed}"));
    }
    let mut grants = load_grants(dir)?;
    grants.workspaces.insert(
        plugin_id.to_string(),
        StoredGrant { path: canonical.to_string_lossy().to_string(), write },
    );
    save_grants(dir, &grants)?;
    invalidate_asset_token(plugin_id);
    Ok(grant_info(grants.workspaces.get(plugin_id)))
}

fn workspace_revoke_at(dir: &Path, plugin_id: &str) -> Result<WorkspaceGrantInfo, String> {
    validate_plugin_id(plugin_id)?;
    let mut grants = load_grants(dir)?;
    if grants.workspaces.remove(plugin_id).is_some() {
        save_grants(dir, &grants)?;
    }
    invalidate_asset_token(plugin_id);
    Ok(WorkspaceGrantInfo::none())
}

#[tauri::command]
pub fn plugin_workspace_info(app: AppHandle, plugin_id: String) -> Result<WorkspaceGrantInfo, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_info_at(&dir, &plugin_id)
}

#[tauri::command]
pub fn plugin_workspace_grant(app: AppHandle, plugin_id: String, path: String, write: bool) -> Result<WorkspaceGrantInfo, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_grant_at(&dir, &plugin_id, &path, write)
}

#[tauri::command]
pub fn plugin_workspace_revoke(app: AppHandle, plugin_id: String) -> Result<WorkspaceGrantInfo, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_revoke_at(&dir, &plugin_id)
}

#[tauri::command]
pub fn plugin_data_clear(app: AppHandle, plugin_id: String) -> Result<(), String> {
    let dir = plugin_data_dir(&app)?;
    storage_clear_at(&dir, &plugin_id)?;
    workspace_revoke_at(&dir, &plugin_id)?;
    Ok(())
}

fn grant_root_at(dir: &Path, plugin_id: &str) -> Result<Option<(PathBuf, bool)>, String> {
    let info = workspace_info_at(dir, plugin_id)?;
    if !info.granted {
        return Ok(None);
    }
    let path = info.path.unwrap_or_default();
    let root = fs::canonicalize(&path).map_err(|_| "The granted workspace folder is no longer available.".to_string())?;
    if !root.is_dir() {
        return Err("The granted workspace folder is no longer available.".into());
    }
    Ok(Some((root, info.write)))
}

fn normalize_rel_path(raw: &str, allow_empty: bool) -> Result<String, String> {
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
            out.push(WorkspaceFileEntry { path: child_rel, size: meta.len() });
        }
    }
    let _ = root;
}

fn workspace_files_at(dir: &Path, plugin_id: &str, subpath: &str) -> Result<WorkspaceFiles, String> {
    let Some((root, _write)) = grant_root_at(dir, plugin_id)? else {
        return Err("No workspace folder is granted to this plugin.".into());
    };
    let start = resolve_existing_dir(&root, subpath)?;
    let rel = normalize_rel_path(subpath, true)?;
    let mut files = Vec::new();
    let mut truncated = false;
    collect_workspace_files(&root, &start, &rel, 0, &mut files, &mut truncated);
    Ok(WorkspaceFiles { files, truncated })
}

fn workspace_read_text_at(dir: &Path, plugin_id: &str, raw_path: &str) -> Result<String, String> {
    let Some((root, _write)) = grant_root_at(dir, plugin_id)? else {
        return Err("No workspace folder is granted to this plugin.".into());
    };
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

fn workspace_write_text_at(dir: &Path, plugin_id: &str, raw_path: &str, text: &str) -> Result<(), String> {
    let Some((root, write)) = grant_root_at(dir, plugin_id)? else {
        return Err("No workspace folder is granted to this plugin.".into());
    };
    if !write {
        return Err("This plugin only has read access to the workspace folder.".into());
    }
    if text.len() > MAX_WORKSPACE_WRITE_BYTES {
        return Err("Text is larger than 1 MB.".into());
    }
    let rel = normalize_rel_path(raw_path, false)?;
    let parts: Vec<&str> = rel.split('/').collect();
    let mut current = root.clone();
    for part in &parts[..parts.len() - 1] {
        current.push(part);
        if current.exists() {
            let canonical = fs::canonicalize(&current).map_err(|_| "Could not resolve the folder path.".to_string())?;
            if !canonical.starts_with(&root) {
                return Err("Path leaves the workspace folder.".into());
            }
            if !canonical.is_dir() {
                return Err("Path parent is not a folder.".into());
            }
        } else {
            fs::create_dir(&current).map_err(|error| format!("Could not create folder: {error}"))?;
        }
    }
    let last = parts.last().copied().unwrap_or("");
    let target = current.join(last);
    if target.exists() {
        let canonical = fs::canonicalize(&target).map_err(|_| "Could not resolve the file path.".to_string())?;
        if !canonical.starts_with(&root) {
            return Err("Path leaves the workspace folder.".into());
        }
        if !canonical.is_file() {
            return Err("Not a file.".into());
        }
    }
    let tmp = current.join(format!(".{last}.tmp-{}", std::process::id()));
    fs::write(&tmp, text.as_bytes()).map_err(|error| format!("Could not write file: {error}"))?;
    fs::rename(&tmp, &target).map_err(|error| {
        let _ = fs::remove_file(&tmp);
        format!("Could not move file into place: {error}")
    })
}

#[tauri::command]
pub fn plugin_workspace_files(app: AppHandle, plugin_id: String, subpath: Option<String>) -> Result<WorkspaceFiles, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_files_at(&dir, &plugin_id, subpath.as_deref().unwrap_or(""))
}

#[tauri::command]
pub fn plugin_workspace_read_text(app: AppHandle, plugin_id: String, path: String) -> Result<String, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_read_text_at(&dir, &plugin_id, &path)
}

#[tauri::command]
pub fn plugin_workspace_write_text(app: AppHandle, plugin_id: String, path: String, text: String) -> Result<(), String> {
    let dir = plugin_data_dir(&app)?;
    workspace_write_text_at(&dir, &plugin_id, &path, &text)
}

fn make_asset_token(plugin_id: &str, root: &Path, web: bool) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"asset\0");
    hasher.update(plugin_id.as_bytes());
    hasher.update([0]);
    hasher.update(root.to_string_lossy().as_bytes());
    if web {
        hasher.update(b"\0web");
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

pub fn plugin_workspace_asset_base_for(app: &AppHandle, plugin_id: &str, web: bool) -> Result<Option<String>, String> {
    validate_plugin_id(plugin_id)?;
    let dir = plugin_data_dir(app)?;
    let Some((root, _write)) = grant_root_at(&dir, plugin_id)? else {
        return Ok(None);
    };
    let token = make_asset_token(plugin_id, &root, web);
    if let Ok(mut tokens) = plugin_asset_tokens().lock() {
        if let Some(previous) = tokens.insert(plugin_id.to_string(), token.clone()) {
            if previous != token {
                if let Ok(mut roots) = asset_roots().lock() {
                    roots.remove(&previous);
                }
            }
        }
    }
    if let Ok(mut roots) = asset_roots().lock() {
        if roots.len() >= MAX_ASSET_TOKENS && !roots.contains_key(&token) {
            if let Some(oldest) = roots.keys().next().cloned() {
                roots.remove(&oldest);
            }
        }
        roots.insert(token.clone(), AssetRoot { root, web });
    }
    Ok(Some(asset_base_for(&token)))
}

#[tauri::command]
pub fn plugin_workspace_asset_base(app: AppHandle, plugin_id: String, web: Option<bool>) -> Result<Option<String>, String> {
    plugin_workspace_asset_base_for(&app, &plugin_id, web.unwrap_or(false))
}

/// Resolve a plugin-declared subfolder inside the granted workspace, creating it when needed.
/// The Agent chat for that plugin receives this folder as its only writable root.
fn workspace_agent_root_at(dir: &Path, plugin_id: &str, raw_folder: &str) -> Result<String, String> {
    let Some((root, write)) = grant_root_at(dir, plugin_id)? else {
        return Err("No workspace folder is granted to this plugin.".into());
    };
    if !write {
        return Err("This plugin only has read access to the workspace folder.".into());
    }
    let rel = normalize_rel_path(raw_folder, false)?;
    let parts: Vec<&str> = rel.split('/').collect();
    if parts.len() > 4 {
        return Err("Agent folder is too deep.".into());
    }
    let mut current = root.clone();
    for part in parts {
        current.push(part);
        if current.exists() {
            let canonical = fs::canonicalize(&current).map_err(|_| "Could not resolve the agent folder.".to_string())?;
            if !canonical.starts_with(&root) {
                return Err("Agent folder leaves the workspace folder.".into());
            }
            if !canonical.is_dir() {
                return Err("Agent folder path is not a folder.".into());
            }
        } else {
            fs::create_dir(&current).map_err(|error| format!("Could not create agent folder: {error}"))?;
        }
    }
    let canonical = fs::canonicalize(&current).map_err(|_| "Could not resolve the agent folder.".to_string())?;
    if !canonical.starts_with(&root) {
        return Err("Agent folder leaves the workspace folder.".into());
    }
    Ok(canonical.to_string_lossy().to_string())
}

#[tauri::command]
pub fn plugin_workspace_agent_root(app: AppHandle, plugin_id: String, folder: String) -> Result<String, String> {
    let dir = plugin_data_dir(&app)?;
    workspace_agent_root_at(&dir, &plugin_id, &folder)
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

/// Web-enabled artifact CSP: scripts, forms and external https assets (fonts, CDN styles/images)
/// are allowed for plugins that declare network permission; the frame stays sandboxed and opaque.
fn asset_web_csp(token: &str) -> String {
    let scope = format!("{}/{token}/", asset_origin());
    format!(
        "sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src {scope} 'unsafe-inline' 'unsafe-eval' https:; style-src {scope} 'unsafe-inline' https:; img-src {scope} data: blob: https:; font-src {scope} data: https:; media-src {scope} data: blob: https:; connect-src {scope} https:; frame-src https:; object-src 'none'; base-uri 'none'; form-action {scope} https:"
    )
}

fn asset_csp_for(token: &str, web: bool) -> String {
    if web {
        asset_web_csp(token)
    } else {
        asset_csp(token)
    }
}

fn serve_asset_from(root: &Path, token: &str, rel_raw: &str, web: bool) -> Response<Vec<u8>> {
    let Some(rel) = decode_asset_rel(rel_raw) else {
        return crate::plugin_ui::error_response(StatusCode::BAD_REQUEST, "Invalid workspace asset path.");
    };
    let candidate = root.join(&rel);
    let Ok(canonical) = fs::canonicalize(&candidate) else {
        return crate::plugin_ui::error_response(StatusCode::NOT_FOUND, "Workspace asset not found.");
    };
    if !canonical.starts_with(root) {
        return crate::plugin_ui::error_response(StatusCode::FORBIDDEN, "Workspace asset is outside the granted folder.");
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
    let csp = if content_type.starts_with("text/html") { Some(asset_csp_for(token, web)) } else { None };
    crate::plugin_ui::response_with(StatusCode::OK, content_type, bytes, csp.as_deref())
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
    serve_asset_from(&entry.root, &token, rel, entry.web)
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

    #[test]
    fn storage_round_trips_and_enforces_quotas() {
        let temp = TempDir::new("storage");
        let data = temp.root.join("data");
        let workspace = temp.root.join("workspace");
        fs::create_dir_all(&workspace).unwrap();
        assert_eq!(storage_get_at(&data, "workspace-demo", "layout").unwrap(), None);
        storage_set_at(&data, "workspace-demo", "layout", serde_json::json!({ "x": 1, "y": 2 })).unwrap();
        assert_eq!(storage_get_at(&data, "workspace-demo", "layout").unwrap(), Some(serde_json::json!({ "x": 1, "y": 2 })));
        storage_set_at(&data, "workspace-demo", "second", Value::String("two".into())).unwrap();
        assert_eq!(storage_list_at(&data, "workspace-demo").unwrap(), vec!["layout".to_string(), "second".to_string()]);
        storage_delete_at(&data, "workspace-demo", "layout").unwrap();
        assert_eq!(storage_get_at(&data, "workspace-demo", "layout").unwrap(), None);
        assert!(storage_set_at(&data, "workspace-demo", "big", Value::String("x".repeat(260 * 1024))).unwrap_err().contains("256 KB"));
        let mut error = String::new();
        for index in 0..250 {
            if let Err(message) = storage_set_at(&data, "workspace-demo", &format!("key-{index}"), Value::String("v".into())) {
                error = message;
                break;
            }
        }
        assert!(error.contains("200") || error.contains("1 MB"), "unexpected quota error: {error}");
        assert!(storage_get_at(&data, "../escape", "key").is_err());
        assert!(storage_set_at(&data, "workspace-demo", "", Value::Bool(true)).is_err());
        assert!(storage_set_at(&data, "workspace-demo", "bad\nkey", Value::Bool(true)).is_err());
        storage_clear_at(&data, "workspace-demo").unwrap();
        assert_eq!(storage_list_at(&data, "workspace-demo").unwrap(), Vec::<String>::new());
        assert!(workspace.exists());
    }

    #[test]
    fn workspace_grant_controls_read_write_and_blocks_escapes() {
        let temp = TempDir::new("workspace");
        let data = temp.root.join("data");
        let workspace = temp.root.join("workspace");
        let outside = temp.root.join("outside");
        fs::create_dir_all(workspace.join("screens")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(workspace.join("index.html"), "<h1>Home</h1>").unwrap();
        fs::write(workspace.join("screens/detail.html"), "<h1>Detail</h1>").unwrap();
        fs::write(outside.join("secret.txt"), "secret").unwrap();

        assert_eq!(workspace_info_at(&data, "workspace-demo").unwrap().granted, false);
        let info = workspace_grant_at(&data, "workspace-demo", workspace.to_str().unwrap(), false).unwrap();
        assert!(info.granted && !info.write && info.name.as_deref() == Some("workspace"));
        let files = workspace_files_at(&data, "workspace-demo", "").unwrap();
        let paths: Vec<&str> = files.files.iter().map(|file| file.path.as_str()).collect();
        assert_eq!(paths, vec!["index.html", "screens/detail.html"]);
        assert_eq!(workspace_read_text_at(&data, "workspace-demo", "screens/detail.html").unwrap(), "<h1>Detail</h1>");
        assert!(workspace_write_text_at(&data, "workspace-demo", "new.txt", "hi").unwrap_err().contains("read access"));
        assert!(workspace_read_text_at(&data, "workspace-demo", "../outside/secret.txt").is_err());
        assert!(workspace_read_text_at(&data, "workspace-demo", "/etc/passwd").is_err());
        assert!(workspace_files_at(&data, "workspace-demo", "../outside").is_err());

        workspace_grant_at(&data, "workspace-demo", workspace.to_str().unwrap(), true).unwrap();
        workspace_write_text_at(&data, "workspace-demo", "screens/new.html", "<h1>New</h1>").unwrap();
        assert_eq!(fs::read_to_string(workspace.join("screens/new.html")).unwrap(), "<h1>New</h1>");
        workspace_write_text_at(&data, "workspace-demo", "screens/new.html", "<h1>Updated</h1>").unwrap();
        assert_eq!(workspace_read_text_at(&data, "workspace-demo", "screens/new.html").unwrap(), "<h1>Updated</h1>");
        assert!(workspace_write_text_at(&data, "workspace-demo", "../outside/escape.txt", "no").is_err());

        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(outside.join("secret.txt"), workspace.join("link.txt")).unwrap();
            assert!(workspace_read_text_at(&data, "workspace-demo", "link.txt").is_err());
            symlink(&outside, workspace.join("escape-dir")).unwrap();
            assert!(workspace_write_text_at(&data, "workspace-demo", "escape-dir/new.txt", "no").is_err());
            let listed = workspace_files_at(&data, "workspace-demo", "").unwrap();
            assert!(!listed.files.iter().any(|file| file.path == "link.txt" || file.path.starts_with("escape-dir/")));
        }

        let revoked = workspace_revoke_at(&data, "workspace-demo").unwrap();
        assert!(!revoked.granted);
        assert!(workspace_read_text_at(&data, "workspace-demo", "index.html").is_err());
        assert!(workspace_files_at(&data, "workspace-demo", "").is_err());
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
    fn agent_root_creates_and_confines_the_declared_subfolder() {
        let temp = TempDir::new("agentroot");
        let data = temp.root.join("data");
        let workspace = temp.root.join("workspace");
        let outside = temp.root.join("outside");
        fs::create_dir_all(&workspace).unwrap();
        fs::create_dir_all(&outside).unwrap();
        assert!(workspace_agent_root_at(&data, "workspace-demo", "flow-canvas").is_err());
        workspace_grant_at(&data, "workspace-demo", workspace.to_str().unwrap(), false).unwrap();
        assert!(workspace_agent_root_at(&data, "workspace-demo", "flow-canvas").unwrap_err().contains("read access"));
        workspace_grant_at(&data, "workspace-demo", workspace.to_str().unwrap(), true).unwrap();
        let created = workspace_agent_root_at(&data, "workspace-demo", "flow-canvas").unwrap();
        let expected = fs::canonicalize(workspace.join("flow-canvas")).unwrap();
        assert_eq!(created, expected.to_string_lossy());
        assert!(expected.is_dir());
        assert_eq!(workspace_agent_root_at(&data, "workspace-demo", "flow-canvas").unwrap(), created);
        assert!(workspace_agent_root_at(&data, "workspace-demo", "../outside").is_err());
        assert!(workspace_agent_root_at(&data, "workspace-demo", "/abs").is_err());
        assert!(workspace_agent_root_at(&data, "workspace-demo", "").is_err());
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(&outside, workspace.join("escape")).unwrap();
            assert!(workspace_agent_root_at(&data, "workspace-demo", "escape").is_err());
            assert!(workspace_agent_root_at(&data, "workspace-demo", "escape/inner").is_err());
        }
    }
}
