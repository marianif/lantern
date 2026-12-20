use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

const PROVIDER_ID: &str = "opencode";
const PROVIDER_NAME: &str = "OpenCode";
const RPC_TIMEOUT: Duration = Duration::from_secs(20);
const SESSION_TIMEOUT: Duration = Duration::from_secs(45);
const DEFAULT_ASK_TIMEOUT_SECS: u64 = 120;
const MAX_THREAD_BYTES: usize = 6 * 1024 * 1024;
const READ_ONLY_PERMISSIONS_JSON: &str = r#"{"permissions":[{"action":"edit","resource":"*","effect":"deny"},{"action":"shell","resource":"*","effect":"deny"},{"action":"webfetch","resource":"*","effect":"deny"},{"action":"websearch","resource":"*","effect":"deny"},{"action":"subagent","resource":"*","effect":"deny"}]}"#;

fn provider_env_path(bin: &Path) -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = bin.parent() {
        dirs.push(parent.to_path_buf());
    }
    dirs.extend(crate::extra_bin_dirs());
    dirs.extend(crate::path_dirs());
    std::env::join_paths(dirs)
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub(crate) fn resolve_opencode_bin() -> Result<PathBuf, String> {
    if let Some(explicit) = std::env::var_os("LANTERN_OPENCODE_BIN") {
        let candidate = PathBuf::from(explicit);
        if crate::is_executable_file(&candidate) {
            return Ok(candidate);
        }
        return Err("LANTERN_OPENCODE_BIN does not point to an executable file.".into());
    }
    let mut dirs = crate::extra_bin_dirs();
    dirs.extend(crate::path_dirs());
    for dir in dirs {
        let candidate = dir.join("opencode");
        if crate::is_executable_file(&candidate) {
            return Ok(candidate);
        }
    }
    Err("OpenCode CLI not found on PATH. Install OpenCode or set LANTERN_OPENCODE_BIN.".into())
}

fn run_probe_command(bin: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new(bin)
        .args(args)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", provider_env_path(bin))
        .output()
        .map_err(|error| format!("Could not run OpenCode: {error}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if output.status.success() {
        Ok(if stdout.is_empty() { stderr } else { stdout })
    } else {
        Err(if stderr.is_empty() { stdout } else { stderr })
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AgentProviderInfo {
    pub id: String,
    pub name: String,
    pub available: bool,
    pub acp: bool,
    pub binary: Option<String>,
    pub version: Option<String>,
    pub error: Option<String>,
}

#[tauri::command]
pub fn agent_probe() -> AgentProviderInfo {
    let bin = match resolve_opencode_bin() {
        Ok(bin) => bin,
        Err(error) => {
            return AgentProviderInfo {
                id: PROVIDER_ID.into(),
                name: PROVIDER_NAME.into(),
                available: false,
                acp: false,
                binary: None,
                version: None,
                error: Some(error),
            };
        }
    };
    let version = run_probe_command(&bin, &["--version"]).ok().and_then(|text| {
        text.lines().next().map(|line| line.trim().to_string()).filter(|line| !line.is_empty())
    });
    let acp_help = run_probe_command(&bin, &["acp", "--help"]);
    let acp = acp_help.is_ok();
    let error = if acp {
        None
    } else {
        Some(
            acp_help
                .err()
                .filter(|text| !text.trim().is_empty())
                .unwrap_or_else(|| "This OpenCode build does not expose `opencode acp`.".into()),
        )
    };
    AgentProviderInfo {
        id: PROVIDER_ID.into(),
        name: PROVIDER_NAME.into(),
        available: true,
        acp,
        binary: Some(bin.to_string_lossy().to_string()),
        version,
        error,
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AgentSessionInfo {
    pub provider: String,
    pub session_id: String,
    pub cwd: String,
    pub config_options: Vec<Value>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AgentAskResult {
    pub text: String,
    pub provider: String,
    pub model: Option<String>,
    pub duration_ms: u64,
    pub tool_calls: u32,
    pub denied_permissions: u32,
}

fn initialize_params() -> Value {
    json!({
        "protocolVersion": 1,
        "clientCapabilities": {
            "fs": { "readTextFile": true, "writeTextFile": false },
            "terminal": false
        },
        "clientInfo": { "name": "lantern", "version": "0.1.0" }
    })
}

fn config_option_value(config_options: &[Value], id: &str) -> Option<String> {
    config_options
        .iter()
        .find(|option| option.get("id").and_then(Value::as_str) == Some(id))
        .and_then(|option| option.get("currentValue"))
        .and_then(Value::as_str)
        .map(String::from)
}

fn mode_supports_plan(config_options: &[Value]) -> bool {
    config_options
        .iter()
        .find(|option| option.get("id").and_then(Value::as_str) == Some("mode"))
        .and_then(|option| option.get("options"))
        .and_then(Value::as_array)
        .map(|options| options.iter().any(|option| option.get("value").and_then(Value::as_str) == Some("plan")))
        .unwrap_or(false)
}

fn parse_result(response: Value) -> Result<Value, String> {
    if let Some(error) = response.get("error") {
        let message = error.get("message").and_then(Value::as_str).unwrap_or("ACP request failed.");
        let detail = error
            .get("data")
            .map(|data| data.to_string())
            .filter(|text| text != "null" && !text.is_empty());
        return Err(match detail {
            Some(data) => format!("{message} ({data})"),
            None => message.to_string(),
        });
    }
    Ok(response.get("result").cloned().unwrap_or(Value::Null))
}

fn write_json(stdin: &Mutex<ChildStdin>, message: &Value) -> Result<(), String> {
    let mut guard = stdin.lock().map_err(|_| "ACP stdin lock poisoned".to_string())?;
    let mut line = serde_json::to_string(message).map_err(|error| format!("Could not encode ACP message: {error}"))?;
    line.push('\n');
    guard.write_all(line.as_bytes()).map_err(|error| format!("Could not write to OpenCode ACP: {error}"))?;
    guard.flush().map_err(|error| format!("Could not flush OpenCode ACP: {error}"))
}

struct AcpShared {
    repo_path: String,
    stdin: Mutex<ChildStdin>,
    pending: Mutex<HashMap<u64, mpsc::Sender<Value>>>,
    prompts: Mutex<HashMap<u64, String>>,
    suppress_session: Mutex<Option<String>>,
    stderr_tail: Mutex<String>,
    emitter: AppHandle,
    next_id: AtomicU64,
}

impl AcpShared {
    fn emit(&self, payload: Value) {
        let _ = self.emitter.emit("agent://event", payload);
    }

    fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        {
            let mut pending = self.pending.lock().map_err(|_| "ACP pending lock poisoned".to_string())?;
            pending.insert(id, tx);
        }
        let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        if let Err(error) = write_json(&self.stdin, &message) {
            if let Ok(mut pending) = self.pending.lock() {
                pending.remove(&id);
            }
            return Err(error);
        }
        match rx.recv_timeout(timeout) {
            Ok(response) => parse_result(response),
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut pending) = self.pending.lock() {
                    pending.remove(&id);
                }
                Err(format!("OpenCode ACP timed out waiting for {method}."))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let tail = self.stderr_tail.lock().map(|value| value.clone()).unwrap_or_default();
                let suffix = if tail.trim().is_empty() { String::new() } else { format!(" · {}", tail.trim()) };
                Err(format!("OpenCode ACP closed the connection while waiting for {method}.{suffix}"))
            }
        }
    }

    fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        write_json(&self.stdin, &json!({ "jsonrpc": "2.0", "method": method, "params": params }))
    }
}

fn stderr_reader(mut stderr: impl Read + Send + 'static, shared: Arc<AcpShared>) {
    let mut buffer = [0u8; 2048];
    loop {
        match stderr.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => {
                let chunk = String::from_utf8_lossy(&buffer[..count]).to_string();
                if let Ok(mut tail) = shared.stderr_tail.lock() {
                    tail.push_str(&chunk);
                    if tail.len() > 4000 {
                        let mut cut = tail.len() - 4000;
                        while cut < tail.len() && !tail.is_char_boundary(cut) {
                            cut += 1;
                        }
                        *tail = tail[cut..].to_string();
                    }
                }
            }
            Err(_) => break,
        }
    }
}

fn permission_policy(params: &Value) -> (Value, bool, String) {
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    let allowed = matches!(kind.as_str(), "read" | "search" | "think");
    let options = params.get("options").and_then(Value::as_array).cloned().unwrap_or_default();
    let wanted = if allowed {
        options
            .iter()
            .find(|option| option.get("kind").and_then(Value::as_str) == Some("allow_once"))
            .or_else(|| options.iter().find(|option| option.get("kind").and_then(Value::as_str) == Some("allow_always")))
    } else {
        options
            .iter()
            .find(|option| option.get("optionId").and_then(Value::as_str) == Some("reject"))
            .or_else(|| options.iter().find(|option| option.get("kind").and_then(Value::as_str) == Some("reject_once")))
            .or_else(|| options.iter().find(|option| option.get("kind").and_then(Value::as_str) == Some("reject_always")))
    };
    let option_id = wanted
        .and_then(|option| option.get("optionId"))
        .and_then(Value::as_str)
        .map(String::from);
    let outcome = match option_id {
        Some(id) => json!({ "outcome": { "outcome": "selected", "optionId": id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    };
    let reason = if allowed {
        format!("allowed read-only tool kind: {kind}")
    } else {
        format!("read-only phase: {kind} request rejected")
    };
    (outcome, allowed, reason)
}

fn emit_permission(shared: &AcpShared, params: &Value, allowed: bool, reason: &str) {
    let session_id = params.get("sessionId").and_then(Value::as_str).unwrap_or("").to_string();
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let tool_call_id = tool.get("toolCallId").and_then(Value::as_str).map(String::from);
    let title = tool.get("title").and_then(Value::as_str).unwrap_or("Tool permission").to_string();
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    shared.emit(json!({
        "repoPath": shared.repo_path,
        "sessionId": session_id,
        "type": "permission",
        "toolCallId": tool_call_id,
        "title": title,
        "kind": kind,
        "allowed": allowed,
        "reason": reason
    }));
}

fn emit_update(shared: &AcpShared, session_id: &str, update: &Value) {
    let kind = update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("");
    match kind {
        "agent_message_chunk" => {
            let text = update.pointer("/content/text").and_then(Value::as_str).unwrap_or("");
            if text.is_empty() {
                return;
            }
            let message_id = update.get("messageId").and_then(Value::as_str).map(String::from);
            shared.emit(json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "message_chunk",
                "messageId": message_id,
                "text": text
            }));
        }
        "tool_call" | "tool_call_update" => {
            let tool_call_id = update.get("toolCallId").and_then(Value::as_str).unwrap_or("");
            if tool_call_id.is_empty() {
                return;
            }
            let path = update
                .get("locations")
                .and_then(Value::as_array)
                .and_then(|items| items.first())
                .and_then(|item| item.get("path"))
                .and_then(Value::as_str)
                .map(String::from);
            let event_type = if kind == "tool_call" { "tool_call" } else { "tool_call_update" };
            let mut payload = json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": event_type,
                "toolCallId": tool_call_id,
                "status": update.get("status").and_then(Value::as_str).unwrap_or(if event_type == "tool_call" { "pending" } else { "in_progress" })
            });
            if let Some(title) = update.get("title").and_then(Value::as_str) {
                payload["title"] = json!(title);
            }
            if let Some(tool_kind) = update.get("kind").and_then(Value::as_str) {
                payload["kind"] = json!(tool_kind);
            }
            if let Some(path) = path {
                payload["path"] = json!(path);
            }
            shared.emit(payload);
        }
        _ => {}
    }
}

fn reader_loop(reader: impl Read + Send + 'static, shared: Arc<AcpShared>) {
    let buffered = BufReader::new(reader);
    for line in buffered.lines() {
        let Ok(line) = line else { break };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(message) = serde_json::from_str::<Value>(trimmed) else { continue };
        if let Some(method) = message.get("method").and_then(Value::as_str) {
            let id = message.get("id").cloned();
            let params = message.get("params").cloned().unwrap_or(Value::Null);
            if method == "session/request_permission" {
                let (outcome, allowed, reason) = permission_policy(&params);
                if let Some(id) = id {
                    let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": outcome }));
                }
                emit_permission(&shared, &params, allowed, &reason);
            } else if method == "session/update" {
                let session_id = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
                let suppressed = shared
                    .suppress_session
                    .lock()
                    .map(|guard| guard.as_deref() == Some(session_id))
                    .unwrap_or(false);
                if !suppressed {
                    if let Some(update) = params.get("update") {
                        emit_update(&shared, session_id, update);
                    }
                }
            } else if let Some(id) = id {
                let _ = write_json(
                    &shared.stdin,
                    &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not supported by Lantern ACP client." } }),
                );
            }
            continue;
        }
        let Some(id) = message.get("id").and_then(Value::as_u64) else { continue };
        let pending = shared.pending.lock().ok().and_then(|mut map| map.remove(&id));
        if let Some(tx) = pending {
            let _ = tx.send(message);
            continue;
        }
        let prompt_session = shared.prompts.lock().ok().and_then(|mut map| map.remove(&id));
        if let Some(session_id) = prompt_session {
            let stop_reason = message
                .get("result")
                .and_then(|result| result.get("stopReason"))
                .and_then(Value::as_str)
                .map(String::from);
            let error = message
                .get("error")
                .and_then(|error| error.get("message"))
                .and_then(Value::as_str)
                .map(String::from);
            shared.emit(json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "turn_finished",
                "stopReason": stop_reason,
                "error": error
            }));
        }
    }
    // The agent process ended: wake every waiter with a synthetic error.
    if let Ok(mut pending) = shared.pending.lock() {
        for (_, tx) in pending.drain() {
            let _ = tx.send(json!({ "error": { "message": "OpenCode ACP closed the connection." } }));
        }
    }
    if let Ok(mut prompts) = shared.prompts.lock() {
        for (_, session_id) in prompts.drain() {
            shared.emit(json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "turn_finished",
                "stopReason": null,
                "error": "OpenCode ACP closed the connection."
            }));
        }
    }
}

struct AcpRuntime {
    repo_path: String,
    shared: Arc<AcpShared>,
    child: Mutex<Child>,
}

impl AcpRuntime {
    fn start(repo_path: &Path, app: &AppHandle) -> Result<Arc<Self>, String> {
        let repo = repo_path.to_string_lossy().to_string();
        let binary = resolve_opencode_bin()?;
        let mut command = Command::new(&binary);
        command
            .arg("acp")
            .current_dir(repo_path)
            .env("NO_COLOR", "1")
            .env("FORCE_COLOR", "0")
            .env("PATH", provider_env_path(&binary))
            .env("OPENCODE_CONFIG_CONTENT", READ_ONLY_PERMISSIONS_JSON)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = command
            .spawn()
            .map_err(|error| format!("Could not start OpenCode ACP: {error}"))?;
        let stdin = child.stdin.take().ok_or_else(|| "OpenCode ACP stdin unavailable.".to_string())?;
        let stdout = child.stdout.take().ok_or_else(|| "OpenCode ACP stdout unavailable.".to_string())?;
        let stderr = child.stderr.take().ok_or_else(|| "OpenCode ACP stderr unavailable.".to_string())?;
        let shared = Arc::new(AcpShared {
            repo_path: repo.clone(),
            stdin: Mutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            prompts: Mutex::new(HashMap::new()),
            suppress_session: Mutex::new(None),
            stderr_tail: Mutex::new(String::new()),
            emitter: app.clone(),
            next_id: AtomicU64::new(1),
        });
        let reader_shared = shared.clone();
        thread::spawn(move || reader_loop(stdout, reader_shared));
        let stderr_shared = shared.clone();
        thread::spawn(move || stderr_reader(stderr, stderr_shared));
        let init = shared.request("initialize", initialize_params(), RPC_TIMEOUT);
        if let Err(error) = init {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        Ok(Arc::new(Self { repo_path: repo, shared, child: Mutex::new(child) }))
    }

    fn is_alive(&self) -> bool {
        self.child.lock().map(|mut child| matches!(child.try_wait(), Ok(None))).unwrap_or(false)
    }

    fn stop(&self) {
        if let Ok(mut child) = self.child.lock() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[derive(Default)]
pub struct AgentManager {
    runtime: Mutex<Option<Arc<AcpRuntime>>>,
}

impl AgentManager {
    fn stop_current(&self) {
        if let Ok(mut guard) = self.runtime.lock() {
            if let Some(runtime) = guard.take() {
                runtime.stop();
            }
        }
    }

    fn runtime_for(&self, root: &Path, app: &AppHandle) -> Result<Arc<AcpRuntime>, String> {
        let repo = root.to_string_lossy().to_string();
        let mut guard = self.runtime.lock().map_err(|_| "Agent lock poisoned".to_string())?;
        if let Some(runtime) = guard.as_ref() {
            if runtime.repo_path == repo && runtime.is_alive() {
                return Ok(runtime.clone());
            }
        }
        if let Some(stale) = guard.take() {
            stale.stop();
        }
        let runtime = AcpRuntime::start(root, app)?;
        *guard = Some(runtime.clone());
        Ok(runtime)
    }

    pub fn stop_all(&self) {
        self.stop_current();
    }
}

impl Drop for AgentManager {
    fn drop(&mut self) {
        self.stop_current();
    }
}

fn session_info(provider: &str, session_id: &str, cwd: &Path, config_options: Vec<Value>) -> AgentSessionInfo {
    AgentSessionInfo {
        provider: provider.to_string(),
        session_id: session_id.to_string(),
        cwd: cwd.to_string_lossy().to_string(),
        config_options,
    }
}

fn config_options_from(value: &Value) -> Vec<Value> {
    value
        .get("configOptions")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn apply_mode_and_model(
    runtime: &AcpRuntime,
    session_id: &str,
    mut config_options: Vec<Value>,
    model: Option<&str>,
) -> Vec<Value> {
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        if config_option_value(&config_options, "model").as_deref() != Some(model) {
            let result = runtime.shared.request(
                "session/set_config_option",
                json!({ "sessionId": session_id, "configId": "model", "value": model }),
                RPC_TIMEOUT,
            );
            if let Ok(result) = result {
                let next = config_options_from(&result);
                if !next.is_empty() {
                    config_options = next;
                }
            }
        }
    }
    if mode_supports_plan(&config_options) && config_option_value(&config_options, "mode").as_deref() != Some("plan") {
        if runtime
            .shared
            .request(
                "session/set_mode",
                json!({ "sessionId": session_id, "modeId": "plan" }),
                RPC_TIMEOUT,
            )
            .is_ok()
        {
            if let Some(option) = config_options
                .iter_mut()
                .find(|option| option.get("id").and_then(Value::as_str) == Some("mode"))
            {
                option["currentValue"] = json!("plan");
            }
        }
    }
    config_options
}

#[tauri::command]
pub fn agent_new_session(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    model: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = state.runtime_for(&root, &app)?;
    let result = runtime.shared.request(
        "session/new",
        json!({ "cwd": root.to_string_lossy(), "mcpServers": [] }),
        SESSION_TIMEOUT,
    )?;
    let session_id = result
        .get("sessionId")
        .and_then(Value::as_str)
        .ok_or_else(|| "OpenCode ACP did not return a session id.".to_string())?
        .to_string();
    let config_options = apply_mode_and_model(&runtime, &session_id, config_options_from(&result), model.as_deref());
    Ok(session_info(PROVIDER_ID, &session_id, &root, config_options))
}

#[tauri::command]
pub fn agent_load_session(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    model: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    if session_id.trim().is_empty() {
        return Err("A session id is required.".into());
    }
    let runtime = state.runtime_for(&root, &app)?;
    if let Ok(mut suppress) = runtime.shared.suppress_session.lock() {
        *suppress = Some(session_id.clone());
    }
    let result = runtime.shared.request(
        "session/load",
        json!({
            "cwd": root.to_string_lossy(),
            "sessionId": session_id,
            "mcpServers": []
        }),
        SESSION_TIMEOUT,
    );
    if let Ok(mut suppress) = runtime.shared.suppress_session.lock() {
        *suppress = None;
    }
    let value = result?;
    let loaded_id = value
        .get("sessionId")
        .and_then(Value::as_str)
        .unwrap_or(&session_id)
        .to_string();
    let config_options = apply_mode_and_model(&runtime, &loaded_id, config_options_from(&value), model.as_deref());
    Ok(session_info(PROVIDER_ID, &loaded_id, &root, config_options))
}

#[tauri::command]
pub fn agent_set_config(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    config_id: String,
    value: String,
) -> Result<Vec<Value>, String> {
    if config_id.trim().is_empty() {
        return Err("A config id is required.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = state.runtime_for(&root, &app)?;
    let result = if config_id == "mode" {
        runtime
            .shared
            .request(
                "session/set_mode",
                json!({ "sessionId": session_id, "modeId": value }),
                RPC_TIMEOUT,
            )
            .map(|_| Value::Null)
    } else {
        runtime.shared.request(
            "session/set_config_option",
            json!({ "sessionId": session_id, "configId": config_id, "value": value }),
            RPC_TIMEOUT,
        )
    }?;
    if result.is_null() {
        return Ok(Vec::new());
    }
    Ok(config_options_from(&result))
}

#[tauri::command]
pub fn agent_prompt(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    text: String,
) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("Ask OpenCode something first.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = state.runtime_for(&root, &app)?;
    let id = runtime.shared.next_id.fetch_add(1, Ordering::SeqCst);
    if let Ok(mut prompts) = runtime.shared.prompts.lock() {
        prompts.insert(id, session_id.clone());
    }
    runtime.shared.emit(json!({
        "repoPath": runtime.repo_path,
        "sessionId": session_id,
        "type": "turn_started"
    }));
    let message = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": "session/prompt",
        "params": {
            "sessionId": session_id,
            "prompt": [{ "type": "text", "text": text }]
        }
    });
    if let Err(error) = write_json(&runtime.shared.stdin, &message) {
        if let Ok(mut prompts) = runtime.shared.prompts.lock() {
            prompts.remove(&id);
        }
        runtime.shared.emit(json!({
            "repoPath": runtime.repo_path,
            "sessionId": session_id,
            "type": "turn_finished",
            "error": error
        }));
        return Err(error);
    }
    Ok(())
}

#[tauri::command]
pub fn agent_cancel(
    state: State<'_, AgentManager>,
    repo_path: String,
    session_id: String,
) -> Result<(), String> {
    let guard = state.runtime.lock().map_err(|_| "Agent lock poisoned".to_string())?;
    let Some(runtime) = guard.as_ref() else {
        return Ok(());
    };
    let root = crate::expand_repo_path(&repo_path)?;
    if runtime.repo_path != root.to_string_lossy() {
        return Ok(());
    }
    runtime.shared.notify("session/cancel", json!({ "sessionId": session_id }))
}

#[tauri::command]
pub fn agent_close(state: State<'_, AgentManager>, repo_path: Option<String>) {
    let current_matches = match (state.runtime.lock(), repo_path.as_deref()) {
        (Ok(guard), Some(path)) => guard
            .as_ref()
            .map(|runtime| crate::expand_repo_path(path).map(|root| runtime.repo_path == root.to_string_lossy()).unwrap_or(false))
            .unwrap_or(false),
        (_, None) => true,
        _ => false,
    };
    if current_matches {
        state.stop_current();
    }
}

fn store_key(repo_path: &str) -> String {
    let digest = Sha256::digest(repo_path.as_bytes());
    digest.iter().take(8).map(|byte| format!("{byte:02x}")).collect()
}

fn store_path(app: &AppHandle, repo_path: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("agents");
    Ok(dir.join(format!("{}.json", store_key(repo_path))))
}

#[tauri::command]
pub fn agent_store_get(app: AppHandle, repo_path: String) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = store_path(&app, &root.to_string_lossy())?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(None);
    };
    if text.len() > MAX_THREAD_BYTES {
        return Ok(None);
    }
    Ok(serde_json::from_str::<Value>(&text).ok())
}

#[tauri::command]
pub fn agent_store_set(app: AppHandle, repo_path: String, thread: Value) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let path = store_path(&app, &root.to_string_lossy())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create agent store: {error}"))?;
    }
    let payload = serde_json::to_string_pretty(&thread).map_err(|error| format!("Could not encode agent thread: {error}"))?;
    if payload.len() > MAX_THREAD_BYTES {
        return Err("Agent thread is too large to store locally.".into());
    }
    fs::write(&path, payload + "\n").map_err(|error| format!("Could not write agent thread: {error}"))
}

/* ---------- dedicated one-shot ACP session for scoped Ask ---------- */

struct AskState {
    prompt_id: Mutex<Option<u64>>,
    session_id: Mutex<Option<String>>,
    text: Mutex<String>,
    tool_calls: Mutex<u32>,
    denied: Mutex<u32>,
}

fn ask_timeout() -> Duration {
    let seconds = std::env::var("LANTERN_AGENT_TIMEOUT_SECS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value >= 1 && *value <= 600)
        .unwrap_or(DEFAULT_ASK_TIMEOUT_SECS);
    Duration::from_secs(seconds)
}

fn trim_ask_error(input: &str) -> String {
    let cleaned: String = input
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
    if cleaned.chars().count() > 700 {
        cleaned.chars().take(700).collect::<String>() + "…"
    } else {
        cleaned
    }
}

#[tauri::command]
pub fn agent_ask(repo_path: String, prompt: String, model: Option<String>) -> Result<AgentAskResult, String> {
    if prompt.trim().is_empty() {
        return Err("Ask a question first.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let binary = resolve_opencode_bin()?;
    let mut child = Command::new(&binary)
        .arg("acp")
        .current_dir(&root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", provider_env_path(&binary))
        .env("OPENCODE_CONFIG_CONTENT", READ_ONLY_PERMISSIONS_JSON)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start OpenCode ACP: {error}"))?;
    let stdin = child.stdin.take().ok_or_else(|| "OpenCode ACP stdin unavailable.".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "OpenCode ACP stdout unavailable.".to_string())?;
    let mut stderr = child.stderr.take();
    let started = Instant::now();
    let deadline = started + ask_timeout();
    let stdin = Arc::new(Mutex::new(stdin));
    let pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> = Arc::new(Mutex::new(HashMap::new()));
    let ask = Arc::new(AskState {
        prompt_id: Mutex::new(None),
        session_id: Mutex::new(None),
        text: Mutex::new(String::new()),
        tool_calls: Mutex::new(0),
        denied: Mutex::new(0),
    });
    let next_id = Arc::new(AtomicU64::new(1));
    let pending_reader = pending.clone();
    let ask_reader = ask.clone();
    let stdin_reader = stdin.clone();
    thread::spawn(move || {
        let buffered = BufReader::new(stdout);
        for line in buffered.lines() {
            let Ok(line) = line else { break };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(message) = serde_json::from_str::<Value>(trimmed) else { continue };
            if let Some(method) = message.get("method").and_then(Value::as_str) {
                let id = message.get("id").cloned();
                let params = message.get("params").cloned().unwrap_or(Value::Null);
                if method == "session/request_permission" {
                    let (outcome, allowed, _) = permission_policy(&params);
                    if !allowed {
                        if let Ok(mut count) = ask_reader.denied.lock() {
                            *count += 1;
                        }
                    }
                    if let Some(id) = id {
                        let _ = write_json(&stdin_reader, &json!({ "jsonrpc": "2.0", "id": id, "result": outcome }));
                    }
                } else if method == "session/update" {
                    let session = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
                    let active = ask_reader.session_id.lock().ok().and_then(|value| value.clone());
                    if active.as_deref() != Some(session) {
                        continue;
                    }
                    let update = params.get("update").cloned().unwrap_or(Value::Null);
                    match update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("") {
                        "agent_message_chunk" => {
                            if let Some(text) = update.pointer("/content/text").and_then(Value::as_str) {
                                if let Ok(mut buffer) = ask_reader.text.lock() {
                                    buffer.push_str(text);
                                }
                            }
                        }
                        "tool_call" | "tool_call_update" => {
                            if let Ok(mut count) = ask_reader.tool_calls.lock() {
                                if *count == 0 || update.get("sessionUpdate").and_then(Value::as_str) == Some("tool_call") {
                                    *count += 1;
                                }
                            }
                        }
                        _ => {}
                    }
                } else if let Some(id) = id {
                    let _ = write_json(
                        &stdin_reader,
                        &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not supported by Lantern ACP client." } }),
                    );
                }
                continue;
            }
            let Some(id) = message.get("id").and_then(Value::as_u64) else { continue };
            if let Some(tx) = pending_reader.lock().ok().and_then(|mut map| map.remove(&id)) {
                let _ = tx.send(message);
            }
        }
        if let Ok(mut map) = pending_reader.lock() {
            for (_, tx) in map.drain() {
                let _ = tx.send(json!({ "error": { "message": "OpenCode ACP closed the connection." } }));
            }
        }
    });

    let request = |method: &str, params: Value, timeout: Duration| -> Result<Value, String> {
        let id = next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        if let Ok(mut map) = pending.lock() {
            map.insert(id, tx);
        }
        let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        if let Err(error) = write_json(&stdin, &message) {
            if let Ok(mut map) = pending.lock() {
                map.remove(&id);
            }
            return Err(error);
        }
        let wait = timeout.min(deadline.saturating_duration_since(Instant::now()));
        if wait.is_zero() {
            return Err("OpenCode ACP timed out.".into());
        }
        match rx.recv_timeout(wait) {
            Ok(response) => parse_result(response),
            Err(mpsc::RecvTimeoutError::Timeout) => Err("OpenCode ACP timed out.".into()),
            Err(mpsc::RecvTimeoutError::Disconnected) => Err("OpenCode ACP closed the connection.".into()),
        }
    };

    let result = (|| -> Result<AgentAskResult, String> {
        request("initialize", initialize_params(), RPC_TIMEOUT)?;
        let created = request("session/new", json!({ "cwd": root.to_string_lossy(), "mcpServers": [] }), SESSION_TIMEOUT)?;
        let session_id = created
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| "OpenCode ACP did not return a session id.".to_string())?
            .to_string();
        if let Ok(mut active) = ask.session_id.lock() {
            *active = Some(session_id.clone());
        }
        let mut config_options = config_options_from(&created);
        if let Some(model) = model.as_deref().filter(|value| !value.trim().is_empty()) {
            if config_option_value(&config_options, "model").as_deref() != Some(model) {
                if let Ok(updated) = request(
                    "session/set_config_option",
                    json!({ "sessionId": session_id, "configId": "model", "value": model }),
                    RPC_TIMEOUT,
                ) {
                    let next = config_options_from(&updated);
                    if !next.is_empty() {
                        config_options = next;
                    }
                }
            }
        }
        if mode_supports_plan(&config_options) && config_option_value(&config_options, "mode").as_deref() != Some("plan") {
            request("session/set_mode", json!({ "sessionId": session_id, "modeId": "plan" }), RPC_TIMEOUT)?;
        }
        let prompt_id = next_id.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut slot) = ask.prompt_id.lock() {
            *slot = Some(prompt_id);
        }
        let (tx, rx) = mpsc::channel();
        if let Ok(mut map) = pending.lock() {
            map.insert(prompt_id, tx);
        }
        let message = json!({
            "jsonrpc": "2.0",
            "id": prompt_id,
            "method": "session/prompt",
            "params": {
                "sessionId": session_id,
                "prompt": [{ "type": "text", "text": prompt }]
            }
        });
        write_json(&stdin, &message)?;
        let wait = deadline.saturating_duration_since(Instant::now());
        if wait.is_zero() {
            return Err("OpenCode ACP timed out.".into());
        }
        let response = match rx.recv_timeout(wait) {
            Ok(response) => response,
            Err(mpsc::RecvTimeoutError::Timeout) => return Err("OpenCode ACP timed out.".into()),
            Err(mpsc::RecvTimeoutError::Disconnected) => return Err("OpenCode ACP closed the connection.".into()),
        };
        parse_result(response)?;
        let text = ask.text.lock().map(|value| value.trim().to_string()).unwrap_or_default();
        if text.is_empty() {
            return Err("OpenCode ACP returned no answer.".into());
        }
        let model_used = config_option_value(&config_options, "model");
        Ok(AgentAskResult {
            text,
            provider: PROVIDER_ID.into(),
            model: model_used,
            duration_ms: started.elapsed().as_millis() as u64,
            tool_calls: ask.tool_calls.lock().map(|value| *value).unwrap_or(0),
            denied_permissions: ask.denied.lock().map(|value| *value).unwrap_or(0),
        })
    })();

    let _ = child.kill();
    let _ = child.wait();
    if result.is_err() {
        if let Some(pipe) = stderr.as_mut() {
            let mut detail = String::new();
            let _ = pipe.read_to_string(&mut detail);
            if let Err(message) = &result {
                if message.contains("closed the connection") && !detail.trim().is_empty() {
                    return Err(format!("{message} {}", trim_ask_error(&detail)));
                }
            }
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permission_policy_allows_read_only_kinds_and_rejects_writes() {
        let options = json!([
            { "optionId": "once", "kind": "allow_once", "name": "Allow once" },
            { "optionId": "always", "kind": "allow_always", "name": "Always allow" },
            { "optionId": "reject", "kind": "reject_once", "name": "Reject" }
        ]);
        let read = permission_policy(&json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "t1", "title": "Read file", "kind": "read" },
            "options": options
        }));
        assert!(read.1);
        assert_eq!(read.0["outcome"]["optionId"], "once");
        let edit = permission_policy(&json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "t2", "title": "Edit file", "kind": "edit" },
            "options": options
        }));
        assert!(!edit.1);
        assert_eq!(edit.0["outcome"]["optionId"], "reject");
        let shell = permission_policy(&json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "t3", "title": "Run shell", "kind": "execute" },
            "options": options
        }));
        assert!(!shell.1);
        assert_eq!(shell.0["outcome"]["optionId"], "reject");
    }

    #[test]
    fn config_option_and_plan_detection_are_stable() {
        let options = vec![
            json!({ "id": "model", "currentValue": "opencode-go/kimi-k3.1-pro-fast", "options": [] }),
            json!({ "id": "mode", "currentValue": "build", "options": [{ "value": "build" }, { "value": "plan" }] }),
        ];
        assert_eq!(config_option_value(&options, "model").as_deref(), Some("opencode-go/kimi-k3.1-pro-fast"));
        assert!(mode_supports_plan(&options));
        assert_eq!(config_option_value(&options, "missing"), None);
    }

    #[test]
    fn read_only_permissions_json_denies_shell_edit_web_and_subagent() {
        let value: Value = serde_json::from_str(READ_ONLY_PERMISSIONS_JSON).expect("permissions json");
        let rules = value.get("permissions").and_then(Value::as_array).cloned().unwrap_or_default();
        for action in ["edit", "shell", "webfetch", "websearch", "subagent"] {
            assert!(
                rules.iter().any(|rule| rule.get("action").and_then(Value::as_str) == Some(action)
                    && rule.get("resource").and_then(Value::as_str) == Some("*")
                    && rule.get("effect").and_then(Value::as_str) == Some("deny")),
                "missing deny rule for {action}"
            );
        }
    }

    #[test]
    #[ignore]
    fn live_opencode_probe_and_ask_via_acp() {
        let probe = agent_probe();
        if !(probe.available && probe.acp) {
            eprintln!("Skipping live OpenCode ACP test: provider unavailable");
            return;
        }
        let repo = crate::expand_repo_path("~/Developer/storyroom").expect("storyroom repo");
        let prompt = "You are answering from a bounded context. Return ONLY JSON: {\"claims\":[{\"text\":\"One concise English sentence.\",\"anchors\":[{\"path\":\"apps/api/storyroom_api/main.py\",\"startLine\":1,\"endLine\":5}]}]}. REPOSITORY: Story Room. CONTEXT: main.py is the FastAPI entry module. ALLOWED ANCHORS:\n1. apps/api/storyroom_api/main.py L1–L20\nQUESTION: What is main.py?";
        match agent_ask(repo.to_string_lossy().to_string(), prompt.into(), Some("opencode/deepseek-v4.1-flash-free".into())) {
            Ok(result) => {
                assert_eq!(result.provider, "opencode");
                assert!(result.text.contains("claims"), "answer was: {}", result.text);
            }
            Err(error) => eprintln!("Live OpenCode ACP ask did not return a structured answer: {error}"),
        }
    }

    #[test]
    fn store_key_is_deterministic_and_short() {
        let first = store_key("/Users/example/repo");
        let second = store_key("/Users/example/repo");
        assert_eq!(first, second);
        assert_eq!(first.len(), 16);
        assert_ne!(first, store_key("/Users/example/other"));
    }

    #[cfg(unix)]
    fn write_script(dir: &PathBuf, name: &str, body: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let path = dir.join(name);
        fs::write(&path, body).expect("write script");
        let mut perms = fs::metadata(&path).expect("metadata").permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&path, perms).expect("chmod");
        path
    }

    #[cfg(unix)]
    #[test]
    fn agent_ask_runs_a_fake_acp_session_and_sets_plan_mode() {
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let tmp = std::env::temp_dir().join(format!("lantern-acp-test-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let script = write_script(
            &tmp,
            "fake-opencode.py",
            r#"#!/usr/bin/env python3
import sys, json
if len(sys.argv) > 1 and sys.argv[1] == '--version':
    print('opencode 0.0-fake'); sys.exit(0)
if len(sys.argv) > 1 and sys.argv[1] == 'acp' and '--help' in sys.argv:
    print('Start an ACP server'); sys.exit(0)
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
for line in sys.stdin:
    line = line.strip()
    if not line: continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {}
    if method == 'initialize':
        send({'jsonrpc':'2.0','id':mid,'result':{'protocolVersion':1,'agentCapabilities':{'loadSession':True},'agentInfo':{'name':'FakeOpenCode','version':'0.0'}}})
    elif method == 'session/new':
        send({'jsonrpc':'2.0','id':mid,'result':{'sessionId':'ses_fake_1','configOptions':[{'id':'model','name':'Model','type':'select','currentValue':'opencode-go/fake-model','options':[{'value':'opencode-go/fake-model','name':'Fake Model'}]},{'id':'mode','name':'Mode','type':'select','currentValue':'build','options':[{'value':'build','name':'Build'},{'value':'plan','name':'Plan'}]}]}})
    elif method == 'session/set_mode':
        assert params.get('modeId') == 'plan', 'plan mode must be selected'
        send({'jsonrpc':'2.0','id':mid,'result':{}})
    elif method == 'session/set_config_option':
        send({'jsonrpc':'2.0','id':mid,'result':{'configOptions':[{'id':'model','currentValue':params.get('value'),'options':[]}]}})
    elif method == 'session/prompt':
        send({'jsonrpc':'2.0','method':'session/update','params':{'sessionId':'ses_fake_1','update':{'sessionUpdate':'agent_message_chunk','content':{'type':'text','text':'{"claims":['}}}})
        send({'jsonrpc':'2.0','method':'session/update','params':{'sessionId':'ses_fake_1','update':{'sessionUpdate':'agent_message_chunk','content':{'type':'text','text':'{"text":"Fake anchored claim.","anchors":[{"path":"app/src/App.tsx","startLine":1,"endLine":2}]}]}'}}}})
        send({'jsonrpc':'2.0','id':mid,'result':{'stopReason':'end_turn'}})
    else:
        if mid is not None:
            send({'jsonrpc':'2.0','id':mid,'error':{'code':-32601,'message':'unknown method'}})
"#,
        );
        unsafe {
            std::env::set_var("LANTERN_OPENCODE_BIN", &script);
            std::env::set_var("LANTERN_AGENT_TIMEOUT_SECS", "10");
        }
        let result = agent_ask(repo.to_string_lossy().to_string(), "Why this file?".into(), Some("opencode-go/fake-model".into()));
        unsafe {
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_AGENT_TIMEOUT_SECS");
        }
        let _ = fs::remove_dir_all(&tmp);
        let answer = result.expect("fake ACP ask");
        assert!(answer.text.contains("Fake anchored claim."));
        assert_eq!(answer.provider, "opencode");
        assert_eq!(answer.model.as_deref(), Some("opencode-go/fake-model"));
        assert_eq!(answer.denied_permissions, 0);
    }
}
