use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::State;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(25);
const FEATURE_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_STDERR: usize = 2400;

#[derive(Default, Clone)]
pub struct LspManager {
    sessions: Arc<Mutex<HashMap<String, Arc<LspSession>>>>,
}

struct SharedLsp {
    stdin: Mutex<ChildStdin>,
    pending: Mutex<HashMap<i64, mpsc::Sender<Value>>>,
    diagnostics: Mutex<HashMap<String, Vec<Value>>>,
    stderr_tail: Mutex<String>,
}

struct LspSession {
    shared: Arc<SharedLsp>,
    child: Mutex<Child>,
    next_id: AtomicI64,
    server: String,
    root_path: PathBuf,
    documents: Mutex<HashMap<String, i32>>,
}

impl Drop for LspSession {
    fn drop(&mut self) {
        if let Ok(mut child) = self.child.lock() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LspOpenResult {
    pub server: String,
    pub root: String,
    pub file_uri: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LspDiagnosticsResult {
    pub ready: bool,
    pub diagnostics: Vec<Value>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LspHoverResult {
    pub contents: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DefinitionLocation {
    pub path: String,
    pub line: u32,
    pub column: u32,
}

fn percent_encode_uri_path(input: &str) -> String {
    let mut out = String::new();
    for byte in input.as_bytes() {
        let ch = *byte as char;
        if ch.is_ascii_alphanumeric() || matches!(ch, '/' | '-' | '_' | '.' | '~' | ':') {
            out.push(ch);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn path_to_file_uri(path: &Path) -> String {
    let raw = path.to_string_lossy().replace('\\', "/");
    let with_slash = if raw.starts_with('/') { raw } else { format!("/{raw}") };
    format!("file://{}", percent_encode_uri_path(&with_slash))
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(value) = u8::from_str_radix(&input[i + 1..i + 3], 16) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn file_uri_to_path(uri: &str) -> Option<PathBuf> {
    let stripped = uri.strip_prefix("file://")?;
    let decoded = percent_decode(stripped);
    Some(PathBuf::from(decoded))
}

fn normalize_language(language: &str) -> Option<&'static str> {
    match language.to_lowercase().as_str() {
        "python" | "py" => Some("python"),
        "typescript" | "ts" | "tsx" | "javascript" | "js" | "jsx" => Some("typescript"),
        _ => None,
    }
}

fn language_id_for(language: &str, rel_path: &str) -> &'static str {
    let lower = rel_path.to_lowercase();
    if language == "python" {
        "python"
    } else if lower.ends_with(".tsx") {
        "typescriptreact"
    } else if lower.ends_with(".jsx") {
        "javascriptreact"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") || lower.ends_with(".cjs") {
        "javascript"
    } else {
        "typescript"
    }
}

fn env_path_with_server(server: &Path) -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = server.parent() {
        dirs.push(parent.to_path_buf());
    }
    // pyright-langserver and typescript-language-server are Node scripts.
    dirs.extend(crate::extra_bin_dirs());
    dirs.extend(crate::path_dirs());
    // App-local tools used by the dev bridge and local smoke runs.
    if let Ok(cwd) = std::env::current_dir() {
        dirs.push(cwd.join(".tools").join("node_modules").join(".bin"));
    }
    let mut exe = std::env::current_exe().ok();
    while let Some(path) = exe {
        if let Some(parent) = path.parent() {
            dirs.push(parent.join(".tools").join("node_modules").join(".bin"));
        }
        exe = path.parent().map(|parent| parent.to_path_buf());
    }
    std::env::join_paths(dirs)
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn app_local_tool_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        dirs.push(cwd.join(".tools").join("node_modules").join(".bin"));
    }
    let mut exe = std::env::current_exe().ok();
    while let Some(path) = exe {
        if let Some(parent) = path.parent() {
            dirs.push(parent.join(".tools").join("node_modules").join(".bin"));
        }
        exe = path.parent().map(|parent| parent.to_path_buf());
    }
    dirs
}

fn resolve_language_server(language: &str) -> Option<(String, PathBuf)> {
    let (env_key, candidates, display): (&str, &[&str], &str) = match normalize_language(language)? {
        "python" => (
            "LANTERN_PYRIGHT_LANGESERVER",
            &["pyright-langserver", "basedpyright-langserver"],
            "pyright",
        ),
        "typescript" => (
            "LANTERN_TYPESCRIPT_LANGSERVER",
            &["typescript-language-server"],
            "typescript-language-server",
        ),
        _ => return None,
    };
    if let Some(explicit) = std::env::var_os(env_key) {
        let path = PathBuf::from(explicit);
        if crate::is_executable_file(&path) {
            return Some((display.to_string(), path));
        }
    }
    let mut search_dirs = app_local_tool_dirs();
    search_dirs.extend(crate::extra_bin_dirs());
    search_dirs.extend(crate::path_dirs());
    for name in candidates {
        for dir in &search_dirs {
            let candidate = dir.join(name);
            if crate::is_executable_file(&candidate) {
                return Some((display.to_string(), candidate));
            }
        }
    }
    None
}

fn write_lsp_message(stdin: &mut ChildStdin, value: &Value) -> Result<(), String> {
    let body = serde_json::to_vec(value).map_err(|error| format!("LSP encode failed: {error}"))?;
    write!(stdin, "Content-Length: {}\r\n\r\n", body.len())
        .map_err(|error| format!("LSP write failed: {error}"))?;
    stdin
        .write_all(&body)
        .map_err(|error| format!("LSP write failed: {error}"))?;
    stdin.flush().map_err(|error| format!("LSP flush failed: {error}"))
}

fn read_lsp_message(reader: &mut impl BufRead) -> Option<Value> {
    let mut content_length: Option<usize> = None;
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line).ok()?;
        if read == 0 {
            return None;
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some((name, value)) = trimmed.split_once(':') {
            if name.eq_ignore_ascii_case("content-length") {
                content_length = value.trim().parse::<usize>().ok();
            }
        }
    }
    let length = content_length?;
    let mut body = vec![0u8; length];
    reader.read_exact(&mut body).ok()?;
    serde_json::from_slice(&body).ok()
}

impl SharedLsp {
    fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        let mut stdin = self.stdin.lock().map_err(|_| "LSP stdin lock poisoned".to_string())?;
        write_lsp_message(&mut stdin, &json!({ "jsonrpc": "2.0", "method": method, "params": params }))
    }

    fn request(&self, id: i64, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        let (tx, rx) = mpsc::channel::<Value>();
        {
            let mut pending = self.pending.lock().map_err(|_| "LSP pending lock poisoned".to_string())?;
            pending.insert(id, tx);
        }
        let send_result = {
            let mut stdin = self.stdin.lock().map_err(|_| "LSP stdin lock poisoned".to_string())?;
            write_lsp_message(
                &mut stdin,
                &json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }),
            )
        };
        if let Err(error) = send_result {
            if let Ok(mut pending) = self.pending.lock() {
                pending.remove(&id);
            }
            return Err(error);
        }
        match rx.recv_timeout(timeout) {
            Ok(response) => {
                if let Some(error) = response.get("error") {
                    let message = error
                        .get("message")
                        .and_then(|value| value.as_str())
                        .unwrap_or("unknown LSP error");
                    Err(message.to_string())
                } else {
                    Ok(response.get("result").cloned().unwrap_or(Value::Null))
                }
            }
            Err(_) => {
                if let Ok(mut pending) = self.pending.lock() {
                    pending.remove(&id);
                }
                Err(format!("LSP request {method} timed out"))
            }
        }
    }
}

impl LspSession {
    fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        self.shared.request(id, method, params, timeout)
    }

    fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        self.shared.notify(method, params)
    }

    fn start(
        server_name: String,
        server_path: &Path,
        root: &Path,
    ) -> Result<Arc<LspSession>, String> {
        let mut child = Command::new(server_path)
            .arg("--stdio")
            .current_dir(root)
            .env("NO_COLOR", "1")
            .env("PATH", env_path_with_server(server_path))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| format!("Could not start {server_name}: {error}"))?;
        let stdin = child.stdin.take().ok_or_else(|| format!("{server_name} has no stdin"))?;
        let stdout = child.stdout.take().ok_or_else(|| format!("{server_name} has no stdout"))?;
        let stderr = child.stderr.take().ok_or_else(|| format!("{server_name} has no stderr"))?;
        let shared = Arc::new(SharedLsp {
            stdin: Mutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            diagnostics: Mutex::new(HashMap::new()),
            stderr_tail: Mutex::new(String::new()),
        });
        let root_uri = path_to_file_uri(root);

        // Reader thread: responses, diagnostics notifications and replies to server requests.
        let reader_shared = Arc::clone(&shared);
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            while let Some(message) = read_lsp_message(&mut reader) {
                let method = message.get("method").and_then(|value| value.as_str()).map(|s| s.to_string());
                let id = message.get("id").cloned();
                if let Some(method) = method {
                    if method == "textDocument/publishDiagnostics" {
                        if let Some(params) = message.get("params") {
                            if let Some(uri) = params.get("uri").and_then(|value| value.as_str()) {
                                let diagnostics = params
                                    .get("diagnostics")
                                    .and_then(|value| value.as_array())
                                    .cloned()
                                    .unwrap_or_default();
                                if let Ok(mut cache) = reader_shared.diagnostics.lock() {
                                    cache.insert(uri.to_string(), diagnostics);
                                }
                            }
                        }
                    } else if let Some(id) = id {
                        // Server → client request: acknowledge with null so the server never blocks.
                        if let Ok(mut stdin) = reader_shared.stdin.lock() {
                            let _ = write_lsp_message(&mut stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": Value::Null }));
                        }
                    }
                } else if let Some(id) = message.get("id").and_then(|value| value.as_i64()) {
                    let sender = reader_shared.pending.lock().ok().and_then(|mut pending| pending.remove(&id));
                    if let Some(sender) = sender {
                        let _ = sender.send(message);
                    }
                }
            }
        });

        // Stderr reader keeps a short tail for honest error messages.
        let stderr_shared = Arc::clone(&shared);
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                if let Ok(mut tail) = stderr_shared.stderr_tail.lock() {
                    if !tail.is_empty() {
                        tail.push('\n');
                    }
                    tail.push_str(&line);
                    if tail.len() > MAX_STDERR {
                        let cut = tail.len() - MAX_STDERR;
                        *tail = tail[cut..].to_string();
                    }
                }
            }
        });

        let session = Arc::new(LspSession {
            shared,
            child: Mutex::new(child),
            next_id: AtomicI64::new(1),
            server: server_name.clone(),
            root_path: root.to_path_buf(),
            documents: Mutex::new(HashMap::new()),
        });

        let root_name = root.file_name().map(|name| name.to_string_lossy().to_string()).unwrap_or_default();
        let init_params = json!({
            "processId": Value::Null,
            "rootUri": root_uri,
            "workspaceFolders": [{ "uri": root_uri, "name": root_name }],
            "capabilities": {
                "textDocument": {
                    "hover": { "contentFormat": ["markdown", "plaintext"] },
                    "definition": { "linkSupport": true },
                    "publishDiagnostics": { "relatedInformation": false }
                },
                "workspace": { "configuration": true }
            }
        });
        match session.request("initialize", init_params, REQUEST_TIMEOUT) {
            Ok(_) => {
                session.notify("initialized", json!({}))?;
                Ok(session)
            }
            Err(error) => {
                drop(session);
                Err(format!("{server_name} initialize failed: {error}"))
            }
        }
    }
}

impl LspManager {
    fn session_key(root: &Path, language: &str) -> String {
        format!("{}|{}", root.to_string_lossy(), language)
    }

    pub fn shutdown_all(&self) {
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.clear();
        }
    }

    fn ensure_session(&self, root: &Path, language: &str) -> Result<Arc<LspSession>, String> {
        let Some(normalized) = normalize_language(language) else {
            return Err(format!("No language server configured for {language}."));
        };
        let key = Self::session_key(root, normalized);
        if let Ok(sessions) = self.sessions.lock() {
            if let Some(existing) = sessions.get(&key) {
                let alive = existing
                    .child
                    .lock()
                    .ok()
                    .and_then(|mut child| child.try_wait().ok())
                    .map(|status| status.is_none())
                    .unwrap_or(false);
                if alive {
                    return Ok(Arc::clone(existing));
                }
            }
        }
        let Some((display, server_path)) = resolve_language_server(normalized) else {
            let hint = if normalized == "python" {
                "Install pyright (npm i -g pyright) or set LANTERN_PYRIGHT_LANGESERVER."
            } else {
                "Install typescript-language-server (npm i -g typescript-language-server typescript) or set LANTERN_TYPESCRIPT_LANGSERVER."
            };
            return Err(format!("Language server unavailable for {normalized}. {hint}"));
        };
        // One repository at a time: stop sessions from other roots before starting a new one.
        if let Ok(mut sessions) = self.sessions.lock() {
            let root_string = root.to_string_lossy().to_string();
            sessions.retain(|session_key, _| session_key.starts_with(&format!("{root_string}|")));
        }
        let session = LspSession::start(display, &server_path, root)?;
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.insert(key, Arc::clone(&session));
        }
        Ok(session)
    }

    fn find_session(&self, root: &Path, language: &str) -> Option<Arc<LspSession>> {
        let normalized = normalize_language(language)?;
        let key = Self::session_key(root, normalized);
        self.sessions.lock().ok()?.get(&key).cloned()
    }
}

fn repo_and_uri(repo_path: &str, rel_path: &str) -> Result<(PathBuf, PathBuf, String), String> {
    let root = crate::expand_repo_path(repo_path)?;
    let rel = rel_path.trim_start_matches('/').replace('\\', "/");
    let mut safe = PathBuf::new();
    for component in Path::new(&rel).components() {
        match component {
            std::path::Component::Normal(part) => safe.push(part),
            _ => return Err("Invalid file path.".into()),
        }
    }
    let absolute = root.join(safe);
    let uri = path_to_file_uri(&absolute);
    Ok((root, absolute, uri))
}

#[tauri::command]
pub(crate) async fn lsp_open_file(
    state: State<'_, LspManager>,
    repo_path: String,
    language: String,
    rel_path: String,
    text: String,
) -> Result<LspOpenResult, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || lsp_open_file_blocking(&manager, repo_path, language, rel_path, text))
        .await
        .map_err(|error| format!("lsp_open_file failed: {error}"))?
}

fn lsp_open_file_blocking(
    manager: &LspManager,
    repo_path: String,
    language: String,
    rel_path: String,
    text: String,
) -> Result<LspOpenResult, String> {
    let (root, _absolute, uri) = repo_and_uri(&repo_path, &rel_path)?;
    let Some(normalized) = normalize_language(&language) else {
        return Err(format!("No language server configured for {language}."));
    };
    let session = manager.ensure_session(&root, normalized)?;
    let mut documents = session
        .documents
        .lock()
        .map_err(|_| "LSP documents lock poisoned".to_string())?;
    let version = documents.get(&uri).copied().unwrap_or(0) + 1;
    let first_open = version == 1;
    documents.insert(uri.clone(), version);
    drop(documents);
    let params = if first_open {
        json!({
            "textDocument": {
                "uri": uri,
                "languageId": language_id_for(normalized, &rel_path),
                "version": version,
                "text": text
            }
        })
    } else {
        json!({
            "textDocument": { "uri": uri, "version": version },
            "contentChanges": [{ "text": text }]
        })
    };
    let method = if first_open { "textDocument/didOpen" } else { "textDocument/didChange" };
    session.notify(method, params)?;
    Ok(LspOpenResult {
        server: session.server.clone(),
        root: session.root_path.to_string_lossy().to_string(),
        file_uri: uri,
    })
}

#[tauri::command]
pub(crate) async fn lsp_diagnostics(
    state: State<'_, LspManager>,
    repo_path: String,
    language: String,
    rel_path: String,
) -> Result<LspDiagnosticsResult, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || lsp_diagnostics_blocking(&manager, repo_path, language, rel_path))
        .await
        .map_err(|error| format!("lsp_diagnostics failed: {error}"))?
}

fn lsp_diagnostics_blocking(
    manager: &LspManager,
    repo_path: String,
    language: String,
    rel_path: String,
) -> Result<LspDiagnosticsResult, String> {
    let (root, _absolute, uri) = repo_and_uri(&repo_path, &rel_path)?;
    let Some(session) = manager.find_session(&root, &language) else {
        return Ok(LspDiagnosticsResult { ready: false, diagnostics: Vec::new() });
    };
    let cache = session
        .shared
        .diagnostics
        .lock()
        .map_err(|_| "LSP diagnostics lock poisoned".to_string())?;
    match cache.get(&uri) {
        Some(diagnostics) => Ok(LspDiagnosticsResult { ready: true, diagnostics: diagnostics.clone() }),
        None => Ok(LspDiagnosticsResult { ready: false, diagnostics: Vec::new() }),
    }
}

fn hover_text(contents: &Value) -> Option<String> {
    match contents {
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() { None } else { Some(trimmed.to_string()) }
        }
        Value::Array(items) => {
            let parts: Vec<String> = items.iter().filter_map(hover_text).collect();
            if parts.is_empty() { None } else { Some(parts.join("\n\n")) }
        }
        Value::Object(map) => map
            .get("value")
            .and_then(|value| value.as_str())
            .map(|text| text.trim().to_string())
            .filter(|text| !text.is_empty()),
        _ => None,
    }
}

#[tauri::command]
pub(crate) async fn lsp_hover(
    state: State<'_, LspManager>,
    repo_path: String,
    language: String,
    rel_path: String,
    line: u32,
    character: u32,
) -> Result<LspHoverResult, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || lsp_hover_blocking(&manager, repo_path, language, rel_path, line, character))
        .await
        .map_err(|error| format!("lsp_hover failed: {error}"))?
}

fn lsp_hover_blocking(
    manager: &LspManager,
    repo_path: String,
    language: String,
    rel_path: String,
    line: u32,
    character: u32,
) -> Result<LspHoverResult, String> {
    let (root, _absolute, uri) = repo_and_uri(&repo_path, &rel_path)?;
    let Some(session) = manager.find_session(&root, &language) else {
        return Err("Language server is not running for this file. Open the file first.".into());
    };
    let result = session.request(
        "textDocument/hover",
        json!({ "textDocument": { "uri": uri }, "position": { "line": line, "character": character } }),
        FEATURE_TIMEOUT,
    )?;
    let contents = result.get("contents").and_then(hover_text);
    Ok(LspHoverResult { contents })
}

fn push_location(locations: &mut Vec<DefinitionLocation>, value: &Value, root: &Path) {
    let (uri, range) = if let Some(uri) = value.get("uri").and_then(|item| item.as_str()) {
        (uri, value.get("range"))
    } else if let Some(uri) = value.get("targetUri").and_then(|item| item.as_str()) {
        (uri, value.get("targetSelectionRange").or_else(|| value.get("targetRange")))
    } else {
        return;
    };
    let Some(path) = file_uri_to_path(uri) else { return };
    let display_path = path
        .strip_prefix(root)
        .map(|relative| relative.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| path.to_string_lossy().to_string());
    let start = range.and_then(|range| range.get("start"));
    let line = start.and_then(|start| start.get("line")).and_then(|value| value.as_u64()).unwrap_or(0) as u32 + 1;
    let column = start
        .and_then(|start| start.get("character"))
        .and_then(|value| value.as_u64())
        .unwrap_or(0) as u32
        + 1;
    let location = DefinitionLocation { path: display_path, line, column };
    if !locations.iter().any(|item| item.path == location.path && item.line == location.line && item.column == location.column) {
        locations.push(location);
    }
}

#[tauri::command]
pub(crate) async fn lsp_definition(
    state: State<'_, LspManager>,
    repo_path: String,
    language: String,
    rel_path: String,
    line: u32,
    character: u32,
) -> Result<Vec<DefinitionLocation>, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || lsp_definition_blocking(&manager, repo_path, language, rel_path, line, character))
        .await
        .map_err(|error| format!("lsp_definition failed: {error}"))?
}

fn lsp_definition_blocking(
    manager: &LspManager,
    repo_path: String,
    language: String,
    rel_path: String,
    line: u32,
    character: u32,
) -> Result<Vec<DefinitionLocation>, String> {
    let (root, _absolute, uri) = repo_and_uri(&repo_path, &rel_path)?;
    let Some(session) = manager.find_session(&root, &language) else {
        return Err("Language server is not running for this file. Open the file first.".into());
    };
    let result = session.request(
        "textDocument/definition",
        json!({ "textDocument": { "uri": uri }, "position": { "line": line, "character": character } }),
        FEATURE_TIMEOUT,
    )?;
    let mut locations = Vec::new();
    if let Value::Array(items) = result {
        for item in items.iter() {
            push_location(&mut locations, item, &root);
        }
    } else if result.is_object() {
        push_location(&mut locations, &result, &root);
    }
    locations.truncate(12);
    Ok(locations)
}

#[tauri::command]
pub(crate) async fn lsp_shutdown(state: State<'_, LspManager>) -> Result<(), String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.shutdown_all())
        .await
        .map_err(|error| format!("lsp_shutdown failed: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use std::time::Instant;

    #[test]
    fn cloned_manager_handles_share_one_session_map() {
        let first = LspManager::default();
        let second = first.clone();
        assert!(Arc::ptr_eq(&first.sessions, &second.sessions));
    }

    #[test]
    fn reads_framed_json_messages_and_ignores_case_in_headers() {
        let payload = r#"{"jsonrpc":"2.0","id":1,"result":{"ok":true}}"#;
        let raw = format!("content-length: {}\r\nContent-Type: application/json\r\n\r\n{}", payload.len(), payload);
        let mut cursor = Cursor::new(raw.into_bytes());
        let message = read_lsp_message(&mut cursor).expect("message");
        assert_eq!(message["id"], 1);
        assert_eq!(message["result"]["ok"], true);
    }

    #[test]
    fn file_uri_round_trips_spaces() {
        let path = PathBuf::from("/tmp/Story Room/apps/api/main.py");
        let uri = path_to_file_uri(&path);
        assert_eq!(uri, "file:///tmp/Story%20Room/apps/api/main.py");
        assert_eq!(file_uri_to_path(&uri), Some(path));
    }

    #[test]
    fn parses_definition_locations_relative_to_root() {
        let root = Path::new("/repo");
        let mut locations = Vec::new();
        push_location(
            &mut locations,
            &json!({
                "uri": "file:///repo/apps/api/main.py",
                "range": { "start": { "line": 10, "character": 4 }, "end": { "line": 10, "character": 9 } }
            }),
            root,
        );
        push_location(
            &mut locations,
            &json!({
                "targetUri": "file:///repo/packages/binder/core.py",
                "targetSelectionRange": { "start": { "line": 0, "character": 0 }, "end": { "line": 0, "character": 4 } }
            }),
            root,
        );
        assert_eq!(locations.len(), 2);
        assert_eq!(locations[0].path, "apps/api/main.py");
        assert_eq!(locations[0].line, 11);
        assert_eq!(locations[0].column, 5);
        assert_eq!(locations[1].path, "packages/binder/core.py");
        assert_eq!((locations[1].line, locations[1].column), (1, 1));
    }

    #[test]
    fn hover_text_handles_markup_arrays_and_empty_values() {
        assert_eq!(hover_text(&json!("  def f()  ")), Some("def f()".into()));
        assert_eq!(hover_text(&json!({ "value": "markdown" })), Some("markdown".into()));
        assert_eq!(hover_text(&json!(["a", { "value": "b" }])), Some("a\n\nb".into()));
        assert_eq!(hover_text(&json!("   ")), None);
    }

    #[test]
    #[ignore = "spawns a real Pyright language server on Story Room"]
    fn live_pyright_diagnostics_hover_and_definition() {
        let root = crate::expand_repo_path("~/Developer/storyroom").expect("storyroom");
        let rel = "apps/api/storyroom_api/errors.py";
        let text = std::fs::read_to_string(root.join(rel)).expect("errors.py");
        let manager = LspManager::default();
        // Exercise the same session functions the Tauri commands wrap.
        let session = manager.ensure_session(&root, "python").expect("pyright session");
        let (_, _abs, uri) = repo_and_uri(&root.to_string_lossy(), rel).unwrap();
        session
            .notify(
                "textDocument/didOpen",
                json!({ "textDocument": { "uri": uri, "languageId": "python", "version": 1, "text": text } }),
            )
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(25);
        let mut diagnostics = None;
        while Instant::now() < deadline {
            if let Some(found) = session.shared.diagnostics.lock().unwrap().get(&uri).cloned() {
                diagnostics = Some(found);
                break;
            }
            thread::sleep(Duration::from_millis(200));
        }
        let diagnostics = diagnostics.expect("pyright diagnostics");
        assert!(diagnostics.iter().all(|item| item.get("message").is_some()));
        let hover = session
            .request(
                "textDocument/hover",
                json!({ "textDocument": { "uri": uri }, "position": { "line": 8, "character": 7 } }),
                FEATURE_TIMEOUT,
            )
            .expect("hover request");
        assert!(hover_text(hover.get("contents").unwrap_or(&Value::Null)).is_some(), "hover text expected, got {hover}");
        let definition = session
            .request(
                "textDocument/definition",
                json!({ "textDocument": { "uri": uri }, "position": { "line": 9, "character": 20 } }),
                FEATURE_TIMEOUT,
            )
            .expect("definition request");
        let mut locations = Vec::new();
        if let Value::Array(items) = definition {
            for item in items.iter() { push_location(&mut locations, item, &root); }
        } else if definition.is_object() {
            push_location(&mut locations, &definition, &root);
        }
        assert!(locations.iter().any(|loc| loc.path.ends_with("errors.py")), "definition locations: {locations:?}");
    }
}
