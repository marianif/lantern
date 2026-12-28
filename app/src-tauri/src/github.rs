//! Host-owned GitHub Actions capability for sandboxed UI plugins.
//!
//! Every call runs the GitHub CLI (`gh`) with a fixed argv array, no shell, a repository derived
//! from the open workspace and bounded output/timeouts. The plugin iframe never sees a token and
//! can only reach the methods registered here.

use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

const READ_TIMEOUT: Duration = Duration::from_secs(15);
const WRITE_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_STDOUT_BYTES: usize = 1024 * 1024;
const MAX_STDERR_BYTES: usize = 64 * 1024;
const MAX_LOG_BYTES: usize = 64 * 1024;
const MAX_LOG_LINES: usize = 200;
const MAX_WORKFLOWS: usize = 64;
const MAX_WORKFLOW_SOURCE_BYTES: usize = 32 * 1024;
const MAX_INPUTS: usize = 10;
const MAX_INPUT_VALUE_CHARS: usize = 1024;
const MAX_REF_CHARS: usize = 100;
const MAX_RUN_ID_CHARS: usize = 20;
const RUN_FIELDS: &str = "databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt";
const RUN_VIEW_FIELDS: &str = "databaseId,number,workflowName,displayTitle,event,headBranch,headSha,status,conclusion,createdAt,startedAt,updatedAt,url,attempt,jobs";

/// A coded error string shared with the UI bridge: `<code>: <message>`.
fn coded(code: &str, message: impl Into<String>) -> String {
    let text = message.into().replace(['\r', '\n'], " ");
    format!("{code}: {}", text.trim())
}

fn error_code_of(error: &str) -> &str {
    error.split_once(':').map(|(code, _)| code.trim()).unwrap_or("gh_failed")
}

fn sanitize_detail(raw: &str) -> String {
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = collapsed.replace("gho_", "***").replace("ghp_", "***").replace("github_pat_", "***");
    if out.chars().count() > 300 {
        out = out.chars().take(300).collect::<String>() + "…";
    }
    if out.is_empty() {
        "GitHub CLI failed.".to_string()
    } else {
        out
    }
}

fn first_line(text: &str) -> Option<&str> {
    text.lines().map(str::trim).find(|line| !line.is_empty())
}

// ---------- validation ----------

fn validate_run_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_RUN_ID_CHARS || !trimmed.bytes().all(|b| b.is_ascii_digit()) {
        return Err(coded("invalid_id", "Run ids are numeric."));
    }
    Ok(trimmed.to_string())
}

fn validate_job_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_RUN_ID_CHARS || !trimmed.bytes().all(|b| b.is_ascii_digit()) {
        return Err(coded("invalid_id", "Job ids are numeric."));
    }
    Ok(trimmed.to_string())
}

fn validate_ref(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let valid = !trimmed.is_empty()
        && trimmed.chars().count() <= MAX_REF_CHARS
        && !trimmed.starts_with('-')
        && !trimmed.contains("..")
        && trimmed.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'/' | b'-'));
    if !valid {
        return Err(coded("invalid_ref", "Enter a branch or tag name without spaces."));
    }
    Ok(trimmed.to_string())
}

fn validate_workflow_file(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let name = trimmed.strip_prefix(".github/workflows/").unwrap_or(trimmed);
    let first_ok = name.as_bytes().first().map(|b| b.is_ascii_alphanumeric()).unwrap_or(false);
    let valid = first_ok
        && name.len() <= 120
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains('\0')
        && (name.ends_with(".yml") || name.ends_with(".yaml"))
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
    if !valid {
        return Err(coded("not_a_workflow", "Pick a workflow from this repository's .github/workflows folder."));
    }
    Ok(name.to_string())
}

fn validate_workflow_filter(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let valid = !trimmed.is_empty()
        && trimmed.chars().count() <= 120
        && !trimmed.starts_with('-')
        && !trimmed.contains("..")
        && trimmed.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b' ' | b'.' | b'_' | b'/' | b'-'));
    if !valid {
        return Err(coded("invalid_input", "The workflow filter is not valid."));
    }
    Ok(trimmed.to_string())
}

fn validate_inputs(raw: Option<&Value>) -> Result<BTreeMap<String, String>, String> {
    let mut out = BTreeMap::new();
    let Some(value) = raw else { return Ok(out) };
    if value.is_null() {
        return Ok(out);
    }
    let Some(map) = value.as_object() else {
        return Err(coded("invalid_input", "inputs must be an object of workflow_dispatch values."));
    };
    if map.len() > MAX_INPUTS {
        return Err(coded("invalid_input", format!("At most {MAX_INPUTS} workflow inputs.")));
    }
    for (key, val) in map {
        let key_ok = (1..=64).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
        if !key_ok {
            return Err(coded("invalid_input", format!("Invalid input name: {key}.")));
        }
        let Some(text) = val.as_str() else {
            return Err(coded("invalid_input", format!("Input '{key}' must be a string.")));
        };
        if text.chars().count() > MAX_INPUT_VALUE_CHARS || text.contains('\0') {
            return Err(coded("invalid_input", format!("Input '{key}' is too long or contains a NUL character.")));
        }
        if !text.is_empty() {
            out.insert(key.clone(), text.to_string());
        }
    }
    Ok(out)
}

/// Whether a workflow's YAML `on:` section declares `workflow_dispatch`.
/// A small tolerant line scanner: inline lists, block mappings and list items.
fn workflow_declares_dispatch(source: &str) -> bool {
    let mut in_on_block = false;
    for line in source.lines() {
        let without_comment = line.split_once(" #").map(|(before, _)| before).unwrap_or(line);
        if without_comment.trim().is_empty() {
            continue;
        }
        let indent = without_comment.chars().take_while(|c| *c == ' ').count();
        let trimmed = without_comment.trim();
        if indent == 0 {
            in_on_block = false;
            if let Some(rest) = trimmed.strip_prefix("on:") {
                let value = rest.trim();
                if !value.is_empty() {
                    if value.contains("workflow_dispatch") {
                        return true;
                    }
                    continue;
                }
                in_on_block = true;
            }
            continue;
        }
        if !in_on_block {
            continue;
        }
        let item = trimmed.trim_start_matches('-').trim();
        if item == "workflow_dispatch"
            || item.starts_with("workflow_dispatch:")
            || item.starts_with("workflow_dispatch ")
        {
            return true;
        }
    }
    false
}

// ---------- repository and gh process ----------

#[derive(Clone, Debug)]
struct RepoInfo {
    owner: String,
    name: String,
    default_branch: String,
    url: String,
}

impl RepoInfo {
    fn full_name(&self) -> String {
        format!("{}/{}", self.owner, self.name)
    }
    fn to_json(&self) -> Value {
        json!({
            "owner": self.owner,
            "name": self.name,
            "defaultBranch": self.default_branch,
            "url": self.url,
        })
    }
}

#[derive(Debug)]
struct RunOutput {
    success: bool,
    stdout: String,
    stderr: String,
}

/// Resolve the `gh` binary without a shell.
fn resolve_gh_path(override_value: Option<&str>, home: Option<&Path>, path_var: Option<&str>) -> Option<PathBuf> {
    if let Some(raw) = override_value {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            let candidate = PathBuf::from(trimmed);
            return if candidate.is_file() { Some(candidate) } else { None };
        }
    }
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(home) = home {
        candidates.push(home.join(".local").join("bin").join("gh"));
    }
    candidates.push(PathBuf::from("/opt/homebrew/bin/gh"));
    candidates.push(PathBuf::from("/usr/local/bin/gh"));
    if let Some(path_var) = path_var {
        for dir in std::env::split_paths(path_var) {
            if !dir.as_os_str().is_empty() {
                candidates.push(dir.join("gh"));
            }
        }
    }
    candidates.into_iter().find(|candidate| candidate.is_file())
}

fn resolve_gh() -> Option<PathBuf> {
    let override_value = std::env::var("LANTERN_GH_BIN").ok();
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let path_var = std::env::var("PATH").ok();
    resolve_gh_path(override_value.as_deref(), home.as_deref(), path_var.as_deref())
}

fn gh_missing_error() -> String {
    coded("gh_missing", "GitHub CLI (gh) is not installed. Install it and sign in once, then try again.")
}

fn build_gh_command(binary: &Path, args: &[String], cwd: Option<&Path>) -> Command {
    let mut command = Command::new(binary);
    command.args(args);
    if let Some(dir) = cwd {
        command.current_dir(dir);
    }
    // GUI apps start with a minimal PATH; give gh its usual helper directories too.
    let mut path_entries: Vec<String> = Vec::new();
    if let Some(home) = std::env::var_os("HOME") {
        path_entries.push(Path::new(&home).join(".local").join("bin").to_string_lossy().to_string());
    }
    path_entries.push("/opt/homebrew/bin".to_string());
    path_entries.push("/usr/local/bin".to_string());
    if let Some(existing) = std::env::var("PATH").ok().filter(|value| !value.is_empty()) {
        path_entries.push(existing);
    }
    path_entries.push("/usr/bin:/bin:/usr/sbin:/sbin".to_string());
    command
        .env("PATH", path_entries.join(":"))
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

fn read_capped<R: Read>(reader: &mut R, limit: usize) -> Vec<u8> {
    let mut out = Vec::new();
    let mut buffer = [0u8; 8192];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                if out.len() < limit {
                    let take = (limit - out.len()).min(n);
                    out.extend_from_slice(&buffer[..take]);
                }
            }
            Err(_) => break,
        }
    }
    out
}

fn run_gh_at(binary: &Path, cwd: Option<&Path>, args: &[String], timeout: Duration, limit: usize) -> Result<RunOutput, String> {
    let mut command = build_gh_command(binary, args, cwd);
    let mut child = command
        .spawn()
        .map_err(|error| coded("gh_failed", format!("Could not start gh: {error}")))?;
    let mut stdout_pipe = child.stdout.take().ok_or_else(|| coded("gh_failed", "gh stdout is not available."))?;
    let mut stderr_pipe = child.stderr.take().ok_or_else(|| coded("gh_failed", "gh stderr is not available."))?;
    let out_thread = std::thread::spawn(move || read_capped(&mut stdout_pipe, limit));
    let err_thread = std::thread::spawn(move || read_capped(&mut stderr_pipe, MAX_STDERR_BYTES));
    let deadline = Instant::now() + timeout;
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {
                if Instant::now() >= deadline {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(coded("gh_failed", format!("Could not wait for gh: {error}")));
            }
        }
    };
    let stdout = out_thread.join().unwrap_or_default();
    let stderr = err_thread.join().unwrap_or_default();
    if timed_out {
        return Err(coded("timeout", "gh did not answer in time."));
    }
    let Some(status) = status else {
        return Err(coded("timeout", "gh did not answer in time."));
    };
    Ok(RunOutput {
        success: status.success(),
        stdout: String::from_utf8_lossy(&stdout).to_string(),
        stderr: String::from_utf8_lossy(&stderr).to_string(),
    })
}

fn run_gh(cwd: Option<&Path>, args: &[String], timeout: Duration, limit: usize) -> Result<RunOutput, String> {
    let binary = resolve_gh().ok_or_else(gh_missing_error)?;
    run_gh_at(&binary, cwd, args, timeout, limit)
}

fn repo_root(repo_path: &str) -> Result<PathBuf, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err(coded("gh_failed", "Open a repository first."));
    }
    let root = fs::canonicalize(trimmed).map_err(|_| coded("gh_failed", "The open repository folder is not available."))?;
    if !root.is_dir() {
        return Err(coded("gh_failed", "The open repository folder is not available."));
    }
    Ok(root)
}

fn repo_view_args() -> Vec<String> {
    ["repo", "view", "--json", "nameWithOwner,defaultBranchRef,url"].iter().map(|s| s.to_string()).collect()
}

fn parse_repo_view(text: &str) -> Result<RepoInfo, String> {
    let value: Value = serde_json::from_str(text).map_err(|error| coded("gh_failed", format!("gh returned an unexpected repository response: {error}")))?;
    let full_name = value_string(&value, "nameWithOwner");
    let Some((owner, name)) = full_name.split_once('/') else {
        return Err(coded("gh_failed", "gh did not name the repository owner and name."));
    };
    let valid_part = |part: &str| {
        !part.is_empty()
            && part.len() <= 100
            && !part.contains("..")
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    };
    if !valid_part(owner) || !valid_part(name) {
        return Err(coded("gh_failed", "gh returned an invalid repository name."));
    }
    let default_branch = value
        .pointer("/defaultBranchRef/name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("main")
        .to_string();
    let url = value_string(&value, "url");
    Ok(RepoInfo {
        owner: owner.to_string(),
        name: name.to_string(),
        default_branch,
        url,
    })
}

fn classify_repo_failure(out: &RunOutput) -> String {
    let all = format!("{}\n{}", out.stderr, out.stdout).to_lowercase();
    let detail = sanitize_detail(first_line(&out.stderr).or_else(|| first_line(&out.stdout)).unwrap_or("gh repo view failed"));
    if all.contains("rate limit") {
        return coded("rate_limited", &detail);
    }
    if all.contains("not logged in") || all.contains("authentication") || all.contains("gh auth login") || all.contains("not authenticated") || all.contains("bad credentials") {
        return coded("gh_unauthenticated", &detail);
    }
    if all.contains("none of the git remotes") || all.contains("no git remotes") || all.contains("not a git repository") || all.contains("no remote") || all.contains("could not resolve to a repository") {
        return coded("no_github_remote", "This repository has no GitHub remote.");
    }
    coded("gh_failed", &detail)
}

fn resolve_repo_in(root: &Path) -> Result<RepoInfo, String> {
    let out = run_gh(Some(root), &repo_view_args(), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(classify_repo_failure(&out));
    }
    parse_repo_view(&out.stdout)
}

fn gh_failure(out: &RunOutput, context: &str) -> String {
    let combined = format!("{}\n{}", out.stderr, out.stdout).to_lowercase();
    let detail = sanitize_detail(first_line(&out.stderr).or_else(|| first_line(&out.stdout)).unwrap_or("gh failed"));
    if combined.contains("rate limit") {
        return coded("rate_limited", &detail);
    }
    if combined.contains("not logged in") || combined.contains("authentication") || combined.contains("gh auth login") || combined.contains("bad credentials") {
        return coded("gh_unauthenticated", &detail);
    }
    if combined.contains("still in progress") || combined.contains("not yet completed") {
        return coded("run_not_completed", "This run is still in progress.");
    }
    if combined.contains("does not have a workflow_dispatch") || combined.contains("no workflow_dispatch") {
        return coded("dispatch_disabled", "This workflow does not declare workflow_dispatch.");
    }
    if context == "dispatch" && (combined.contains("could not find any workflow") || combined.contains("no workflows found")) {
        return coded("not_a_workflow", "That workflow was not found on GitHub.");
    }
    coded("gh_failed", &detail)
}

// ---------- argv builders (pure, tested) ----------

fn runs_list_args(repo: &RepoInfo, workflow: Option<&str>, limit: u32) -> Vec<String> {
    let mut args = vec![
        "run".to_string(),
        "list".to_string(),
        "-R".to_string(),
        repo.full_name(),
        "--limit".to_string(),
        limit.to_string(),
        "--json".to_string(),
        RUN_FIELDS.to_string(),
    ];
    if let Some(workflow) = workflow {
        args.push("--workflow".to_string());
        args.push(workflow.to_string());
    }
    args
}

fn run_view_args(repo: &RepoInfo, id: &str) -> Vec<String> {
    vec![
        "run".to_string(),
        "view".to_string(),
        id.to_string(),
        "-R".to_string(),
        repo.full_name(),
        "--json".to_string(),
        RUN_VIEW_FIELDS.to_string(),
    ]
}

fn log_args(repo: &RepoInfo, id: &str, job_id: Option<&str>, failed_only: bool) -> Vec<String> {
    let mut args = vec!["run".to_string(), "view".to_string(), id.to_string()];
    if let Some(job_id) = job_id {
        args.push("--job".to_string());
        args.push(job_id.to_string());
    }
    args.push(if failed_only { "--log-failed".to_string() } else { "--log".to_string() });
    args.push("-R".to_string());
    args.push(repo.full_name());
    args
}

fn workflows_list_args(repo: &RepoInfo) -> Vec<String> {
    vec![
        "workflow".to_string(),
        "list".to_string(),
        "-R".to_string(),
        repo.full_name(),
        "--limit".to_string(),
        MAX_WORKFLOWS.to_string(),
        "--json".to_string(),
        "id,name,path,state".to_string(),
    ]
}

fn dispatch_args(repo: &RepoInfo, workflow_file: &str, git_ref: &str, inputs: &BTreeMap<String, String>) -> Vec<String> {
    let mut args = vec![
        "workflow".to_string(),
        "run".to_string(),
        workflow_file.to_string(),
        "--ref".to_string(),
        git_ref.to_string(),
    ];
    for (key, value) in inputs {
        args.push("-f".to_string());
        args.push(format!("{key}={value}"));
    }
    args.push("-R".to_string());
    args.push(repo.full_name());
    args
}

fn rerun_args(repo: &RepoInfo, id: &str, failed_only: bool) -> Vec<String> {
    let mut args = vec!["run".to_string(), "rerun".to_string(), id.to_string()];
    if failed_only {
        args.push("--failed".to_string());
    }
    args.push("-R".to_string());
    args.push(repo.full_name());
    args
}

fn cancel_args(repo: &RepoInfo, id: &str) -> Vec<String> {
    vec!["run".to_string(), "cancel".to_string(), id.to_string(), "-R".to_string(), repo.full_name()]
}

fn run_url(repo: &RepoInfo, id: &str) -> String {
    format!("https://github.com/{}/actions/runs/{id}", repo.full_name())
}

// ---------- normalization ----------

fn value_string(value: &Value, key: &str) -> String {
    value.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

fn optional_string(value: &Value, key: &str) -> Value {
    match value.get(key).and_then(Value::as_str).map(str::trim) {
        Some(text) if !text.is_empty() => json!(text),
        _ => Value::Null,
    }
}

fn optional_time(value: &Value, key: &str) -> Value {
    match value.get(key).and_then(Value::as_str).map(str::trim) {
        Some(text) if !text.is_empty() && !text.starts_with("0001-01-01") => json!(text),
        _ => Value::Null,
    }
}

fn number_id(value: &Value, key: &str) -> String {
    match value.get(key) {
        Some(Value::Number(number)) => number.to_string(),
        Some(Value::String(text)) => text.clone(),
        _ => String::new(),
    }
}

fn normalize_run(value: &Value) -> Value {
    json!({
        "id": number_id(value, "databaseId"),
        "runNumber": value.get("number").and_then(Value::as_i64).unwrap_or(0),
        "workflowName": value_string(value, "workflowName"),
        "title": value_string(value, "displayTitle"),
        "event": value_string(value, "event"),
        "branch": value_string(value, "headBranch"),
        "sha": value_string(value, "headSha"),
        "status": value_string(value, "status"),
        "conclusion": optional_string(value, "conclusion"),
        "createdAt": value_string(value, "createdAt"),
        "startedAt": optional_time(value, "startedAt"),
        "updatedAt": optional_time(value, "updatedAt"),
        "url": value_string(value, "url"),
        "attempt": value.get("attempt").and_then(Value::as_i64).unwrap_or(0),
    })
}

fn normalize_jobs(value: &Value) -> Value {
    let jobs = value.get("jobs").and_then(Value::as_array).cloned().unwrap_or_default();
    let out: Vec<Value> = jobs
        .iter()
        .map(|job| {
            let steps = job.get("steps").and_then(Value::as_array).cloned().unwrap_or_default();
            json!({
                "id": number_id(job, "databaseId"),
                "name": value_string(job, "name"),
                "status": value_string(job, "status"),
                "conclusion": optional_string(job, "conclusion"),
                "startedAt": optional_time(job, "startedAt"),
                "completedAt": optional_time(job, "completedAt"),
                "steps": steps.iter().map(|step| json!({
                    "number": step.get("number").and_then(Value::as_i64).unwrap_or(0),
                    "name": value_string(step, "name"),
                    "status": value_string(step, "status"),
                    "conclusion": optional_string(step, "conclusion"),
                    "startedAt": optional_time(step, "startedAt"),
                    "completedAt": optional_time(step, "completedAt"),
                })).collect::<Vec<_>>(),
            })
        })
        .collect();
    Value::Array(out)
}

/// Keep the last `max_lines` lines and at most `max_bytes` bytes of a log.
fn tail_lines(text: &str, max_lines: usize, max_bytes: usize) -> (String, usize, bool) {
    let all: Vec<&str> = text.lines().collect();
    let mut truncated = false;
    let start = if all.len() > max_lines {
        truncated = true;
        all.len() - max_lines
    } else {
        0
    };
    let mut joined = all[start..].join("\n");
    if joined.len() > max_bytes {
        truncated = true;
        let mut cut = joined.len() - max_bytes;
        while cut < joined.len() && !joined.is_char_boundary(cut) {
            cut += 1;
        }
        if let Some(newline) = joined[cut..].find('\n') {
            cut += newline + 1;
        }
        joined = joined[cut..].to_string();
    }
    let lines = if joined.is_empty() { 0 } else { joined.lines().count() };
    (joined, lines, truncated)
}

fn parse_auth_hosts(text: &str) -> Option<(String, String)> {
    let value: Value = serde_json::from_str(text).ok()?;
    let hosts = value.get("hosts")?.as_object()?;
    let mut fallback: Option<(String, String)> = None;
    for (host_key, accounts) in hosts {
        let Some(list) = accounts.as_array() else { continue };
        for account in list {
            let state = account.get("state").and_then(Value::as_str).unwrap_or("");
            let login = account.get("login").and_then(Value::as_str).unwrap_or("").trim();
            if state != "success" || login.is_empty() {
                continue;
            }
            let host = account.get("host").and_then(Value::as_str).unwrap_or(host_key).to_string();
            if account.get("active").and_then(Value::as_bool) == Some(true) {
                return Some((host, login.to_string()));
            }
            if fallback.is_none() {
                fallback = Some((host, login.to_string()));
            }
        }
    }
    fallback
}

fn parse_auth_text(text: &str) -> Option<(String, String)> {
    for line in text.lines() {
        let trimmed = line.trim();
        let Some(after) = trimmed.split_once("Logged in to ").map(|(_, rest)| rest) else { continue };
        let Some(host) = after.split_whitespace().next() else { continue };
        let Some(account_index) = after.find("account ") else { continue };
        let login = after[account_index + "account ".len()..]
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim_matches(|c| c == '(' || c == ')');
        if !login.is_empty() {
            return Some((host.to_string(), login.to_string()));
        }
    }
    None
}

// ---------- workflow sources ----------

fn read_workflow_source(root: &Path, rel_path: &str) -> Option<(String, bool)> {
    let trimmed = rel_path.trim();
    if !trimmed.starts_with(".github/workflows/")
        || trimmed.contains("..")
        || trimmed.contains('\\')
        || trimmed.contains('\0')
    {
        return None;
    }
    let candidate = root.join(trimmed);
    let canonical = fs::canonicalize(&candidate).ok()?;
    let workflows_dir = fs::canonicalize(root.join(".github").join("workflows")).ok()?;
    if !canonical.starts_with(&workflows_dir) || !canonical.is_file() {
        return None;
    }
    let metadata = fs::metadata(&canonical).ok()?;
    let truncated = metadata.len() > MAX_WORKFLOW_SOURCE_BYTES as u64;
    let mut file = fs::File::open(&canonical).ok()?;
    let mut bytes = Vec::new();
    file.by_ref().take(MAX_WORKFLOW_SOURCE_BYTES as u64).read_to_end(&mut bytes).ok()?;
    Some((String::from_utf8_lossy(&bytes).to_string(), truncated))
}

fn workflow_name_from_source(source: &str, file_name: &str) -> String {
    for line in source.lines() {
        let without_comment = line.split_once(" #").map(|(before, _)| before).unwrap_or(line);
        if without_comment.starts_with(' ') || without_comment.starts_with('\t') {
            continue;
        }
        if let Some(rest) = without_comment.trim().strip_prefix("name:") {
            let value = rest.trim().trim_matches(|c| c == '"' || c == '\'').trim();
            if !value.is_empty() && !value.starts_with('#') {
                return value.to_string();
            }
        }
    }
    file_name.rsplit_once('.').map(|(stem, _)| stem.to_string()).unwrap_or_else(|| file_name.to_string())
}

// ---------- operations (blocking) ----------

fn status_at(repo_path: &str) -> Value {
    let unavailable = |error: &str| {
        json!({
            "available": false,
            "authenticated": false,
            "account": Value::Null,
            "host": Value::Null,
            "repo": Value::Null,
            "error": error,
        })
    };
    let Some(binary) = resolve_gh() else {
        return unavailable("gh_missing");
    };
    let auth_args: Vec<String> = ["auth", "status", "--json", "hosts"].iter().map(|s| s.to_string()).collect();
    let auth = match run_gh_at(&binary, None, &auth_args, READ_TIMEOUT, 64 * 1024) {
        Ok(out) => out,
        Err(error) => {
            let code = error_code_of(&error).to_string();
            return json!({
                "available": true,
                "authenticated": false,
                "account": Value::Null,
                "host": Value::Null,
                "repo": Value::Null,
                "error": if code == "timeout" { "timeout" } else { "gh_failed" },
            });
        }
    };
    let found = parse_auth_hosts(&auth.stdout).or_else(|| parse_auth_text(&auth.stdout)).or_else(|| parse_auth_text(&auth.stderr));
    let Some((host, account)) = found else {
        let combined = format!("{}\n{}", auth.stderr, auth.stdout).to_lowercase();
        let error = if combined.contains("rate limit") { "rate_limited" } else { "gh_unauthenticated" };
        return json!({
            "available": true,
            "authenticated": false,
            "account": Value::Null,
            "host": Value::Null,
            "repo": Value::Null,
            "error": error,
        });
    };
    let root = match repo_root(repo_path) {
        Ok(root) => root,
        Err(_) => {
            return json!({
                "available": true,
                "authenticated": true,
                "account": account,
                "host": host,
                "repo": Value::Null,
                "error": "no_github_remote",
            });
        }
    };
    match resolve_repo_in(&root) {
        Ok(repo) => json!({
            "available": true,
            "authenticated": true,
            "account": account,
            "host": host,
            "repo": repo.to_json(),
            "error": Value::Null,
        }),
        Err(error) => {
            let code = error_code_of(&error);
            match code {
                "gh_unauthenticated" => json!({
                    "available": true,
                    "authenticated": false,
                    "account": Value::Null,
                    "host": host,
                    "repo": Value::Null,
                    "error": "gh_unauthenticated",
                }),
                "no_github_remote" => json!({
                    "available": true,
                    "authenticated": true,
                    "account": account,
                    "host": host,
                    "repo": Value::Null,
                    "error": "no_github_remote",
                }),
                other => json!({
                    "available": true,
                    "authenticated": true,
                    "account": account,
                    "host": host,
                    "repo": Value::Null,
                    "error": other,
                }),
            }
        }
    }
}

fn workflows_at(repo_path: &str) -> Result<Value, String> {
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &workflows_list_args(&repo), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "workflows"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected workflow list: {error}")))?;
    let listed = parsed.as_array().cloned().unwrap_or_default();
    let mut workflows: Vec<Value> = Vec::new();
    let mut seen_paths: HashSet<String> = HashSet::new();
    for item in listed.iter().take(MAX_WORKFLOWS) {
        let path = value_string(item, "path");
        if path.is_empty() {
            continue;
        }
        let file = path.rsplit('/').next().unwrap_or("").to_string();
        let (source, source_truncated) = match read_workflow_source(&root, &path) {
            Some((text, truncated)) => (json!(text), truncated),
            None => (Value::Null, false),
        };
        seen_paths.insert(path.clone());
        workflows.push(json!({
            "id": item.get("id").and_then(Value::as_i64).map(|n| n.to_string()).map(Value::String).unwrap_or(Value::Null),
            "name": value_string(item, "name"),
            "path": path,
            "file": file,
            "state": value_string(item, "state"),
            "source": source,
            "sourceTruncated": source_truncated,
        }));
    }
    if workflows.len() < MAX_WORKFLOWS {
        if let Ok(entries) = fs::read_dir(root.join(".github").join("workflows")) {
            let mut files: Vec<String> = entries
                .filter_map(|entry| entry.ok())
                .filter_map(|entry| {
                    let name = entry.file_name().to_string_lossy().to_string();
                    let lower = name.to_lowercase();
                    if lower.ends_with(".yml") || lower.ends_with(".yaml") {
                        Some(name)
                    } else {
                        None
                    }
                })
                .collect();
            files.sort();
            for name in files {
                if workflows.len() >= MAX_WORKFLOWS {
                    break;
                }
                let rel = format!(".github/workflows/{name}");
                if seen_paths.contains(&rel) {
                    continue;
                }
                let Some((source, truncated)) = read_workflow_source(&root, &rel) else { continue };
                let display_name = workflow_name_from_source(&source, &name);
                workflows.push(json!({
                    "id": Value::Null,
                    "name": display_name,
                    "path": rel,
                    "file": name,
                    "state": "local",
                    "source": source,
                    "sourceTruncated": truncated,
                }));
            }
        }
    }
    Ok(json!({ "workflows": workflows }))
}

fn runs_at(repo_path: &str, workflow: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let filter = match workflow {
        Some(raw) if !raw.trim().is_empty() => Some(validate_workflow_filter(&raw)?),
        _ => None,
    };
    let limit = match limit {
        None => 30,
        Some(value) if (1..=50).contains(&value) => value,
        Some(_) => return Err(coded("invalid_input", "limit must be between 1 and 50.")),
    };
    let out = run_gh(Some(&root), &runs_list_args(&repo, filter.as_deref(), limit), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "runs"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected run list: {error}")))?;
    let runs: Vec<Value> = parsed.as_array().cloned().unwrap_or_default().iter().map(normalize_run).collect();
    Ok(json!({ "runs": runs }))
}

fn run_view_at(repo_path: &str, id: &str) -> Result<Value, String> {
    let run_id = validate_run_id(id)?;
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &run_view_args(&repo, &run_id), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "run"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected run: {error}")))?;
    let mut run = normalize_run(&parsed);
    if let Some(object) = run.as_object_mut() {
        object.insert("jobs".to_string(), normalize_jobs(&parsed));
    }
    Ok(json!({ "run": run }))
}

fn log_at(repo_path: &str, id: &str, job_id: Option<String>, failed_only: bool, max_lines: Option<u32>) -> Result<Value, String> {
    let run_id = validate_run_id(id)?;
    let job = match job_id {
        Some(raw) if !raw.trim().is_empty() => Some(validate_job_id(&raw)?),
        _ => None,
    };
    let lines = match max_lines {
        None => MAX_LOG_LINES,
        Some(value) if (1..=1000).contains(&value) => value as usize,
        Some(_) => return Err(coded("invalid_input", "maxLines must be between 1 and 1000.")),
    };
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let args = log_args(&repo, &run_id, job.as_deref(), failed_only);
    let out = run_gh(Some(&root), &args, READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "log"));
    }
    let (text, count, truncated) = tail_lines(&out.stdout, lines, MAX_LOG_BYTES);
    Ok(json!({ "text": text, "lines": count, "truncated": truncated }))
}

fn dispatch_at(repo: &RepoInfo, root: &Path, workflow_raw: &str, ref_raw: &str, inputs_raw: Option<&Value>) -> Result<Value, String> {
    let file = validate_workflow_file(workflow_raw)?;
    let git_ref = validate_ref(ref_raw)?;
    let inputs = validate_inputs(inputs_raw)?;
    let rel = format!(".github/workflows/{file}");
    let Some((source, _)) = read_workflow_source(root, &rel) else {
        return Err(coded("not_a_workflow", format!("No workflow file {file} in this repository.")));
    };
    if !workflow_declares_dispatch(&source) {
        return Err(coded("dispatch_disabled", format!("{file} does not declare workflow_dispatch.")));
    }
    let args = dispatch_args(repo, &file, &git_ref, &inputs);
    let out = run_gh(Some(root), &args, WRITE_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "dispatch"));
    }
    Ok(json!({ "dispatched": true }))
}

fn rerun_at(repo_path: &str, id: &str, failed_only: bool) -> Result<Value, String> {
    let run_id = validate_run_id(id)?;
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &rerun_args(&repo, &run_id, failed_only), WRITE_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "rerun"));
    }
    Ok(json!({ "rerun": true }))
}

fn cancel_at(repo_path: &str, id: &str) -> Result<Value, String> {
    let run_id = validate_run_id(id)?;
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &cancel_args(&repo, &run_id), WRITE_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "cancel"));
    }
    Ok(json!({ "cancelled": true }))
}

const PULL_LIST_FIELDS: &str = "number,title,state,isDraft,author,headRefName,baseRefName,mergeable,reviewDecision,updatedAt,url,labels,statusCheckRollup";
const PULL_VIEW_FIELDS: &str = "number,title,state,isDraft,author,headRefName,baseRefName,mergeable,reviewDecision,updatedAt,url,labels,statusCheckRollup,body,additions,deletions,changedFiles,comments,commits";
const ISSUE_LIST_FIELDS: &str = "number,title,state,author,labels,updatedAt,url,comments";
const ISSUE_VIEW_FIELDS: &str = "number,title,state,author,labels,updatedAt,url,comments,body";
const MAX_BODY_CHARS: usize = 4000;

fn validate_number(raw: u64) -> Result<String, String> {
    if raw == 0 || raw > 99_999_999 {
        return Err(coded("invalid_input", "Number must be a positive integer."));
    }
    Ok(raw.to_string())
}

fn validate_pr_state(raw: Option<&str>) -> Result<String, String> {
    let state = raw.map(str::trim).filter(|value| !value.is_empty()).unwrap_or("open").to_lowercase();
    if matches!(state.as_str(), "open" | "closed" | "merged" | "all") {
        Ok(state)
    } else {
        Err(coded("invalid_input", "state must be open, closed, merged or all."))
    }
}

fn validate_limit(limit: Option<u32>, max: u32) -> Result<u32, String> {
    match limit {
        None => Ok(30.min(max)),
        Some(value) if (1..=max).contains(&value) => Ok(value),
        Some(_) => Err(coded("invalid_input", format!("limit must be between 1 and {max}."))),
    }
}

fn clip_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let mut out: String = text.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn author_login(value: &Value) -> String {
    value.get("author").and_then(|author| author.get("login")).and_then(Value::as_str).unwrap_or("").to_string()
}

fn author_is_bot(value: &Value) -> bool {
    value.get("author").and_then(|author| author.get("is_bot")).and_then(Value::as_bool).unwrap_or(false)
}

fn label_names(value: &Value) -> Vec<String> {
    value.get("labels").and_then(Value::as_array).map(|labels| {
        labels.iter().filter_map(|label| {
            if let Some(text) = label.as_str() { Some(text.to_string()) }
            else { label.get("name").and_then(Value::as_str).map(ToString::to_string) }
        }).collect()
    }).unwrap_or_default()
}

fn normalize_check_rollup(value: Option<&Value>) -> Vec<Value> {
    let items = value.and_then(Value::as_array).cloned().unwrap_or_default();
    items.iter().filter_map(|item| {
        let kind = value_string(item, "__typename");
        let name = if kind == "StatusContext" { value_string(item, "context") } else { value_string(item, "name") };
        if name.is_empty() { return None; }
        let (status, conclusion) = if kind == "StatusContext" {
            match value_string(item, "state").to_lowercase().as_str() {
                "success" => ("completed", "success".to_string()),
                "pending" | "expected" => ("in_progress", String::new()),
                _ => ("completed", "failure".to_string()),
            }
        } else {
            let raw_status = value_string(item, "status").to_lowercase();
            let status = if raw_status == "completed" { "completed" }
                else if matches!(raw_status.as_str(), "queued" | "pending" | "waiting") { "queued" }
                else { "in_progress" };
            (status, value_string(item, "conclusion").to_lowercase())
        };
        let conclusion = if conclusion.is_empty() { Value::Null } else { json!(conclusion) };
        Some(json!({ "name": name, "status": status, "conclusion": conclusion }))
    }).collect()
}

fn normalize_pull(value: &Value) -> Value {
    let head = value_string(value, "headRefName");
    let review = value_string(value, "reviewDecision").to_lowercase();
    json!({
        "number": value.get("number").and_then(Value::as_i64).unwrap_or(0),
        "title": value_string(value, "title"),
        "state": value_string(value, "state").to_lowercase(),
        "isDraft": value.get("isDraft").and_then(Value::as_bool).unwrap_or(false),
        "author": author_login(value),
        "authorIsBot": author_is_bot(value),
        "headRefName": head,
        "baseRefName": value_string(value, "baseRefName"),
        "mergeable": value_string(value, "mergeable").to_lowercase(),
        "reviewDecision": if review.is_empty() { Value::Null } else { json!(review) },
        "updatedAt": value_string(value, "updatedAt"),
        "url": value_string(value, "url"),
        "labels": label_names(value),
        "autoQueue": head.starts_with("auto/"),
        "checks": normalize_check_rollup(value.get("statusCheckRollup")),
    })
}

fn array_or_number_len(value: Option<&Value>) -> i64 {
    match value {
        Some(Value::Array(items)) => items.len() as i64,
        Some(Value::Number(number)) => number.as_i64().unwrap_or(0),
        _ => 0,
    }
}

fn pull_detail(value: &Value) -> Value {
    let mut pull = normalize_pull(value);
    if let Some(object) = pull.as_object_mut() {
        object.insert("body".to_string(), json!(clip_chars(&value_string(value, "body"), MAX_BODY_CHARS)));
        object.insert("additions".to_string(), json!(value.get("additions").and_then(Value::as_i64).unwrap_or(0)));
        object.insert("deletions".to_string(), json!(value.get("deletions").and_then(Value::as_i64).unwrap_or(0)));
        object.insert("changedFiles".to_string(), json!(value.get("changedFiles").and_then(Value::as_i64).unwrap_or(0)));
        object.insert("commentsCount".to_string(), json!(array_or_number_len(value.get("comments"))));
        object.insert("commitsCount".to_string(), json!(array_or_number_len(value.get("commits"))));
    }
    pull
}

fn normalize_issue(value: &Value) -> Value {
    json!({
        "number": value.get("number").and_then(Value::as_i64).unwrap_or(0),
        "title": value_string(value, "title"),
        "state": value_string(value, "state").to_lowercase(),
        "author": author_login(value),
        "labels": label_names(value),
        "commentsCount": array_or_number_len(value.get("comments")),
        "updatedAt": value_string(value, "updatedAt"),
        "url": value_string(value, "url"),
    })
}

fn issue_detail(value: &Value) -> Value {
    let mut issue = normalize_issue(value);
    if let Some(object) = issue.as_object_mut() {
        object.insert("body".to_string(), json!(clip_chars(&value_string(value, "body"), MAX_BODY_CHARS)));
    }
    issue
}

fn normalize_branch(value: &Value, default_branch: &str) -> Value {
    let name = value_string(value, "name");
    let commit = value.get("commit");
    let sha = commit.and_then(|c| c.get("sha")).and_then(Value::as_str).unwrap_or("").to_string();
    let message = commit.and_then(|c| c.get("commit")).and_then(|c| c.get("message")).and_then(Value::as_str).unwrap_or("");
    let headline = message.lines().next().unwrap_or("").trim().to_string();
    let updated = commit.and_then(|c| c.get("commit"))
        .and_then(|c| c.get("committer").or_else(|| c.get("author")))
        .and_then(|a| a.get("date")).and_then(Value::as_str).unwrap_or("").to_string();
    json!({
        "name": name,
        "isDefault": !name.is_empty() && name == default_branch,
        "protected": value.get("protected").and_then(Value::as_bool).unwrap_or(false),
        "autoQueue": name.starts_with("auto/"),
        "sha": sha,
        "commit": headline,
        "updatedAt": if updated.is_empty() { Value::Null } else { json!(updated) },
    })
}

fn pulls_list_args(repo: &RepoInfo, state: &str, limit: u32) -> Vec<String> {
    vec!["pr".into(), "list".into(), "-R".into(), repo.full_name(), "--state".into(), state.into(), "--limit".into(), limit.to_string(), "--json".into(), PULL_LIST_FIELDS.into()]
}

fn pull_view_args(repo: &RepoInfo, number: &str) -> Vec<String> {
    vec!["pr".into(), "view".into(), number.into(), "-R".into(), repo.full_name(), "--json".into(), PULL_VIEW_FIELDS.into()]
}

fn issues_list_args(repo: &RepoInfo, state: &str, limit: u32) -> Vec<String> {
    vec!["issue".into(), "list".into(), "-R".into(), repo.full_name(), "--state".into(), state.into(), "--limit".into(), limit.to_string(), "--json".into(), ISSUE_LIST_FIELDS.into()]
}

fn issue_view_args(repo: &RepoInfo, number: &str) -> Vec<String> {
    vec!["issue".into(), "view".into(), number.into(), "-R".into(), repo.full_name(), "--json".into(), ISSUE_VIEW_FIELDS.into()]
}

fn branches_args(repo: &RepoInfo, limit: u32) -> Vec<String> {
    vec!["api".into(), format!("repos/{}/branches?per_page={limit}", repo.full_name())]
}

fn validate_open_target(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let Some((prefix, rest)) = trimmed.split_once('/') else {
        return Err(coded("invalid_input", "Unknown GitHub path."));
    };
    match prefix {
        "pull" | "issues" => {
            validate_run_id(rest)?;
        }
        "tree" => {
            validate_ref(rest)?;
        }
        _ => return Err(coded("invalid_input", "Unknown GitHub path.")),
    }
    Ok(trimmed.to_string())
}

fn pulls_at(repo_path: &str, state: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let state = validate_pr_state(state.as_deref())?;
    let limit = validate_limit(limit, 50)?;
    let out = run_gh(Some(&root), &pulls_list_args(&repo, &state, limit), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "pull requests"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected pull request list: {error}")))?;
    let pulls: Vec<Value> = parsed.as_array().cloned().unwrap_or_default().iter().map(normalize_pull).collect();
    Ok(json!({ "pulls": pulls }))
}

fn pull_at(repo_path: &str, number: u64) -> Result<Value, String> {
    let number = validate_number(number)?;
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &pull_view_args(&repo, &number), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "pull request"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected pull request: {error}")))?;
    Ok(json!({ "pull": pull_detail(&parsed) }))
}

fn issues_at(repo_path: &str, state: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let raw_state = state.map(|value| value.to_lowercase()).unwrap_or_else(|| "open".to_string());
    let state = validate_pr_state(Some(&raw_state)).map(|s| if s == "merged" { "closed".to_string() } else { s })?;
    let limit = validate_limit(limit, 50)?;
    let out = run_gh(Some(&root), &issues_list_args(&repo, &state, limit), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "issues"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected issue list: {error}")))?;
    let issues: Vec<Value> = parsed.as_array().cloned().unwrap_or_default().iter().map(normalize_issue).collect();
    Ok(json!({ "issues": issues }))
}

fn issue_at(repo_path: &str, number: u64) -> Result<Value, String> {
    let number = validate_number(number)?;
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let out = run_gh(Some(&root), &issue_view_args(&repo, &number), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "issue"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected issue: {error}")))?;
    Ok(json!({ "issue": issue_detail(&parsed) }))
}

fn branches_at(repo_path: &str, limit: Option<u32>) -> Result<Value, String> {
    let root = repo_root(repo_path)?;
    let repo = resolve_repo_in(&root)?;
    let limit = validate_limit(limit, 50)?;
    let out = run_gh(Some(&root), &branches_args(&repo, limit), READ_TIMEOUT, MAX_STDOUT_BYTES)?;
    if !out.success {
        return Err(gh_failure(&out, "branches"));
    }
    let parsed: Value = serde_json::from_str(&out.stdout)
        .map_err(|error| coded("gh_failed", format!("gh returned an unexpected branch list: {error}")))?;
    let mut branches: Vec<Value> = parsed.as_array().cloned().unwrap_or_default().iter().map(|item| normalize_branch(item, &repo.default_branch)).collect();
    branches.sort_by(|a, b| {
        let a_default = a.get("isDefault").and_then(Value::as_bool).unwrap_or(false);
        let b_default = b.get("isDefault").and_then(Value::as_bool).unwrap_or(false);
        b_default.cmp(&a_default).then_with(|| value_string(b, "updatedAt").cmp(&value_string(a, "updatedAt")))
    });
    Ok(json!({ "branches": branches }))
}

// ---------- Tauri commands ----------

async fn run_blocking<T, F>(task: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|error| coded("gh_failed", format!("GitHub task failed: {error}")))?
}

#[tauri::command]
pub async fn plugin_github_status(repo_path: String) -> Result<Value, String> {
    run_blocking(move || Ok(status_at(&repo_path))).await
}

#[tauri::command]
pub async fn plugin_github_workflows(repo_path: String) -> Result<Value, String> {
    run_blocking(move || workflows_at(&repo_path)).await
}

#[tauri::command]
pub async fn plugin_github_runs(repo_path: String, workflow: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    run_blocking(move || runs_at(&repo_path, workflow, limit)).await
}

#[tauri::command]
pub async fn plugin_github_run(repo_path: String, id: String) -> Result<Value, String> {
    run_blocking(move || run_view_at(&repo_path, &id)).await
}

#[tauri::command]
pub async fn plugin_github_log(repo_path: String, id: String, job_id: Option<String>, failed_only: Option<bool>, max_lines: Option<u32>) -> Result<Value, String> {
    run_blocking(move || log_at(&repo_path, &id, job_id, failed_only.unwrap_or(false), max_lines)).await
}

#[tauri::command]
pub async fn plugin_github_dispatch(repo_path: String, workflow: String, ref_name: String, inputs: Option<Value>) -> Result<Value, String> {
    run_blocking(move || {
        let root = repo_root(&repo_path)?;
        let repo = resolve_repo_in(&root)?;
        dispatch_at(&repo, &root, &workflow, &ref_name, inputs.as_ref())
    })
    .await
}

#[tauri::command]
pub async fn plugin_github_rerun(repo_path: String, id: String, failed_only: Option<bool>) -> Result<Value, String> {
    run_blocking(move || rerun_at(&repo_path, &id, failed_only.unwrap_or(false))).await
}

#[tauri::command]
pub async fn plugin_github_cancel(repo_path: String, id: String) -> Result<Value, String> {
    run_blocking(move || cancel_at(&repo_path, &id)).await
}

#[tauri::command]
pub async fn plugin_github_open_run(app: AppHandle, repo_path: String, id: String) -> Result<Value, String> {
    let run_id = validate_run_id(&id)?;
    let url = run_blocking(move || {
        let root = repo_root(&repo_path)?;
        let repo = resolve_repo_in(&root)?;
        Ok(run_url(&repo, &run_id))
    })
    .await?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| coded("gh_failed", format!("Could not open the run in the browser: {error}")))?;
    Ok(json!({ "opened": true }))
}

#[tauri::command]
pub async fn plugin_github_pulls(repo_path: String, state: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    run_blocking(move || pulls_at(&repo_path, state, limit)).await
}

#[tauri::command]
pub async fn plugin_github_pull(repo_path: String, number: u64) -> Result<Value, String> {
    run_blocking(move || pull_at(&repo_path, number)).await
}

#[tauri::command]
pub async fn plugin_github_issues(repo_path: String, state: Option<String>, limit: Option<u32>) -> Result<Value, String> {
    run_blocking(move || issues_at(&repo_path, state, limit)).await
}

#[tauri::command]
pub async fn plugin_github_issue(repo_path: String, number: u64) -> Result<Value, String> {
    run_blocking(move || issue_at(&repo_path, number)).await
}

#[tauri::command]
pub async fn plugin_github_branches(repo_path: String, limit: Option<u32>) -> Result<Value, String> {
    run_blocking(move || branches_at(&repo_path, limit)).await
}

#[tauri::command]
pub async fn plugin_github_open_path(app: AppHandle, repo_path: String, target: String) -> Result<Value, String> {
    let target = validate_open_target(&target)?;
    let url = run_blocking(move || {
        let root = repo_root(&repo_path)?;
        let repo = resolve_repo_in(&root)?;
        Ok(format!("https://github.com/{}/{}", repo.full_name(), target))
    })
    .await?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| coded("gh_failed", format!("Could not open the page in the browser: {error}")))?;
    Ok(json!({ "opened": true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo() -> RepoInfo {
        RepoInfo {
            owner: "marianif".to_string(),
            name: "lantern".to_string(),
            default_branch: "main".to_string(),
            url: "https://github.com/marianif/lantern".to_string(),
        }
    }

    fn out(ok: bool, stdout: &str, stderr: &str) -> RunOutput {
        RunOutput { success: ok, stdout: stdout.to_string(), stderr: stderr.to_string() }
    }

    #[test]
    fn coded_errors_roundtrip() {
        let error = coded("invalid_ref", "bad ref");
        assert_eq!(error, "invalid_ref: bad ref");
        assert_eq!(error_code_of(&error), "invalid_ref");
    }

    #[test]
    fn validates_run_and_job_ids_and_refs() {
        assert_eq!(validate_run_id(" 52103121041 ").unwrap(), "52103121041");
        for bad in ["", "abc", "12 34", "-1", "123456789012345678901"] {
            assert!(validate_run_id(bad).unwrap_err().starts_with("invalid_id:"), "{bad}");
        }
        assert_eq!(validate_job_id("161150037360").unwrap(), "161150037360");
        assert!(validate_job_id("x").unwrap_err().starts_with("invalid_id:"));
        assert_eq!(validate_ref(" feature/demo-1.2 ").unwrap(), "feature/demo-1.2");
        for bad in ["", "-main", "a b", "a..b", "main;rm", "x\ny", &"a".repeat(101)] {
            assert!(validate_ref(bad).unwrap_err().starts_with("invalid_ref:"), "{bad}");
        }
    }

    #[test]
    fn validates_workflow_names_and_inputs() {
        assert_eq!(validate_workflow_file("auto-queue.yml").unwrap(), "auto-queue.yml");
        assert_eq!(validate_workflow_file(".github/workflows/spec-audit.yaml").unwrap(), "spec-audit.yaml");
        for bad in ["", "../auto-queue.yml", "a/b.yml", "auto-queue.txt", "-x.yml", ".x.yml", "a b.yml", "x\\y.yml"] {
            assert!(validate_workflow_file(bad).unwrap_err().starts_with("not_a_workflow:"), "{bad}");
        }
        let inputs = validate_inputs(Some(&json!({"environment": "production", "empty": ""}))).unwrap();
        assert_eq!(inputs.get("environment").map(String::as_str), Some("production"));
        assert!(!inputs.contains_key("empty"));
        assert!(validate_inputs(Some(&json!({"a": 1}))).unwrap_err().starts_with("invalid_input:"));
        assert!(validate_inputs(Some(&json!({"bad key": "x"}))).unwrap_err().starts_with("invalid_input:"));
        assert!(validate_inputs(Some(&json!({"a": "x".repeat(1025)}))).unwrap_err().starts_with("invalid_input:"));
        let many: serde_json::Map<String, Value> = (0..11).map(|i| (format!("k{i}"), json!("v"))).collect();
        assert!(validate_inputs(Some(&Value::Object(many))).unwrap_err().starts_with("invalid_input:"));
    }

    #[test]
    fn detects_workflow_dispatch_only_in_the_on_section() {
        let auto = "name: Auto queue\non:\n  schedule:\n    - cron: \"0 22 * * *\"\n  workflow_dispatch:\n\npermissions: {}\n";
        let audit = "name: Spec audit\non:\n  push:\n  pull_request:\n\npermissions:\n  contents: read\n";
        let inline = "name: Inline\non: [push, workflow_dispatch]\n";
        let list = "name: List\non:\n  - push\n  - workflow_dispatch\n";
        let comment = "name: Comment\non:\n  push: # workflow_dispatch later\n";
        let unrelated = "name: Other\njobs:\n  workflow_dispatch:\n    runs-on: ubuntu-latest\n";
        assert!(workflow_declares_dispatch(auto));
        assert!(!workflow_declares_dispatch(audit));
        assert!(workflow_declares_dispatch(inline));
        assert!(workflow_declares_dispatch(list));
        assert!(!workflow_declares_dispatch(comment));
        assert!(!workflow_declares_dispatch(unrelated));
    }

    #[test]
    fn parses_repo_view_and_auth() {
        let repo_json = r#"{"defaultBranchRef":{"name":"main"},"nameWithOwner":"marianif/lantern","url":"https://github.com/marianif/lantern"}"#;
        let parsed = parse_repo_view(repo_json).unwrap();
        assert_eq!(parsed.full_name(), "marianif/lantern");
        assert_eq!(parsed.default_branch, "main");
        assert_eq!(parsed.url, "https://github.com/marianif/lantern");
        assert!(parse_repo_view("{}").is_err());
        assert!(parse_repo_view("not json").is_err());
        assert!(parse_repo_view(r#"{"nameWithOwner":"../bad","url":"x"}"#).is_err());

        let auth = r#"{"hosts":{"github.com":[{"state":"failed","active":false,"login":"old"},{"state":"success","active":true,"host":"github.com","login":"marianif"}]}}"#;
        assert_eq!(parse_auth_hosts(auth), Some(("github.com".to_string(), "marianif".to_string())));
        assert_eq!(parse_auth_hosts("{}"), None);
        assert_eq!(parse_auth_hosts("not json"), None);
        let text = "github.com\n  ✓ Logged in to github.com account marianif (keyring)\n";
        assert_eq!(parse_auth_text(text), Some(("github.com".to_string(), "marianif".to_string())));
    }

    #[test]
    fn builds_fixed_argv_with_repo_and_no_shell() {
        let repo = repo();
        assert_eq!(
            runs_list_args(&repo, Some("auto-queue.yml"), 30),
            vec!["run", "list", "-R", "marianif/lantern", "--limit", "30", "--json", RUN_FIELDS, "--workflow", "auto-queue.yml"]
        );
        assert_eq!(
            run_view_args(&repo, "52103121041"),
            vec!["run", "view", "52103121041", "-R", "marianif/lantern", "--json", RUN_VIEW_FIELDS]
        );
        assert_eq!(
            log_args(&repo, "52103121041", Some("3101"), false),
            vec!["run", "view", "52103121041", "--job", "3101", "--log", "-R", "marianif/lantern"]
        );
        assert_eq!(
            log_args(&repo, "52103121041", None, true),
            vec!["run", "view", "52103121041", "--log-failed", "-R", "marianif/lantern"]
        );
        let mut inputs = BTreeMap::new();
        inputs.insert("environment".to_string(), "production".to_string());
        assert_eq!(
            dispatch_args(&repo, "deploy-site.yml", "feature/demo", &inputs),
            vec!["workflow", "run", "deploy-site.yml", "--ref", "feature/demo", "-f", "environment=production", "-R", "marianif/lantern"]
        );
        let empty = BTreeMap::new();
        assert_eq!(
            dispatch_args(&repo, "auto-queue.yml", "main", &empty),
            vec!["workflow", "run", "auto-queue.yml", "--ref", "main", "-R", "marianif/lantern"]
        );
        assert_eq!(
            rerun_args(&repo, "52103121041", true),
            vec!["run", "rerun", "52103121041", "--failed", "-R", "marianif/lantern"]
        );
        assert_eq!(
            cancel_args(&repo, "52103121041"),
            vec!["run", "cancel", "52103121041", "-R", "marianif/lantern"]
        );
        assert_eq!(run_url(&repo, "52103121041"), "https://github.com/marianif/lantern/actions/runs/52103121041");

        let args: Vec<String> = ["run", "list", "-R", "marianif/lantern"].iter().map(|s| s.to_string()).collect();
        let cmd = build_gh_command(Path::new("/opt/homebrew/bin/gh"), &args, Some(Path::new("/tmp")));
        let envs: Vec<(String, Option<String>)> = cmd
            .get_envs()
            .map(|(key, value)| (key.to_string_lossy().to_string(), value.map(|v| v.to_string_lossy().to_string())))
            .collect();
        assert!(envs.iter().any(|(k, v)| k == "GH_PROMPT_DISABLED" && v.as_deref() == Some("1")));
        assert!(envs.iter().any(|(k, v)| k == "GH_NO_UPDATE_NOTIFIER" && v.as_deref() == Some("1")));
        assert!(envs.iter().any(|(k, v)| k == "NO_COLOR" && v.as_deref() == Some("1")));
        assert!(envs.iter().any(|(k, v)| k == "GIT_TERMINAL_PROMPT" && v.as_deref() == Some("0")));
        let cmd_args: Vec<String> = cmd.get_args().map(|a| a.to_string_lossy().to_string()).collect();
        assert_eq!(cmd_args, args);
    }

    #[test]
    fn normalizes_runs_and_jobs() {
        let raw = json!({
            "databaseId": 52120448801u64,
            "number": 58,
            "workflowName": "Auto queue",
            "displayTitle": "Auto queue",
            "event": "schedule",
            "headBranch": "main",
            "headSha": "61dc89f",
            "status": "in_progress",
            "conclusion": "",
            "createdAt": "2026-12-27T13:00:00Z",
            "startedAt": "2026-12-27T13:00:05Z",
            "updatedAt": "2026-12-27T13:04:00Z",
            "url": "https://github.com/marianif/lantern/actions/runs/52120448801",
            "attempt": 1,
            "jobs": [{
                "databaseId": 161150037360u64,
                "name": "auto-queue",
                "status": "in_progress",
                "conclusion": "",
                "startedAt": "2026-12-27T13:00:05Z",
                "completedAt": "0001-01-01T00:00:00Z",
                "steps": [{
                    "number": 1,
                    "name": "Set up job",
                    "status": "completed",
                    "conclusion": "success",
                    "startedAt": "2026-12-27T13:00:05Z",
                    "completedAt": "2026-12-27T13:00:07Z"
                }]
            }]
        });
        let run = normalize_run(&raw);
        assert_eq!(run["id"], "52120448801");
        assert_eq!(run["runNumber"], 58);
        assert_eq!(run["conclusion"], Value::Null);
        assert_eq!(run["title"], "Auto queue");
        let jobs = normalize_jobs(&raw);
        assert_eq!(jobs[0]["id"], "161150037360");
        assert_eq!(jobs[0]["conclusion"], Value::Null);
        assert_eq!(jobs[0]["completedAt"], Value::Null);
        assert_eq!(jobs[0]["steps"][0]["name"], "Set up job");
    }

    #[test]
    fn tails_logs_by_lines_and_bytes() {
        let text = (0..300).map(|i| format!("line {i}")).collect::<Vec<_>>().join("\n");
        let (tail, lines, truncated) = tail_lines(&text, 200, MAX_LOG_BYTES);
        assert!(truncated);
        assert_eq!(lines, 200);
        assert!(tail.starts_with("line 100"));
        assert!(tail.ends_with("line 299"));

        let big = "é".repeat(1000);
        let (clipped, count, truncated) = tail_lines(&big, 10, 101);
        assert!(!clipped.is_empty());
        assert!(clipped.len() <= 101);
        assert!(truncated);
        assert!(count >= 1);

        let (small, count, truncated) = tail_lines("one\ntwo", 10, 1024);
        assert_eq!(small, "one\ntwo");
        assert_eq!(count, 2);
        assert!(!truncated);
    }

    #[test]
    fn classifies_gh_failures() {
        assert!(classify_repo_failure(&out(false, "", "none of the git remotes configured for this repository point to a known GitHub host")).starts_with("no_github_remote:"));
        assert!(classify_repo_failure(&out(false, "", "HTTP 403: API rate limit exceeded")).starts_with("rate_limited:"));
        assert!(classify_repo_failure(&out(false, "", "To get started with GitHub CLI, please run: gh auth login")).starts_with("gh_unauthenticated:"));
        assert!(classify_repo_failure(&out(false, "", "error connecting to api.github.com")).starts_with("gh_failed:"));
        assert!(gh_failure(&out(false, "", "run 1 is still in progress"), "log").starts_with("run_not_completed:"));
        assert!(gh_failure(&out(false, "", "workflow does not have a workflow_dispatch trigger"), "dispatch").starts_with("dispatch_disabled:"));
        assert!(sanitize_detail("token gho_secret here").contains("***"));
        assert!(!sanitize_detail("token gho_secret here").contains("gho_secret"));
    }

    #[test]
    fn resolves_gh_binary_in_order() {
        let temp = std::env::temp_dir().join(format!("lantern-github-test-{}", std::process::id()));
        let home = temp.join("home");
        let override_dir = temp.join("override");
        let path_dir = temp.join("path-bin");
        for dir in [home.join(".local/bin"), override_dir.clone(), path_dir.clone()] {
            fs::create_dir_all(&dir).unwrap();
        }
        let home_gh = home.join(".local/bin/gh");
        fs::write(&home_gh, "#!/bin/sh\n").unwrap();
        let override_gh = override_dir.join("gh");
        fs::write(&override_gh, "#!/bin/sh\n").unwrap();
        let path_gh = path_dir.join("gh");
        fs::write(&path_gh, "#!/bin/sh\n").unwrap();
        assert_eq!(resolve_gh_path(Some(override_gh.to_str().unwrap()), Some(&home), Some(path_dir.to_str().unwrap())), Some(override_gh.clone()));
        assert_eq!(resolve_gh_path(None, Some(&home), Some(path_dir.to_str().unwrap())), Some(home_gh.clone()));
        assert_eq!(resolve_gh_path(Some("/definitely/missing/gh"), Some(&home), Some(path_dir.to_str().unwrap())), None);
        let _ = fs::remove_dir_all(&temp);
    }

    #[test]
    fn runs_a_binary_with_timeout_and_clipping() {
        let binary = PathBuf::from("/bin/echo");
        if binary.is_file() {
            let result = run_gh_at(&binary, None, &["hello".to_string()], Duration::from_secs(2), 1024).unwrap();
            assert!(result.success);
            assert!(result.stdout.contains("hello"));
        }
        let sleep = PathBuf::from("/bin/sleep");
        if sleep.is_file() {
            let error = run_gh_at(&sleep, None, &["1".to_string()], Duration::from_millis(80), 1024).unwrap_err();
            assert!(error.starts_with("timeout:"), "{error}");
        }
    }

    #[test]
    fn reads_workflow_sources_only_inside_the_workflow_folder() {
        let temp = std::env::temp_dir().join(format!("lantern-github-wf-{}", std::process::id()));
        let workflows = temp.join(".github/workflows");
        fs::create_dir_all(&workflows).unwrap();
        fs::write(workflows.join("auto-queue.yml"), "name: Auto queue\non:\n  workflow_dispatch:\n").unwrap();
        let (source, truncated) = read_workflow_source(&temp, ".github/workflows/auto-queue.yml").unwrap();
        assert!(source.contains("workflow_dispatch"));
        assert!(!truncated);
        assert!(read_workflow_source(&temp, "../outside.yml").is_none());
        assert!(read_workflow_source(&temp, ".github/workflows/missing.yml").is_none());
        assert_eq!(workflow_name_from_source(&source, "auto-queue.yml"), "Auto queue");
        assert_eq!(workflow_name_from_source("on: push\n", "my-flow.yml"), "my-flow");
        let _ = fs::remove_dir_all(&temp);
    }
}
#[cfg(test)]
mod gitdesk_tests {
    use super::*;

    #[test]
    fn normalizes_pull_requests_with_checks_and_auto_queue_flag() {
        let value = json!({
            "number": 3,
            "title": "Auto queue — 2026-12-28",
            "state": "OPEN",
            "isDraft": false,
            "author": { "login": "github-actions[bot]", "is_bot": true },
            "headRefName": "auto/2026-12-28",
            "baseRefName": "main",
            "mergeable": "MERGEABLE",
            "reviewDecision": "APPROVED",
            "updatedAt": "2026-12-28T08:00:00Z",
            "url": "https://github.com/marianif/lantern/pull/3",
            "labels": [{ "name": "docs" }, "auto"],
            "statusCheckRollup": [
                { "__typename": "CheckRun", "name": "Spec audit", "status": "COMPLETED", "conclusion": "SUCCESS" },
                { "__typename": "StatusContext", "context": "deploy", "state": "PENDING" }
            ]
        });
        let pull = normalize_pull(&value);
        assert_eq!(pull["number"], 3);
        assert_eq!(pull["state"], "open");
        assert_eq!(pull["author"], "github-actions[bot]");
        assert_eq!(pull["authorIsBot"], true);
        assert_eq!(pull["autoQueue"], true);
        assert_eq!(pull["reviewDecision"], "approved");
        assert_eq!(pull["labels"], json!(["docs", "auto"]));
        assert_eq!(pull["checks"][0]["status"], "completed");
        assert_eq!(pull["checks"][0]["conclusion"], "success");
        assert_eq!(pull["checks"][1]["name"], "deploy");
        assert_eq!(pull["checks"][1]["status"], "in_progress");
        assert_eq!(pull["checks"][1]["conclusion"], Value::Null);

        let mut detail = value.clone();
        detail["body"] = json!("x".repeat(5000));
        detail["additions"] = json!(12);
        detail["deletions"] = json!(3);
        detail["changedFiles"] = json!(2);
        detail["comments"] = json!([{}, {}]);
        detail["commits"] = json!([{}]);
        let full = pull_detail(&detail);
        assert_eq!(full["additions"], 12);
        assert_eq!(full["commentsCount"], 2);
        assert_eq!(full["commitsCount"], 1);
        assert!(full["body"].as_str().unwrap().chars().count() <= MAX_BODY_CHARS);
    }

    #[test]
    fn normalizes_issues_and_branches_bounded() {
        let issue = normalize_issue(&json!({
            "number": 12,
            "title": "Rust tests slow on a cold cache",
            "state": "OPEN",
            "author": { "login": "marianif", "is_bot": false },
            "labels": [{ "name": "performance" }],
            "comments": [{}, {}, {}],
            "updatedAt": "2026-12-28T09:00:00Z",
            "url": "https://github.com/marianif/lantern/issues/12"
        }));
        assert_eq!(issue["state"], "open");
        assert_eq!(issue["commentsCount"], 3);
        assert_eq!(issue["labels"], json!(["performance"]));

        let branch = normalize_branch(&json!({
            "name": "auto/2026-12-28",
            "protected": false,
            "commit": {
                "sha": "c318f54",
                "commit": {
                    "message": "spec(0098): verified by auto queue\n\nbody",
                    "committer": { "date": "2026-12-28T08:10:00Z" }
                }
            }
        }), "main");
        assert_eq!(branch["name"], "auto/2026-12-28");
        assert_eq!(branch["isDefault"], false);
        assert_eq!(branch["autoQueue"], true);
        assert_eq!(branch["commit"], "spec(0098): verified by auto queue");
        assert_eq!(branch["sha"], "c318f54");

        let main = normalize_branch(&json!({ "name": "main", "protected": true, "commit": { "sha": "abc" } }), "main");
        assert_eq!(main["isDefault"], true);
        assert_eq!(main["protected"], true);
    }

    #[test]
    fn validates_gitdesk_inputs_and_open_targets() {
        assert_eq!(validate_pr_state(None).unwrap(), "open");
        assert_eq!(validate_pr_state(Some(" ALL ")).unwrap(), "all");
        assert_eq!(validate_pr_state(Some("merged")).unwrap(), "merged");
        assert!(validate_pr_state(Some("bogus")).unwrap_err().starts_with("invalid_input:"));
        assert_eq!(validate_limit(None, 50).unwrap(), 30);
        assert!(validate_limit(Some(0), 50).is_err());
        assert!(validate_limit(Some(51), 50).is_err());
        assert_eq!(validate_number(12).unwrap(), "12");
        assert!(validate_number(0).is_err());

        assert_eq!(validate_open_target("pull/3").unwrap(), "pull/3");
        assert_eq!(validate_open_target("issues/12").unwrap(), "issues/12");
        assert_eq!(validate_open_target("tree/auto/2026-12-28").unwrap(), "tree/auto/2026-12-28");
        assert!(validate_open_target("settings/keys").is_err());
        assert!(validate_open_target("pull/../admin").is_err());
        assert!(validate_open_target("tree/-bad").is_err());
        assert!(validate_open_target("tree/../secrets").is_err());
    }

    #[test]
    fn builds_fixed_gitdesk_argv_for_the_open_repo() {
        let repo = RepoInfo { owner: "marianif".into(), name: "lantern".into(), default_branch: "main".into(), url: "https://github.com/marianif/lantern".into() };
        let pulls = pulls_list_args(&repo, "open", 12);
        assert_eq!(&pulls[..9], &["pr", "list", "-R", "marianif/lantern", "--state", "open", "--limit", "12", "--json"]);
        assert_eq!(pulls[9], PULL_LIST_FIELDS);
        let pull = pull_view_args(&repo, "3");
        assert_eq!(&pull[..6], &["pr", "view", "3", "-R", "marianif/lantern", "--json"]);
        let issues = issues_list_args(&repo, "closed", 5);
        assert_eq!(&issues[..9], &["issue", "list", "-R", "marianif/lantern", "--state", "closed", "--limit", "5", "--json"]);
        let branches = branches_args(&repo, 20);
        assert_eq!(branches, vec!["api".to_string(), "repos/marianif/lantern/branches?per_page=20".to_string()]);
    }
}
