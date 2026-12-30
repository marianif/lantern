use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::agent_provider::{self, PermissionProfile, ProviderId};

const RPC_TIMEOUT: Duration = Duration::from_secs(20);
const SESSION_TIMEOUT: Duration = Duration::from_secs(45);
const DEFAULT_ASK_TIMEOUT_SECS: u64 = 120;
const MAX_THREAD_BYTES: usize = 6 * 1024 * 1024;
const READ_ONLY_PERMISSIONS_JSON: &str = r#"{"permissions":[{"action":"edit","resource":"*","effect":"deny"},{"action":"shell","resource":"*","effect":"deny"},{"action":"webfetch","resource":"*","effect":"deny"},{"action":"websearch","resource":"*","effect":"deny"},{"action":"subagent","resource":"*","effect":"deny"}]}"#;
const AGENT_PERMISSIONS_JSON: &str = r#"{"permissions":[{"action":"read","resource":"*","effect":"ask"},{"action":"glob","resource":"*","effect":"ask"},{"action":"grep","resource":"*","effect":"ask"},{"action":"list","resource":"*","effect":"ask"},{"action":"edit","resource":"*","effect":"ask"},{"action":"external_directory","resource":"*","effect":"ask"},{"action":"shell","resource":"*","effect":"deny"},{"action":"webfetch","resource":"*","effect":"deny"},{"action":"websearch","resource":"*","effect":"deny"},{"action":"subagent","resource":"*","effect":"deny"}]}"#;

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

fn run_probe_command(provider: ProviderId, bin: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new(bin)
        .args(args)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", provider_env_path(bin))
        .output()
        .map_err(|error| format!("Could not run {}: {error}", provider.name()))?;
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
    /// True when the provider's CLI or its ACP adapter is present on this machine.
    pub present: bool,
    /// Path of the provider's own CLI (opencode / codex / claude) when found.
    pub cli: Option<String>,
}

fn unavailable_provider(provider: ProviderId, error: String) -> AgentProviderInfo {
    AgentProviderInfo {
        id: provider.id().into(),
        name: provider.name().into(),
        available: false,
        acp: false,
        binary: None,
        version: None,
        error: Some(error),
        present: false,
        cli: None,
    }
}

fn unavailable_provider_with_cli(provider: ProviderId, error: String, cli: Option<String>) -> AgentProviderInfo {
    let present = cli.is_some();
    AgentProviderInfo {
        id: provider.id().into(),
        name: provider.name().into(),
        available: false,
        acp: false,
        binary: None,
        version: None,
        error: Some(error),
        present,
        cli,
    }
}

fn probe_adapter_handshake(provider: ProviderId, bin: &Path) -> Result<Option<String>, String> {
    let root = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("/"));
    let mut child = agent_provider::spawn_acp(
        provider,
        bin,
        &root,
        PermissionProfile::ReadOnly,
        READ_ONLY_PERMISSIONS_JSON,
        AGENT_PERMISSIONS_JSON,
    )?;
    let mut stdin = child.stdin.take().ok_or_else(|| format!("{} stdin unavailable.", provider.acp_label()))?;
    let stdout = child.stdout.take().ok_or_else(|| format!("{} stdout unavailable.", provider.acp_label()))?;
    let (tx, rx) = mpsc::channel::<Value>();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(message) = serde_json::from_str::<Value>(trimmed) {
                if tx.send(message).is_err() {
                    break;
                }
            }
        }
    });
    let initialize = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": initialize_params()
    });
    let mut line = serde_json::to_string(&initialize).map_err(|error| format!("Could not encode ACP initialize: {error}"))?;
    line.push('\n');
    let result = (|| -> Result<Option<String>, String> {
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.flush())
            .map_err(|error| format!("Could not write ACP initialize: {error}"))?;
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(format!("{} did not answer initialize in time.", provider.acp_label()));
            }
            match rx.recv_timeout(left) {
                Ok(message) => {
                    if message.get("id").and_then(Value::as_u64) != Some(1) {
                        continue;
                    }
                    if let Some(error) = message.get("error") {
                        let text = error.get("message").and_then(Value::as_str).unwrap_or("ACP initialize failed.");
                        return Err(text.to_string());
                    }
                    let version = message
                        .pointer("/result/agentInfo/version")
                        .and_then(Value::as_str)
                        .map(String::from);
                    return Ok(version);
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err(format!("{} did not answer initialize in time.", provider.acp_label()));
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(format!("{} closed the connection during initialize.", provider.acp_label()));
                }
            }
        }
    })();
    let _ = child.kill();
    let _ = child.wait();
    result
}

fn probe_provider_blocking_with_install(provider: ProviderId, allow_install: bool) -> AgentProviderInfo {
    let cli = agent_provider::find_cli(provider).map(|path| path.to_string_lossy().to_string());
    let bin = if allow_install {
        agent_provider::resolve_binary(provider)
    } else {
        match agent_provider::find_binary(provider) {
            Ok(Some(bin)) => Ok(bin),
            Ok(None) => Err(match provider {
                ProviderId::OpenCode => "OpenCode CLI not found on PATH. Install OpenCode or set LANTERN_OPENCODE_BIN.".to_string(),
                ProviderId::Codex if cli.is_some() => {
                    "Codex CLI found on this Mac. Select Codex to install its ACP adapter automatically.".to_string()
                }
                ProviderId::Claude if cli.is_some() => {
                    "Claude CLI found on this Mac. Select Claude to install its ACP adapter automatically.".to_string()
                }
                ProviderId::Codex => "Codex CLI not found on PATH. Install Codex or set LANTERN_CODEX_ACP_BIN.".to_string(),
                ProviderId::Claude => "Claude CLI not found on PATH. Install Claude Code or set LANTERN_CLAUDE_AGENT_ACP_BIN.".to_string(),
            }),
            Err(error) => Err(error),
        }
    };
    let bin = match bin {
        Ok(bin) => bin,
        Err(error) => return unavailable_provider_with_cli(provider, error, cli),
    };
    let cli_path = cli.or_else(|| (provider == ProviderId::OpenCode).then(|| bin.to_string_lossy().to_string()));
    if provider == ProviderId::OpenCode {
        let version = run_probe_command(provider, &bin, &["--version"]).ok().and_then(|text| {
            text.lines().next().map(|line| line.trim().to_string()).filter(|line| !line.is_empty())
        });
        let acp_help = run_probe_command(provider, &bin, &["acp", "--help"]);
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
        return AgentProviderInfo {
            id: provider.id().into(),
            name: provider.name().into(),
            available: true,
            acp,
            binary: Some(bin.to_string_lossy().to_string()),
            version,
            error,
            present: true,
            cli: cli_path,
        };
    }
    match probe_adapter_handshake(provider, &bin) {
        Ok(version) => AgentProviderInfo {
            id: provider.id().into(),
            name: provider.name().into(),
            available: true,
            acp: true,
            binary: Some(bin.to_string_lossy().to_string()),
            version,
            error: None,
            present: true,
            cli: cli_path,
        },
        Err(error) => AgentProviderInfo {
            id: provider.id().into(),
            name: provider.name().into(),
            available: true,
            acp: false,
            binary: Some(bin.to_string_lossy().to_string()),
            version: None,
            error: Some(error),
            present: true,
            cli: cli_path,
        },
    }
}

#[tauri::command]
pub(crate) async fn agent_probe(provider: Option<String>) -> AgentProviderInfo {
    let parsed = ProviderId::parse(provider.as_deref());
    tauri::async_runtime::spawn_blocking(move || match parsed {
        Ok(id) => probe_provider_blocking(id),
        Err(error) => AgentProviderInfo {
            id: "unknown".into(),
            name: "Unknown".into(),
            available: false,
            acp: false,
            binary: None,
            version: None,
            error: Some(error),
            present: false,
            cli: None,
        },
    })
    .await
    .unwrap_or_else(|_| unavailable_provider(ProviderId::OpenCode, "Provider probe failed.".into()))
}

#[tauri::command]
pub(crate) async fn agent_providers() -> Vec<AgentProviderInfo> {
    tauri::async_runtime::spawn_blocking(agent_providers_blocking)
        .await
        .unwrap_or_else(|_| {
            ProviderId::all()
                .into_iter()
                .map(|provider| unavailable_provider(provider, "Provider probe failed.".into()))
                .collect()
        })
}

pub(crate) fn agent_providers_blocking() -> Vec<AgentProviderInfo> {
    let handles: Vec<_> = ProviderId::all()
        .into_iter()
        .map(|provider| thread::spawn(move || probe_provider_blocking_with_install(provider, false)))
        .collect();
    handles
        .into_iter()
        .enumerate()
        .map(|(index, handle)| {
            let provider = ProviderId::all()[index];
            handle.join().unwrap_or_else(|_| unavailable_provider(provider, "Provider probe panicked.".into()))
        })
        .collect()
}

pub(crate) fn probe_provider_blocking(provider: ProviderId) -> AgentProviderInfo {
    probe_provider_blocking_with_install(provider, true)
}

#[cfg(test)]
pub(crate) fn agent_probe_blocking() -> AgentProviderInfo {
    probe_provider_blocking(ProviderId::OpenCode)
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

/// Interactive sessions opt into ACP form elicitation (agent questions) and subagent child sessions.
/// Probe, reading, narration and one-shot sessions keep the read-only initialize params above.
fn interactive_initialize_params() -> Value {
    let mut params = initialize_params();
    params["clientCapabilities"]["elicitation"] = json!({ "form": {} });
    params["clientCapabilities"]["subagents"] = json!({});
    params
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
    guard.write_all(line.as_bytes()).map_err(|error| format!("Could not write to ACP: {error}"))?;
    guard.flush().map_err(|error| format!("Could not flush ACP: {error}"))
}

const MAX_ELICITATION_MESSAGE_CHARS: usize = 4000;
const MAX_ELICITATION_SCHEMA_BYTES: usize = 64 * 1024;
const MAX_ELICITATION_FIELDS: usize = 40;
const MAX_ELICITATION_OPTIONS: usize = 40;
const MAX_ELICITATION_CONTENT_BYTES: usize = 32 * 1024;
const MAX_SUBAGENT_DEPTH: u32 = 8;

#[derive(Clone, Debug)]
struct SubagentInfo {
    parent: String,
    depth: u32,
    title: Option<String>,
    description: Option<String>,
    state: String,
    stop_reason: Option<String>,
    cancelable: bool,
}

#[derive(Clone)]
struct PendingElicitation {
    jsonrpc_id: Value,
    /// Root interactive session used for routing and answer validation.
    session_id: String,
    subagent_id: Option<String>,
    schema: Value,
}

#[derive(Clone)]
struct PendingPermission {
    jsonrpc_id: Value,
    /// Root interactive session used for routing and answer validation.
    session_id: String,
    subagent_id: Option<String>,
    /// "read" (folder outside the chat scope) or "plan_edit" (edit requested while in Plan).
    prompt_kind: String,
    /// Canonical folders the user may allow for this session (reads).
    folders: Vec<String>,
    /// Human-readable target paths shown in the prompt.
    targets: Vec<String>,
    options: Vec<Value>,
}

#[derive(Clone, Debug)]
struct OpencodeChild {
    id: String,
    parent_id: String,
    depth: u32,
    title: Option<String>,
}

struct AcpShared {
    provider: ProviderId,
    repo_path: String,
    stdin: Mutex<ChildStdin>,
    pending: Mutex<HashMap<u64, mpsc::Sender<Value>>>,
    prompts: Mutex<HashMap<u64, String>>,
    suppress_session: Mutex<Option<String>>,
    stderr_tail: Mutex<String>,
    emitter: AppHandle,
    next_id: AtomicU64,
    /// Session-scoped authorized write roots (canonical repository root for repository chats, plugin workspace for plugin-scoped chats).
    session_grants: Mutex<HashMap<String, Vec<PathBuf>>>,
    /// Logical Lantern session mode (plan/build) per ACP session, independent of provider mode ids.
    session_modes: Mutex<HashMap<String, String>>,
    /// Last raw provider configOptions per session (before normalization).
    session_options: Mutex<HashMap<String, Vec<Value>>>,
    /// Subagent child sessions keyed by child session id, pointing at their parent session/child.
    subagents: Mutex<HashMap<String, SubagentInfo>>,
    /// Pending ACP form elicitations keyed by Lantern request id.
    elicitations: Mutex<HashMap<String, PendingElicitation>>,
    next_elicitation: AtomicU64,
    /// Session-scoped extra read roots the user explicitly allowed (outside the session's write/read scope).
    session_read_grants: Mutex<HashMap<String, Vec<PathBuf>>>,
    /// Pending ACP permission requests waiting for a user decision, keyed by Lantern request id.
    permissions: Mutex<HashMap<String, PendingPermission>>,
    next_permission: AtomicU64,
}

impl AcpShared {
    fn emit(&self, payload: Value) {
        let _ = self.emitter.emit("agent://event", payload);
    }

    fn session_grants_for(&self, session_id: &str) -> Vec<PathBuf> {
        self.session_grants
            .lock()
            .ok()
            .and_then(|grants| grants.get(session_id).cloned())
            .unwrap_or_default()
    }

    fn set_session_grants(&self, session_id: &str, roots: Vec<PathBuf>) {
        if let Ok(mut grants) = self.session_grants.lock() {
            if roots.is_empty() {
                grants.remove(session_id);
            } else {
                grants.insert(session_id.to_string(), roots);
            }
        }
    }

    fn session_read_grants_for(&self, session_id: &str) -> Vec<PathBuf> {
        self.session_read_grants
            .lock()
            .ok()
            .and_then(|grants| grants.get(session_id).cloned())
            .unwrap_or_default()
    }

    fn set_session_read_grants(&self, session_id: &str, roots: Vec<PathBuf>) {
        if let Ok(mut grants) = self.session_read_grants.lock() {
            if roots.is_empty() {
                grants.remove(session_id);
            } else {
                grants.insert(session_id.to_string(), roots);
            }
        }
    }

    fn add_session_read_grant(&self, session_id: &str, folder: PathBuf) {
        if let Ok(mut grants) = self.session_read_grants.lock() {
            let entry = grants.entry(session_id.to_string()).or_default();
            if !entry.contains(&folder) {
                entry.push(folder);
            }
        }
    }

    fn session_mode_for(&self, session_id: &str) -> String {
        self.session_modes
            .lock()
            .ok()
            .and_then(|modes| modes.get(session_id).cloned())
            .unwrap_or_else(|| "plan".to_string())
    }

    fn set_session_mode(&self, session_id: &str, mode: &str) {
        if let Ok(mut modes) = self.session_modes.lock() {
            modes.insert(session_id.to_string(), mode.to_string());
        }
    }

    fn raw_options_for(&self, session_id: &str) -> Vec<Value> {
        self.session_options
            .lock()
            .ok()
            .and_then(|options| options.get(session_id).cloned())
            .unwrap_or_default()
    }

    fn store_raw_options(&self, session_id: &str, options: Vec<Value>) {
        if let Ok(mut stored) = self.session_options.lock() {
            stored.insert(session_id.to_string(), options);
        }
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
                Err(format!("{} timed out waiting for {method}.", self.provider.acp_label()))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let tail = self.stderr_tail.lock().map(|value| value.clone()).unwrap_or_default();
                let suffix = if tail.trim().is_empty() { String::new() } else { format!(" · {}", tail.trim()) };
                Err(format!("{} closed the connection while waiting for {method}.{suffix}", self.provider.acp_label()))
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

/// Resolve an absolute candidate through its longest existing ancestor (symlinks and .. follow OS semantics).
fn resolve_permission_target(candidate: &Path) -> Option<PathBuf> {
    if !candidate.is_absolute() {
        return None;
    }
    let mut probe = candidate.to_path_buf();
    let mut suffix: Vec<std::ffi::OsString> = Vec::new();
    loop {
        match fs::canonicalize(&probe) {
            Ok(real) => {
                let mut result = real;
                for part in suffix.iter().rev() {
                    result.push(part);
                }
                return Some(result);
            }
            Err(_) => {
                // An existing but unresolvable entry (for example a dangling symlink) must never be treated as a new path.
                if fs::symlink_metadata(&probe).is_ok() {
                    return None;
                }
                let name = probe.file_name()?.to_os_string();
                suffix.push(name);
                probe = probe.parent()?.to_path_buf();
            }
        }
    }
}

fn path_in_git_metadata(resolved: &Path, repo_root: &Path) -> bool {
    let Ok(relative) = resolved.strip_prefix(repo_root) else { return false };
    relative.components().any(|component| component.as_os_str() == ".git")
}

fn permission_target_paths(tool: &Value, repo_root: &Path) -> Vec<PathBuf> {
    let mut raw_paths: Vec<String> = Vec::new();
    if let Some(locations) = tool.get("locations").and_then(Value::as_array) {
        for location in locations {
            if let Some(path) = location.get("path").and_then(Value::as_str) {
                if !path.trim().is_empty() {
                    raw_paths.push(path.to_string());
                }
            }
        }
    }
    if raw_paths.is_empty() {
        if let Some(raw_input) = tool.get("rawInput") {
            for key in ["filePath", "filepath", "path", "file"] {
                if let Some(path) = raw_input.get(key).and_then(Value::as_str) {
                    if !path.trim().is_empty() {
                        raw_paths.push(path.to_string());
                    }
                }
            }
        }
    }
    raw_paths
        .into_iter()
        .map(|raw| {
            let path = PathBuf::from(&raw);
            if path.is_absolute() {
                path
            } else {
                repo_root.join(path)
            }
        })
        .collect()
}

/// Every edit target must resolve inside one of the authorized roots; repository `.git` metadata and symlink escapes are refused.
fn edit_allowed_under_grants(tool: &Value, allowed_roots: &[PathBuf], repo_root: &Path) -> bool {
    if allowed_roots.is_empty() {
        return false;
    }
    let targets = permission_target_paths(tool, repo_root);
    if targets.is_empty() {
        return false;
    }
    targets.iter().all(|target| {
        let Some(resolved) = resolve_permission_target(target) else { return false };
        if path_in_git_metadata(&resolved, repo_root) {
            return false;
        }
        allowed_roots.iter().any(|root| resolved.starts_with(root) && resolved != *root)
    })
}

fn tool_title_lower(tool: &Value) -> String {
    tool.get("title").and_then(Value::as_str).unwrap_or("").trim().to_lowercase()
}

fn tool_raw_input(tool: &Value) -> Option<&Value> {
    tool.get("rawInput").or_else(|| tool.get("raw_input"))
}

/// Recognizes provider web fetch/search requests even when an adapter labels them as a generic search kind.
fn tool_is_web_request(tool: &Value, kind: &str) -> bool {
    let lowered = kind.trim().to_lowercase();
    if matches!(lowered.as_str(), "fetch" | "web" | "webfetch" | "web_search" | "websearch" | "browse") {
        return true;
    }
    let title = tool_title_lower(tool);
    if title.contains("web search")
        || title.contains("websearch")
        || title.contains("web_search")
        || title.contains("web-search")
        || title.contains("web fetch")
        || title.contains("webfetch")
        || title.contains("fetch url")
        || title.contains("search the web")
        || title.contains("internet search")
    {
        return true;
    }
    if let Some(raw) = tool_raw_input(tool) {
        if let Some(url) = raw.get("url").and_then(Value::as_str) {
            let trimmed = url.trim().to_lowercase();
            if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                return true;
            }
        }
        if lowered == "search" && raw.get("query").is_some() {
            let file_like = ["pattern", "path", "glob", "include", "filePath", "file"].iter().any(|key| raw.get(*key).is_some());
            if !file_like {
                return true;
            }
        }
    }
    false
}

/// Only known delegation tools may spawn a child session; arbitrary `other` tools stay rejected.
fn tool_is_subagent_spawn(tool: &Value, kind: &str) -> bool {
    let lowered = kind.trim().to_lowercase();
    if matches!(lowered.as_str(), "subagent" | "task" | "agent" | "delegate") {
        return true;
    }
    let title = tool_title_lower(tool);
    let title_like = title == "task"
        || title.starts_with("task:")
        || title.contains("subagent")
        || title.contains("sub-agent")
        || title.contains("spawn_agent")
        || title.contains("spawn agent")
        || title.contains("agent task")
        || title.contains("delegate");
    let raw = tool_raw_input(tool);
    let raw_specific = raw
        .map(|value| {
            ["subagent_type", "subagentType", "agent_type", "agentType"]
                .iter()
                .any(|key| value.get(*key).is_some())
        })
        .unwrap_or(false);
    if raw_specific {
        return true;
    }
    let raw_prompt_like = raw
        .map(|value| value.get("prompt").is_some() || value.get("description").is_some())
        .unwrap_or(false);
    if title_like && raw_prompt_like {
        return true;
    }
    // OpenCode/Claude often report delegation tools as generic kind `other`; only known task/subagent titles pass.
    lowered == "other"
        && (title == "task"
            || title.starts_with("task:")
            || title.contains("subagent")
            || title.contains("sub-agent")
            || title.contains("agent task")
            || title.contains("spawn_agent")
            || title.contains("spawn agent")
            || title.contains("delegate"))
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum PermissionDecision {
    Allow(String),
    Ask {
        prompt_kind: &'static str,
        reason: String,
        folders: Vec<String>,
        targets: Vec<String>,
    },
    Deny(String),
}

fn permission_options(params: &Value) -> Vec<Value> {
    params.get("options").and_then(Value::as_array).cloned().unwrap_or_default()
}

fn permission_option_id(options: &[Value], kinds: &[&str]) -> Option<String> {
    options
        .iter()
        .find(|option| {
            option
                .get("kind")
                .and_then(Value::as_str)
                .map(|kind| kinds.contains(&kind))
                .unwrap_or(false)
        })
        .and_then(|option| option.get("optionId"))
        .and_then(Value::as_str)
        .map(String::from)
}

fn permission_reject_id(options: &[Value]) -> Option<String> {
    options
        .iter()
        .find(|option| option.get("optionId").and_then(Value::as_str) == Some("reject"))
        .or_else(|| options.iter().find(|option| option.get("kind").and_then(Value::as_str) == Some("reject_once")))
        .or_else(|| options.iter().find(|option| option.get("kind").and_then(Value::as_str) == Some("reject_always")))
        .and_then(|option| option.get("optionId"))
        .and_then(Value::as_str)
        .map(String::from)
}

fn permission_allow_once_id(options: &[Value]) -> Option<String> {
    permission_option_id(options, &["allow_once"]).or_else(|| permission_option_id(options, &["allow_always"]))
}

fn permission_allow_always_id(options: &[Value]) -> Option<String> {
    permission_option_id(options, &["allow_always"]).or_else(|| permission_option_id(options, &["allow_once"]))
}

fn permission_outcome(option_id: Option<String>) -> Value {
    match option_id {
        Some(id) => json!({ "outcome": { "outcome": "selected", "optionId": id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    }
}

fn tool_is_read_only_kind(kind: &str) -> bool {
    matches!(kind.trim().to_lowercase().as_str(), "read" | "search" | "think")
}

/// File-oriented read tools reported under a generic kind (for example an adapter labeling list/glob as other).
fn tool_looks_like_file_read(tool: &Value, kind: &str) -> bool {
    if tool_is_read_only_kind(kind) {
        return true;
    }
    let title = tool_title_lower(tool);
    title == "read"
        || title.starts_with("read ")
        || title == "glob"
        || title.starts_with("glob ")
        || title == "grep"
        || title.starts_with("grep ")
        || title == "list"
        || title.starts_with("list ")
        || title.starts_with("list files")
        || title.starts_with("find files")
}

/// Candidate paths for read/search tools (raw input paths or locations; a bare search pattern is not a path).
fn permission_read_targets(tool: &Value, repo_root: &Path) -> Vec<PathBuf> {
    let mut raw_paths: Vec<String> = Vec::new();
    if let Some(locations) = tool.get("locations").and_then(Value::as_array) {
        for location in locations {
            if let Some(path) = location.get("path").and_then(Value::as_str) {
                if !path.trim().is_empty() {
                    raw_paths.push(path.to_string());
                }
            }
        }
    }
    if raw_paths.is_empty() {
        if let Some(raw_input) = tool_raw_input(tool) {
            for key in ["filePath", "filepath", "path", "file", "directory", "dir", "cwd", "root"] {
                if let Some(path) = raw_input.get(key).and_then(Value::as_str) {
                    if !path.trim().is_empty() {
                        raw_paths.push(path.to_string());
                    }
                }
            }
        }
    }
    raw_paths
        .into_iter()
        .map(|raw| {
            let path = PathBuf::from(&raw);
            if path.is_absolute() {
                path
            } else {
                repo_root.join(path)
            }
        })
        .collect()
}

fn read_target_folder(resolved: &Path) -> PathBuf {
    if fs::metadata(resolved).map(|meta| meta.is_dir()).unwrap_or(false) {
        return resolved.to_path_buf();
    }
    if fs::metadata(resolved).is_ok() {
        return resolved.parent().map(Path::to_path_buf).unwrap_or_else(|| resolved.to_path_buf());
    }
    let text = resolved.to_string_lossy();
    if let Some(index) = text.find(['*', '?', '[', '{']) {
        let prefix = text[..index].trim_end_matches('/');
        let candidate = if prefix.is_empty() { PathBuf::from("/") } else { PathBuf::from(prefix) };
        if fs::metadata(&candidate).map(|meta| meta.is_dir()).unwrap_or(false) {
            return candidate;
        }
        return candidate.parent().map(Path::to_path_buf).unwrap_or(candidate);
    }
    resolved.parent().map(Path::to_path_buf).unwrap_or_else(|| resolved.to_path_buf())
}

fn decision_allow(reason: String) -> PermissionDecision {
    PermissionDecision::Allow(reason)
}

fn decision_deny(reason: String) -> PermissionDecision {
    PermissionDecision::Deny(reason)
}

/// Interactive permission policy: auto-allow in-scope reads/edits, ask the user about out-of-scope reads
/// and edits attempted in Plan, and hard-deny the fixed boundaries (writes outside the granted scope,
/// shell in plugin chats, web outside Build, unknown tools, helper-session escalation).
fn interactive_permission_decision(
    params: &Value,
    write_roots: &[PathBuf],
    read_roots: &[PathBuf],
    repo_root: &Path,
    build_mode: bool,
    allow_subagents: bool,
) -> PermissionDecision {
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    let lowered_kind = kind.trim().to_lowercase();
    let web_request = tool_is_web_request(&tool, &kind);
    let shell_request = matches!(lowered_kind.as_str(), "execute" | "shell" | "terminal");
    let subagent_request = tool_is_subagent_spawn(&tool, &kind);
    let read_request = !web_request && tool_looks_like_file_read(&tool, &kind);
    let has_scope = !write_roots.is_empty();
    let repo_wide = !repo_root.as_os_str().is_empty()
        && (write_roots.iter().any(|root| root == repo_root) || read_roots.iter().any(|root| root == repo_root));

    if web_request {
        if build_mode && has_scope {
            return decision_allow(format!("allowed web request in Build mode: {kind}"));
        }
        return decision_deny(format!("Plan mode is read-only: web access needs Build ({kind})."));
    }
    if read_request {
        let mut roots: Vec<PathBuf> = write_roots.to_vec();
        for root in read_roots {
            if !roots.contains(root) {
                roots.push(root.clone());
            }
        }
        let targets = permission_read_targets(&tool, repo_root);
        if targets.is_empty() {
            // A search/list with no explicit path runs in the provider's working directory (the repository root).
            if repo_wide {
                return decision_allow(format!("allowed read-only tool kind: {kind}"));
            }
            if !repo_root.as_os_str().is_empty() {
                let folder = fs::canonicalize(repo_root).unwrap_or_else(|_| repo_root.to_path_buf());
                return PermissionDecision::Ask {
                    prompt_kind: "read",
                    reason: "read access outside this chat's allowed folder".into(),
                    folders: vec![folder.to_string_lossy().to_string()],
                    targets: vec![folder.to_string_lossy().to_string()],
                };
            }
            return decision_allow(format!("allowed read-only tool kind: {kind}"));
        }
        let mut outside_folders: Vec<String> = Vec::new();
        let mut outside_targets: Vec<String> = Vec::new();
        for target in &targets {
            let resolved = resolve_permission_target(target).unwrap_or_else(|| target.clone());
            let covered = roots.iter().any(|root| resolved == *root || resolved.starts_with(root));
            if covered {
                continue;
            }
            let folder = resolve_permission_target(&read_target_folder(&resolved))
                .unwrap_or_else(|| read_target_folder(&resolved));
            let folder_text = folder.to_string_lossy().to_string();
            if !outside_folders.contains(&folder_text) {
                outside_folders.push(folder_text);
            }
            let target_text = resolved.to_string_lossy().to_string();
            if !outside_targets.contains(&target_text) {
                outside_targets.push(target_text);
            }
        }
        if outside_folders.is_empty() {
            return decision_allow(format!("allowed read-only tool kind: {kind}"));
        }
        return PermissionDecision::Ask {
            prompt_kind: "read",
            reason: "read access outside this chat's allowed folder".into(),
            folders: outside_folders,
            targets: outside_targets,
        };
    }
    if lowered_kind == "edit" {
        let inside_scope = edit_allowed_under_grants(&tool, write_roots, repo_root);
        if build_mode && inside_scope {
            if write_roots.iter().any(|root| root == repo_root) {
                return decision_allow(format!("allowed edit inside the repository: {kind}"));
            }
            return decision_allow(format!("allowed edit inside the granted plugin workspace: {kind}"));
        }
        if !build_mode && inside_scope {
            let targets = permission_target_paths(&tool, repo_root)
                .iter()
                .map(|target| resolve_permission_target(target).unwrap_or_else(|| target.clone()).to_string_lossy().to_string())
                .collect();
            return PermissionDecision::Ask {
                prompt_kind: "plan_edit",
                reason: "Plan mode is read-only; allowing this edit switches this chat to Build".into(),
                folders: Vec::new(),
                targets,
            };
        }
        if !has_scope {
            return decision_deny(format!("No writable folder is registered for this chat: {kind}"));
        }
        return decision_deny(format!("Edit outside the authorized write scope: {kind}"));
    }
    if shell_request {
        if build_mode && write_roots.iter().any(|root| root == repo_root) && !repo_root.as_os_str().is_empty() {
            return decision_allow(format!("allowed shell command in repository Build mode: {kind}"));
        }
        if build_mode {
            return decision_deny(format!("Shell stays disabled in plugin chats: {kind}"));
        }
        return decision_deny(format!("Plan mode is read-only: shell needs Build ({kind})."));
    }
    if subagent_request {
        if allow_subagents {
            return decision_allow(format!("allowed subagent delegation with inherited permissions: {kind}"));
        }
        return decision_deny(format!("read-only helper session: {kind} request rejected"));
    }
    if build_mode {
        return decision_deny(format!("permission request rejected: {kind}"));
    }
    decision_deny(format!("Plan mode is read-only: {kind} requests are disabled."))
}

/// Read-only helper sessions (reading, narration, one-shot ask) never allow edits, shell, web or subagents.
fn permission_policy(params: &Value, _allowed_roots: &[PathBuf], _repo_root: &Path) -> (Value, bool, String) {
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    let web_request = tool_is_web_request(&tool, &kind);
    let allowed = tool_is_read_only_kind(&kind) && !web_request;
    let options = permission_options(params);
    let reason = if allowed {
        format!("allowed read-only tool kind: {kind}")
    } else {
        format!("read-only helper session: {kind} request rejected")
    };
    let outcome = if allowed {
        permission_outcome(permission_allow_once_id(&options))
    } else {
        permission_outcome(permission_reject_id(&options))
    };
    (outcome, allowed, reason)
}

fn emit_permission_request(
    shared: &AcpShared,
    params: &Value,
    request_id: &str,
    root_session: &str,
    subagent_id: Option<&str>,
    prompt_kind: &str,
    reason: &str,
    folders: &[String],
    targets: &[String],
) {
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let tool_call_id = tool.get("toolCallId").and_then(Value::as_str).map(String::from);
    let title = tool.get("title").and_then(Value::as_str).unwrap_or("Tool permission").to_string();
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    let mut payload = json!({
        "repoPath": shared.repo_path,
        "sessionId": root_session,
        "type": "permission_request",
        "requestId": request_id,
        "toolCallId": tool_call_id,
        "title": title,
        "kind": kind,
        "promptKind": prompt_kind,
        "reason": reason,
        "folders": folders,
        "targets": targets,
    });
    if let Some(subagent_id) = subagent_id {
        payload["subagentId"] = json!(subagent_id);
    }
    shared.emit(payload);
}

fn emit_permission_resolved(
    shared: &AcpShared,
    request_id: &str,
    pending: &PendingPermission,
    decision: &str,
    allowed: bool,
    reason: &str,
) {
    let mut payload = json!({
        "repoPath": shared.repo_path,
        "sessionId": pending.session_id,
        "type": "permission_resolved",
        "requestId": request_id,
        "decision": decision,
        "allowed": allowed,
        "reason": reason,
        "promptKind": pending.prompt_kind,
        "folders": pending.folders,
        "targets": pending.targets,
    });
    if let Some(subagent_id) = pending.subagent_id.as_deref() {
        payload["subagentId"] = json!(subagent_id);
    }
    shared.emit(payload);
}

fn cancel_pending_permissions(shared: &AcpShared, session_root: Option<&str>, reason: &str, respond: bool) {
    let removed: Vec<(String, PendingPermission)> = {
        let Ok(mut map) = shared.permissions.lock() else { return };
        let keys: Vec<String> = map
            .iter()
            .filter(|(_, pending)| session_root.map(|root| pending.session_id == root).unwrap_or(true))
            .map(|(key, _)| key.clone())
            .collect();
        keys.into_iter().filter_map(|key| map.remove(&key).map(|pending| (key, pending))).collect()
    };
    for (request_id, pending) in removed {
        if respond {
            let options = pending.options.clone();
            let _ = write_json(
                &shared.stdin,
                &json!({ "jsonrpc": "2.0", "id": pending.jsonrpc_id, "result": permission_outcome(permission_reject_id(&options)) }),
            );
        }
        emit_permission_resolved(shared, &request_id, &pending, "cancelled", false, reason);
    }
}

fn emit_permission(
    shared: &AcpShared,
    params: &Value,
    allowed: bool,
    reason: &str,
    root_session: &str,
    subagent_id: Option<&str>,
) {
    let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
    let tool_call_id = tool.get("toolCallId").and_then(Value::as_str).map(String::from);
    let title = tool.get("title").and_then(Value::as_str).unwrap_or("Tool permission").to_string();
    let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
    let mut payload = json!({
        "repoPath": shared.repo_path,
        "sessionId": root_session,
        "type": "permission",
        "toolCallId": tool_call_id,
        "title": title,
        "kind": kind,
        "allowed": allowed,
        "reason": reason
    });
    if let Some(subagent_id) = subagent_id {
        payload["subagentId"] = json!(subagent_id);
    }
    shared.emit(payload);
}

fn available_commands_from_update(update: &Value) -> Vec<Value> {
    update
        .get("availableCommands")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let name = item.get("name").and_then(Value::as_str)?.trim();
                    if name.is_empty() {
                        return None;
                    }
                    let description = item.get("description").and_then(Value::as_str).unwrap_or("").trim();
                    let hint = item
                        .get("input")
                        .and_then(|input| input.get("hint"))
                        .and_then(Value::as_str)
                        .map(String::from);
                    Some(json!({
                        "name": name,
                        "description": description,
                        "inputHint": hint
                    }))
                })
                .collect::<Vec<Value>>()
        })
        .unwrap_or_default()
}

const MAX_TOOL_COMMAND_CHARS: usize = 200;

fn single_line_trimmed(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn truncate_tool_command(text: &str) -> String {
    if text.chars().count() <= MAX_TOOL_COMMAND_CHARS {
        return text.to_string();
    }
    let mut out: String = text.chars().take(MAX_TOOL_COMMAND_CHARS - 1).collect();
    out.push('…');
    out
}

fn command_text_from_value(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Array(items) => {
            let parts: Vec<&str> = items.iter().filter_map(Value::as_str).collect();
            if parts.is_empty() { None } else { Some(parts.join(" ")) }
        }
        Value::Object(map) => ["command", "cmd", "script", "shell"]
            .iter()
            .find_map(|key| map.get(*key).and_then(command_text_from_value)),
        _ => None,
    }
}

fn tool_command_summary(tool: &Value, kind: Option<&str>) -> Option<String> {
    let raw = tool.get("rawInput").or_else(|| tool.get("raw_input"))?;
    let lowered_kind = kind.unwrap_or("").trim().to_lowercase();
    let command_like = matches!(lowered_kind.as_str(), "execute" | "shell" | "terminal" | "bash");
    let command = match raw {
        Value::Object(map) => ["command", "cmd", "script", "shell"]
            .iter()
            .find_map(|key| map.get(*key).and_then(command_text_from_value))?,
        Value::String(text) if command_like => text.clone(),
        Value::Array(_) if command_like => command_text_from_value(raw)?,
        _ => return None,
    };
    let normalized = single_line_trimmed(&command);
    if normalized.is_empty() { None } else { Some(truncate_tool_command(&normalized)) }
}

fn output_text_from_value(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(items) => items
            .iter()
            .map(output_text_from_value)
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        Value::Object(map) => ["output", "stdout", "stderr", "text", "content"]
            .iter()
            .filter_map(|key| map.get(*key))
            .map(output_text_from_value)
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

fn tool_output_text(tool: &Value) -> Option<String> {
    if let Some(raw) = tool.get("rawOutput").or_else(|| tool.get("raw_output")) {
        if !raw.is_null() {
            return Some(output_text_from_value(raw));
        }
    }
    let content = tool.get("content")?;
    let mut parts: Vec<String> = Vec::new();
    if let Some(blocks) = content.as_array() {
        for block in blocks {
            match block.get("type").and_then(Value::as_str) {
                Some("content") => {
                    if let Some(inner) = block.get("content") {
                        let text = content_blocks_text(inner);
                        if !text.is_empty() { parts.push(text); }
                    }
                }
                Some("text") => {
                    if let Some(text) = block.get("text").and_then(Value::as_str) {
                        if !text.is_empty() { parts.push(text.to_string()); }
                    }
                }
                _ => {}
            }
        }
    } else if let Some(text) = content.get("text").and_then(Value::as_str) {
        if !text.is_empty() { parts.push(text.to_string()); }
    }
    if parts.is_empty() { None } else { Some(parts.join("\n")) }
}

fn tool_output_line_count(tool: &Value) -> Option<usize> {
    let text = tool_output_text(tool)?;
    Some(text.lines().count())
}

fn emit_update(shared: &AcpShared, session_id: &str, subagent_id: Option<&str>, update: &Value) {
    let kind = update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("");
    match kind {
        "agent_message_chunk" => {
            let text = update.pointer("/content/text").and_then(Value::as_str).unwrap_or("");
            if text.is_empty() {
                return;
            }
            let message_id = update.get("messageId").and_then(Value::as_str).map(String::from);
            let mut payload = json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "message_chunk",
                "messageId": message_id,
                "text": text
            });
            if let Some(subagent_id) = subagent_id {
                payload["subagentId"] = json!(subagent_id);
            }
            shared.emit(payload);
        }
        "agent_thought_chunk" => {
            let text = update.pointer("/content/text").and_then(Value::as_str).unwrap_or("");
            if text.is_empty() {
                return;
            }
            let message_id = update.get("messageId").and_then(Value::as_str).map(String::from);
            let mut payload = json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "thought_chunk",
                "messageId": message_id,
                "text": text
            });
            if let Some(subagent_id) = subagent_id {
                payload["subagentId"] = json!(subagent_id);
            }
            shared.emit(payload);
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
            let tool_kind = update.get("kind").and_then(Value::as_str);
            if let Some(tool_kind) = tool_kind {
                payload["kind"] = json!(tool_kind);
            }
            if let Some(command) = tool_command_summary(update, tool_kind) {
                payload["command"] = json!(command);
            }
            if let Some(lines) = tool_output_line_count(update) {
                payload["outputLines"] = json!(lines);
            }
            if let Some(path) = path {
                payload["path"] = json!(path);
            }
            if let Some(subagent_id) = subagent_id {
                payload["subagentId"] = json!(subagent_id);
            }
            shared.emit(payload);
        }
        "available_commands_update" => {
            if subagent_id.is_some() {
                return;
            }
            let commands = available_commands_from_update(update);
            shared.emit(json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "commands_update",
                "commands": commands
            }));
        }
        "compaction_update" => {
            if subagent_id.is_some() {
                return;
            }
            let status = update.get("status").and_then(Value::as_str).unwrap_or("completed");
            if matches!(status, "completed" | "complete" | "succeeded" | "finished") {
                shared.emit(json!({
                    "repoPath": shared.repo_path,
                    "sessionId": session_id,
                    "type": "compacted"
                }));
            }
        }
        _ => {}
    }
}

fn subagent_state_for(raw: Option<&str>, stop_reason: Option<&str>) -> String {
    let value = raw.unwrap_or("").trim().to_lowercase();
    let reason = stop_reason.unwrap_or("").trim().to_lowercase();
    match value.as_str() {
        "requires_action" | "requiresaction" | "waiting" => "requires_action",
        "running" | "in_progress" | "inprogress" | "started" => "running",
        "failed" | "error" => "failed",
        "cancelled" | "canceled" => "cancelled",
        "done" | "completed" | "complete" | "succeeded" | "end_turn" => "done",
        "idle" => {
            if reason == "cancelled" || reason == "canceled" {
                "cancelled"
            } else if reason == "error" || reason == "failed" {
                "failed"
            } else {
                "done"
            }
        }
        _ => "idle",
    }
    .to_string()
}

fn root_session_for(shared: &AcpShared, session_id: &str) -> String {
    let Ok(map) = shared.subagents.lock() else { return session_id.to_string() };
    let mut current = session_id.to_string();
    for _ in 0..64 {
        match map.get(&current) {
            Some(info) if !info.parent.trim().is_empty() && info.parent != current => current = info.parent.clone(),
            _ => break,
        }
    }
    current
}

fn session_is_suppressed(shared: &AcpShared, root_session: &str) -> bool {
    shared
        .suppress_session
        .lock()
        .map(|guard| guard.as_deref() == Some(root_session))
        .unwrap_or(false)
}

fn opencode_child_meta(value: &Value) -> Option<OpencodeChild> {
    let meta = value.get("_meta")?.get("opencode/child-session")?;
    let id = meta.get("id").and_then(Value::as_str)?.trim();
    if id.is_empty() {
        return None;
    }
    let parent_id = meta.get("parentID").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if parent_id.is_empty() {
        return None;
    }
    let depth = meta.get("depth").and_then(Value::as_u64).unwrap_or(1).clamp(1, MAX_SUBAGENT_DEPTH as u64) as u32;
    let title = meta
        .get("title")
        .and_then(Value::as_str)
        .map(|title| title.trim().to_string())
        .filter(|title| !title.is_empty());
    Some(OpencodeChild { id: id.to_string(), parent_id, depth, title })
}

fn emit_subagent_snapshot(shared: &AcpShared, root_session: &str, child_id: &str, info: &SubagentInfo) {
    let parent_id = if info.parent == root_session { Value::Null } else { json!(info.parent) };
    shared.emit(json!({
        "repoPath": shared.repo_path,
        "sessionId": root_session,
        "type": "subagent_update",
        "subagentId": child_id,
        "parentSubagentId": parent_id,
        "depth": info.depth,
        "title": info.title,
        "description": info.description,
        "state": info.state,
        "stopReason": info.stop_reason,
        "cancelable": info.cancelable
    }));
}

/// Records an OpenCode child session announced through `_meta["opencode/child-session"]` and emits its snapshot when new/changed.
fn register_opencode_child(shared: &AcpShared, outer_session_id: &str, child: &OpencodeChild, allow_emit: bool) -> (String, SubagentInfo) {
    let mut changed = false;
    let info = {
        let Ok(mut map) = shared.subagents.lock() else {
            let fallback = SubagentInfo {
                parent: child.parent_id.clone(),
                depth: child.depth,
                title: child.title.clone(),
                description: None,
                state: "running".to_string(),
                stop_reason: None,
                cancelable: false,
            };
            return (outer_session_id.to_string(), fallback);
        };
        let target_state = if allow_emit { "running" } else { "idle" };
        if let Some(existing) = map.get_mut(&child.id) {
            if let Some(title) = &child.title {
                if existing.title.as_deref() != Some(title.as_str()) {
                    existing.title = Some(title.clone());
                    changed = true;
                }
            }
            if existing.state != target_state {
                existing.state = target_state.to_string();
                existing.stop_reason = None;
                changed = true;
            }
            existing.clone()
        } else {
            let parent_depth = map.get(&child.parent_id).map(|parent| parent.depth + 1);
            let depth = parent_depth.unwrap_or(child.depth).clamp(1, MAX_SUBAGENT_DEPTH);
            let info = SubagentInfo {
                parent: child.parent_id.clone(),
                depth,
                title: child.title.clone(),
                description: None,
                state: target_state.to_string(),
                stop_reason: None,
                cancelable: false,
            };
            map.insert(child.id.clone(), info.clone());
            changed = true;
            info
        }
    };
    let outer_is_child = shared.subagents.lock().ok().map(|map| map.contains_key(outer_session_id)).unwrap_or(false);
    let root = if outer_is_child { root_session_for(shared, outer_session_id) } else { outer_session_id.to_string() };
    if changed && allow_emit {
        emit_subagent_snapshot(shared, &root, &child.id, &info);
    }
    (root, info)
}

fn handle_standard_subagent_update(shared: &AcpShared, outer_session_id: &str, update: &Value) {
    let Some(child_id) = update.get("sessionId").and_then(Value::as_str).map(str::trim).filter(|id| !id.is_empty()) else { return };
    if child_id == outer_session_id {
        return;
    }
    let (raw_state, stop_reason) = match update.get("state") {
        Some(Value::Object(state)) => (
            state.get("state").and_then(Value::as_str).map(String::from),
            state.get("stopReason").and_then(Value::as_str).map(String::from),
        ),
        Some(Value::String(state)) => (Some(state.clone()), None),
        _ => (None, None),
    };
    let title = update.get("title").and_then(Value::as_str).map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let description = update
        .get("description")
        .and_then(Value::as_str)
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    let cancelable = update.get("capabilities").map(|caps| caps.get("cancel").map(|cancel| cancel.is_object()).unwrap_or(false));
    let root = root_session_for(shared, outer_session_id);
    let parent_depth = shared.subagents.lock().ok().and_then(|map| map.get(outer_session_id).map(|info| info.depth));
    let info = {
        let Ok(mut map) = shared.subagents.lock() else { return };
        if let Some(existing) = map.get_mut(child_id) {
            if let Some(title) = title {
                existing.title = Some(title);
            }
            if let Some(description) = description {
                existing.description = Some(description);
            }
            if let Some(raw_state) = raw_state {
                existing.state = subagent_state_for(Some(&raw_state), stop_reason.as_deref());
                existing.stop_reason = stop_reason;
            }
            if let Some(cancelable) = cancelable {
                existing.cancelable = cancelable;
            }
            existing.clone()
        } else {
            let depth = parent_depth.map(|depth| (depth + 1).min(MAX_SUBAGENT_DEPTH)).unwrap_or(1);
            let state = raw_state
                .as_deref()
                .map(|value| subagent_state_for(Some(value), stop_reason.as_deref()))
                .unwrap_or_else(|| "running".to_string());
            let info = SubagentInfo {
                parent: outer_session_id.to_string(),
                depth,
                title,
                description,
                state,
                stop_reason,
                cancelable: cancelable.unwrap_or(false),
            };
            map.insert(child_id.to_string(), info.clone());
            info
        }
    };
    if !session_is_suppressed(shared, &root) {
        emit_subagent_snapshot(shared, &root, child_id, &info);
    }
}

fn resolve_update_context(shared: &AcpShared, outer_session_id: &str, update: &Value) -> (String, Option<String>) {
    let outer_is_child = shared.subagents.lock().ok().map(|map| map.contains_key(outer_session_id)).unwrap_or(false);
    let base_root = if outer_is_child { root_session_for(shared, outer_session_id) } else { outer_session_id.to_string() };
    if let Some(child) = opencode_child_meta(update) {
        let allow_emit = !session_is_suppressed(shared, &base_root);
        let (root, _) = register_opencode_child(shared, &base_root, &child, allow_emit);
        return (root, Some(child.id));
    }
    if outer_is_child {
        (base_root, Some(outer_session_id.to_string()))
    } else {
        (outer_session_id.to_string(), None)
    }
}

fn content_blocks_text(value: &Value) -> String {
    if let Some(blocks) = value.as_array() {
        return blocks
            .iter()
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("");
    }
    value.get("text").and_then(Value::as_str).unwrap_or("").to_string()
}

fn handle_subagent_message(shared: &AcpShared, root_session: &str, subagent_id: &str, outer_session_id: &str, update: &Value) {
    let kind = update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("");
    let message_id = update.get("messageId").and_then(Value::as_str).unwrap_or("");
    if message_id.is_empty() {
        return;
    }
    let text = content_blocks_text(update.get("content").unwrap_or(&Value::Null));
    if text.is_empty() {
        return;
    }
    let append = kind == "session_message_chunk";
    let direction = if kind == "session_message" && update.get("senderSessionId").and_then(Value::as_str) == Some(outer_session_id) {
        "out"
    } else {
        "in"
    };
    shared.emit(json!({
        "repoPath": shared.repo_path,
        "sessionId": root_session,
        "type": "subagent_message",
        "subagentId": subagent_id,
        "messageId": message_id,
        "direction": direction,
        "text": text,
        "append": append
    }));
}

fn elicitation_option_values(schema: &Value) -> Option<Vec<Value>> {
    if let Some(members) = schema.get("oneOf").or_else(|| schema.get("anyOf")).and_then(Value::as_array) {
        return Some(
            members
                .iter()
                .filter_map(|member| {
                    member.get("const").cloned().or_else(|| {
                        let values = member.get("enum").and_then(Value::as_array)?;
                        if values.len() == 1 { values.first().cloned() } else { None }
                    })
                })
                .collect(),
        );
    }
    schema.get("enum").and_then(Value::as_array).cloned()
}

fn value_matches_elicitation_field(value: &Value, schema: &Value) -> bool {
    if let Some(options) = elicitation_option_values(schema) {
        if !options.contains(value) {
            return false;
        }
    }
    match schema.get("type").and_then(Value::as_str).unwrap_or("") {
        "string" => value.is_string(),
        "number" => value.as_f64().is_some(),
        "integer" => value.as_i64().is_some() || value.as_u64().is_some() || value.as_f64().map(|number| number.fract() == 0.0).unwrap_or(false),
        "boolean" => value.is_boolean(),
        "array" => {
            let Some(items) = value.as_array() else { return false };
            let item_schema = schema.get("items").unwrap_or(&Value::Null);
            items.iter().all(|item| value_matches_elicitation_field(item, item_schema))
        }
        _ => true,
    }
}

fn validate_elicitation_schema(schema: &Value) -> Result<(), String> {
    let Some(object) = schema.as_object() else { return Err("requestedSchema must be an object.".into()) };
    if object.get("type").and_then(Value::as_str) != Some("object") {
        return Err("requestedSchema must be a flat object schema.".into());
    }
    let Some(properties) = object.get("properties").and_then(Value::as_object) else {
        return Err("requestedSchema needs a properties object.".into());
    };
    if properties.len() > MAX_ELICITATION_FIELDS {
        return Err("The question has too many fields.".into());
    }
    for (key, schema) in properties {
        if !schema.is_object() {
            return Err(format!("Invalid schema for field {key}."));
        }
        if let Some(options) = elicitation_option_values(schema) {
            if options.len() > MAX_ELICITATION_OPTIONS {
                return Err(format!("Too many options for field {key}."));
            }
        }
        if let Some(items) = schema.get("items") {
            if let Some(options) = elicitation_option_values(items) {
                if options.len() > MAX_ELICITATION_OPTIONS {
                    return Err(format!("Too many options for field {key}."));
                }
            }
        }
    }
    let bytes = serde_json::to_string(schema).map(|text| text.len()).unwrap_or(usize::MAX);
    if bytes > MAX_ELICITATION_SCHEMA_BYTES {
        return Err("The question schema is too large.".into());
    }
    Ok(())
}

fn validate_elicitation_content(schema: &Value, content: &Value) -> Result<(), String> {
    let Some(object) = content.as_object() else { return Err("Elicitation content must be an object.".into()) };
    let size = serde_json::to_string(content).map(|text| text.len()).unwrap_or(usize::MAX);
    if size > MAX_ELICITATION_CONTENT_BYTES {
        return Err("Elicitation answer is too large.".into());
    }
    let Some(properties) = schema.get("properties").and_then(Value::as_object) else {
        return Err("Question schema is invalid.".into());
    };
    if let Some(required) = schema.get("required").and_then(Value::as_array) {
        for key in required.iter().filter_map(Value::as_str) {
            let present = object.get(key).map(|value| !value.is_null()).unwrap_or(false);
            if !present {
                return Err(format!("Missing required answer: {key}"));
            }
        }
    }
    for (key, value) in object {
        let Some(field_schema) = properties.get(key) else {
            return Err(format!("Unknown answer field: {key}"));
        };
        if value.is_null() {
            return Err(format!("Answer field {key} cannot be null."));
        }
        if !value_matches_elicitation_field(value, field_schema) {
            return Err(format!("Answer field {key} has an invalid value."));
        }
    }
    Ok(())
}

fn emit_elicitation_resolved(
    shared: &AcpShared,
    request_id: &str,
    session_id: &str,
    subagent_id: Option<&str>,
    action: &str,
    content: Option<&Value>,
    reason: Option<&str>,
) {
    let mut payload = json!({
        "repoPath": shared.repo_path,
        "sessionId": session_id,
        "type": "elicitation_resolved",
        "requestId": request_id,
        "action": action
    });
    if let Some(subagent_id) = subagent_id {
        payload["subagentId"] = json!(subagent_id);
    }
    if let Some(content) = content {
        payload["content"] = content.clone();
    }
    if let Some(reason) = reason {
        payload["reason"] = json!(reason);
    }
    shared.emit(payload);
}

fn cancel_pending_elicitations(shared: &AcpShared, session_root: Option<&str>, reason: &str, respond: bool) {
    let removed: Vec<(String, PendingElicitation)> = {
        let Ok(mut map) = shared.elicitations.lock() else { return };
        let keys: Vec<String> = map
            .iter()
            .filter(|(_, pending)| session_root.map(|root| pending.session_id == root).unwrap_or(true))
            .map(|(key, _)| key.clone())
            .collect();
        keys.into_iter().filter_map(|key| map.remove(&key).map(|pending| (key, pending))).collect()
    };
    for (request_id, pending) in removed {
        if respond {
            let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": pending.jsonrpc_id, "result": { "action": "cancel" } }));
        }
        emit_elicitation_resolved(shared, &request_id, &pending.session_id, pending.subagent_id.as_deref(), "cancel", None, Some(reason));
    }
}

fn respond_elicitation_error(shared: &AcpShared, id: &Value, code: i64, message: &str) {
    let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }));
}

fn permission_context(shared: &AcpShared, params: &Value) -> (String, Option<String>) {
    let raw_session = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
    let tool = params.get("toolCall");
    if let Some(child) = tool.and_then(opencode_child_meta) {
        let (root, _) = register_opencode_child(shared, raw_session, &child, true);
        return (root, Some(child.id));
    }
    if let Some(child) = opencode_child_meta(params) {
        let (root, _) = register_opencode_child(shared, raw_session, &child, true);
        return (root, Some(child.id));
    }
    let is_child = shared.subagents.lock().ok().map(|map| map.contains_key(raw_session)).unwrap_or(false);
    if is_child {
        let root = root_session_for(shared, raw_session);
        return (root, Some(raw_session.to_string()));
    }
    // OpenCode prefixes child tool call ids with "<childSessionId>:" even when permission metadata is absent.
    if let Some(tool_call_id) = tool.and_then(|tool| tool.get("toolCallId")).and_then(Value::as_str) {
        if let Ok(map) = shared.subagents.lock() {
            if let Some(child) = map.keys().find(|key| tool_call_id.starts_with(&format!("{key}:"))) {
                return (raw_session.to_string(), Some(child.clone()));
            }
        }
    }
    (raw_session.to_string(), None)
}

fn handle_elicitation_create(shared: &AcpShared, id: &Value, params: &Value) {
    let mode = params.get("mode").and_then(Value::as_str).unwrap_or("");
    if mode != "form" {
        respond_elicitation_error(shared, id, -32602, "Only form elicitation is supported by Lantern.");
        return;
    }
    let raw_session = params.get("sessionId").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if raw_session.is_empty() {
        respond_elicitation_error(shared, id, -32602, "A session-scoped form elicitation is required.");
        return;
    }
    let raw_message = params.get("message").and_then(Value::as_str).unwrap_or("").trim();
    if raw_message.is_empty() {
        respond_elicitation_error(shared, id, -32602, "An elicitation message is required.");
        return;
    }
    let message: String = raw_message.chars().take(MAX_ELICITATION_MESSAGE_CHARS).collect();
    let schema = params.get("requestedSchema").cloned().unwrap_or(Value::Null);
    if let Err(error) = validate_elicitation_schema(&schema) {
        respond_elicitation_error(shared, id, -32602, &error);
        return;
    }
    let tool_call_id = params.get("toolCallId").and_then(Value::as_str).map(String::from);
    let mut root = raw_session.clone();
    let mut subagent_id: Option<String> = None;
    if let Some(child) = opencode_child_meta(params) {
        let (resolved_root, _) = register_opencode_child(shared, &raw_session, &child, true);
        root = resolved_root;
        subagent_id = Some(child.id);
    } else {
        let is_child = shared.subagents.lock().ok().map(|map| map.contains_key(&raw_session)).unwrap_or(false);
        if is_child {
            root = root_session_for(shared, &raw_session);
            subagent_id = Some(raw_session.clone());
        }
    }
    if subagent_id.is_none() {
        if let Some(tool_call_id) = &tool_call_id {
            if let Ok(map) = shared.subagents.lock() {
                if let Some(child) = map.keys().find(|key| tool_call_id.starts_with(&format!("{key}:"))) {
                    subagent_id = Some(child.clone());
                }
            }
        }
    }
    let request_id = format!("elicit-{}", shared.next_elicitation.fetch_add(1, Ordering::SeqCst));
    let pending = PendingElicitation {
        jsonrpc_id: id.clone(),
        session_id: root.clone(),
        subagent_id: subagent_id.clone(),
        schema: schema.clone(),
    };
    if let Ok(mut map) = shared.elicitations.lock() {
        map.insert(request_id.clone(), pending);
    } else {
        respond_elicitation_error(shared, id, -32603, "Could not store the question.");
        return;
    }
    let mut payload = json!({
        "repoPath": shared.repo_path,
        "sessionId": root,
        "type": "elicitation",
        "requestId": request_id,
        "message": message,
        "schema": schema
    });
    if let Some(subagent_id) = subagent_id {
        payload["subagentId"] = json!(subagent_id);
    }
    if let Some(tool_call_id) = tool_call_id {
        payload["toolCallId"] = json!(tool_call_id);
    }
    shared.emit(payload);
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
                let (root_session, subagent_id) = permission_context(&shared, &params);
                let write_roots = shared.session_grants_for(&root_session);
                let read_roots = shared.session_read_grants_for(&root_session);
                let build_mode = shared.session_mode_for(&root_session) == "build";
                let options = permission_options(&params);
                match interactive_permission_decision(&params, &write_roots, &read_roots, Path::new(&shared.repo_path), build_mode, true) {
                    PermissionDecision::Allow(reason) => {
                        if let Some(id) = id {
                            let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": permission_outcome(permission_allow_once_id(&options)) }));
                        }
                        let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
                        let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("");
                        // In-scope reads are quiet: the user only hears about decisions that affect them.
                        if !tool_looks_like_file_read(&tool, kind) || tool_is_web_request(&tool, kind) {
                            emit_permission(&shared, &params, true, &reason, &root_session, subagent_id.as_deref());
                        }
                    }
                    PermissionDecision::Deny(reason) => {
                        if let Some(id) = id {
                            let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": permission_outcome(permission_reject_id(&options)) }));
                        }
                        emit_permission(&shared, &params, false, &reason, &root_session, subagent_id.as_deref());
                    }
                    PermissionDecision::Ask { prompt_kind, reason, folders, targets } => {
                        if permission_allow_once_id(&options).is_none() || id.is_none() {
                            let reason = format!("{reason} (the provider offered no allow option)");
                            if let Some(id) = id {
                                let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": permission_outcome(permission_reject_id(&options)) }));
                            }
                            emit_permission(&shared, &params, false, &reason, &root_session, subagent_id.as_deref());
                        } else {
                            let request_id = format!("perm-{}", shared.next_permission.fetch_add(1, Ordering::SeqCst));
                            let pending = PendingPermission {
                                jsonrpc_id: id.clone().unwrap_or(Value::Null),
                                session_id: root_session.clone(),
                                subagent_id: subagent_id.clone(),
                                prompt_kind: prompt_kind.to_string(),
                                folders: folders.clone(),
                                targets: targets.clone(),
                                options,
                            };
                            if let Ok(mut map) = shared.permissions.lock() {
                                map.insert(request_id.clone(), pending);
                            } else {
                                if let Some(id) = id {
                                    let _ = write_json(&shared.stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": { "outcome": { "outcome": "cancelled" } } }));
                                }
                                continue;
                            }
                            emit_permission_request(&shared, &params, &request_id, &root_session, subagent_id.as_deref(), prompt_kind, &reason, &folders, &targets);
                        }
                    }
                }
            } else if method == "elicitation/create" {
                if let Some(id) = id {
                    handle_elicitation_create(&shared, &id, &params);
                }
            } else if method == "$/cancel_request" {
                let request_id = params.get("requestId").cloned().unwrap_or(Value::Null);
                let cancelled: Vec<(String, PendingElicitation)> = {
                    let Ok(mut map) = shared.elicitations.lock() else { continue };
                    let key = map.iter().find(|(_, pending)| pending.jsonrpc_id == request_id).map(|(key, _)| key.clone());
                    key.and_then(|key| map.remove(&key).map(|pending| (key, pending))).into_iter().collect()
                };
                for (request_id, pending) in cancelled {
                    emit_elicitation_resolved(&shared, &request_id, &pending.session_id, pending.subagent_id.as_deref(), "cancel", None, Some("The agent cancelled the question."));
                }
                let cancelled_permissions: Vec<(String, PendingPermission)> = {
                    let Ok(mut map) = shared.permissions.lock() else { continue };
                    let key = map
                        .iter()
                        .find(|(_, pending)| pending.jsonrpc_id == request_id)
                        .map(|(key, _)| key.clone());
                    key.and_then(|key| map.remove(&key).map(|pending| (key, pending))).into_iter().collect()
                };
                for (request_id, pending) in cancelled_permissions {
                    emit_permission_resolved(&shared, &request_id, &pending, "cancelled", false, "The agent cancelled the permission request.");
                }
            } else if method == "session/update" {
                let outer_session_id = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
                if let Some(update) = params.get("update") {
                    let kind = update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("");
                    if kind == "subagent_update" {
                        handle_standard_subagent_update(&shared, outer_session_id, update);
                    } else {
                        let (root_session, subagent_id) = resolve_update_context(&shared, outer_session_id, update);
                        let suppressed = session_is_suppressed(&shared, &root_session);
                        if kind == "session_message" || kind == "session_message_chunk" {
                            if let Some(subagent_id) = subagent_id.as_deref() {
                                if !suppressed {
                                    handle_subagent_message(&shared, &root_session, subagent_id, outer_session_id, update);
                                }
                            }
                        } else if kind == "available_commands_update" {
                            if subagent_id.is_none() && !suppressed {
                                emit_update(&shared, &root_session, None, update);
                            }
                        } else if !suppressed {
                            emit_update(&shared, &root_session, subagent_id.as_deref(), update);
                        }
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
            cancel_pending_elicitations(&shared, Some(&session_id), "The turn ended before the question was answered.", true);
            cancel_pending_permissions(&shared, Some(&session_id), "The turn ended before the permission was answered.", true);
        }
    }
    // The agent process ended: wake every waiter with a synthetic error.
    let closed = format!("{} closed the connection.", shared.provider.acp_label());
    if let Ok(mut map) = shared.elicitations.lock() {
        let drained: Vec<(String, PendingElicitation)> = map.drain().collect();
        drop(map);
        for (request_id, pending) in drained {
            emit_elicitation_resolved(&shared, &request_id, &pending.session_id, pending.subagent_id.as_deref(), "cancel", None, Some(&closed));
        }
    }
    if let Ok(mut map) = shared.permissions.lock() {
        let drained: Vec<(String, PendingPermission)> = map.drain().collect();
        drop(map);
        for (request_id, pending) in drained {
            emit_permission_resolved(&shared, &request_id, &pending, "cancelled", false, &closed);
        }
    }
    if let Ok(mut pending) = shared.pending.lock() {
        for (_, tx) in pending.drain() {
            let _ = tx.send(json!({ "error": { "message": closed.clone() } }));
        }
    }
    if let Ok(mut prompts) = shared.prompts.lock() {
        for (_, session_id) in prompts.drain() {
            shared.emit(json!({
                "repoPath": shared.repo_path,
                "sessionId": session_id,
                "type": "turn_finished",
                "stopReason": null,
                "error": closed.clone()
            }));
        }
    }
}

struct AcpRuntime {
    provider: ProviderId,
    repo_path: String,
    shared: Arc<AcpShared>,
    child: Mutex<Child>,
}

impl AcpRuntime {
    fn start(repo_path: &Path, provider: ProviderId, app: &AppHandle) -> Result<Arc<Self>, String> {
        let repo = repo_path.to_string_lossy().to_string();
        let binary = agent_provider::resolve_binary(provider)?;
        let mut child = agent_provider::spawn_acp(
            provider,
            &binary,
            repo_path,
            PermissionProfile::Agent,
            READ_ONLY_PERMISSIONS_JSON,
            AGENT_PERMISSIONS_JSON,
        )?;
        let label = provider.acp_label();
        let stdin = child.stdin.take().ok_or_else(|| format!("{label} stdin unavailable."))?;
        let stdout = child.stdout.take().ok_or_else(|| format!("{label} stdout unavailable."))?;
        let stderr = child.stderr.take().ok_or_else(|| format!("{label} stderr unavailable."))?;
        let shared = Arc::new(AcpShared {
            provider,
            repo_path: repo.clone(),
            stdin: Mutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            prompts: Mutex::new(HashMap::new()),
            suppress_session: Mutex::new(None),
            stderr_tail: Mutex::new(String::new()),
            emitter: app.clone(),
            next_id: AtomicU64::new(1),
            session_grants: Mutex::new(HashMap::new()),
            session_modes: Mutex::new(HashMap::new()),
            session_options: Mutex::new(HashMap::new()),
            subagents: Mutex::new(HashMap::new()),
            elicitations: Mutex::new(HashMap::new()),
            next_elicitation: AtomicU64::new(1),
            session_read_grants: Mutex::new(HashMap::new()),
            permissions: Mutex::new(HashMap::new()),
            next_permission: AtomicU64::new(1),
        });
        let reader_shared = shared.clone();
        thread::spawn(move || reader_loop(stdout, reader_shared));
        let stderr_shared = shared.clone();
        thread::spawn(move || stderr_reader(stderr, stderr_shared));
        let init = shared.request("initialize", interactive_initialize_params(), RPC_TIMEOUT);
        if let Err(error) = init {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        Ok(Arc::new(Self { provider, repo_path: repo, shared, child: Mutex::new(child) }))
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

#[derive(Clone, Default)]
pub struct AgentManager {
    inner: Arc<AgentManagerInner>,
}

#[derive(Default)]
struct AgentManagerInner {
    runtime: Mutex<Option<Arc<AcpRuntime>>>,
}

impl AgentManagerInner {
    fn stop_current(&self) {
        if let Ok(mut guard) = self.runtime.lock() {
            if let Some(runtime) = guard.take() {
                runtime.stop();
            }
        }
    }

    fn runtime_for(&self, provider: ProviderId, root: &Path, app: &AppHandle) -> Result<Arc<AcpRuntime>, String> {
        let repo = root.to_string_lossy().to_string();
        let mut guard = self.runtime.lock().map_err(|_| "Agent lock poisoned".to_string())?;
        if let Some(runtime) = guard.as_ref() {
            if runtime.provider == provider && runtime.repo_path == repo && runtime.is_alive() {
                return Ok(runtime.clone());
            }
        }
        if let Some(stale) = guard.take() {
            stale.stop();
        }
        let runtime = AcpRuntime::start(root, provider, app)?;
        *guard = Some(runtime.clone());
        Ok(runtime)
    }

    fn stop_all(&self) {
        self.stop_current();
    }
}

impl Drop for AgentManagerInner {
    fn drop(&mut self) {
        self.stop_current();
    }
}

impl AgentManager {
    fn stop_current(&self) {
        self.inner.stop_current();
    }

    fn runtime_for(&self, provider: ProviderId, root: &Path, app: &AppHandle) -> Result<Arc<AcpRuntime>, String> {
        self.inner.runtime_for(provider, root, app)
    }

    pub fn stop_all(&self) {
        self.inner.stop_all();
    }
}

fn session_info(provider: ProviderId, session_id: &str, cwd: &Path, config_options: Vec<Value>) -> AgentSessionInfo {
    AgentSessionInfo {
        provider: provider.id().to_string(),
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

fn config_option_supports(config_options: &[Value], id: &str, value: &str) -> bool {
    let Some(option) = config_options.iter().find(|option| option.get("id").and_then(Value::as_str) == Some(id)) else {
        return false;
    };
    match option.get("options").and_then(Value::as_array) {
        Some(options) if !options.is_empty() => options.iter().any(|item| item.get("value").and_then(Value::as_str) == Some(value)),
        _ => true,
    }
}

fn is_effort_option(option: &Value) -> bool {
    let id = option.get("id").and_then(Value::as_str).unwrap_or("");
    id == "effort"
        || id == "reasoning_effort"
        || option.get("category").and_then(Value::as_str) == Some("thought_level")
}

fn is_mode_option(option: &Value) -> bool {
    let id = option.get("id").and_then(Value::as_str).unwrap_or("");
    id == "mode" || option.get("category").and_then(Value::as_str) == Some("mode")
}

fn raw_effort_option_id(raw_options: &[Value]) -> String {
    raw_options
        .iter()
        .find(|option| is_effort_option(option))
        .and_then(|option| option.get("id").and_then(Value::as_str))
        .unwrap_or("effort")
        .to_string()
}

/// Surface only the Lantern composer options (model, effort, mode) with stable ids and Plan/Build semantics.
fn normalize_config_options(raw_options: &[Value], logical_mode: &str) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    for option in raw_options {
        if option.get("id").and_then(Value::as_str) == Some("model") {
            out.push(option.clone());
        } else if is_effort_option(option) {
            if !out.iter().any(|item| item.get("id").and_then(Value::as_str) == Some("effort")) {
                let mut copy = option.clone();
                copy["id"] = json!("effort");
                out.push(copy);
            }
        } else if is_mode_option(option) {
            if !out.iter().any(|item| item.get("id").and_then(Value::as_str) == Some("mode")) {
                let mut copy = option.clone();
                copy["id"] = json!("mode");
                copy["currentValue"] = json!(logical_mode);
                copy["options"] = json!([
                    { "value": "plan", "name": "Plan" },
                    { "value": "build", "name": "Build" }
                ]);
                out.push(copy);
            }
        }
    }
    out
}

/// The interactive runtime may leave Plan only for a session with a granted plugin workspace.
fn mode_change_error(value: &str, granted_roots: usize) -> Option<String> {
    match value {
        "plan" => None,
        "build" if granted_roots > 0 => None,
        "build" => Some("Build mode requires an authorized write scope.".into()),
        other => Some(format!("Unknown session mode: {other}")),
    }
}

fn provider_mode_id(provider: ProviderId, logical_mode: &str) -> &'static str {
    match provider {
        ProviderId::OpenCode => {
            if logical_mode == "build" { "build" } else { "plan" }
        }
        // Codex stays in read-only sandbox/approval mode even in Build: every write asks ACP permission,
        // and the host allows only edits inside granted workspace roots. Workspace-write could auto-edit the repository.
        ProviderId::Codex => "read-only",
        // Claude Build uses Manual (always ask) so the host permission policy decides each edit.
        ProviderId::Claude => {
            if logical_mode == "build" { "default" } else { "plan" }
        }
    }
}

fn can_set_provider_mode(provider: ProviderId, raw_options: &[Value], logical_mode: &str) -> bool {
    let Some(option) = raw_options.iter().find(|option| is_mode_option(option)) else {
        return false;
    };
    match provider {
        ProviderId::OpenCode => mode_supports_plan(raw_options)
            || option
                .get("options")
                .and_then(Value::as_array)
                .map(|items| items.iter().any(|item| item.get("value").and_then(Value::as_str) == Some(logical_mode)))
                .unwrap_or(false),
        ProviderId::Codex => option
            .get("options")
            .and_then(Value::as_array)
            .map(|items| items.iter().any(|item| item.get("value").and_then(Value::as_str) == Some(provider_mode_id(provider, logical_mode))))
            .unwrap_or(false),
        ProviderId::Claude => option
            .get("options")
            .and_then(Value::as_array)
            .map(|items| items.iter().any(|item| item.get("value").and_then(Value::as_str) == Some(provider_mode_id(provider, logical_mode))))
            .unwrap_or(false),
    }
}

fn send_provider_mode(runtime: &AcpRuntime, session_id: &str, logical_mode: &str, required: bool) -> Result<(), String> {
    let provider = runtime.provider;
    if logical_mode == "build" && provider == ProviderId::Codex {
        // Codex stays read-only at provider level; Build only lifts the host grant gate.
        return Ok(());
    }
    let target = provider_mode_id(provider, logical_mode);
    let result = runtime.shared.request(
        "session/set_mode",
        json!({ "sessionId": session_id, "modeId": target }),
        RPC_TIMEOUT,
    );
    match result {
        Ok(_) => Ok(()),
        Err(error) if required => Err(format!("Could not set {} mode: {error}", provider.acp_label())),
        Err(_) => Ok(()),
    }
}

fn apply_session_config(
    runtime: &AcpRuntime,
    session_id: &str,
    mut raw_options: Vec<Value>,
    model: Option<&str>,
    effort: Option<&str>,
) -> Result<Vec<Value>, String> {
    runtime.shared.store_raw_options(session_id, raw_options.clone());
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        if config_option_value(&raw_options, "model").as_deref() != Some(model) {
            let result = runtime.shared.request(
                "session/set_config_option",
                json!({ "sessionId": session_id, "configId": "model", "value": model }),
                RPC_TIMEOUT,
            );
            if let Ok(result) = result {
                let next = config_options_from(&result);
                if !next.is_empty() {
                    raw_options = next;
                }
            }
        }
    }
    if let Some(effort) = effort.filter(|value| !value.trim().is_empty()) {
        let effort_id = raw_effort_option_id(&raw_options);
        if config_option_supports(&raw_options, &effort_id, effort)
            && config_option_value(&raw_options, &effort_id).as_deref() != Some(effort)
        {
            let result = runtime.shared.request(
                "session/set_config_option",
                json!({ "sessionId": session_id, "configId": effort_id, "value": effort }),
                RPC_TIMEOUT,
            );
            if let Ok(result) = result {
                let next = config_options_from(&result);
                if !next.is_empty() {
                    raw_options = next;
                }
            }
        }
    }
    runtime.shared.set_session_mode(session_id, "plan");
    if can_set_provider_mode(runtime.provider, &raw_options, "plan") {
        let needs_mode = match runtime.provider {
            ProviderId::OpenCode => mode_supports_plan(&raw_options)
                && config_option_value(&raw_options, "mode").as_deref() != Some("plan"),
            _ => true,
        };
        if needs_mode {
            send_provider_mode(runtime, session_id, "plan", runtime.provider != ProviderId::OpenCode)?;
        }
    }
    runtime.shared.store_raw_options(session_id, raw_options.clone());
    Ok(normalize_config_options(&raw_options, "plan"))
}

#[tauri::command]
pub(crate) async fn agent_new_session(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    model: Option<String>,
    effort: Option<String>,
    provider: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_new_session_for_blocking(&manager, app, provider, repo_path, model, effort))
        .await
        .map_err(|error| format!("agent_new_session failed: {error}"))?
}


fn agent_new_session_for_blocking(
    manager: &AgentManager,
    app: AppHandle,
    provider: ProviderId,
    repo_path: String,
    model: Option<String>,
    effort: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = manager.runtime_for(provider, &root, &app)?;
    let result = runtime.shared.request(
        "session/new",
        json!({ "cwd": root.to_string_lossy(), "mcpServers": [] }),
        SESSION_TIMEOUT,
    )?;
    let session_id = result
        .get("sessionId")
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{} did not return a session id.", provider.acp_label()))?
        .to_string();
    let config_options = apply_session_config(
        &runtime,
        &session_id,
        config_options_from(&result),
        model.as_deref(),
        effort.as_deref(),
    )?;
    Ok(session_info(provider, &session_id, &root, config_options))
}

#[tauri::command]
pub(crate) async fn agent_load_session(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    model: Option<String>,
    effort: Option<String>,
    provider: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_load_session_for_blocking(&manager, app, provider, repo_path, session_id, model, effort))
        .await
        .map_err(|error| format!("agent_load_session failed: {error}"))?
}


fn agent_load_session_for_blocking(
    manager: &AgentManager,
    app: AppHandle,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
    model: Option<String>,
    effort: Option<String>,
) -> Result<AgentSessionInfo, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    if session_id.trim().is_empty() {
        return Err("A session id is required.".into());
    }
    let runtime = manager.runtime_for(provider, &root, &app)?;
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
    let config_options = apply_session_config(
        &runtime,
        &loaded_id,
        config_options_from(&value),
        model.as_deref(),
        effort.as_deref(),
    )?;
    Ok(session_info(provider, &loaded_id, &root, config_options))
}

#[tauri::command]
pub(crate) async fn agent_set_config(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    config_id: String,
    value: String,
    provider: Option<String>,
) -> Result<Vec<Value>, String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_set_config_for_blocking(&manager, app, provider, repo_path, session_id, config_id, value))
        .await
        .map_err(|error| format!("agent_set_config failed: {error}"))?
}


fn agent_set_config_for_blocking(
    manager: &AgentManager,
    app: AppHandle,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
    config_id: String,
    value: String,
) -> Result<Vec<Value>, String> {
    if config_id.trim().is_empty() {
        return Err("A config id is required.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = manager.runtime_for(provider, &root, &app)?;
    if config_id == "mode" {
        if let Some(error) = mode_change_error(&value, runtime.shared.session_grants_for(&session_id).len()) {
            return Err(error);
        }
        let raw_options = runtime.shared.raw_options_for(&session_id);
        match provider {
            ProviderId::Codex => {
                if value == "plan" && can_set_provider_mode(provider, &raw_options, "plan") {
                    send_provider_mode(&runtime, &session_id, "plan", true)?;
                }
                // Build keeps Codex read-only at provider level; the host grant gate authorizes edits.
            }
            ProviderId::OpenCode => {
                runtime.shared.request(
                    "session/set_mode",
                    json!({ "sessionId": session_id, "modeId": value }),
                    RPC_TIMEOUT,
                )?;
            }
            ProviderId::Claude => {
                send_provider_mode(&runtime, &session_id, &value, true)?;
            }
        }
        runtime.shared.set_session_mode(&session_id, &value);
        return Ok(normalize_config_options(&raw_options, &value));
    }
    let raw_options = runtime.shared.raw_options_for(&session_id);
    let actual_id = if config_id == "effort" {
        raw_effort_option_id(&raw_options)
    } else {
        config_id
    };
    let result = runtime.shared.request(
        "session/set_config_option",
        json!({ "sessionId": session_id, "configId": actual_id, "value": value }),
        RPC_TIMEOUT,
    )?;
    let next_raw = config_options_from(&result);
    let stored = if next_raw.is_empty() { raw_options } else { next_raw };
    runtime.shared.store_raw_options(&session_id, stored.clone());
    let logical_mode = runtime.shared.session_mode_for(&session_id);
    Ok(normalize_config_options(&stored, &logical_mode))
}

#[tauri::command]
pub(crate) async fn agent_prompt(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    text: String,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_prompt_for_blocking(&manager, app, provider, repo_path, session_id, text))
        .await
        .map_err(|error| format!("agent_prompt failed: {error}"))?
}


fn agent_prompt_for_blocking(
    manager: &AgentManager,
    app: AppHandle,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
    text: String,
) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err(format!("Ask {} something first.", provider.name()));
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = manager.runtime_for(provider, &root, &app)?;
    let id = runtime.shared.next_id.fetch_add(1, Ordering::SeqCst);
    if let Ok(mut prompts) = runtime.shared.prompts.lock() {
        prompts.insert(id, session_id.clone());
    }
    cancel_pending_elicitations(&runtime.shared, Some(&session_id), "A new turn started before the question was answered.", true);
    cancel_pending_permissions(&runtime.shared, Some(&session_id), "A new turn started before the permission was answered.", true);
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
pub(crate) async fn agent_cancel(
    state: State<'_, AgentManager>,
    repo_path: String,
    session_id: String,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_cancel_for_blocking(&manager, provider, repo_path, session_id))
        .await
        .map_err(|error| format!("agent_cancel failed: {error}"))?
}


fn agent_cancel_for_blocking(
    manager: &AgentManager,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
) -> Result<(), String> {
    let guard = manager.inner.runtime.lock().map_err(|_| "Agent lock poisoned".to_string())?;
    let Some(runtime) = guard.as_ref() else {
        return Ok(());
    };
    let root = crate::expand_repo_path(&repo_path)?;
    if runtime.provider != provider || runtime.repo_path != root.to_string_lossy() {
        return Ok(());
    }
    let root_session = root_session_for(&runtime.shared, &session_id);
    let notify_result = runtime.shared.notify("session/cancel", json!({ "sessionId": session_id }));
    cancel_pending_elicitations(&runtime.shared, Some(&root_session), "The turn was cancelled.", true);
    cancel_pending_permissions(&runtime.shared, Some(&root_session), "The turn was cancelled.", true);
    notify_result
}

#[tauri::command]
pub(crate) async fn agent_delete_session(
    state: State<'_, AgentManager>,
    repo_path: String,
    session_id: String,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_delete_session_for_blocking(&manager, provider, repo_path, session_id))
        .await
        .map_err(|error| format!("agent_delete_session failed: {error}"))?
}


fn agent_delete_session_for_blocking(manager: &AgentManager, provider: ProviderId, repo_path: String, session_id: String) -> Result<(), String> {
    if session_id.trim().is_empty() {
        return Ok(());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let guard = manager.inner.runtime.lock().map_err(|_| "Agent lock poisoned".to_string())?;
    let Some(runtime) = guard.as_ref() else {
        return Ok(());
    };
    if runtime.provider != provider || runtime.repo_path != root.to_string_lossy() || !runtime.is_alive() {
        return Ok(());
    }
    let root_session = root_session_for(&runtime.shared, &session_id);
    cancel_pending_elicitations(&runtime.shared, Some(&root_session), "The session was deleted.", true);
    cancel_pending_permissions(&runtime.shared, Some(&root_session), "The session was deleted.", true);
    runtime.shared.request("session/delete", json!({ "sessionId": session_id }), RPC_TIMEOUT)?;
    Ok(())
}

#[tauri::command]
pub(crate) async fn agent_close(state: State<'_, AgentManager>, repo_path: Option<String>, provider: Option<String>) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        let current_matches = match (manager.inner.runtime.lock(), repo_path.as_deref()) {
            (Ok(guard), Some(path)) => guard
                .as_ref()
                .map(|runtime| {
                    runtime.provider == provider
                        && crate::expand_repo_path(path).map(|root| runtime.repo_path == root.to_string_lossy()).unwrap_or(false)
                })
                .unwrap_or(false),
            (_, None) => true,
            _ => false,
        };
        if current_matches {
            manager.stop_current();
        }
    })
    .await
    .map_err(|error| format!("agent_close failed: {error}"))
}

fn store_key(value: &str) -> String {
    let digest = Sha256::digest(value.as_bytes());
    digest.iter().take(8).map(|byte| format!("{byte:02x}")).collect()
}

fn scoped_store_key(repo_path: &str, scope: Option<&str>) -> Result<String, String> {
    match scope.map(str::trim).filter(|value| !value.is_empty()) {
        Some(scope) => {
            if scope.chars().count() > 120 {
                return Err("Agent thread scope is too long.".into());
            }
            Ok(store_key(&format!("{repo_path}\0{scope}")))
        }
        None => Ok(store_key(repo_path)),
    }
}

fn store_path(app: &AppHandle, repo_path: &str, scope: Option<&str>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("agents");
    Ok(dir.join(format!("{}.json", scoped_store_key(repo_path, scope)?)))
}

#[tauri::command]
pub fn agent_store_get(app: AppHandle, repo_path: String, scope: Option<String>) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let key = scope.as_deref();
    let path = store_path(&app, &root.to_string_lossy(), key)?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(None);
    };
    if text.len() > MAX_THREAD_BYTES {
        return Ok(None);
    }
    Ok(serde_json::from_str::<Value>(&text).ok())
}

#[tauri::command]
pub fn agent_store_set(app: AppHandle, repo_path: String, thread: Value, scope: Option<String>) -> Result<(), String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let key = scope.as_deref();
    let path = store_path(&app, &root.to_string_lossy(), key)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create agent store: {error}"))?;
    }
    let payload = serde_json::to_string_pretty(&thread).map_err(|error| format!("Could not encode agent thread: {error}"))?;
    if payload.len() > MAX_THREAD_BYTES {
        return Err("Agent thread is too large to store locally.".into());
    }
    fs::write(&path, payload + "\n").map_err(|error| format!("Could not write agent thread: {error}"))
}

const AGENT_HISTORY_VERSION: u32 = 1;
const AGENT_HISTORY_LIMIT: usize = 100;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentConversationMeta {
    pub id: String,
    pub title: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub model: Option<String>,
    pub session_id: Option<String>,
    pub turns: u32,
    pub preview: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AgentHistoryIndex {
    #[serde(default = "agent_history_version")]
    pub version: u32,
    #[serde(default)]
    pub active_id: Option<String>,
    #[serde(default)]
    pub conversations: Vec<AgentConversationMeta>,
}

fn agent_history_version() -> u32 {
    AGENT_HISTORY_VERSION
}

static ATOMIC_TMP_SEQ: AtomicU64 = AtomicU64::new(1);

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn atomic_write_text(path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Could not create folder: {error}"))?;
    }
    let seq = ATOMIC_TMP_SEQ.fetch_add(1, Ordering::SeqCst);
    let file_name = path.file_name().and_then(|name| name.to_str()).unwrap_or("file");
    let tmp = path.with_file_name(format!("{file_name}.tmp-{}-{seq}", std::process::id()));
    fs::write(&tmp, content).map_err(|error| format!("Could not write file: {error}"))?;
    if let Err(error) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(path);
        if let Err(second) = fs::rename(&tmp, path) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Could not replace file: {error} ({second})"));
        }
    }
    Ok(())
}

fn valid_conversation_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
}

fn history_dir_for(app: &AppHandle, repo_path: &str, scope: Option<&str>) -> Result<PathBuf, String> {
    let key = scoped_store_key(repo_path, scope)?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("agents")
        .join(key);
    Ok(dir)
}

fn legacy_store_file_for(app: &AppHandle, repo_path: &str, scope: Option<&str>) -> Result<PathBuf, String> {
    let key = scoped_store_key(repo_path, scope)?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("No app data directory: {error}"))?
        .join("agents");
    Ok(dir.join(format!("{key}.json")))
}

fn history_index_path(dir: &Path) -> PathBuf {
    dir.join("index.json")
}

fn history_conversation_path(dir: &Path, id: &str) -> PathBuf {
    dir.join("conversations").join(format!("{id}.json"))
}

fn normalize_history_text(value: &str, max_chars: usize, fallback: &str) -> String {
    let normalized = value.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return fallback.to_string();
    }
    if normalized.chars().count() <= max_chars {
        return normalized;
    }
    let mut out: String = normalized.chars().take(max_chars.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn trim_optional_history_value(value: Option<String>) -> Option<String> {
    value.map(|item| item.trim().to_string()).filter(|item| !item.is_empty())
}

fn derive_history_meta(id: &str, thread: &Value, created_at: Option<u64>, now: u64) -> AgentConversationMeta {
    let items = thread.get("items").and_then(Value::as_array).cloned().unwrap_or_default();
    let first_user = items
        .iter()
        .find(|item| item.get("kind").and_then(Value::as_str) == Some("user"))
        .and_then(|item| item.get("text"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let turns = items
        .iter()
        .filter(|item| item.get("kind").and_then(Value::as_str) == Some("user"))
        .count() as u32;
    let last_text = items
        .iter()
        .rev()
        .find_map(|item| {
            let kind = item.get("kind").and_then(Value::as_str)?;
            if matches!(kind, "user" | "assistant" | "notice") {
                item.get("text").and_then(Value::as_str)
            } else {
                None
            }
        })
        .unwrap_or("");
    let updated_at = thread
        .get("updatedAt")
        .and_then(Value::as_f64)
        .map(|value| value.max(0.0) as u64)
        .unwrap_or(now);
    let created = created_at.unwrap_or(updated_at);
    AgentConversationMeta {
        id: id.to_string(),
        title: normalize_history_text(first_user, 56, "Untitled conversation"),
        created_at: created,
        updated_at: updated_at.max(created),
        model: trim_optional_history_value(thread.get("model").and_then(Value::as_str).map(String::from)),
        session_id: trim_optional_history_value(thread.get("sessionId").and_then(Value::as_str).map(String::from)),
        turns,
        preview: normalize_history_text(last_text, 120, ""),
    }
}

fn read_history_index_file(dir: &Path) -> Result<Option<AgentHistoryIndex>, String> {
    let path = history_index_path(dir);
    match fs::read_to_string(&path) {
        Ok(text) => {
            let index: AgentHistoryIndex = serde_json::from_str(&text)
                .map_err(|error| format!("Agent history index is invalid: {error}"))?;
            Ok(Some(index))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("Could not read agent history: {error}")),
    }
}

fn write_history_index(dir: &Path, index: &AgentHistoryIndex) -> Result<(), String> {
    let payload = serde_json::to_string_pretty(index)
        .map_err(|error| format!("Could not encode agent history: {error}"))?;
    atomic_write_text(&history_index_path(dir), &(payload + "
"))
}

fn load_history_index(dir: &Path, legacy_file: Option<&Path>) -> Result<AgentHistoryIndex, String> {
    if let Some(index) = read_history_index_file(dir)? {
        return Ok(index);
    }
    let mut index = AgentHistoryIndex {
        version: AGENT_HISTORY_VERSION,
        active_id: None,
        conversations: Vec::new(),
    };
    if let Some(legacy) = legacy_file {
        if let Ok(text) = fs::read_to_string(legacy) {
            if text.len() <= MAX_THREAD_BYTES {
                if let Ok(thread) = serde_json::from_str::<Value>(&text) {
                    let has_items = thread
                        .get("items")
                        .and_then(Value::as_array)
                        .map(|items| !items.is_empty())
                        .unwrap_or(false);
                    if has_items {
                        let id = "legacy".to_string();
                        let updated_at = thread.get("updatedAt").and_then(Value::as_f64).map(|value| value.max(0.0) as u64);
                        let meta = derive_history_meta(&id, &thread, updated_at, now_millis());
                        let payload = serde_json::to_string_pretty(&thread)
                            .map_err(|error| format!("Could not encode agent thread: {error}"))?;
                        atomic_write_text(&history_conversation_path(dir, &id), &(payload + "
"))?;
                        index.conversations.push(meta);
                        index.active_id = Some(id);
                        write_history_index(dir, &index)?;
                    }
                }
            }
        }
    }
    Ok(index)
}

fn sort_history_index(index: &mut AgentHistoryIndex) {
    index
        .conversations
        .sort_by(|left, right| right.updated_at.cmp(&left.updated_at).then_with(|| left.id.cmp(&right.id)));
    if let Some(active) = index.active_id.as_deref() {
        if !index.conversations.iter().any(|conversation| conversation.id == active) {
            index.active_id = None;
        }
    }
    index.version = AGENT_HISTORY_VERSION;
}

fn prune_history(index: &mut AgentHistoryIndex, protect_id: &str) -> Vec<String> {
    index
        .conversations
        .sort_by(|left, right| right.updated_at.cmp(&left.updated_at).then_with(|| left.id.cmp(&right.id)));
    let mut removed = Vec::new();
    let mut cursor = index.conversations.len();
    while index.conversations.len() > AGENT_HISTORY_LIMIT && cursor > 0 {
        cursor -= 1;
        let candidate_id = index.conversations[cursor].id.clone();
        if candidate_id == protect_id || index.active_id.as_deref() == Some(candidate_id.as_str()) {
            continue;
        }
        index.conversations.remove(cursor);
        removed.push(candidate_id);
    }
    removed
}

fn history_list_in_dir(dir: &Path, legacy_file: Option<&Path>) -> Result<AgentHistoryIndex, String> {
    let mut index = load_history_index(dir, legacy_file)?;
    sort_history_index(&mut index);
    Ok(index)
}

fn history_get_in_dir(dir: &Path, id: &str) -> Result<Option<Value>, String> {
    if !valid_conversation_id(id) {
        return Err("Invalid conversation id.".into());
    }
    let path = history_conversation_path(dir, id);
    match fs::read_to_string(&path) {
        Ok(text) => {
            if text.len() > MAX_THREAD_BYTES {
                return Err("Conversation is too large to read.".into());
            }
            serde_json::from_str::<Value>(&text)
                .map(Some)
                .map_err(|error| format!("Conversation file is invalid: {error}"))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("Could not read conversation: {error}")),
    }
}

fn history_save_in_dir(
    dir: &Path,
    legacy_file: Option<&Path>,
    id: &str,
    thread: &Value,
    meta: AgentConversationMeta,
) -> Result<AgentHistoryIndex, String> {
    if !valid_conversation_id(id) {
        return Err("Invalid conversation id.".into());
    }
    if meta.id != id {
        return Err("Conversation metadata does not match its id.".into());
    }
    let has_items = thread
        .get("items")
        .and_then(Value::as_array)
        .map(|items| !items.is_empty())
        .unwrap_or(false);
    if !has_items {
        return Err("Empty conversations are not stored in history.".into());
    }
    let payload = serde_json::to_string_pretty(thread)
        .map_err(|error| format!("Could not encode agent thread: {error}"))?;
    if payload.len() > MAX_THREAD_BYTES {
        return Err("Agent thread is too large to store locally.".into());
    }
    let mut index = load_history_index(dir, legacy_file)?;
    let now = now_millis();
    let mut next_meta = meta;
    next_meta.title = normalize_history_text(&next_meta.title, 96, "Untitled conversation");
    next_meta.preview = normalize_history_text(&next_meta.preview, 180, "");
    next_meta.model = trim_optional_history_value(next_meta.model);
    next_meta.session_id = trim_optional_history_value(next_meta.session_id);
    if let Some(existing) = index.conversations.iter().find(|conversation| conversation.id == id) {
        next_meta.created_at = existing.created_at;
    } else if next_meta.created_at == 0 {
        next_meta.created_at = next_meta.updated_at.max(now);
    }
    next_meta.updated_at = next_meta.updated_at.max(next_meta.created_at);
    atomic_write_text(&history_conversation_path(dir, id), &(payload + "
"))?;
    if let Some(existing) = index.conversations.iter_mut().find(|conversation| conversation.id == id) {
        *existing = next_meta;
    } else {
        index.conversations.push(next_meta);
    }
    index.active_id = Some(id.to_string());
    let removed = prune_history(&mut index, id);
    index.version = AGENT_HISTORY_VERSION;
    write_history_index(dir, &index)?;
    for removed_id in removed {
        let _ = fs::remove_file(history_conversation_path(dir, &removed_id));
    }
    Ok(index)
}

fn history_set_active_in_dir(
    dir: &Path,
    legacy_file: Option<&Path>,
    id: Option<&str>,
) -> Result<AgentHistoryIndex, String> {
    let mut index = load_history_index(dir, legacy_file)?;
    match id.map(str::trim).filter(|value| !value.is_empty()) {
        Some(target) => {
            if !valid_conversation_id(target) {
                return Err("Invalid conversation id.".into());
            }
            if !index.conversations.iter().any(|conversation| conversation.id == target) {
                return Err("Conversation not found.".into());
            }
            index.active_id = Some(target.to_string());
            sort_history_index(&mut index);
            write_history_index(dir, &index)?;
        }
        None => {
            index.active_id = None;
            sort_history_index(&mut index);
            if history_index_path(dir).exists() || !index.conversations.is_empty() {
                write_history_index(dir, &index)?;
            }
        }
    }
    Ok(index)
}

fn history_delete_in_dir(dir: &Path, legacy_file: Option<&Path>, id: &str) -> Result<AgentHistoryIndex, String> {
    if !valid_conversation_id(id) {
        return Err("Invalid conversation id.".into());
    }
    let mut index = load_history_index(dir, legacy_file)?;
    index.conversations.retain(|conversation| conversation.id != id);
    if index.active_id.as_deref() == Some(id) {
        index.active_id = None;
    }
    match fs::remove_file(history_conversation_path(dir, id)) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("Could not delete conversation: {error}")),
    }
    sort_history_index(&mut index);
    write_history_index(dir, &index)?;
    Ok(index)
}

/// Canonicalize a working folder chosen for the Agent (must exist and be a directory).
#[tauri::command]
pub fn agent_resolve_folder(repo_path: String) -> Result<String, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    Ok(root.to_string_lossy().to_string())
}

#[tauri::command]
pub fn agent_history_list(app: AppHandle, repo_path: String, scope: Option<String>) -> Result<AgentHistoryIndex, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let root = root.to_string_lossy().to_string();
    let dir = history_dir_for(&app, &root, scope.as_deref())?;
    let legacy = legacy_store_file_for(&app, &root, scope.as_deref())?;
    history_list_in_dir(&dir, Some(&legacy))
}

#[tauri::command]
pub fn agent_history_get(app: AppHandle, repo_path: String, scope: Option<String>, id: String) -> Result<Option<Value>, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let dir = history_dir_for(&app, &root.to_string_lossy(), scope.as_deref())?;
    history_get_in_dir(&dir, &id)
}

#[tauri::command]
pub fn agent_history_save(
    app: AppHandle,
    repo_path: String,
    scope: Option<String>,
    id: String,
    thread: Value,
    meta: AgentConversationMeta,
) -> Result<AgentHistoryIndex, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let root = root.to_string_lossy().to_string();
    let dir = history_dir_for(&app, &root, scope.as_deref())?;
    let legacy = legacy_store_file_for(&app, &root, scope.as_deref())?;
    history_save_in_dir(&dir, Some(&legacy), &id, &thread, meta)
}

#[tauri::command]
pub fn agent_history_set_active(app: AppHandle, repo_path: String, scope: Option<String>, id: Option<String>) -> Result<AgentHistoryIndex, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let root = root.to_string_lossy().to_string();
    let dir = history_dir_for(&app, &root, scope.as_deref())?;
    let legacy = legacy_store_file_for(&app, &root, scope.as_deref())?;
    history_set_active_in_dir(&dir, Some(&legacy), id.as_deref())
}

#[tauri::command]
pub fn agent_history_delete(app: AppHandle, repo_path: String, scope: Option<String>, id: String) -> Result<AgentHistoryIndex, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let root = root.to_string_lossy().to_string();
    let dir = history_dir_for(&app, &root, scope.as_deref())?;
    let legacy = legacy_store_file_for(&app, &root, scope.as_deref())?;
    history_delete_in_dir(&dir, Some(&legacy), &id)
}


fn agent_set_session_grants_for_blocking(
    manager: &AgentManager,
    app: &AppHandle,
    provider: ProviderId,
    repo_path: &str,
    session_id: &str,
    roots: Vec<String>,
    read_roots: Vec<String>,
) -> Result<(), String> {
    if session_id.trim().is_empty() {
        return Err("An agent session id is required.".into());
    }
    if roots.len() > 4 {
        return Err("At most 4 workspace roots can be granted to a session.".into());
    }
    let repo_root = crate::expand_repo_path(repo_path)?;
    let runtime = manager.runtime_for(provider, &repo_root, app)?;
    let mut canonical_roots: Vec<PathBuf> = Vec::new();
    for raw in roots {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let expanded = crate::expand_repo_path(trimmed).map_err(|_| format!("Workspace folder not found: {trimmed}"))?;
        let canonical = fs::canonicalize(&expanded).map_err(|_| format!("Workspace folder not found: {trimmed}"))?;
        if !canonical.is_dir() {
            return Err(format!("Not a folder: {trimmed}"));
        }
        if !canonical_roots.contains(&canonical) {
            canonical_roots.push(canonical);
        }
    }
    runtime.shared.set_session_grants(session_id, canonical_roots);
    if read_roots.len() > 50 {
        return Err("At most 50 read folders can be allowed for a session.".into());
    }
    let mut canonical_read: Vec<PathBuf> = Vec::new();
    for raw in read_roots {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(expanded) = crate::expand_repo_path(trimmed) else { continue };
        let Ok(canonical) = fs::canonicalize(&expanded) else { continue };
        if !canonical.is_dir() {
            continue;
        }
        if !canonical_read.contains(&canonical) {
            canonical_read.push(canonical);
        }
    }
    runtime.shared.set_session_read_grants(session_id, canonical_read);
    Ok(())
}

#[tauri::command]
pub(crate) async fn agent_set_session_grants(
    state: State<'_, AgentManager>,
    app: AppHandle,
    repo_path: String,
    session_id: String,
    roots: Vec<String>,
    read_roots: Option<Vec<String>>,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        agent_set_session_grants_for_blocking(&manager, &app, provider, &repo_path, &session_id, roots, read_roots.unwrap_or_default())
    })
    .await
    .map_err(|error| format!("agent_set_session_grants failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn agent_answer_permission(
    state: State<'_, AgentManager>,
    repo_path: String,
    session_id: String,
    request_id: String,
    decision: String,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        agent_answer_permission_for_blocking(&manager, provider, repo_path, session_id, request_id, decision)
    })
    .await
    .map_err(|error| format!("agent_answer_permission failed: {error}"))?
}

fn agent_answer_permission_for_blocking(
    manager: &AgentManager,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
    request_id: String,
    decision: String,
) -> Result<(), String> {
    let decision = decision.trim().to_lowercase();
    if !matches!(decision.as_str(), "allow_once" | "allow_always" | "deny") {
        return Err("Unknown permission decision.".into());
    }
    if request_id.trim().is_empty() {
        return Err("A permission request id is required.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = {
        let guard = manager.inner.runtime.lock().map_err(|_| "Agent lock poisoned.".to_string())?;
        let Some(runtime) = guard.as_ref() else {
            return Err("The agent session is not running.".into());
        };
        if runtime.provider != provider || runtime.repo_path != root.to_string_lossy() || !runtime.is_alive() {
            return Err("The agent session is not running.".into());
        }
        runtime.clone()
    };
    let pending = runtime
        .shared
        .permissions
        .lock()
        .ok()
        .and_then(|map| map.get(&request_id).cloned())
        .ok_or_else(|| "That permission request is no longer pending.".to_string())?;
    let trimmed_session = session_id.trim();
    if !trimmed_session.is_empty() && pending.session_id != trimmed_session {
        return Err("That permission request does not belong to this session.".into());
    }
    let allowed = decision != "deny";
    if allowed && pending.prompt_kind == "plan_edit" && runtime.shared.session_mode_for(&pending.session_id) != "build" {
        return Err("Switch this chat to Build before allowing the edit.".into());
    }
    let option_id = if decision == "deny" {
        permission_reject_id(&pending.options)
    } else if decision == "allow_always" {
        permission_allow_always_id(&pending.options)
    } else {
        permission_allow_once_id(&pending.options)
    };
    if allowed && option_id.is_none() {
        return Err("The provider did not offer an allow option for this request.".into());
    }
    let removed = runtime
        .shared
        .permissions
        .lock()
        .ok()
        .and_then(|mut map| map.remove(&request_id));
    if removed.is_none() {
        return Err("That permission request is no longer pending.".into());
    }
    let response = json!({
        "jsonrpc": "2.0",
        "id": pending.jsonrpc_id,
        "result": permission_outcome(option_id)
    });
    if let Err(error) = write_json(&runtime.shared.stdin, &response) {
        if let Ok(mut map) = runtime.shared.permissions.lock() {
            map.insert(request_id.clone(), pending);
        }
        return Err(error);
    }
    if allowed && decision == "allow_always" && pending.prompt_kind == "read" {
        for folder in &pending.folders {
            let path = PathBuf::from(folder);
            if fs::canonicalize(&path).map(|canonical| canonical.is_dir()).unwrap_or(false) {
                runtime.shared.add_session_read_grant(&pending.session_id, fs::canonicalize(&path).unwrap_or(path));
            }
        }
    }
    let (reason, decision_label) = match (decision.as_str(), pending.prompt_kind.as_str()) {
        ("deny", _) => ("Denied by you.".to_string(), "deny"),
        ("allow_always", "read") => ("Allowed by you for this folder.".to_string(), "allow_always"),
        _ => ("Allowed by you.".to_string(), "allow_once"),
    };
    emit_permission_resolved(&runtime.shared, &request_id, &pending, decision_label, allowed, &reason);
    Ok(())
}

#[tauri::command]
pub(crate) async fn agent_answer_elicitation(
    state: State<'_, AgentManager>,
    repo_path: String,
    session_id: String,
    request_id: String,
    action: String,
    content: Option<Value>,
    provider: Option<String>,
) -> Result<(), String> {
    let manager = state.inner().clone();
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        agent_answer_elicitation_for_blocking(&manager, provider, repo_path, session_id, request_id, action, content)
    })
    .await
    .map_err(|error| format!("agent_answer_elicitation failed: {error}"))?
}

fn agent_answer_elicitation_for_blocking(
    manager: &AgentManager,
    provider: ProviderId,
    repo_path: String,
    session_id: String,
    request_id: String,
    action: String,
    content: Option<Value>,
) -> Result<(), String> {
    let action = action.trim().to_lowercase();
    if !matches!(action.as_str(), "accept" | "decline" | "cancel") {
        return Err("Unknown elicitation action.".into());
    }
    if request_id.trim().is_empty() {
        return Err("An elicitation request id is required.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let runtime = {
        let guard = manager.inner.runtime.lock().map_err(|_| "Agent lock poisoned.".to_string())?;
        let Some(runtime) = guard.as_ref() else {
            return Err("The agent session is not running.".into());
        };
        if runtime.provider != provider || runtime.repo_path != root.to_string_lossy() || !runtime.is_alive() {
            return Err("The agent session is not running.".into());
        }
        runtime.clone()
    };
    let pending = runtime
        .shared
        .elicitations
        .lock()
        .ok()
        .and_then(|map| map.get(&request_id).cloned())
        .ok_or_else(|| "That question is no longer pending.".to_string())?;
    let trimmed_session = session_id.trim();
    if !trimmed_session.is_empty() && pending.session_id != trimmed_session {
        return Err("That question does not belong to this session.".into());
    }
    let result_payload = match action.as_str() {
        "accept" => {
            let content = match content {
                Some(value) => value,
                None => json!({}),
            };
            validate_elicitation_content(&pending.schema, &content)?;
            json!({ "action": "accept", "content": content })
        }
        "decline" => json!({ "action": "decline" }),
        _ => json!({ "action": "cancel" }),
    };
    let removed = runtime
        .shared
        .elicitations
        .lock()
        .ok()
        .and_then(|mut map| map.remove(&request_id));
    if removed.is_none() {
        return Err("That question is no longer pending.".into());
    }
    let response = json!({ "jsonrpc": "2.0", "id": pending.jsonrpc_id, "result": result_payload });
    if let Err(error) = write_json(&runtime.shared.stdin, &response) {
        if let Ok(mut map) = runtime.shared.elicitations.lock() {
            map.insert(request_id.clone(), pending);
        }
        return Err(error);
    }
    let content_ref = if action == "accept" { result_payload.get("content") } else { None };
    emit_elicitation_resolved(
        &runtime.shared,
        &request_id,
        &pending.session_id,
        pending.subagent_id.as_deref(),
        &action,
        content_ref,
        None,
    );
    Ok(())
}

/* ---------- warm read-only ACP session for one-shot asks (Change narration) ---------- */

struct AskTurn {
    prompt_id: Option<u64>,
    text: Arc<Mutex<String>>,
    tool_calls: Arc<Mutex<u32>>,
    denied: Arc<Mutex<u32>>,
    done: mpsc::Sender<Result<Value, String>>,
}

struct AskSession {
    id: u64,
    provider: ProviderId,
    key: String,
    root: PathBuf,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
    next_id: Arc<AtomicU64>,
    stderr_tail: Arc<Mutex<String>>,
    turn: Arc<Mutex<Option<AskTurn>>>,
    session_id: Arc<Mutex<Option<String>>>,
    config_options: Mutex<Vec<Value>>,
    alive: Arc<AtomicBool>,
    busy: AtomicBool,
    last_used: Mutex<Instant>,
}

impl AskSession {
    fn touch(&self) {
        if let Ok(mut value) = self.last_used.lock() {
            *value = Instant::now();
        }
    }

    fn close(&self) {
        self.alive.store(false, Ordering::SeqCst);
        if let Ok(mut slot) = self.turn.lock() {
            if let Some(active) = slot.take() {
                let _ = active.done.send(Err(format!("{} cancelled the request.", self.provider.acp_label())));
            }
        }
        if let Ok(mut child) = self.child.lock() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn ask_sessions() -> &'static Mutex<HashMap<String, Arc<AskSession>>> {
    static SESSIONS: OnceLock<Mutex<HashMap<String, Arc<AskSession>>>> = OnceLock::new();
    SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

static ASK_SESSION_COUNTER: AtomicU64 = AtomicU64::new(1);

fn ask_session_reader_loop(
    provider: ProviderId,
    stdout: impl Read + Send + 'static,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
    turn: Arc<Mutex<Option<AskTurn>>>,
    session_id: Arc<Mutex<Option<String>>>,
    alive: Arc<AtomicBool>,
) {
    for line in BufReader::new(stdout).lines() {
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
                let (outcome, allowed, _) = permission_policy(&params, &[], Path::new(""));
                let active = turn.lock().ok().and_then(|slot| slot.as_ref().map(|item| item.denied.clone()));
                if !allowed {
                    if let Some(denied) = active {
                        if let Ok(mut count) = denied.lock() {
                            *count += 1;
                        }
                    }
                }
                if let Some(id) = id {
                    let _ = write_json(&stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": outcome }));
                }
            } else if method == "session/update" {
                let session = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
                let active_sid = session_id.lock().ok().and_then(|value| value.clone());
                if active_sid.as_deref() != Some(session) {
                    continue;
                }
                let active = turn.lock().ok().and_then(|slot| slot.as_ref().map(|item| (item.text.clone(), item.tool_calls.clone())));
                let Some((text, tool_calls)) = active else { continue };
                let update = params.get("update").cloned().unwrap_or(Value::Null);
                match update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("") {
                    "agent_message_chunk" => {
                        if let Some(chunk) = update.pointer("/content/text").and_then(Value::as_str) {
                            if let Ok(mut buffer) = text.lock() {
                                buffer.push_str(chunk);
                            }
                        }
                    }
                    "tool_call" | "tool_call_update" => {
                        if let Ok(mut count) = tool_calls.lock() {
                            if *count == 0 || update.get("sessionUpdate").and_then(Value::as_str) == Some("tool_call") {
                                *count += 1;
                            }
                        }
                    }
                    _ => {}
                }
            } else if let Some(id) = id {
                let _ = write_json(
                    &stdin,
                    &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not supported by Lantern ACP client." } }),
                );
            }
            continue;
        }
        let Some(id) = message.get("id").and_then(Value::as_u64) else { continue };
        if let Some(tx) = pending.lock().ok().and_then(|mut map| map.remove(&id)) {
            let _ = tx.send(message);
            continue;
        }
        let matched = turn.lock().ok().and_then(|mut slot| {
            let is_prompt = slot.as_ref().map(|item| item.prompt_id == Some(id)).unwrap_or(false);
            if is_prompt {
                slot.take()
            } else {
                None
            }
        });
        if let Some(active) = matched {
            let _ = active.done.send(Ok(message));
        }
    }
    alive.store(false, Ordering::SeqCst);
    let label = provider.acp_label();
    if let Ok(mut map) = pending.lock() {
        for (_, tx) in map.drain() {
            let _ = tx.send(json!({ "error": { "message": format!("{label} closed the connection.") } }));
        }
    }
    if let Some(active) = turn.lock().ok().and_then(|mut slot| slot.take()) {
        let _ = active.done.send(Err(format!("{label} closed the connection.")));
    }
}

fn spawn_ask_session(root: &Path, binary: &Path, key: &str, provider: ProviderId) -> Result<Arc<AskSession>, String> {
    let label = provider.acp_label();
    let mut child = spawn_readonly_acp(provider, binary, root)?;
    let stdin_raw = child.stdin.take().ok_or_else(|| format!("{label} stdin unavailable."))?;
    let stdout = child.stdout.take().ok_or_else(|| format!("{label} stdout unavailable."))?;
    let stderr = child.stderr.take();
    let stdin = Arc::new(Mutex::new(stdin_raw));
    let pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> = Arc::new(Mutex::new(HashMap::new()));
    let next_id = Arc::new(AtomicU64::new(1));
    let stderr_tail = Arc::new(Mutex::new(String::new()));
    let turn: Arc<Mutex<Option<AskTurn>>> = Arc::new(Mutex::new(None));
    let session_id = Arc::new(Mutex::new(None));
    let alive = Arc::new(AtomicBool::new(true));
    if let Some(stderr) = stderr {
        let tail = stderr_tail.clone();
        thread::spawn(move || reading_stderr_reader(stderr, tail));
    }
    {
        let stdin = stdin.clone();
        let pending = pending.clone();
        let turn = turn.clone();
        let session_id = session_id.clone();
        let alive = alive.clone();
        thread::spawn(move || ask_session_reader_loop(provider, stdout, stdin, pending, turn, session_id, alive));
    }
    Ok(Arc::new(AskSession {
        id: ASK_SESSION_COUNTER.fetch_add(1, Ordering::SeqCst),
        provider,
        key: key.to_string(),
        root: root.to_path_buf(),
        child: Arc::new(Mutex::new(child)),
        stdin,
        pending,
        next_id,
        stderr_tail,
        turn,
        session_id,
        config_options: Mutex::new(Vec::new()),
        alive,
        busy: AtomicBool::new(false),
        last_used: Mutex::new(Instant::now()),
    }))
}

pub fn stop_all_ask_sessions() {
    if let Ok(mut sessions) = ask_sessions().lock() {
        for (_, session) in sessions.drain() {
            session.close();
        }
    }
}

fn ask_timeout() -> Duration {
    let seconds = std::env::var("LANTERN_AGENT_TIMEOUT_SECS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value >= 1 && *value <= 600)
        .unwrap_or(DEFAULT_ASK_TIMEOUT_SECS);
    Duration::from_secs(seconds)
}

const DEFAULT_READING_INACTIVITY_SECS: u64 = 120;
const DEFAULT_READING_MAX_SECS: u64 = 600;

fn env_secs(name: &str, min: u64, max: u64) -> Option<u64> {
    std::env::var(name)
        .ok()
        .and_then(|raw| raw.trim().parse::<u64>().ok())
        .map(|value| value.clamp(min, max))
}

/// Inactivity window for a reading run: activity events reset it.
fn reading_inactivity_timeout() -> Duration {
    let secs = env_secs("LANTERN_READING_TIMEOUT_SECS", 1, 600)
        .or_else(|| env_secs("LANTERN_AGENT_TIMEOUT_SECS", 1, 600))
        .unwrap_or(DEFAULT_READING_INACTIVITY_SECS);
    Duration::from_secs(secs)
}

/// Hard ceiling for a single reading attempt, however active the agent is.
fn reading_max_timeout() -> Duration {
    Duration::from_secs(env_secs("LANTERN_READING_MAX_SECS", 1, 3600).unwrap_or(DEFAULT_READING_MAX_SECS))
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
pub(crate) async fn agent_ask(repo_path: String, prompt: String, model: Option<String>, provider: Option<String>) -> Result<AgentAskResult, String> {
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || agent_ask_for_blocking(provider, repo_path, prompt, model))
        .await
        .map_err(|error| format!("agent_ask failed: {error}"))?
}

#[cfg(test)]
pub(crate) fn agent_ask_blocking(repo_path: String, prompt: String, model: Option<String>) -> Result<AgentAskResult, String> {
    agent_ask_for_blocking(ProviderId::OpenCode, repo_path, prompt, model)
}

fn agent_ask_for_blocking(provider: ProviderId, repo_path: String, prompt: String, model: Option<String>) -> Result<AgentAskResult, String> {
    if prompt.trim().is_empty() {
        return Err("Ask a question first.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let binary = agent_provider::resolve_binary(provider)?;
    let key = format!("{}|{}|{}", provider.id(), root.to_string_lossy(), binary.to_string_lossy());
    let session = {
        let mut sessions = ask_sessions().lock().map_err(|_| "Ask sessions lock poisoned".to_string())?;
        sessions.retain(|_, item| {
            if !item.alive.load(Ordering::SeqCst) {
                item.close();
                return false;
            }
            if item.busy.load(Ordering::SeqCst) {
                return true;
            }
            let fresh = item.last_used.lock().map(|value| value.elapsed() <= Duration::from_secs(600)).unwrap_or(false);
            if !fresh {
                item.close();
            }
            fresh
        });
        match sessions.get(&key).cloned() {
            Some(existing) => {
                if existing.busy.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
                    existing
                } else {
                    return Err(format!("{} is busy with another request.", provider.acp_label()));
                }
            }
            None => {
                let fresh = spawn_ask_session(&root, &binary, &key, provider)?;
                fresh.busy.store(true, Ordering::SeqCst);
                sessions.insert(key.clone(), fresh.clone());
                fresh
            }
        }
    };
    let started = Instant::now();
    let deadline = started + ask_timeout();
    let result = ask_with_session(&session, &prompt, model.as_deref(), deadline, started);
    match &result {
        Ok(_) => {
            session.busy.store(false, Ordering::SeqCst);
            session.touch();
        }
        Err(_) => {
            session.close();
            if let Ok(mut sessions) = ask_sessions().lock() {
                if sessions.get(&session.key).map(|item| item.id == session.id).unwrap_or(false) {
                    sessions.remove(&session.key);
                }
            }
        }
    }
    result.map_err(|message| {
        if message.contains("closed the connection") {
            let tail = session.stderr_tail.lock().map(|value| value.clone()).unwrap_or_default();
            if !tail.trim().is_empty() {
                return format!("{message} {}", trim_ask_error(&tail));
            }
        }
        message
    })
}

fn ask_with_session(
    session: &Arc<AskSession>,
    prompt: &str,
    model: Option<&str>,
    deadline: Instant,
    started: Instant,
) -> Result<AgentAskResult, String> {
    let label = session.provider.acp_label();
    let request = |method: &str, params: Value, timeout: Duration| -> Result<Value, String> {
        let wait = timeout.min(deadline.saturating_duration_since(Instant::now()));
        if wait.is_zero() {
            return Err(format!("{label} timed out."));
        }
        let id = session.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        if let Ok(mut map) = session.pending.lock() {
            map.insert(id, tx);
        }
        let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        if let Err(error) = write_json(&session.stdin, &message) {
            if let Ok(mut map) = session.pending.lock() {
                map.remove(&id);
            }
            return Err(error);
        }
        match rx.recv_timeout(wait) {
            Ok(response) => parse_result(response),
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut map) = session.pending.lock() {
                    map.remove(&id);
                }
                Err(format!("{label} timed out waiting for {method}."))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => Err(format!("{label} closed the connection.")),
        }
    };
    let existing = session.session_id.lock().ok().and_then(|value| value.clone());
    let mut config_options = if existing.is_some() {
        session.config_options.lock().map(|value| value.clone()).unwrap_or_default()
    } else {
        request("initialize", initialize_params(), RPC_TIMEOUT)?;
        let created = request(
            "session/new",
            json!({ "cwd": session.root.to_string_lossy(), "mcpServers": [] }),
            SESSION_TIMEOUT,
        )?;
        let session_id = created
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| format!("{label} did not return a session id."))?
            .to_string();
        if let Ok(mut slot) = session.session_id.lock() {
            *slot = Some(session_id);
        }
        let options = config_options_from(&created);
        if let Ok(mut slot) = session.config_options.lock() {
            *slot = options.clone();
        }
        options
    };
    let session_id = session.session_id.lock().ok().and_then(|value| value.clone()).unwrap_or_default();
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        if config_option_value(&config_options, "model").as_deref() != Some(model) {
            if let Ok(updated) = request(
                "session/set_config_option",
                json!({ "sessionId": session_id, "configId": "model", "value": model }),
                RPC_TIMEOUT,
            ) {
                let next = config_options_from(&updated);
                if !next.is_empty() {
                    config_options = next;
                    if let Ok(mut slot) = session.config_options.lock() {
                        *slot = config_options.clone();
                    }
                }
            }
        }
    }
    let target_mode = provider_mode_id(session.provider, "plan");
    let needs_plan = match session.provider {
        ProviderId::OpenCode => mode_supports_plan(&config_options) && config_option_value(&config_options, "mode").as_deref() != Some("plan"),
        _ => can_set_provider_mode(session.provider, &config_options, "plan")
            && config_option_value(&config_options, "mode").as_deref() != Some(target_mode),
    };
    if needs_plan {
        request("session/set_mode", json!({ "sessionId": session_id, "modeId": target_mode }), RPC_TIMEOUT)?;
        if let Some(option) = config_options.iter_mut().find(|option| option.get("id").and_then(Value::as_str) == Some("mode")) {
            option["currentValue"] = json!(target_mode);
        }
        if let Ok(mut slot) = session.config_options.lock() {
            *slot = config_options.clone();
        }
    }
    let prompt_id = session.next_id.fetch_add(1, Ordering::SeqCst);
    let text = Arc::new(Mutex::new(String::new()));
    let tool_calls = Arc::new(Mutex::new(0u32));
    let denied = Arc::new(Mutex::new(0u32));
    let (done_tx, done_rx) = mpsc::channel::<Result<Value, String>>();
    if let Ok(mut slot) = session.turn.lock() {
        *slot = Some(AskTurn { prompt_id: Some(prompt_id), text: text.clone(), tool_calls: tool_calls.clone(), denied: denied.clone(), done: done_tx });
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
    if let Err(error) = write_json(&session.stdin, &message) {
        if let Ok(mut slot) = session.turn.lock() {
            *slot = None;
        }
        return Err(error);
    }
    let wait = deadline.saturating_duration_since(Instant::now());
    if wait.is_zero() {
        if let Ok(mut slot) = session.turn.lock() {
            *slot = None;
        }
        return Err(format!("{label} timed out."));
    }
    let response = match done_rx.recv_timeout(wait) {
        Ok(value) => value?,
        Err(mpsc::RecvTimeoutError::Timeout) => {
            if let Ok(mut slot) = session.turn.lock() {
                *slot = None;
            }
            return Err(format!("{label} timed out."));
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => return Err(format!("{label} closed the connection.")),
    };
    parse_result(response)?;
    let answer = text.lock().map(|value| value.trim().to_string()).unwrap_or_default();
    if answer.is_empty() {
        return Err(format!("{label} returned no answer."));
    }
    Ok(AgentAskResult {
        text: answer,
        provider: session.provider.id().to_string(),
        model: config_option_value(&config_options, "model"),
        duration_ms: started.elapsed().as_millis() as u64,
        tool_calls: tool_calls.lock().map(|value| *value).unwrap_or(0),
        denied_permissions: denied.lock().map(|value| *value).unwrap_or(0),
    })
}

/* ---------- streaming system reading runs ---------- */

const MAX_READING_RUNS: usize = 6;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ReadingRunStatus {
    Running,
    Done,
    Failed,
    Cancelled,
}

impl ReadingRunStatus {
    fn as_str(self) -> &'static str {
        match self {
            ReadingRunStatus::Running => "running",
            ReadingRunStatus::Done => "done",
            ReadingRunStatus::Failed => "failed",
            ReadingRunStatus::Cancelled => "cancelled",
        }
    }
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReadingRunEvent {
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_kind: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub allowed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReadingRunResult {
    pub text: String,
    pub provider: String,
    pub model: Option<String>,
    pub duration_ms: u64,
    pub tool_calls: u32,
    pub denied_permissions: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usage: Option<Value>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReadingModelsInfo {
    pub provider: String,
    pub model: Option<String>,
    pub config_options: Vec<Value>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReadingRunStart {
    pub run_id: String,
    pub model: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReadingRunPoll {
    pub run_id: String,
    pub status: String,
    pub events: Vec<ReadingRunEvent>,
    pub next_cursor: usize,
    pub error: Option<String>,
    pub result: Option<ReadingRunResult>,
    pub model: Option<String>,
    pub duration_ms: u64,
}

fn spawn_readonly_acp(provider: ProviderId, binary: &Path, root: &Path) -> Result<Child, String> {
    agent_provider::spawn_acp(
        provider,
        binary,
        root,
        PermissionProfile::ReadOnly,
        READ_ONLY_PERMISSIONS_JSON,
        AGENT_PERMISSIONS_JSON,
    )
}

fn reading_stderr_reader(mut stderr: impl Read + Send + 'static, tail: Arc<Mutex<String>>) {
    let mut buffer = [0u8; 2048];
    loop {
        match stderr.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => {
                let chunk = String::from_utf8_lossy(&buffer[..count]).to_string();
                if let Ok(mut value) = tail.lock() {
                    value.push_str(&chunk);
                    if value.len() > 4000 {
                        let mut cut = value.len() - 4000;
                        while cut < value.len() && !value.is_char_boundary(cut) {
                            cut += 1;
                        }
                        *value = value[cut..].to_string();
                    }
                }
            }
            Err(_) => break,
        }
    }
}

fn reading_stderr_suffix(tail: &Arc<Mutex<String>>) -> String {
    let text = tail.lock().map(|value| value.clone()).unwrap_or_default();
    let cleaned: String = text
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
    if cleaned.is_empty() {
        String::new()
    } else {
        format!(" · {}", cleaned.chars().take(500).collect::<String>())
    }
}

fn reading_event_from_update(update: &Value) -> Option<ReadingRunEvent> {
    let session_update = update.get("sessionUpdate").and_then(Value::as_str).unwrap_or("");
    match session_update {
        "agent_thought_chunk" => {
            let text = update.pointer("/content/text").and_then(Value::as_str).unwrap_or("");
            if text.is_empty() {
                return None;
            }
            Some(ReadingRunEvent { kind: "thought".into(), text: Some(text.to_string()), ..Default::default() })
        }
        "agent_message_chunk" => {
            let text = update.pointer("/content/text").and_then(Value::as_str).unwrap_or("");
            if text.is_empty() {
                return None;
            }
            Some(ReadingRunEvent { kind: "message".into(), text: Some(text.to_string()), ..Default::default() })
        }
        "tool_call" | "tool_call_update" => {
            let tool_call_id = update.get("toolCallId").and_then(Value::as_str).unwrap_or("");
            if tool_call_id.is_empty() {
                return None;
            }
            let path = update
                .get("locations")
                .and_then(Value::as_array)
                .and_then(|items| items.first())
                .and_then(|item| item.get("path"))
                .and_then(Value::as_str)
                .map(String::from);
            let status = update
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or(if session_update == "tool_call" { "pending" } else { "in_progress" })
                .to_string();
            Some(ReadingRunEvent {
                kind: "tool".into(),
                tool_call_id: Some(tool_call_id.to_string()),
                title: update.get("title").and_then(Value::as_str).map(String::from),
                tool_kind: update.get("kind").and_then(Value::as_str).map(String::from),
                path,
                status: Some(status),
                ..Default::default()
            })
        }
        _ => None,
    }
}

struct ReadingRunState {
    provider: ProviderId,
    status: ReadingRunStatus,
    events: Vec<ReadingRunEvent>,
    text: String,
    error: Option<String>,
    result: Option<ReadingRunResult>,
    model: Option<String>,
    started: Instant,
    duration_ms: u64,
    tool_calls: u32,
    denied_permissions: u32,
    seen_tools: std::collections::HashSet<String>,
    cancel_requested: bool,
    last_activity: Instant,
}

impl ReadingRunState {
    fn new(provider: ProviderId, model: Option<String>) -> Self {
        Self {
            provider,
            status: ReadingRunStatus::Running,
            events: Vec::new(),
            text: String::new(),
            error: None,
            result: None,
            model,
            started: Instant::now(),
            duration_ms: 0,
            tool_calls: 0,
            denied_permissions: 0,
            seen_tools: std::collections::HashSet::new(),
            cancel_requested: false,
            last_activity: Instant::now(),
        }
    }
}

struct ReadingRun {
    id: String,
    repo_path: String,
    state: Arc<Mutex<ReadingRunState>>,
    session: Arc<ReadingSession>,
}

enum ReadingWorkerOutcome {
    Completed { text: String, model: Option<String>, usage: Option<Value> },
    Failed(String),
    Cancelled,
}

struct ReadingPromptSettlement {
    usage: Option<Value>,
}

struct ReadingTurn {
    state: Arc<Mutex<ReadingRunState>>,
    prompt_id: Option<u64>,
    done: mpsc::Sender<Result<ReadingPromptSettlement, String>>,
}

/// One warm read-only ACP child + session reused across reading runs (and repair/resume) for a repo.
struct ReadingSession {
    id: u64,
    provider: ProviderId,
    repo_key: String,
    child: Arc<Mutex<Child>>,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
    next_id: Arc<AtomicU64>,
    stderr_tail: Arc<Mutex<String>>,
    turn: Arc<Mutex<Option<ReadingTurn>>>,
    session_id: Arc<Mutex<Option<String>>>,
    config_options: Mutex<Vec<Value>>,
    alive: Arc<AtomicBool>,
    busy: AtomicBool,
    last_used: Mutex<Instant>,
}

impl ReadingSession {
    fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        if !self.alive.load(Ordering::SeqCst) {
            return Err(format!("{} closed the connection.", self.provider.acp_label()));
        }
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = mpsc::channel();
        if let Ok(mut map) = self.pending.lock() {
            map.insert(id, tx);
        }
        let message = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
        if let Err(error) = write_json(&self.stdin, &message) {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return Err(error);
        }
        match rx.recv_timeout(timeout) {
            Ok(response) => parse_result(response),
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(format!("{} timed out waiting for {method}.", self.provider.acp_label()))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => Err(format!(
                "{} closed the connection while waiting for {method}.{}",
                self.provider.acp_label(),
                reading_stderr_suffix(&self.stderr_tail)
            )),
        }
    }

    fn touch(&self) {
        if let Ok(mut value) = self.last_used.lock() {
            *value = Instant::now();
        }
    }

    fn close(&self) {
        self.alive.store(false, Ordering::SeqCst);
        if let Ok(mut slot) = self.turn.lock() {
            if let Some(active) = slot.take() {
                let _ = active.done.send(Err(format!("{} cancelled the turn.", self.provider.acp_label())));
            }
        }
        if let Ok(mut child) = self.child.lock() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[derive(Default)]
pub struct ReadingRunManager {
    runs: Mutex<HashMap<String, Arc<ReadingRun>>>,
    sessions: Arc<Mutex<HashMap<String, Arc<ReadingSession>>>>,
    start_gate: Mutex<()>,
    counter: AtomicU64,
}

fn reading_run_cancelled(state: &Arc<Mutex<ReadingRunState>>) -> bool {
    state
        .lock()
        .map(|value| value.cancel_requested || value.status == ReadingRunStatus::Cancelled)
        .unwrap_or(true)
}

fn reading_handle_update(state: &Arc<Mutex<ReadingRunState>>, update: &Value) {
    let Some(event) = reading_event_from_update(update) else {
        return;
    };
    let Ok(mut current) = state.lock() else {
        return;
    };
    if current.status != ReadingRunStatus::Running {
        return;
    }
    current.last_activity = Instant::now();
    if event.kind == "message" {
        if let Some(text) = &event.text {
            current.text.push_str(text);
        }
    }
    if event.kind == "tool" {
        if let Some(id) = &event.tool_call_id {
            if current.seen_tools.insert(id.clone()) {
                current.tool_calls += 1;
            }
        }
    }
    current.events.push(event);
}

fn usage_from_prompt_response(message: &Value) -> Option<Value> {
    let usage = message.get("result")?.get("usage")?;
    let object = usage.as_object()?;
    let pick = |keys: &[&str]| keys.iter().find_map(|key| object.get(*key).and_then(Value::as_u64));
    let mut normalized = serde_json::Map::new();
    if let Some(value) = pick(&["inputTokens", "input_tokens"]) {
        normalized.insert("inputTokens".into(), json!(value));
    }
    if let Some(value) = pick(&["outputTokens", "output_tokens"]) {
        normalized.insert("outputTokens".into(), json!(value));
    }
    if let Some(value) = pick(&["cachedTokens", "cached_tokens", "cachedReadTokens", "cached_read_tokens", "cacheRead"]) {
        normalized.insert("cachedTokens".into(), json!(value));
    }
    if normalized.is_empty() {
        None
    } else {
        Some(Value::Object(normalized))
    }
}

fn reading_session_reader_loop(
    provider: ProviderId,
    stdout: impl Read + Send + 'static,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>>,
    turn: Arc<Mutex<Option<ReadingTurn>>>,
    session_id: Arc<Mutex<Option<String>>>,
    alive: Arc<AtomicBool>,
) {
    for line in BufReader::new(stdout).lines() {
        let Ok(line) = line else { break };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(message) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        if let Some(method) = message.get("method").and_then(Value::as_str) {
            let id = message.get("id").cloned();
            let params = message.get("params").cloned().unwrap_or(Value::Null);
            if method == "session/request_permission" {
                let (outcome, allowed, reason) = permission_policy(&params, &[], Path::new(""));
                let tool = params.get("toolCall").cloned().unwrap_or(Value::Null);
                let title = tool.get("title").and_then(Value::as_str).unwrap_or("Tool permission").to_string();
                let kind = tool.get("kind").and_then(Value::as_str).unwrap_or("other").to_string();
                let tool_call_id = tool.get("toolCallId").and_then(Value::as_str).map(String::from);
                let active = turn.lock().ok().and_then(|slot| slot.as_ref().map(|item| item.state.clone()));
                if let Some(state) = active {
                    if let Ok(mut current) = state.lock() {
                        current.last_activity = Instant::now();
                        if !allowed {
                            current.denied_permissions += 1;
                        }
                        if current.status == ReadingRunStatus::Running {
                            current.events.push(ReadingRunEvent {
                                kind: "permission".into(),
                                tool_call_id,
                                title: Some(title),
                                tool_kind: Some(kind),
                                allowed: Some(allowed),
                                reason: Some(reason),
                                ..Default::default()
                            });
                        }
                    }
                }
                if let Some(id) = id {
                    let _ = write_json(&stdin, &json!({ "jsonrpc": "2.0", "id": id, "result": outcome }));
                }
            } else if method == "session/update" {
                let sid = params.get("sessionId").and_then(Value::as_str).unwrap_or("");
                let active_sid = session_id.lock().ok().and_then(|value| value.clone());
                if active_sid.as_deref() == Some(sid) {
                    let active = turn.lock().ok().and_then(|slot| slot.as_ref().map(|item| item.state.clone()));
                    if let Some(state) = active {
                        if let Ok(mut current) = state.lock() {
                            current.last_activity = Instant::now();
                        }
                        if let Some(update) = params.get("update") {
                            reading_handle_update(&state, update);
                        }
                    }
                }
            } else if let Some(id) = id {
                let _ = write_json(
                    &stdin,
                    &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not supported by Lantern ACP client." } }),
                );
            }
            continue;
        }
        let Some(id) = message.get("id").and_then(Value::as_u64) else {
            continue;
        };
        if let Some(tx) = pending.lock().ok().and_then(|mut map| map.remove(&id)) {
            let _ = tx.send(message);
            continue;
        }
        let matched = turn.lock().ok().and_then(|mut slot| {
            let is_prompt = slot.as_ref().map(|item| item.prompt_id == Some(id)).unwrap_or(false);
            if is_prompt {
                slot.take()
            } else {
                None
            }
        });
        if let Some(active) = matched {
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
            let payload = if let Some(error) = error {
                Err(error)
            } else if stop_reason.as_deref() == Some("cancelled") {
                Err(format!("{} cancelled the turn before finishing.", provider.acp_label()))
            } else {
                Ok(ReadingPromptSettlement { usage: usage_from_prompt_response(&message) })
            };
            let _ = active.done.send(payload);
        }
    }
    alive.store(false, Ordering::SeqCst);
    let label = provider.acp_label();
    if let Ok(mut map) = pending.lock() {
        for (_, tx) in map.drain() {
            let _ = tx.send(json!({ "error": { "message": format!("{label} closed the connection.") } }));
        }
    }
    if let Some(active) = turn.lock().ok().and_then(|mut slot| slot.take()) {
        let _ = active.done.send(Err(format!("{label} closed the connection.")));
    }
}

fn reading_worker(
    root: String,
    prompt: String,
    requested_model: Option<String>,
    session: Arc<ReadingSession>,
    state: Arc<Mutex<ReadingRunState>>,
) -> ReadingWorkerOutcome {
    let request = |method: &str, params: Value, timeout: Duration| -> Result<Value, String> {
        if reading_run_cancelled(&state) {
            return Err("cancelled".into());
        }
        session.request(method, params, timeout)
    };
    let existing = session.session_id.lock().ok().and_then(|value| value.clone());
    let setup: Result<(String, Vec<Value>), String> = if let Some(session_id) = existing {
        let config_options = session.config_options.lock().map(|value| value.clone()).unwrap_or_default();
        Ok((session_id, config_options))
    } else {
        (|| -> Result<(String, Vec<Value>), String> {
            request("initialize", initialize_params(), RPC_TIMEOUT)?;
            let created = request("session/new", json!({ "cwd": root, "mcpServers": [] }), SESSION_TIMEOUT)?;
            let session_id = created
                .get("sessionId")
                .and_then(Value::as_str)
                .ok_or_else(|| format!("{} did not return a session id.", session.provider.acp_label()))?
                .to_string();
            if let Ok(mut slot) = session.session_id.lock() {
                *slot = Some(session_id.clone());
            }
            let config_options = config_options_from(&created);
            if let Ok(mut slot) = session.config_options.lock() {
                *slot = config_options.clone();
            }
            Ok((session_id, config_options))
        })()
    };
    let (session_id, mut config_options) = match setup {
        Ok(value) => value,
        Err(error) => {
            return if reading_run_cancelled(&state) {
                ReadingWorkerOutcome::Cancelled
            } else {
                ReadingWorkerOutcome::Failed(error)
            };
        }
    };
    if reading_run_cancelled(&state) {
        return ReadingWorkerOutcome::Cancelled;
    }
    if let Some(model) = requested_model.as_deref() {
        if config_option_value(&config_options, "model").as_deref() != Some(model) {
            match request(
                "session/set_config_option",
                json!({ "sessionId": session_id, "configId": "model", "value": model }),
                RPC_TIMEOUT,
            ) {
                Ok(updated) => {
                    let next = config_options_from(&updated);
                    if !next.is_empty() {
                        config_options = next;
                    } else if let Some(option) = config_options.iter_mut().find(|option| option.get("id").and_then(Value::as_str) == Some("model")) {
                        option["currentValue"] = json!(model);
                    }
                    if let Ok(mut slot) = session.config_options.lock() {
                        *slot = config_options.clone();
                    }
                }
                Err(error) => {
                    if reading_run_cancelled(&state) {
                        return ReadingWorkerOutcome::Cancelled;
                    }
                    return ReadingWorkerOutcome::Failed(format!("Could not select {model}: {error}"));
                }
            }
        }
    }
    let target_mode = provider_mode_id(session.provider, "plan");
    let needs_plan = match session.provider {
        ProviderId::OpenCode => mode_supports_plan(&config_options) && config_option_value(&config_options, "mode").as_deref() != Some("plan"),
        _ => can_set_provider_mode(session.provider, &config_options, "plan")
            && config_option_value(&config_options, "mode").as_deref() != Some(target_mode),
    };
    if needs_plan {
        if let Err(error) = request("session/set_mode", json!({ "sessionId": session_id, "modeId": target_mode }), RPC_TIMEOUT) {
            return if reading_run_cancelled(&state) {
                ReadingWorkerOutcome::Cancelled
            } else {
                ReadingWorkerOutcome::Failed(error)
            };
        }
        if let Some(option) = config_options.iter_mut().find(|option| option.get("id").and_then(Value::as_str) == Some("mode")) {
            option["currentValue"] = json!(target_mode);
        }
        if let Ok(mut slot) = session.config_options.lock() {
            *slot = config_options.clone();
        }
    }
    if reading_run_cancelled(&state) {
        return ReadingWorkerOutcome::Cancelled;
    }
    let prompt_id = session.next_id.fetch_add(1, Ordering::SeqCst);
    let (done_tx, done_rx) = mpsc::channel::<Result<ReadingPromptSettlement, String>>();
    if let Ok(mut current) = state.lock() {
        current.last_activity = Instant::now();
    }
    if let Ok(mut slot) = session.turn.lock() {
        *slot = Some(ReadingTurn { state: state.clone(), prompt_id: Some(prompt_id), done: done_tx });
    }
    let prompt_message = json!({
        "jsonrpc": "2.0",
        "id": prompt_id,
        "method": "session/prompt",
        "params": {
            "sessionId": session_id,
            "prompt": [{ "type": "text", "text": prompt }]
        }
    });
    if let Err(error) = write_json(&session.stdin, &prompt_message) {
        if let Ok(mut slot) = session.turn.lock() {
            *slot = None;
        }
        return if reading_run_cancelled(&state) {
            ReadingWorkerOutcome::Cancelled
        } else {
            ReadingWorkerOutcome::Failed(error)
        };
    }
    let inactivity = reading_inactivity_timeout();
    let ceiling = reading_max_timeout();
    let hard_deadline = Instant::now() + ceiling;
    let label = session.provider.acp_label();
    let prompt_result = loop {
        if reading_run_cancelled(&state) {
            if let Ok(mut slot) = session.turn.lock() {
                *slot = None;
            }
            let _ = write_json(&session.stdin, &json!({ "jsonrpc": "2.0", "method": "session/cancel", "params": { "sessionId": session_id } }));
            let _ = done_rx.recv_timeout(Duration::from_millis(500));
            return ReadingWorkerOutcome::Cancelled;
        }
        let now = Instant::now();
        let last_activity = state.lock().map(|current| current.last_activity).unwrap_or(now);
        let idle_deadline = last_activity + inactivity;
        let deadline = idle_deadline.min(hard_deadline);
        let remaining = deadline.saturating_duration_since(now);
        if remaining.is_zero() {
            if let Ok(mut slot) = session.turn.lock() {
                *slot = None;
            }
            let message = if now >= hard_deadline {
                format!("{label} timed out after {} s.", ceiling.as_secs())
            } else {
                format!("{label} timed out after {} s with no activity.", inactivity.as_secs())
            };
            return ReadingWorkerOutcome::Failed(message);
        }
        match done_rx.recv_timeout(remaining.min(Duration::from_millis(150))) {
            Ok(result) => break result,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => return ReadingWorkerOutcome::Failed(format!("{label} closed the connection.")),
        }
    };
    if reading_run_cancelled(&state) {
        return ReadingWorkerOutcome::Cancelled;
    }
    match prompt_result {
        Err(message) => {
            let suffix = if message.contains("closed the connection") {
                reading_stderr_suffix(&session.stderr_tail)
            } else {
                String::new()
            };
            ReadingWorkerOutcome::Failed(format!("{message}{suffix}"))
        }
        Ok(settlement) => {
            let text = state.lock().map(|current| current.text.trim().to_string()).unwrap_or_default();
            if text.is_empty() {
                return ReadingWorkerOutcome::Failed(format!("{label} returned no answer."));
            }
            let model_used = config_option_value(&config_options, "model").or(requested_model);
            complete_reading_run(&state, text.clone(), model_used.clone(), settlement.usage.clone());
            ReadingWorkerOutcome::Completed { text, model: model_used, usage: settlement.usage }
        }
    }
}

/// Claim the finished reading under the state lock so a racing cancel cannot discard a complete answer.
fn complete_reading_run(state: &Arc<Mutex<ReadingRunState>>, text: String, model: Option<String>, usage: Option<Value>) {
    let Ok(mut current) = state.lock() else {
        return;
    };
    if current.status != ReadingRunStatus::Running {
        return;
    }
    current.duration_ms = current.started.elapsed().as_millis() as u64;
    current.result = Some(ReadingRunResult {
        text,
        provider: current.provider.id().to_string(),
        model: model.clone(),
        duration_ms: current.duration_ms,
        tool_calls: current.tool_calls,
        denied_permissions: current.denied_permissions,
        usage,
    });
    current.model = model;
    current.status = ReadingRunStatus::Done;
}

fn finish_reading_run(state: &Arc<Mutex<ReadingRunState>>, outcome: ReadingWorkerOutcome) {
    let Ok(mut current) = state.lock() else {
        return;
    };
    if current.status != ReadingRunStatus::Running {
        return;
    }
    current.duration_ms = current.started.elapsed().as_millis() as u64;
    match outcome {
        ReadingWorkerOutcome::Cancelled => {
            current.status = ReadingRunStatus::Cancelled;
            current.error = None;
            current.result = None;
        }
        ReadingWorkerOutcome::Failed(message) => {
            current.status = ReadingRunStatus::Failed;
            current.error = Some(message);
        }
        ReadingWorkerOutcome::Completed { text, model, usage } => {
            current.result = Some(ReadingRunResult {
                text,
                provider: current.provider.id().to_string(),
                model: model.clone(),
                duration_ms: current.duration_ms,
                tool_calls: current.tool_calls,
                denied_permissions: current.denied_permissions,
                usage,
            });
            current.model = model;
            current.status = ReadingRunStatus::Done;
        }
    }
}

fn spawn_reading_session(provider: ProviderId, binary: &Path, root: &Path, repo_key: &str, id: u64) -> Result<Arc<ReadingSession>, String> {
    let label = provider.acp_label();
    let mut child = spawn_readonly_acp(provider, binary, root)?;
    let stdin_raw = child.stdin.take().ok_or_else(|| format!("{label} stdin unavailable."))?;
    let stdout = child.stdout.take().ok_or_else(|| format!("{label} stdout unavailable."))?;
    let stderr = child.stderr.take();
    let stdin = Arc::new(Mutex::new(stdin_raw));
    let pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> = Arc::new(Mutex::new(HashMap::new()));
    let next_id = Arc::new(AtomicU64::new(1));
    let stderr_tail = Arc::new(Mutex::new(String::new()));
    let turn: Arc<Mutex<Option<ReadingTurn>>> = Arc::new(Mutex::new(None));
    let session_id = Arc::new(Mutex::new(None));
    let alive = Arc::new(AtomicBool::new(true));
    if let Some(stderr) = stderr {
        let tail = stderr_tail.clone();
        thread::spawn(move || reading_stderr_reader(stderr, tail));
    }
    {
        let stdin = stdin.clone();
        let pending = pending.clone();
        let turn = turn.clone();
        let session_id = session_id.clone();
        let alive = alive.clone();
        thread::spawn(move || reading_session_reader_loop(provider, stdout, stdin, pending, turn, session_id, alive));
    }
    Ok(Arc::new(ReadingSession {
        id,
        provider,
        repo_key: repo_key.to_string(),
        child: Arc::new(Mutex::new(child)),
        stdin,
        pending,
        next_id,
        stderr_tail,
        turn,
        session_id,
        config_options: Mutex::new(Vec::new()),
        alive,
        busy: AtomicBool::new(false),
        last_used: Mutex::new(Instant::now()),
    }))
}

impl ReadingRunManager {
    fn insert(&self, run: Arc<ReadingRun>) {
        let Ok(mut runs) = self.runs.lock() else {
            return;
        };
        while runs.len() >= MAX_READING_RUNS {
            let finished = runs
                .iter()
                .find(|(_, item)| item.state.lock().map(|state| state.status != ReadingRunStatus::Running).unwrap_or(true))
                .map(|(id, _)| id.clone());
            if let Some(id) = finished {
                runs.remove(&id);
            } else {
                break;
            }
        }
        runs.insert(run.id.clone(), run);
    }

    fn get(&self, run_id: &str) -> Result<Arc<ReadingRun>, String> {
        self.runs
            .lock()
            .map_err(|_| "Reading runs lock poisoned".to_string())?
            .get(run_id)
            .cloned()
            .ok_or_else(|| "Reading run not found.".to_string())
    }

    fn remove_session(&self, repo_key: &str, session: &Arc<ReadingSession>) {
        if let Ok(mut sessions) = self.sessions.lock() {
            if sessions.get(repo_key).map(|item| item.id == session.id).unwrap_or(false) {
                sessions.remove(repo_key);
            }
        }
    }

    fn cancel(&self, run_id: &str) -> Result<(), String> {
        let run = self.get(run_id)?;
        let should_cancel = {
            let Ok(mut current) = run.state.lock() else {
                return Ok(());
            };
            if current.status != ReadingRunStatus::Running {
                false
            } else {
                current.cancel_requested = true;
                current.status = ReadingRunStatus::Cancelled;
                current.duration_ms = current.started.elapsed().as_millis() as u64;
                true
            }
        };
        if !should_cancel {
            return Ok(());
        }
        run.session.close();
        self.remove_session(&run.session.repo_key, &run.session);
        Ok(())
    }

    fn prune_sessions(&self, sessions: &mut HashMap<String, Arc<ReadingSession>>) {
        const IDLE_TTL: Duration = Duration::from_secs(600);
        sessions.retain(|_, session| {
            if !session.alive.load(Ordering::SeqCst) {
                session.close();
                return false;
            }
            let busy = session.busy.load(Ordering::SeqCst);
            if busy {
                return true;
            }
            let idle = session.last_used.lock().map(|value| value.elapsed()).unwrap_or(IDLE_TTL);
            if idle > IDLE_TTL {
                session.close();
                return false;
            }
            true
        });
        while sessions.len() >= 3 {
            let oldest = sessions
                .iter()
                .filter(|(_, session)| !session.busy.load(Ordering::SeqCst))
                .min_by_key(|(_, session)| session.last_used.lock().map(|value| *value).unwrap_or_else(|_| Instant::now()))
                .map(|(key, _)| key.clone());
            match oldest {
                Some(key) => {
                    if let Some(session) = sessions.remove(&key) {
                        session.close();
                    }
                }
                None => break,
            }
        }
    }

    #[cfg(test)]
    fn start(&self, repo_path: &str, prompt: &str, model: Option<String>) -> Result<ReadingRunStart, String> {
        self.start_for(ProviderId::OpenCode, repo_path, prompt, model)
    }

    fn start_for(&self, provider: ProviderId, repo_path: &str, prompt: &str, model: Option<String>) -> Result<ReadingRunStart, String> {
        if prompt.trim().is_empty() {
            return Err("A reading prompt is required.".into());
        }
        let _start_guard = self.start_gate.lock().map_err(|_| "Reading start lock poisoned".to_string())?;
        let root = crate::expand_repo_path(repo_path)?;
        let root_string = root.to_string_lossy().to_string();
        let session_key = format!("{}|{}", provider.id(), root_string);
        let binary = agent_provider::resolve_binary(provider)?;
        let existing: Vec<String> = self
            .runs
            .lock()
            .map(|runs| runs.values().filter(|run| run.repo_path == root_string).map(|run| run.id.clone()).collect())
            .unwrap_or_default();
        for run_id in existing {
            let _ = self.cancel(&run_id);
        }
        let session_counter = self.counter.fetch_add(1, Ordering::SeqCst) + 1;
        let session = {
            let mut sessions = self.sessions.lock().map_err(|_| "Reading sessions lock poisoned".to_string())?;
            self.prune_sessions(&mut sessions);
            let reusable = sessions.get(&session_key).cloned().filter(|candidate| {
                candidate.alive.load(Ordering::SeqCst)
                    && candidate.turn.lock().map(|slot| slot.is_none()).unwrap_or(false)
                    && candidate.busy.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_ok()
            });
            if let Some(session) = reusable {
                session
            } else {
                if let Some(old) = sessions.remove(&session_key) {
                    old.close();
                }
                let fresh = spawn_reading_session(provider, &binary, &root, &session_key, session_counter)?;
                fresh.busy.store(true, Ordering::SeqCst);
                sessions.insert(session_key.clone(), fresh.clone());
                fresh
            }
        };
        let request_model = model.filter(|value| !value.trim().is_empty());
        let run_id = format!("reading-{}-{}", std::process::id(), self.counter.fetch_add(1, Ordering::SeqCst) + 1);
        let state = Arc::new(Mutex::new(ReadingRunState::new(provider, request_model.clone())));
        let run = Arc::new(ReadingRun {
            id: run_id.clone(),
            repo_path: root_string.clone(),
            state: state.clone(),
            session: session.clone(),
        });
        self.insert(run);
        {
            let worker_root = root_string.clone();
            let worker_prompt = prompt.to_string();
            let worker_model = request_model.clone();
            let worker_session = session.clone();
            let worker_state = state.clone();
            let sessions_map = self.sessions.clone();
            thread::spawn(move || {
                let outcome = reading_worker(worker_root, worker_prompt, worker_model, worker_session.clone(), worker_state.clone());
                match &outcome {
                    ReadingWorkerOutcome::Completed { .. } => {
                        worker_session.busy.store(false, Ordering::SeqCst);
                        worker_session.touch();
                    }
                    _ => {
                        worker_session.close();
                        if let Ok(mut sessions) = sessions_map.lock() {
                            if sessions.get(&worker_session.repo_key).map(|item| item.id == worker_session.id).unwrap_or(false) {
                                sessions.remove(&worker_session.repo_key);
                            }
                        }
                    }
                }
                finish_reading_run(&worker_state, outcome);
            });
        }
        Ok(ReadingRunStart { run_id, model: request_model })
    }

    fn poll(&self, run_id: &str, since: usize) -> Result<ReadingRunPoll, String> {
        let run = self.get(run_id)?;
        let current = run.state.lock().map_err(|_| "Reading run lock poisoned".to_string())?;
        let start = since.min(current.events.len());
        let running = current.status == ReadingRunStatus::Running;
        Ok(ReadingRunPoll {
            run_id: run.id.clone(),
            status: current.status.as_str().to_string(),
            events: current.events[start..].to_vec(),
            next_cursor: current.events.len(),
            error: if current.status == ReadingRunStatus::Failed { current.error.clone() } else { None },
            result: if current.status == ReadingRunStatus::Done { current.result.clone() } else { None },
            model: current.model.clone(),
            duration_ms: if running { current.started.elapsed().as_millis() as u64 } else { current.duration_ms },
        })
    }

    pub fn stop_all(&self) {
        let ids: Vec<String> = self.runs.lock().map(|runs| runs.keys().cloned().collect()).unwrap_or_default();
        for run_id in ids {
            let _ = self.cancel(&run_id);
        }
        if let Ok(mut sessions) = self.sessions.lock() {
            for (_, session) in sessions.drain() {
                session.close();
            }
        }
    }
}

impl Drop for ReadingRunManager {
    fn drop(&mut self) {
        self.stop_all();
    }
}

struct ModelsCacheEntry {
    at: Instant,
    binary: PathBuf,
    info: ReadingModelsInfo,
}

fn models_cache() -> &'static Mutex<HashMap<String, ModelsCacheEntry>> {
    static CACHE: OnceLock<Mutex<HashMap<String, ModelsCacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

#[tauri::command]
pub(crate) async fn reading_models(repo_path: String, provider: Option<String>) -> Result<ReadingModelsInfo, String> {
    let provider = ProviderId::parse(provider.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || reading_models_for_blocking(provider, repo_path))
        .await
        .map_err(|error| format!("reading_models failed: {error}"))?
}

#[cfg(test)]
pub(crate) fn reading_models_blocking(repo_path: String) -> Result<ReadingModelsInfo, String> {
    reading_models_for_blocking(ProviderId::OpenCode, repo_path)
}

fn reading_models_for_blocking(provider: ProviderId, repo_path: String) -> Result<ReadingModelsInfo, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let binary = agent_provider::resolve_binary(provider)?;
    let key = format!("{}|{}", provider.id(), root.to_string_lossy());
    if let Ok(cache) = models_cache().lock() {
        if let Some(entry) = cache.get(&key) {
            if entry.binary == binary && entry.at.elapsed() < Duration::from_secs(60) {
                return Ok(entry.info.clone());
            }
        }
    }
    let info = reading_models_spawn(provider, &root, &binary)?;
    if let Ok(mut cache) = models_cache().lock() {
        if cache.len() >= 8 {
            cache.clear();
        }
        cache.insert(key, ModelsCacheEntry { at: Instant::now(), binary, info: info.clone() });
    }
    Ok(info)
}

fn reading_models_spawn(provider: ProviderId, root: &Path, binary: &Path) -> Result<ReadingModelsInfo, String> {
    let label = provider.acp_label();
    let mut child = spawn_readonly_acp(provider, binary, root)?;
    let stdin = Arc::new(Mutex::new(
        child.stdin.take().ok_or_else(|| format!("{label} stdin unavailable."))?,
    ));
    let stdout = child.stdout.take().ok_or_else(|| format!("{label} stdout unavailable."))?;
    let stderr = child.stderr.take();
    let stderr_tail = Arc::new(Mutex::new(String::new()));
    if let Some(stderr) = stderr {
        let tail = stderr_tail.clone();
        thread::spawn(move || reading_stderr_reader(stderr, tail));
    }
    let pending: Arc<Mutex<HashMap<u64, mpsc::Sender<Value>>>> = Arc::new(Mutex::new(HashMap::new()));
    let pending_reader = pending.clone();
    let stdin_reader = stdin.clone();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let Ok(message) = serde_json::from_str::<Value>(trimmed) else {
                continue;
            };
            if let Some(method) = message.get("method").and_then(Value::as_str) {
                let id = message.get("id").cloned();
                let params = message.get("params").cloned().unwrap_or(Value::Null);
                if method == "session/request_permission" {
                    let (outcome, _, _) = permission_policy(&params, &[], Path::new(""));
                    if let Some(id) = id {
                        let _ = write_json(&stdin_reader, &json!({ "jsonrpc": "2.0", "id": id, "result": outcome }));
                    }
                } else if let Some(id) = id {
                    let _ = write_json(
                        &stdin_reader,
                        &json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not supported by Lantern ACP client." } }),
                    );
                }
                continue;
            }
            let Some(id) = message.get("id").and_then(Value::as_u64) else {
                continue;
            };
            if let Some(tx) = pending_reader.lock().ok().and_then(|mut map| map.remove(&id)) {
                let _ = tx.send(message);
            }
        }
        if let Ok(mut map) = pending_reader.lock() {
            for (_, tx) in map.drain() {
                let _ = tx.send(json!({ "error": { "message": format!("{label} closed the connection.") } }));
            }
        }
    });
    let next_id = Arc::new(AtomicU64::new(1));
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
        match rx.recv_timeout(timeout) {
            Ok(response) => parse_result(response),
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(mut map) = pending.lock() {
                    map.remove(&id);
                }
                Err(format!("{label} timed out waiting for {method}."))
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                Err(format!("{label} closed the connection while waiting for {method}.{}", reading_stderr_suffix(&stderr_tail)))
            }
        }
    };
    let result = (|| -> Result<ReadingModelsInfo, String> {
        request("initialize", initialize_params(), RPC_TIMEOUT)?;
        let created = request(
            "session/new",
            json!({ "cwd": root.to_string_lossy(), "mcpServers": [] }),
            SESSION_TIMEOUT,
        )?;
        let raw_options = config_options_from(&created);
        let model = config_option_value(&raw_options, "model");
        let config_options = normalize_config_options(&raw_options, "plan");
        Ok(ReadingModelsInfo { provider: provider.id().to_string(), model, config_options })
    })();
    let _ = child.kill();
    let _ = child.wait();
    result
}

#[tauri::command]
pub fn reading_run_start(
    state: State<'_, ReadingRunManager>,
    repo_path: String,
    prompt: String,
    model: Option<String>,
    provider: Option<String>,
) -> Result<ReadingRunStart, String> {
    let provider = ProviderId::parse(provider.as_deref())?;
    state.start_for(provider, &repo_path, &prompt, model)
}

#[tauri::command]
pub fn reading_run_poll(state: State<'_, ReadingRunManager>, run_id: String, since: Option<usize>) -> Result<ReadingRunPoll, String> {
    state.poll(&run_id, since.unwrap_or(0))
}

#[tauri::command]
pub fn reading_run_cancel(state: State<'_, ReadingRunManager>, run_id: String) -> Result<(), String> {
    state.cancel(&run_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Tests that swap LANTERN_OPENCODE_BIN share one process-wide environment.
    static ACP_TEST_ENV_LOCK: Mutex<()> = Mutex::new(());

    /// Compatibility shim for the legacy permission-policy assertions: Ask is neither allowed nor denied.
    fn permission_policy_in_mode(
        params: &Value,
        allowed_roots: &[PathBuf],
        repo_root: &Path,
        build_mode: bool,
    ) -> (Value, bool, String) {
        let decision = interactive_permission_decision(params, allowed_roots, &[], repo_root, build_mode, true);
        let options = permission_options(params);
        match decision {
            PermissionDecision::Allow(reason) => (permission_outcome(permission_allow_once_id(&options)), true, reason),
            PermissionDecision::Deny(reason) => (permission_outcome(permission_reject_id(&options)), false, reason),
            PermissionDecision::Ask { reason, .. } => (permission_outcome(None), false, reason),
        }
    }

    #[test]
    fn interactive_permission_asks_for_outside_reads_and_plan_edits() {
        let options = json!([
            { "optionId": "once", "kind": "allow_once", "name": "Allow once" },
            { "optionId": "always", "kind": "allow_always", "name": "Always allow" },
            { "optionId": "reject", "kind": "reject_once", "name": "Reject" }
        ]);
        let unique = format!("lantern-ask-policy-{}-{}", std::process::id(), crate::now_millis());
        let base = std::env::temp_dir().join(unique);
        let repo = base.join("repo");
        let workspace = repo.join(".lantern").join("plugin");
        let outside = base.join("outside");
        fs::create_dir_all(repo.join("src")).unwrap();
        fs::create_dir_all(&workspace).unwrap();
        fs::create_dir_all(&outside).unwrap();
        let repo = fs::canonicalize(&repo).unwrap();
        let workspace = fs::canonicalize(&workspace).unwrap();
        let outside = fs::canonicalize(&outside).unwrap();
        let params = |kind: &str, title: &str, path: Option<&Path>, raw: Option<Value>| {
            let mut tool = json!({ "toolCallId": "t1", "title": title, "kind": kind });
            if let Some(path) = path {
                tool["locations"] = json!([{ "path": path.to_string_lossy() }]);
            }
            if let Some(raw) = raw {
                tool["rawInput"] = raw;
            }
            json!({ "sessionId": "s1", "toolCall": tool, "options": options })
        };

        // Repository chat: reads inside the repository are silent; reads outside ask for the outside folder.
        let repo_read = interactive_permission_decision(
            &params("read", "Read src/main.rs", Some(&repo.join("src").join("main.rs")), None),
            &[repo.clone()], &[], &repo, false, true,
        );
        assert!(matches!(repo_read, PermissionDecision::Allow(_)), "in-repo read must stay allowed: {repo_read:?}");
        let outside_read = interactive_permission_decision(
            &params("read", "Read notes", Some(&outside.join("notes.md")), None),
            &[repo.clone()], &[], &repo, false, true,
        );
        match outside_read {
            PermissionDecision::Ask { prompt_kind, folders, .. } => {
                assert_eq!(prompt_kind, "read");
                assert_eq!(folders, vec![outside.to_string_lossy().to_string()]);
            }
            other => panic!("outside read must ask: {other:?}"),
        }

        // Plugin chat: the plugin workspace is the read scope; repository reads and pathless searches ask.
        let plugin_inside = interactive_permission_decision(
            &params("read", "Read artifact", Some(&workspace.join("index.html")), None),
            &[workspace.clone()], &[], &repo, true, true,
        );
        assert!(matches!(plugin_inside, PermissionDecision::Allow(_)));
        let plugin_repo_read = interactive_permission_decision(
            &params("read", "Read repo file", Some(&repo.join("src").join("main.rs")), None),
            &[workspace.clone()], &[], &repo, true, true,
        );
        match plugin_repo_read {
            PermissionDecision::Ask { prompt_kind, folders, .. } => {
                assert_eq!(prompt_kind, "read");
                assert_eq!(folders, vec![repo.join("src").to_string_lossy().to_string()]);
            }
            other => panic!("plugin chat repo read must ask: {other:?}"),
        }
        let plugin_search_no_path = interactive_permission_decision(
            &params("search", "Grep", None, Some(json!({ "pattern": "token" }))),
            &[workspace.clone()], &[], &repo, true, true,
        );
        match plugin_search_no_path {
            PermissionDecision::Ask { prompt_kind, folders, .. } => {
                assert_eq!(prompt_kind, "read");
                assert_eq!(folders, vec![repo.to_string_lossy().to_string()]);
            }
            other => panic!("pathless search in a plugin chat must ask for the repo: {other:?}"),
        }
        // A previously allowed read folder is enough for subsequent reads inside it.
        let allowed_read = interactive_permission_decision(
            &params("read", "Read repo file", Some(&repo.join("src").join("main.rs")), None),
            &[workspace.clone()], &[repo.clone()], &repo, true, true,
        );
        assert!(matches!(allowed_read, PermissionDecision::Allow(_)));

        // Plan: edits inside the scope ask (allow switches to Build); edits outside the scope stay denied.
        let plan_edit = interactive_permission_decision(
            &params("edit", "Edit artifact", Some(&workspace.join("index.html")), None),
            &[workspace.clone()], &[], &repo, false, true,
        );
        match plan_edit {
            PermissionDecision::Ask { prompt_kind, targets, .. } => {
                assert_eq!(prompt_kind, "plan_edit");
                assert_eq!(targets, vec![workspace.join("index.html").to_string_lossy().to_string()]);
            }
            other => panic!("Plan edit inside the scope must ask: {other:?}"),
        }
        let plan_edit_outside = interactive_permission_decision(
            &params("edit", "Edit repo file", Some(&repo.join("src").join("main.rs")), None),
            &[workspace.clone()], &[], &repo, false, true,
        );
        assert!(matches!(plan_edit_outside, PermissionDecision::Deny(_)), "Plan edit outside the scope stays denied");
        let build_edit_outside = interactive_permission_decision(
            &params("edit", "Edit repo file", Some(&repo.join("src").join("main.rs")), None),
            &[workspace.clone()], &[], &repo, true, true,
        );
        assert!(matches!(build_edit_outside, PermissionDecision::Deny(_)));

        // Hard boundaries stay denied without a prompt.
        let plugin_shell = interactive_permission_decision(
            &params("execute", "Run shell", None, None),
            &[workspace.clone()], &[], &repo, true, true,
        );
        assert!(matches!(plugin_shell, PermissionDecision::Deny(_)));
        let plan_web = interactive_permission_decision(
            &params("fetch", "Fetch URL", None, None),
            &[repo.clone()], &[], &repo, false, true,
        );
        assert!(matches!(plan_web, PermissionDecision::Deny(_)));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn cloned_agent_manager_handles_share_one_runtime_slot() {
        let first = AgentManager::default();
        let second = first.clone();
        assert!(Arc::ptr_eq(&first.inner, &second.inner));
    }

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
        }), &[], Path::new("/repo"));
        assert!(read.1);
        assert_eq!(read.0["outcome"]["optionId"], "once");
        let edit = permission_policy(&json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "t2", "title": "Edit file", "kind": "edit" },
            "options": options
        }), &[], Path::new("/repo"));
        assert!(!edit.1);
        assert_eq!(edit.0["outcome"]["optionId"], "reject");
        let shell = permission_policy(&json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "t3", "title": "Run shell", "kind": "execute" },
            "options": options
        }), &[], Path::new("/repo"));
        assert!(!shell.1);
        assert_eq!(shell.0["outcome"]["optionId"], "reject");
    }

    #[test]
    fn interactive_initialize_capabilities_and_read_only_probe_differ() {
        let interactive = interactive_initialize_params();
        assert_eq!(interactive["clientCapabilities"]["elicitation"]["form"], json!({}));
        assert!(interactive["clientCapabilities"]["subagents"].is_object());
        let read_only = initialize_params();
        assert!(read_only["clientCapabilities"].get("elicitation").is_none());
        assert!(read_only["clientCapabilities"].get("subagents").is_none());
    }

    #[test]
    fn build_permission_policy_is_scoped_to_repository_or_plugin_workspace() {
        let options = json!([
            { "optionId": "once", "kind": "allow_once", "name": "Allow once" },
            { "optionId": "always", "kind": "allow_always", "name": "Always allow" },
            { "optionId": "reject", "kind": "reject_once", "name": "Reject" }
        ]);
        let unique = format!("lantern-build-policy-{}-{}", std::process::id(), crate::now_millis());
        let base = std::env::temp_dir().join(unique);
        let repo = base.join("repo");
        let workspace = repo.join(".lantern").join("plugin");
        let outside = base.join("outside");
        fs::create_dir_all(&workspace).unwrap();
        fs::create_dir_all(&outside).unwrap();
        let repo = fs::canonicalize(&repo).unwrap();
        let workspace = fs::canonicalize(&workspace).unwrap();
        let outside = fs::canonicalize(&outside).unwrap();
        let check = |kind: &str, title: &str, path: Option<&Path>, raw: Option<Value>, roots: &[PathBuf], build: bool| {
            let mut tool = json!({ "toolCallId": "t1", "title": title, "kind": kind });
            if let Some(path) = path {
                tool["locations"] = json!([{ "path": path.to_string_lossy() }]);
            }
            if let Some(raw) = raw {
                tool["rawInput"] = raw;
            }
            permission_policy_in_mode(
                &json!({ "sessionId": "s1", "toolCall": tool, "options": options }),
                roots,
                &repo,
                build,
            )
        };

        // Repository-wide Build: edits inside the repo (but not .git), shell and web are allowed.
        let repo_roots = vec![repo.clone()];
        let edit_inside = check("edit", "Edit src/new.rs", Some(&repo.join("src").join("new.rs")), None, &repo_roots, true);
        assert!(edit_inside.1, "repo edit should be allowed");
        assert!(edit_inside.2.contains("inside the repository"));
        assert_eq!(edit_inside.0["outcome"]["optionId"], "once");
        let edit_git = check("edit", "Edit git config", Some(&repo.join(".git").join("config")), None, &repo_roots, true);
        assert!(!edit_git.1, ".git metadata must stay read-only");
        let edit_outside = check("edit", "Edit outside", Some(&outside.join("x.txt")), None, &repo_roots, true);
        assert!(!edit_outside.1);
        let edit_dotdot = check("edit", "Edit dotdot", Some(&repo.join("..").join("outside").join("x.txt")), None, &repo_roots, true);
        assert!(!edit_dotdot.1);
        let shell = check("execute", "Run tests", None, None, &repo_roots, true);
        assert!(shell.1, "repository Build allows shell");
        assert!(shell.2.contains("repository Build mode"));
        let web_fetch = check("fetch", "Fetch URL", None, None, &repo_roots, true);
        assert!(web_fetch.1);
        let web_search = check("search", "Web search", None, Some(json!({ "query": "rust" })), &repo_roots, true);
        assert!(web_search.1, "web search must be recognized even with search kind");
        let file_search = check("search", "Grep", None, Some(json!({ "pattern": "fn", "path": "src" })), &repo_roots, true);
        assert!(file_search.1);
        let other = check("other", "MCP custom tool", None, None, &repo_roots, true);
        assert!(!other.1, "unknown other tools stay rejected in Build");

        // Plan keeps everything read-only, including web search, while interactive subagent delegation inherits read-only permissions.
        let plan_edit = check("edit", "Edit", Some(&repo.join("src").join("new.rs")), None, &repo_roots, false);
        assert!(!plan_edit.1);
        let plan_shell = check("execute", "Run", None, None, &repo_roots, false);
        assert!(!plan_shell.1);
        let plan_web = check("search", "Web search", None, Some(json!({ "query": "rust" })), &repo_roots, false);
        assert!(!plan_web.1, "web search must require Build even when repos are granted");
        let plan_file_search = check("search", "Grep", None, Some(json!({ "pattern": "fn", "path": "src" })), &repo_roots, false);
        assert!(plan_file_search.1);
        let plan_subagent = check("other", "Task", None, Some(json!({ "description": "Explore", "prompt": "Read files" })), &repo_roots, false);
        assert!(plan_subagent.1, "interactive subagent delegation is allowed with read-only inheritance");

        // Plugin-scoped Build allows edits inside the plugin workspace + web, but never shell or edits outside it.
        let plugin_roots = vec![workspace.clone()];
        let plugin_edit = check("edit", "Edit artifact", Some(&workspace.join("index.html")), None, &plugin_roots, true);
        assert!(plugin_edit.1);
        assert!(plugin_edit.2.contains("granted plugin workspace"));
        let plugin_outside = check("edit", "Edit repo", Some(&repo.join("src").join("main.rs")), None, &plugin_roots, true);
        assert!(!plugin_outside.1);
        let plugin_shell = check("execute", "Run shell", None, None, &plugin_roots, true);
        assert!(!plugin_shell.1, "plugin-scoped Build keeps shell off so repository files stay protected");
        let plugin_web = check("fetch", "Fetch URL", None, None, &plugin_roots, true);
        assert!(plugin_web.1);

        // Read-only helper sessions never allow edits, shell, web or subagents.
        let helper_shell = permission_policy(
            &json!({ "sessionId": "s1", "toolCall": { "toolCallId": "t1", "title": "Run", "kind": "execute" }, "options": options }),
            &repo_roots,
            &repo,
        );
        assert!(!helper_shell.1);
        let helper_web = permission_policy(
            &json!({ "sessionId": "s1", "toolCall": { "toolCallId": "t1", "title": "Fetch URL", "kind": "fetch" }, "options": options }),
            &repo_roots,
            &repo,
        );
        assert!(!helper_web.1);
        let helper_subagent = permission_policy(
            &json!({ "sessionId": "s1", "toolCall": { "toolCallId": "t1", "title": "Task", "kind": "task" }, "options": options }),
            &repo_roots,
            &repo,
        );
        assert!(!helper_subagent.1);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn permission_policy_allows_edits_only_inside_granted_workspace_roots() {
        let options = json!([
            { "optionId": "once", "kind": "allow_once", "name": "Allow once" },
            { "optionId": "always", "kind": "allow_always", "name": "Always allow" },
            { "optionId": "reject", "kind": "reject_once", "name": "Reject" }
        ]);
        let unique = format!("lantern-edit-policy-{}-{}", std::process::id(), crate::now_millis());
        let base = std::env::temp_dir().join(unique);
        let workspace = base.join("workspace");
        let outside = base.join("outside");
        let repo = base.join("repo");
        fs::create_dir_all(workspace.join("out")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::create_dir_all(&repo).unwrap();
        let root = fs::canonicalize(&workspace).unwrap();
        let outside_real = fs::canonicalize(&outside).unwrap();
        let grant = |path: &Path, roots: &[PathBuf]| {
            permission_policy_in_mode(
                &json!({
                    "sessionId": "s1",
                    "toolCall": { "toolCallId": "e1", "title": "Edit", "kind": "edit", "locations": [{ "path": path.to_string_lossy() }] },
                    "options": options
                }),
                roots,
                &repo,
                true,
            )
        };
        let allowed = grant(&workspace.join("out").join("new-file.txt"), &[root.clone()]);
        assert!(allowed.1, "edit inside granted root must be allowed");
        assert_eq!(allowed.0["outcome"]["optionId"], "once");
        assert!(allowed.2.contains("granted plugin workspace"));
        let denied_no_grant = grant(&workspace.join("out").join("new-file.txt"), &[]);
        assert!(!denied_no_grant.1);
        assert_eq!(denied_no_grant.0["outcome"]["optionId"], "reject");
        let denied_outside = grant(&outside_real.join("x.txt"), &[root.clone()]);
        assert!(!denied_outside.1);
        let denied_dotdot = grant(&workspace.join("..").join("outside").join("x.txt"), &[root.clone()]);
        assert!(!denied_dotdot.1);
        let denied_repo = grant(&repo.join("src.rs"), &[root.clone()]);
        assert!(!denied_repo.1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(outside_real.join("x.txt"), workspace.join("out/link.txt")).unwrap();
            let denied_symlink = grant(&workspace.join("out").join("link.txt"), &[root.clone()]);
            assert!(!denied_symlink.1, "symlink leaving the grant must be refused");
        }
        // Shell stays denied in plugin-scoped Build and in read-only helper sessions.
        let shell = permission_policy_in_mode(
            &json!({
                "sessionId": "s1",
                "toolCall": { "toolCallId": "e2", "title": "Run", "kind": "execute", "locations": [{ "path": workspace.join("out").to_string_lossy() }] },
                "options": options
            }),
            &[root.clone()],
            &repo,
            true,
        );
        assert!(!shell.1);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn elicitation_schema_and_content_validation_are_strict() {
        let schema = json!({
            "type": "object",
            "properties": {
                "pm": { "type": "string", "oneOf": [{ "const": "bun", "title": "Bun" }, { "const": "npm", "title": "npm" }] },
                "pm_custom": { "type": "string" },
                "count": { "type": "integer" },
                "confirm": { "type": "boolean" }
            },
            "required": ["pm"]
        });
        assert!(validate_elicitation_schema(&schema).is_ok());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "bun" })).is_ok());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "npm", "pm_custom": "pnpm", "count": 2, "confirm": false })).is_ok());
        assert!(validate_elicitation_content(&schema, &json!({})).is_err());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "yarn" })).is_err());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "bun", "count": 1.5 })).is_err());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "bun", "confirm": "yes" })).is_err());
        assert!(validate_elicitation_content(&schema, &json!({ "pm": "bun", "unknown": true })).is_err());
        let multi = json!({
            "type": "object",
            "properties": { "q": { "type": "array", "items": { "anyOf": [{ "const": "a" }, { "const": "b" }] } } }
        });
        assert!(validate_elicitation_schema(&multi).is_ok());
        assert!(validate_elicitation_content(&multi, &json!({ "q": ["a", "b"] })).is_ok());
        assert!(validate_elicitation_content(&multi, &json!({ "q": ["c"] })).is_err());
        assert!(validate_elicitation_schema(&json!({ "type": "string" })).is_err());
        assert!(validate_elicitation_schema(&json!({ "type": "object", "properties": [] })).is_err());
        let many: serde_json::Map<String, Value> = (0..=MAX_ELICITATION_FIELDS)
            .map(|index| (format!("f{index}"), json!({ "type": "string" })))
            .collect();
        assert!(validate_elicitation_schema(&json!({ "type": "object", "properties": many })).is_err());
    }

    #[test]
    fn subagent_state_and_opencode_child_meta_are_parsed() {
        assert_eq!(subagent_state_for(Some("requires_action"), None), "requires_action");
        assert_eq!(subagent_state_for(Some("running"), None), "running");
        assert_eq!(subagent_state_for(Some("idle"), Some("cancelled")), "cancelled");
        assert_eq!(subagent_state_for(Some("idle"), Some("error")), "failed");
        assert_eq!(subagent_state_for(Some("idle"), Some("end_turn")), "done");
        assert_eq!(subagent_state_for(None, None), "idle");
        let update = json!({
            "sessionUpdate": "tool_call",
            "_meta": { "opencode/child-session": { "id": "ses_child", "parentID": "ses_root", "depth": 1, "title": "Explore" } }
        });
        let child = opencode_child_meta(&update).expect("opencode child meta");
        assert_eq!(child.id, "ses_child");
        assert_eq!(child.parent_id, "ses_root");
        assert_eq!(child.depth, 1);
        assert_eq!(child.title.as_deref(), Some("Explore"));
        assert!(opencode_child_meta(&json!({ "sessionUpdate": "tool_call" })).is_none());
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
        let effort = vec![json!({ "id": "effort", "currentValue": "default", "options": [{ "value": "low" }, { "value": "high" }] })];
        assert!(config_option_supports(&effort, "effort", "high"));
        assert!(!config_option_supports(&effort, "effort", "max"));
        assert!(!config_option_supports(&effort, "missing", "high"));
    }

    #[test]
    fn provider_ids_and_config_normalization_are_stable() {
        assert_eq!(ProviderId::parse(None).unwrap(), ProviderId::OpenCode);
        assert_eq!(ProviderId::parse(Some("codex")).unwrap(), ProviderId::Codex);
        assert_eq!(ProviderId::parse(Some("Claude")).unwrap(), ProviderId::Claude);
        assert!(ProviderId::parse(Some("gemini")).is_err());

        let codex_raw = vec![
            json!({ "id": "model", "currentValue": "gpt-6-luna", "options": [{ "value": "gpt-6-luna", "name": "6 Luna" }] }),
            json!({ "id": "reasoning_effort", "category": "thought_level", "currentValue": "medium", "options": [{ "value": "low" }, { "value": "medium" }] }),
            json!({ "id": "mode", "category": "mode", "currentValue": "agent", "options": [{ "value": "read-only" }, { "value": "workspace-write" }, { "value": "agent" }] }),
            json!({ "id": "collaboration_mode", "currentValue": "default", "options": [{ "value": "plan" }] }),
        ];
        let normalized = normalize_config_options(&codex_raw, "plan");
        let ids: Vec<&str> = normalized.iter().filter_map(|item| item.get("id").and_then(Value::as_str)).collect();
        assert_eq!(ids, vec!["model", "effort", "mode"]);
        assert_eq!(config_option_value(&normalized, "effort").as_deref(), Some("medium"));
        assert_eq!(config_option_value(&normalized, "mode").as_deref(), Some("plan"));
        let mode_values: Vec<&str> = normalized[2]["options"].as_array().unwrap().iter().filter_map(|item| item.get("value").and_then(Value::as_str)).collect();
        assert_eq!(mode_values, vec!["plan", "build"]);
        assert_eq!(raw_effort_option_id(&codex_raw), "reasoning_effort");

        // Codex always stays in read-only at provider level; Build only lifts the host grant gate.
        assert_eq!(provider_mode_id(ProviderId::Codex, "plan"), "read-only");
        assert_eq!(provider_mode_id(ProviderId::Codex, "build"), "read-only");
        assert!(can_set_provider_mode(ProviderId::Codex, &codex_raw, "plan"));
        assert_eq!(provider_mode_id(ProviderId::Claude, "plan"), "plan");
        assert_eq!(provider_mode_id(ProviderId::Claude, "build"), "default");
        assert_eq!(provider_mode_id(ProviderId::OpenCode, "build"), "build");

        // A write request in Plan is denied even when a grant exists; it needs the host Build gate.
        let options = json!([{ "optionId": "once", "kind": "allow_once" }, { "optionId": "reject", "kind": "reject_once" }]);
        let workspace = std::env::temp_dir().join(format!("lantern-provider-grant-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&workspace).unwrap();
        let root = fs::canonicalize(&workspace).unwrap();
        let request = json!({
            "sessionId": "s1",
            "toolCall": { "toolCallId": "e1", "title": "Edit", "kind": "edit", "locations": [{ "path": root.join("file.txt").to_string_lossy() }] },
            "options": options
        });
        let plan_edit = permission_policy_in_mode(&request, &[root.clone()], Path::new("/repo"), false);
        assert!(!plan_edit.1, "Plan must not allow edits");
        let build_edit = permission_policy_in_mode(&request, &[root.clone()], Path::new("/repo"), true);
        assert!(build_edit.1, "Build may allow edits inside the grant");
        let _ = fs::remove_dir_all(&workspace);
    }

    #[test]
    fn mode_changes_require_a_granted_workspace() {
        assert_eq!(mode_change_error("plan", 0), None);
        assert!(mode_change_error("build", 0).is_some());
        assert_eq!(mode_change_error("build", 1), None);
        assert!(mode_change_error("yolo", 1).is_some());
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
        let probe = agent_probe_blocking();
        if !(probe.available && probe.acp) {
            eprintln!("Skipping live OpenCode ACP test: provider unavailable");
            return;
        }
        let repo = crate::expand_repo_path("~/Developer/storyroom").expect("storyroom repo");
        let prompt = "You are answering from a bounded context. Return ONLY JSON: {\"claims\":[{\"text\":\"One concise English sentence.\",\"anchors\":[{\"path\":\"apps/api/storyroom_api/main.py\",\"startLine\":1,\"endLine\":5}]}]}. REPOSITORY: Story Room. CONTEXT: main.py is the FastAPI entry module. ALLOWED ANCHORS:\n1. apps/api/storyroom_api/main.py L1–L20\nQUESTION: What is main.py?";
        match agent_ask_blocking(repo.to_string_lossy().to_string(), prompt.into(), Some("opencode/deepseek-v4.1-flash-free".into())) {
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
    fn codex_adapter_ask_probes_and_sets_read_only_mode() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let tmp = std::env::temp_dir().join(format!("lantern-codex-test-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let log = tmp.join("codex-modes.log");
        let log_literal = format!("{:?}", log.to_string_lossy());
        let script = write_script(
            &tmp,
            "fake-codex-acp.py",
            &format!(r#"#!/usr/bin/env python3
import sys, json
LOG = {}
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
for line in sys.stdin:
    line = line.strip()
    if not line: continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {{}}
    if method == 'initialize':
        send({{'jsonrpc':'2.0','id':mid,'result':{{'protocolVersion':1,'agentCapabilities':{{}},'agentInfo':{{'name':'@agentclientprotocol/codex-acp','version':'2.18.0'}}}}}})
    elif method == 'session/new':
        send({{'jsonrpc':'2.0','id':mid,'result':{{'sessionId':'ses_codex_1','configOptions':[
            {{'id':'model','category':'model','currentValue':'gpt-6-luna','options':[{{'value':'gpt-6-luna','name':'6 Luna'}},{{'value':'gpt-5.6-luna','name':'5.6 Luna'}}]}},
            {{'id':'reasoning_effort','category':'thought_level','currentValue':'medium','options':[{{'value':'low'}},{{'value':'medium'}},{{'value':'high'}}]}},
            {{'id':'mode','category':'mode','currentValue':'agent','options':[{{'value':'read-only'}},{{'value':'workspace-write'}},{{'value':'agent'}}]}}
        ]}}}})
    elif method == 'session/set_mode':
        open(LOG, 'a').write(str(params.get('modeId')) + '\n')
        send({{'jsonrpc':'2.0','id':mid,'result':{{}}}})
    elif method == 'session/set_config_option':
        send({{'jsonrpc':'2.0','id':mid,'result':{{'configOptions':[
            {{'id':'model','category':'model','currentValue':params.get('value') if params.get('configId') == 'model' else 'gpt-6-luna'}},
            {{'id':'reasoning_effort','category':'thought_level','currentValue':params.get('value') if params.get('configId') == 'reasoning_effort' else 'medium'}},
            {{'id':'mode','category':'mode','currentValue':'read-only','options':[{{'value':'read-only'}},{{'value':'workspace-write'}}]}}
        ]}}}})
    elif method == 'session/prompt':
        send({{'jsonrpc':'2.0','method':'session/update','params':{{'sessionId':'ses_codex_1','update':{{'sessionUpdate':'agent_message_chunk','content':{{'type':'text','text':'Codex fake answer.'}}}}}}}})
        send({{'jsonrpc':'2.0','id':mid,'result':{{'stopReason':'end_turn'}}}})
    else:
        if mid is not None:
            send({{'jsonrpc':'2.0','id':mid,'error':{{'code':-32601,'message':'unknown method'}}}})
"#, log_literal),
        );
        unsafe {
            std::env::set_var("LANTERN_CODEX_ACP_BIN", &script);
            std::env::set_var("LANTERN_AGENT_TIMEOUT_SECS", "10");
        }
        let probe = probe_provider_blocking(ProviderId::Codex);
        let models = reading_models_for_blocking(ProviderId::Codex, repo.to_string_lossy().to_string());
        let result = agent_ask_for_blocking(ProviderId::Codex, repo.to_string_lossy().to_string(), "Say hi".into(), Some("gpt-6-luna".into()));
        unsafe {
            std::env::remove_var("LANTERN_CODEX_ACP_BIN");
            std::env::remove_var("LANTERN_AGENT_TIMEOUT_SECS");
        }
        let modes = fs::read_to_string(&log).unwrap_or_default();
        let _ = fs::remove_dir_all(&tmp);
        assert!(probe.available && probe.acp, "fake Codex adapter should probe ready: {:?}", probe.error);
        assert_eq!(probe.version.as_deref(), Some("2.18.0"));
        let models = models.expect("fake Codex models");
        assert_eq!(models.provider, "codex");
        let model_ids: Vec<&str> = models.config_options.iter().filter_map(|item| item.get("id").and_then(Value::as_str)).collect();
        assert_eq!(model_ids, vec!["model", "effort", "mode"]);
        assert_eq!(config_option_value(&models.config_options, "mode").as_deref(), Some("plan"));
        let answer = result.expect("fake Codex ask");
        assert_eq!(answer.provider, "codex");
        assert_eq!(answer.model.as_deref(), Some("gpt-6-luna"));
        assert!(answer.text.contains("Codex fake answer."));
        assert!(modes.lines().any(|line| line.trim() == "read-only"), "Codex session must start read-only; modes log: {modes}");
    }

    #[cfg(unix)]
    #[test]
    fn adapter_resolves_via_managed_tools_npm_install() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let tmp = std::env::temp_dir().join(format!("lantern-provision-test-{}-{}", std::process::id(), crate::now_millis()));
        let bin_dir = tmp.join("bin");
        let tools_dir = tmp.join("tools");
        fs::create_dir_all(&bin_dir).unwrap();
        fs::create_dir_all(&tools_dir).unwrap();
        write_script(
            &bin_dir,
            "npm",
            r#"#!/bin/sh
prefix=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--prefix" ]; then prefix="$arg"; fi
  prev="$arg"
done
mkdir -p "$prefix/node_modules/.bin"
printf '#!/bin/sh\nexit 0\n' > "$prefix/node_modules/.bin/codex-acp"
chmod +x "$prefix/node_modules/.bin/codex-acp"
echo "installed fake codex-acp into $prefix"
"#,
        );
        let old_tools = std::env::var_os("LANTERN_TOOLS_DIR");
        let old_codex = std::env::var_os("LANTERN_CODEX_ACP_BIN");
        let old_claude = std::env::var_os("LANTERN_CLAUDE_AGENT_ACP_BIN");
        let old_npm = std::env::var_os("LANTERN_NPM_BIN");
        unsafe {
            std::env::remove_var("LANTERN_CODEX_ACP_BIN");
            std::env::remove_var("LANTERN_CLAUDE_AGENT_ACP_BIN");
            std::env::set_var("LANTERN_TOOLS_DIR", &tools_dir);
            std::env::set_var("LANTERN_NPM_BIN", bin_dir.join("npm"));
        }
        let resolved = agent_provider::resolve_binary(ProviderId::Codex);
        unsafe {
            match old_tools { Some(value) => std::env::set_var("LANTERN_TOOLS_DIR", value), None => std::env::remove_var("LANTERN_TOOLS_DIR") }
            match old_codex { Some(value) => std::env::set_var("LANTERN_CODEX_ACP_BIN", value), None => std::env::remove_var("LANTERN_CODEX_ACP_BIN") }
            match old_claude { Some(value) => std::env::set_var("LANTERN_CLAUDE_AGENT_ACP_BIN", value), None => std::env::remove_var("LANTERN_CLAUDE_AGENT_ACP_BIN") }
            match old_npm { Some(value) => std::env::set_var("LANTERN_NPM_BIN", value), None => std::env::remove_var("LANTERN_NPM_BIN") }
        }
        let expected = tools_dir.join("node_modules").join(".bin").join("codex-acp");
        let ok = resolved.as_ref().map(|path| path == &expected && path.is_file()).unwrap_or(false);
        let _ = fs::remove_dir_all(&tmp);
        assert!(ok, "adapter should resolve via managed tools npm install, got: {resolved:?}");
    }

    #[test]
    #[ignore]
    fn live_codex_probe_and_ask_via_acp() {
        let probe = probe_provider_blocking(ProviderId::Codex);
        if !(probe.available && probe.acp) {
            eprintln!("Skipping live Codex ACP test: provider unavailable: {:?}", probe.error);
            return;
        }
        let tmp = std::env::temp_dir().join(format!("lantern-codex-live-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("README.md"), "# Live fixture\n").unwrap();
        let result = agent_ask_for_blocking(
            ProviderId::Codex,
            tmp.to_string_lossy().to_string(),
            "Reply with exactly one word: pong".into(),
            None,
        );
        let _ = fs::remove_dir_all(&tmp);
        let answer = result.expect("live Codex ask");
        assert_eq!(answer.provider, "codex");
        assert!(answer.text.to_lowercase().contains("pong"), "answer was: {}", answer.text);
    }

    #[cfg(unix)]
    #[test]
    fn agent_ask_runs_a_fake_acp_session_and_sets_plan_mode() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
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
        let result = agent_ask_blocking(repo.to_string_lossy().to_string(), "Why this file?".into(), Some("opencode-go/fake-model".into()));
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


    #[cfg(unix)]
    #[test]
    fn reading_run_streams_updates_and_cancels_with_fake_acp() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let repo_str = repo.to_string_lossy().to_string();
        let tmp = std::env::temp_dir().join(format!("lantern-reading-test-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let script = write_script(
            &tmp,
            "fake-opencode-reading.py",
            r#"#!/usr/bin/env python3
import sys, json
if len(sys.argv) > 1 and sys.argv[1] == '--version':
    print('opencode 0.0-fake'); sys.exit(0)
if len(sys.argv) > 1 and sys.argv[1] == 'acp' and '--help' in sys.argv:
    print('Start an ACP server'); sys.exit(0)
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
def configs(current='opencode-go/fake-a', mode='build'):
    return [
        {'id': 'model', 'name': 'Model', 'category': 'model', 'type': 'select', 'currentValue': current,
         'options': [
             {'value': 'opencode-go/fake-a', 'name': 'OpenCode Go / Fake Model A'},
             {'value': 'opencode-go/fake-b', 'name': 'OpenCode Go / Fake Model B'},
         ]},
        {'id': 'mode', 'type': 'select', 'currentValue': mode, 'options': [{'value': 'build'}, {'value': 'plan'}]},
    ]
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {}
    if method is None:
        continue
    if method == 'initialize':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'protocolVersion': 1, 'agentCapabilities': {}, 'agentInfo': {'name': 'FakeOpenCode', 'version': '0.0'}}})
    elif method == 'session/new':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'sessionId': 'ses_read_1', 'configOptions': configs()}})
    elif method == 'session/set_config_option':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'configOptions': configs(params.get('value'), 'build')}})
    elif method == 'session/set_mode':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {}})
    elif method == 'session/prompt':
        sid = params.get('sessionId')
        text = params.get('prompt', [{}])[0].get('text', '')
        def upd(update):
            send({'jsonrpc': '2.0', 'method': 'session/update', 'params': {'sessionId': sid, 'update': update}})
        if 'CANCEL_ME' in text:
            upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'Thinking before cancel.'}})
            continue
        upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'Looking at the map. '}})
        upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'Then the routes.'}})
        upd({'sessionUpdate': 'tool_call', 'toolCallId': 'call_1', 'title': 'Read routes.py', 'kind': 'read', 'status': 'pending', 'locations': [{'path': '/repo/routes.py'}]})
        upd({'sessionUpdate': 'tool_call_update', 'toolCallId': 'call_1', 'status': 'completed'})
        send({'jsonrpc': '2.0', 'id': 9001, 'method': 'session/request_permission', 'params': {'sessionId': sid, 'toolCall': {'toolCallId': 'call_edit', 'title': 'Edit store.py', 'kind': 'edit', 'status': 'pending'}, 'options': [{'optionId': 'reject', 'kind': 'reject_once', 'name': 'Reject'}]}})
        upd({'sessionUpdate': 'agent_message_chunk', 'content': {'type': 'text', 'text': '{"title":'}})
        upd({'sessionUpdate': 'agent_message_chunk', 'content': {'type': 'text', 'text': ' "ok"}'}})
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'stopReason': 'end_turn'}})
    else:
        if mid is not None:
            send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'unknown method'}})
"#,
        );
        unsafe {
            std::env::set_var("LANTERN_OPENCODE_BIN", &script);
            std::env::set_var("LANTERN_AGENT_TIMEOUT_SECS", "20");
        }
        let manager = ReadingRunManager::default();
        let models = reading_models_blocking(repo_str.clone()).expect("reading models");
        assert_eq!(models.provider, "opencode");
        assert_eq!(models.model.as_deref(), Some("opencode-go/fake-a"));
        assert_eq!(models.config_options.len(), 2);

        let start = manager.start(&repo_str, "READING_PROMPT please", Some("opencode-go/fake-b".into())).expect("start run");
        assert_eq!(start.model.as_deref(), Some("opencode-go/fake-b"));
        let deadline = Instant::now() + Duration::from_secs(10);
        let mut cursor = 0usize;
        let mut events: Vec<ReadingRunEvent> = Vec::new();
        let final_poll = loop {
            let poll = manager.poll(&start.run_id, cursor).expect("poll run");
            events.extend(poll.events.clone());
            cursor = poll.next_cursor;
            if poll.status != "running" {
                break poll;
            }
            assert!(Instant::now() < deadline, "reading run did not finish in time");
            thread::sleep(Duration::from_millis(25));
        };
        assert_eq!(final_poll.status, "done");
        assert!(final_poll.error.is_none());
        let result = final_poll.result.expect("reading result");
        assert_eq!(result.text, "{\"title\": \"ok\"}");
        assert_eq!(result.model.as_deref(), Some("opencode-go/fake-b"));
        assert_eq!(result.tool_calls, 1);
        assert_eq!(result.denied_permissions, 1);
        assert!(events.iter().any(|event| event.kind == "thought" && event.text.as_deref() == Some("Looking at the map. ")));
        assert!(events.iter().any(|event| event.kind == "thought" && event.text.as_deref() == Some("Then the routes.")));
        assert!(events.iter().any(|event| event.kind == "tool"
            && event.title.as_deref() == Some("Read routes.py")
            && event.tool_call_id.as_deref() == Some("call_1")
            && event.status.as_deref() == Some("pending")));
        assert!(events.iter().any(|event| event.kind == "tool"
            && event.tool_call_id.as_deref() == Some("call_1")
            && event.status.as_deref() == Some("completed")));
        assert!(events.iter().any(|event| event.kind == "permission" && event.allowed == Some(false)));
        let message_text: String = events
            .iter()
            .filter(|event| event.kind == "message")
            .filter_map(|event| event.text.clone())
            .collect();
        assert_eq!(message_text, "{\"title\": \"ok\"}");

        let cancel_start = manager.start(&repo_str, "CANCEL_ME please", None).expect("start cancel run");
        let wait_deadline = Instant::now() + Duration::from_secs(5);
        loop {
            let poll = manager.poll(&cancel_start.run_id, 0).expect("poll cancel run");
            if poll.events.iter().any(|event| event.kind == "thought") {
                break;
            }
            assert!(Instant::now() < wait_deadline, "no thought before cancel");
            thread::sleep(Duration::from_millis(25));
        }
        manager.cancel(&cancel_start.run_id).expect("cancel run");
        let cancelled = manager.poll(&cancel_start.run_id, 0).expect("poll cancelled run");
        assert_eq!(cancelled.status, "cancelled");
        assert!(cancelled.result.is_none());
        assert!(cancelled.error.is_none());
        thread::sleep(Duration::from_millis(120));
        let after = manager.poll(&cancel_start.run_id, cancelled.next_cursor).expect("poll after cancel");
        assert_eq!(after.status, "cancelled");
        assert!(after.events.is_empty());
        manager.stop_all();

        unsafe {
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_AGENT_TIMEOUT_SECS");
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[cfg(unix)]
    #[test]
    fn reading_run_extends_on_activity_and_times_out_when_stalled() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let repo_str = repo.to_string_lossy().to_string();
        let tmp = std::env::temp_dir().join(format!("lantern-reading-activity-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let script = write_script(
            &tmp,
            "fake-opencode-activity.py",
            r#"#!/usr/bin/env python3
import sys, json, time
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
def configs():
    return [{'id': 'model', 'currentValue': 'opencode-go/fake-a', 'options': []}]
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {}
    if method is None:
        continue
    if method == 'initialize':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'protocolVersion': 1, 'agentCapabilities': {}, 'agentInfo': {'name': 'FakeOpenCode', 'version': '0.0'}}})
    elif method == 'session/new':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'sessionId': 'ses_act_1', 'configOptions': configs()}})
    elif method in ('session/set_mode', 'session/set_config_option'):
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'configOptions': configs()} if method == 'session/set_config_option' else {}})
    elif method == 'session/prompt':
        sid = params.get('sessionId')
        text = params.get('prompt', [{}])[0].get('text', '')
        def upd(update):
            send({'jsonrpc': '2.0', 'method': 'session/update', 'params': {'sessionId': sid, 'update': update}})
        if 'STALL_ME' in text:
            upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'Started, then silent.'}})
            time.sleep(8)
            continue
        if 'CEILING_ME' in text:
            for i in range(30):
                upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'step %d ' % i}})
                time.sleep(0.2)
            continue
        for i in range(6):
            upd({'sessionUpdate': 'agent_thought_chunk', 'content': {'type': 'text', 'text': 'step %d ' % i}})
            time.sleep(0.3)
        upd({'sessionUpdate': 'agent_message_chunk', 'content': {'type': 'text', 'text': '{"title": "active ok"}'}})
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'stopReason': 'end_turn'}})
    else:
        if mid is not None:
            send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'unknown method'}})
"#,
        );
        unsafe {
            std::env::set_var("LANTERN_OPENCODE_BIN", &script);
            std::env::set_var("LANTERN_READING_TIMEOUT_SECS", "1");
            std::env::set_var("LANTERN_READING_MAX_SECS", "30");
        }
        let manager = ReadingRunManager::default();
        let wait = |run_id: &str, limit: Duration| -> (String, Option<String>, Option<String>) {
            let deadline = Instant::now() + limit;
            loop {
                let poll = manager.poll(run_id, 0).expect("poll activity run");
                if poll.status != "running" {
                    return (poll.status, poll.error, poll.result.map(|result| result.text));
                }
                assert!(Instant::now() < deadline, "run {run_id} did not settle");
                thread::sleep(Duration::from_millis(30));
            }
        };
        // 1.8 s of steady activity exceeds the 1 s inactivity window but keeps the run alive.
        let active = manager.start(&repo_str, "ACTIVE_ME please", None).expect("start active run");
        let (status, error, text) = wait(&active.run_id, Duration::from_secs(8));
        assert_eq!(status, "done", "active run should finish: {error:?}");
        assert_eq!(text.as_deref(), Some("{\"title\": \"active ok\"}"));

        // A silent agent is stopped after the inactivity window.
        let stalled = manager.start(&repo_str, "STALL_ME please", None).expect("start stalled run");
        let (status, error, _) = wait(&stalled.run_id, Duration::from_secs(5));
        assert_eq!(status, "failed");
        assert_eq!(error.as_deref(), Some("OpenCode ACP timed out after 1 s with no activity."));

        // Steady activity cannot outlive the hard ceiling.
        unsafe {
            std::env::set_var("LANTERN_READING_TIMEOUT_SECS", "5");
            std::env::set_var("LANTERN_READING_MAX_SECS", "1");
        }
        let ceiling = manager.start(&repo_str, "CEILING_ME please", None).expect("start ceiling run");
        let (status, error, _) = wait(&ceiling.run_id, Duration::from_secs(5));
        assert_eq!(status, "failed");
        assert_eq!(error.as_deref(), Some("OpenCode ACP timed out after 1 s."));
        manager.stop_all();
        unsafe {
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_READING_TIMEOUT_SECS");
            std::env::remove_var("LANTERN_READING_MAX_SECS");
        }
        let _ = fs::remove_dir_all(&tmp);
    }


    #[cfg(unix)]
    #[test]
    fn reading_runs_reuse_one_warm_session_switch_models_and_report_usage() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let repo_str = repo.to_string_lossy().to_string();
        let tmp = std::env::temp_dir().join(format!("lantern-reading-reuse-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let counter = tmp.join("session-new-count");
        let script = write_script(
            &tmp,
            "fake-opencode-reuse.py",
            &format!(r#"#!/usr/bin/env python3
import sys, json, os
COUNTER = {:?}
def bump():
    try:
        n = int(open(COUNTER).read().strip() or '0')
    except Exception:
        n = 0
    open(COUNTER, 'w').write(str(n + 1))
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
def configs(current='opencode-go/fake-a', mode='build'):
    return [
        {{'id': 'model', 'type': 'select', 'currentValue': current, 'options': [{{'value': 'opencode-go/fake-a', 'name': 'A'}}, {{'value': 'opencode-go/fake-b', 'name': 'B'}}]}},
        {{'id': 'mode', 'type': 'select', 'currentValue': mode, 'options': [{{'value': 'build'}}, {{'value': 'plan'}}]}},
    ]
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {{}}
    if method == 'initialize':
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'protocolVersion': 1, 'agentCapabilities': {{}}, 'agentInfo': {{'name': 'Fake', 'version': '0'}}}}}})
    elif method == 'session/new':
        bump()
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'sessionId': 'ses_reuse_1', 'configOptions': configs()}}}})
    elif method == 'session/set_config_option':
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'configOptions': configs(params.get('value'), 'build')}}}})
    elif method == 'session/set_mode':
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{}}}})
    elif method == 'session/prompt':
        sid = params.get('sessionId')
        text = params.get('prompt', [{{}}])[0].get('text', '')
        send({{'jsonrpc': '2.0', 'method': 'session/update', 'params': {{'sessionId': sid, 'update': {{'sessionUpdate': 'agent_message_chunk', 'content': {{'type': 'text', 'text': 'ANSWER ' + text[:8]}}}}}}}})
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'stopReason': 'end_turn', 'usage': {{'inputTokens': 123, 'output_tokens': 45, 'cachedReadTokens': 7}}}}}})
    else:
        if mid is not None:
            send({{'jsonrpc': '2.0', 'id': mid, 'error': {{'code': -32601, 'message': 'unknown'}}}})
"#, counter.to_string_lossy().to_string()),
        );
        unsafe {
            std::env::set_var("LANTERN_OPENCODE_BIN", &script);
            std::env::set_var("LANTERN_READING_TIMEOUT_SECS", "10");
        }
        let manager = ReadingRunManager::default();
        let wait = |run_id: &str| -> ReadingRunPoll {
            let deadline = Instant::now() + Duration::from_secs(10);
            loop {
                let poll = manager.poll(run_id, 0).expect("poll");
                if poll.status != "running" {
                    return poll;
                }
                assert!(Instant::now() < deadline, "run did not finish");
                thread::sleep(Duration::from_millis(25));
            }
        };
        let count = || fs::read_to_string(&counter).unwrap_or_default().trim().parse::<u32>().unwrap_or(0);

        let first = manager.start(&repo_str, "FIRST_QUESTION please", Some("opencode-go/fake-a".into())).expect("start first");
        let poll = wait(&first.run_id);
        assert_eq!(poll.status, "done", "{:?}", poll.error);
        let result = poll.result.expect("first result");
        assert_eq!(result.text, "ANSWER FIRST_QU");
        assert_eq!(result.usage.as_ref().and_then(|u| u.get("inputTokens")).and_then(Value::as_u64), Some(123));
        assert_eq!(result.usage.as_ref().and_then(|u| u.get("outputTokens")).and_then(Value::as_u64), Some(45));
        assert_eq!(result.usage.as_ref().and_then(|u| u.get("cachedTokens")).and_then(Value::as_u64), Some(7));
        assert_eq!(count(), 1);

        let second = manager.start(&repo_str, "SECOND_QUESTION please", Some("opencode-go/fake-b".into())).expect("start second");
        let poll = wait(&second.run_id);
        assert_eq!(poll.status, "done", "{:?}", poll.error);
        assert_eq!(poll.result.expect("second result").text, "ANSWER SECOND_Q");
        assert_eq!(count(), 1, "second run must reuse the warm session");
        assert_eq!(poll.model.as_deref(), Some("opencode-go/fake-b"));

        // A cancelled run drops the session; the next start opens a fresh one.
        let cancel = manager.start(&repo_str, "THIRD_QUESTION please", None).expect("start third");
        manager.cancel(&cancel.run_id).expect("cancel");
        let fourth = manager.start(&repo_str, "FOURTH_QUESTION please", None).expect("start fourth");
        let poll = wait(&fourth.run_id);
        assert_eq!(poll.status, "done", "{:?}", poll.error);
        assert_eq!(count(), 2, "cancel must drop the warm session");
        manager.stop_all();
        unsafe {
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_READING_TIMEOUT_SECS");
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[cfg(unix)]
    #[test]
    fn agent_ask_reuses_one_warm_session_and_models_are_cached() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let repo_str = repo.to_string_lossy().to_string();
        let tmp = std::env::temp_dir().join(format!("lantern-ask-reuse-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&tmp).unwrap();
        let counter = tmp.join("session-new-count");
        let script = write_script(
            &tmp,
            "fake-opencode-ask-reuse.py",
            &format!(r#"#!/usr/bin/env python3
import sys, json
COUNTER = {:?}
def bump():
    try:
        n = int(open(COUNTER).read().strip() or '0')
    except Exception:
        n = 0
    open(COUNTER, 'w').write(str(n + 1))
def send(obj):
    sys.stdout.write(json.dumps(obj) + '\n'); sys.stdout.flush()
def configs(current='opencode-go/fake-a'):
    return [
        {{'id': 'model', 'type': 'select', 'currentValue': current, 'options': [{{'value': 'opencode-go/fake-a', 'name': 'A'}}]}},
        {{'id': 'mode', 'type': 'select', 'currentValue': 'build', 'options': [{{'value': 'build'}}, {{'value': 'plan'}}]}},
    ]
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    mid = msg.get('id'); method = msg.get('method'); params = msg.get('params') or {{}}
    if method == 'initialize':
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'protocolVersion': 1, 'agentCapabilities': {{}}, 'agentInfo': {{'name': 'Fake', 'version': '0'}}}}}})
    elif method == 'session/new':
        bump()
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'sessionId': 'ses_ask_reuse', 'configOptions': configs()}}}})
    elif method == 'session/set_mode' or method == 'session/set_config_option':
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'configOptions': configs()}} if method == 'session/set_config_option' else {{}}}})
    elif method == 'session/prompt':
        sid = params.get('sessionId')
        text = params.get('prompt', [{{}}])[0].get('text', '')
        send({{'jsonrpc': '2.0', 'method': 'session/update', 'params': {{'sessionId': sid, 'update': {{'sessionUpdate': 'agent_message_chunk', 'content': {{'type': 'text', 'text': 'ASK ' + text[:6]}}}}}}}})
        send({{'jsonrpc': '2.0', 'id': mid, 'result': {{'stopReason': 'end_turn'}}}})
    else:
        if mid is not None:
            send({{'jsonrpc': '2.0', 'id': mid, 'error': {{'code': -32601, 'message': 'unknown'}}}})
"#, counter.to_string_lossy().to_string()),
        );
        unsafe {
            std::env::set_var("LANTERN_OPENCODE_BIN", &script);
            std::env::set_var("LANTERN_AGENT_TIMEOUT_SECS", "10");
        }
        stop_all_ask_sessions();
        let models_one = reading_models_blocking(repo_str.clone()).expect("models first");
        let models_two = reading_models_blocking(repo_str.clone()).expect("models second");
        let ask_one = agent_ask_blocking(repo_str.clone(), "FIRST_NARRATION please".into(), None).expect("ask one");
        let ask_two = agent_ask_blocking(repo_str.clone(), "SECOND_NARRATION please".into(), None).expect("ask two");
        assert_eq!(models_one.model, models_two.model);
        assert_eq!(ask_one.text, "ASK FIRST_");
        assert_eq!(ask_two.text, "ASK SECOND");
        let count = fs::read_to_string(&counter).unwrap_or_default().trim().parse::<u32>().unwrap_or(0);
        // reading_models performs one session/new (second call is cached); two asks share one warm session.
        assert_eq!(count, 2, "expected one models session and one reusable ask session, got {count}");
        stop_all_ask_sessions();
        unsafe {
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_AGENT_TIMEOUT_SECS");
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    fn history_test_dir(label: &str) -> PathBuf {
        let seq = ATOMIC_TMP_SEQ.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("lantern-acp-history-{label}-{}-{seq}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create history test dir");
        dir
    }

    fn history_test_thread(text: &str, updated_at: u64) -> Value {
        json!({
            "version": 1,
            "repoPath": "/repo",
            "provider": "opencode",
            "sessionId": "ses_test",
            "model": "opencode-go/test-model",
            "items": [
                { "id": "u1", "kind": "user", "text": text },
                { "id": "a1", "kind": "assistant", "text": format!("Answer for {text}") }
            ],
            "updatedAt": updated_at
        })
    }

    fn history_test_meta(id: &str, title: &str, created_at: u64, updated_at: u64) -> AgentConversationMeta {
        AgentConversationMeta {
            id: id.to_string(),
            title: title.to_string(),
            created_at,
            updated_at,
            model: Some("opencode-go/test-model".to_string()),
            session_id: Some("ses_test".to_string()),
            turns: 1,
            preview: "preview".to_string(),
        }
    }

    #[test]
    fn history_store_roundtrip_orders_sorts_and_deletes() {
        let root = history_test_dir("roundtrip");
        let dir = root.join("store");
        let thread_one = history_test_thread("First question", 1_000);
        let thread_two = history_test_thread("Second question", 2_000);
        let meta_one = history_test_meta("conv-one", "First question", 1_000, 1_000);
        let meta_two = history_test_meta("conv-two", "Second question", 2_000, 2_000);

        history_save_in_dir(&dir, None, "conv-one", &thread_one, meta_one).expect("save one");
        let index = history_save_in_dir(&dir, None, "conv-two", &thread_two, meta_two).expect("save two");
        assert_eq!(index.active_id.as_deref(), Some("conv-two"));
        assert_eq!(index.conversations.iter().map(|item| item.id.as_str()).collect::<Vec<_>>(), vec!["conv-two", "conv-one"]);

        let listed = history_list_in_dir(&dir, None).expect("list");
        assert_eq!(listed.conversations.len(), 2);
        assert_eq!(history_get_in_dir(&dir, "conv-one").expect("get").and_then(|value| value.get("items").cloned()).and_then(|items| items.as_array().map(|items| items.len())), Some(2));

        let after_select = history_set_active_in_dir(&dir, None, Some("conv-one")).expect("activate one");
        assert_eq!(after_select.active_id.as_deref(), Some("conv-one"));
        assert!(history_set_active_in_dir(&dir, None, Some("missing")).is_err());

        let after_delete = history_delete_in_dir(&dir, None, "conv-one").expect("delete one");
        assert_eq!(after_delete.active_id, None);
        assert_eq!(after_delete.conversations.iter().map(|item| item.id.as_str()).collect::<Vec<_>>(), vec!["conv-two"]);
        assert!(history_get_in_dir(&dir, "conv-one").expect("get deleted").is_none());
        assert!(history_delete_in_dir(&dir, None, "../escape").is_err());
        assert!(history_save_in_dir(&dir, None, "conv-bad id", &thread_one, history_test_meta("conv-bad id", "Bad", 1, 1)).is_err());
        let empty_thread = json!({ "version": 1, "items": [] });
        assert!(history_save_in_dir(&dir, None, "conv-empty", &empty_thread, history_test_meta("conv-empty", "Empty", 1, 1)).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn history_store_migrates_legacy_thread_once() {
        let root = history_test_dir("legacy");
        let dir = root.join("store");
        let legacy = root.join("legacy-thread.json");
        fs::write(&legacy, serde_json::to_string_pretty(&history_test_thread("Legacy question", 5_000)).unwrap()).expect("write legacy");

        let index = history_list_in_dir(&dir, Some(&legacy)).expect("list migrates");
        assert_eq!(index.active_id.as_deref(), Some("legacy"));
        assert_eq!(index.conversations.len(), 1);
        assert_eq!(index.conversations[0].title, "Legacy question");
        let migrated = history_get_in_dir(&dir, "legacy").expect("get migrated").expect("thread present");
        assert_eq!(migrated.pointer("/items/0/text").and_then(Value::as_str), Some("Legacy question"));

        // Deleting the migrated conversation must not resurrect it from the legacy file.
        let after_delete = history_delete_in_dir(&dir, Some(&legacy), "legacy").expect("delete legacy");
        assert!(after_delete.conversations.is_empty());
        let relisted = history_list_in_dir(&dir, Some(&legacy)).expect("list after delete");
        assert!(relisted.conversations.is_empty());
        assert_eq!(relisted.active_id, None);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn history_store_prunes_oldest_inactive_beyond_limit() {
        let root = history_test_dir("prune");
        let dir = root.join("store");
        for step in 0..(AGENT_HISTORY_LIMIT as u64 + 2) {
            let id = format!("conv-{step}");
            let updated_at = 10_000 + step;
            let thread = history_test_thread(&format!("Question {step}"), updated_at);
            let meta = history_test_meta(&id, &format!("Question {step}"), updated_at, updated_at);
            history_save_in_dir(&dir, None, &id, &thread, meta).expect("save");
        }
        let index = history_list_in_dir(&dir, None).expect("list");
        assert_eq!(index.conversations.len(), AGENT_HISTORY_LIMIT);
        assert!(index.conversations.iter().all(|item| item.id != "conv-0" && item.id != "conv-1"));
        assert_eq!(index.active_id.as_deref(), Some(format!("conv-{}", AGENT_HISTORY_LIMIT + 1).as_str()));
        assert!(!history_conversation_path(&dir, "conv-0").exists());
        let _ = fs::remove_dir_all(&root);
    }


    #[test]
    fn available_commands_are_normalized_from_acp_update() {
        let update = json!({
            "sessionUpdate": "available_commands_update",
            "availableCommands": [
                { "name": "compact", "description": "Compact the session" },
                { "name": " trail ", "description": "Use for ANY task", "input": { "hint": "task" } },
                { "name": "", "description": "ignored" },
                { "description": "missing name" }
            ]
        });
        let commands = available_commands_from_update(&update);
        assert_eq!(commands.len(), 2);
        assert_eq!(commands[0]["name"], "compact");
        assert_eq!(commands[0]["description"], "Compact the session");
        assert_eq!(commands[0]["inputHint"], Value::Null);
        assert_eq!(commands[1]["name"], "trail");
        assert_eq!(commands[1]["inputHint"], "task");
        assert!(available_commands_from_update(&json!({})).is_empty());
    }

    #[test]
    fn tool_activity_metadata_extracts_command_and_output_lines() {
        let execute = json!({
            "kind": "execute",
            "rawInput": { "command": "cd /repo && npm test\n  -- --run " },
            "rawOutput": "one\ntwo\nthree\n",
            "content": [{ "type": "content", "content": { "type": "text", "text": "ignored when rawOutput exists" } }]
        });
        assert_eq!(
            tool_command_summary(&execute, Some("execute")).as_deref(),
            Some("cd /repo && npm test -- --run")
        );
        assert_eq!(tool_output_line_count(&execute), Some(3));

        let multiline = json!({
            "kind": "execute",
            "rawInput": { "command": ["bash", "-lc", "rg foo"] }
        });
        assert_eq!(tool_command_summary(&multiline, Some("execute")).as_deref(), Some("bash -lc rg foo"));

        let read = json!({
            "kind": "read",
            "rawInput": { "filePath": "README.md" },
            "content": [
                { "type": "content", "content": { "type": "text", "text": "line one\nline two" } },
                { "type": "diff", "path": "README.md", "oldText": "a", "newText": "b" }
            ]
        });
        assert_eq!(tool_command_summary(&read, Some("read")), None);
        assert_eq!(tool_output_line_count(&read), Some(2));

        let empty_output = json!({ "kind": "execute", "rawOutput": "" });
        assert_eq!(tool_output_line_count(&empty_output), Some(0));
        assert_eq!(tool_output_line_count(&json!({ "content": [{ "type": "diff", "path": "a" }] })), None);

        let long_command = json!({ "rawInput": { "command": format!("echo {}", "x".repeat(400)) } });
        let summary = tool_command_summary(&long_command, Some("execute")).expect("long command summary");
        assert_eq!(summary.chars().count(), MAX_TOOL_COMMAND_CHARS);
        assert!(summary.ends_with('…'));
        assert_eq!(tool_command_summary(&json!({ "rawInput": { "command": "   " } }), Some("execute")), None);
        assert_eq!(tool_command_summary(&json!({ "rawInput": { "command": "x" } }), Some("execute")), Some("x".to_string()));
        assert_eq!(tool_command_summary(&json!({ "kind": "read", "rawInput": "README.md" }), Some("read")), None);
    }

    #[cfg(unix)]
    #[test]
    fn startup_probe_reports_cli_presence_without_installing_adapters() {
        let _env_guard = ACP_TEST_ENV_LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let tmp = std::env::temp_dir().join(format!("lantern-provider-probe-{}-{}", std::process::id(), crate::now_millis()));
        let bin = tmp.join("bin");
        let home = tmp.join("home");
        let tools = tmp.join("tools");
        fs::create_dir_all(&bin).unwrap();
        fs::create_dir_all(&home).unwrap();
        fs::create_dir_all(&tools).unwrap();
        write_script(&bin, "claude", "#!/bin/sh\nexit 0\n");

        let old_home = std::env::var_os("HOME");
        let old_path = std::env::var_os("PATH");
        let old_opencode = std::env::var_os("LANTERN_OPENCODE_BIN");
        let old_codex = std::env::var_os("LANTERN_CODEX_ACP_BIN");
        let old_claude = std::env::var_os("LANTERN_CLAUDE_AGENT_ACP_BIN");
        let old_tools = std::env::var_os("LANTERN_TOOLS_DIR");
        unsafe {
            std::env::set_var("HOME", &home);
            std::env::set_var("PATH", &bin);
            std::env::remove_var("LANTERN_OPENCODE_BIN");
            std::env::remove_var("LANTERN_CODEX_ACP_BIN");
            std::env::remove_var("LANTERN_CLAUDE_AGENT_ACP_BIN");
            std::env::set_var("LANTERN_TOOLS_DIR", &tools);
        }

        let claude_cli = agent_provider::find_cli(ProviderId::Claude);
        let adapter_found = agent_provider::find_binary(ProviderId::Claude).unwrap().is_some();
        let probe = (!adapter_found).then(|| probe_provider_blocking_with_install(ProviderId::Claude, false));
        let opencode_cli = agent_provider::find_cli(ProviderId::OpenCode);
        let opencode_bin = agent_provider::find_binary(ProviderId::OpenCode).unwrap();
        let opencode_probe = (opencode_cli.is_none() && opencode_bin.is_none())
            .then(|| probe_provider_blocking_with_install(ProviderId::OpenCode, false));

        unsafe {
            match old_home { Some(value) => std::env::set_var("HOME", value), None => std::env::remove_var("HOME") }
            match old_path { Some(value) => std::env::set_var("PATH", value), None => std::env::remove_var("PATH") }
            match old_opencode { Some(value) => std::env::set_var("LANTERN_OPENCODE_BIN", value), None => std::env::remove_var("LANTERN_OPENCODE_BIN") }
            match old_codex { Some(value) => std::env::set_var("LANTERN_CODEX_ACP_BIN", value), None => std::env::remove_var("LANTERN_CODEX_ACP_BIN") }
            match old_claude { Some(value) => std::env::set_var("LANTERN_CLAUDE_AGENT_ACP_BIN", value), None => std::env::remove_var("LANTERN_CLAUDE_AGENT_ACP_BIN") }
            match old_tools { Some(value) => std::env::set_var("LANTERN_TOOLS_DIR", value), None => std::env::remove_var("LANTERN_TOOLS_DIR") }
        }
        let _ = fs::remove_dir_all(&tmp);

        assert_eq!(claude_cli, Some(bin.join("claude")), "the Claude CLI must be detected on PATH");
        if let Some(info) = probe {
            assert!(info.present, "Claude is present on the machine because its CLI was found");
            assert_eq!(info.cli, Some(bin.join("claude").to_string_lossy().to_string()));
            assert!(!info.available && !info.acp && info.binary.is_none(), "startup probe must not install an adapter");
            let error = info.error.unwrap_or_default();
            assert!(error.contains("Claude CLI found on this Mac"), "unexpected error: {error}");
            assert!(error.contains("install its ACP adapter"), "unexpected error: {error}");
        }
        if let Some(info) = opencode_probe {
            assert!(!info.present, "OpenCode is absent when neither CLI nor adapter exists");
            assert!(info.cli.is_none());
            assert!(info.error.unwrap_or_default().contains("OpenCode CLI not found on PATH"));
        }
    }
}
