use std::collections::HashSet;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use rquickjs::{Context, Ctx, Exception, Function, Object, Runtime};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::expand_repo_path;

const MAX_FILE_BYTES: usize = 1_000_000;
const MAX_SCRIPT_BYTES: usize = 256 * 1024;
const MAX_REQUEST_BYTES: usize = 8 * 1024 * 1024;
const MAX_OUTPUT_BYTES: usize = 4 * 1024 * 1024;
const MAX_REPO_FILES: usize = 20_000;
const DEFAULT_TIMEOUT_MS: u64 = 2_500;
const MIN_TIMEOUT_MS: u64 = 50;
const MAX_TIMEOUT_MS: u64 = 10_000;
const HOST_WAIT_MS: u64 = 4_500;
const MEMORY_LIMIT_BYTES: usize = 32 * 1024 * 1024;
const MAX_STACK_BYTES: usize = 256 * 1024;
const HOST_MODE_ARG: &str = "--plugin-host";

/// Request sent from the workbench to the extension host process (one request per invocation).
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HostRequest {
    pub plugin_dir: String,
    pub entry: String,
    pub repo_path: String,
    #[serde(default)]
    pub repo_files: Vec<String>,
    #[serde(default)]
    pub repo_name: String,
    #[serde(default)]
    pub timeout_ms: Option<u64>,
}

/// Result returned by the extension host (and by the Tauri command to the frontend).
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct HostResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub document: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl HostResponse {
    fn fail(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            document: None,
            error: Some(message.into()),
        }
    }
}

fn truncate_text(value: &str, max: usize) -> String {
    if value.chars().count() <= max {
        value.to_string()
    } else {
        let mut out: String = value.chars().take(max).collect();
        out.push('…');
        out
    }
}

fn is_valid_entry_name(entry: &str) -> bool {
    if entry.is_empty() || entry.len() > 80 || entry.contains('/') || entry.contains('\\') {
        return false;
    }
    if !(entry.ends_with(".js") || entry.ends_with(".mjs") || entry.ends_with(".cjs")) {
        return false;
    }
    entry
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
}

/// Normalize a repository-relative path; rejects absolute paths, `..` and empty segments.
fn normalize_relative_path(input: &str) -> Option<String> {
    let trimmed = input.trim().replace('\\', "/");
    if trimmed.is_empty() || trimmed.starts_with('/') {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    for part in trimmed.split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return None;
        }
        parts.push(part);
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

fn read_file_guarded(root: &Path, allowed: &HashSet<String>, raw_path: &str) -> Result<String, String> {
    let rel = normalize_relative_path(raw_path)
        .ok_or_else(|| "Only tracked repository files can be read.".to_string())?;
    if !allowed.contains(&rel) {
        return Err(format!("Not a tracked repository file: {rel}"));
    }
    let target = root.join(&rel);
    let real = fs::canonicalize(&target).map_err(|_| format!("File not found: {rel}"))?;
    if !real.starts_with(root) {
        return Err("File is outside the repository.".to_string());
    }
    let meta = fs::metadata(&real).map_err(|_| format!("File not found: {rel}"))?;
    if !meta.is_file() {
        return Err(format!("Not a file: {rel}"));
    }
    if meta.len() as usize > MAX_FILE_BYTES {
        return Err(format!("File is larger than 1 MB: {rel}"));
    }
    let bytes = fs::read(&real).map_err(|_| format!("Could not read {rel}"))?;
    if bytes.contains(&0) {
        return Err(format!("Binary file cannot be read: {rel}"));
    }
    String::from_utf8(bytes).map_err(|_| format!("File is not valid UTF-8 text: {rel}"))
}

fn build_script(plugin_code: &str, context_json: &str) -> String {
    let context_literal = serde_json::to_string(context_json).unwrap_or_else(|_| "\"{}\"".to_string());
    format!(
        "(function () {{\nvar module = {{ exports: {{}} }};\nvar exports = module.exports;\n{plugin_code}\n;var handler = module.exports && module.exports.surface;\nif (typeof handler !== \"function\") {{ return JSON.stringify({{ ok: false, error: \"The plugin entry must export module.exports = {{ surface(context) {{ ... }} }}.\" }}); }}\nvar context = JSON.parse({context_literal});\nvar result;\ntry {{ result = handler(context); }} catch (error) {{ return JSON.stringify({{ ok: false, error: error && error.message ? String(error.message) : String(error) }}); }}\nvar json;\ntry {{ json = JSON.stringify(result); }} catch (error) {{ return JSON.stringify({{ ok: false, error: \"The plugin returned a value that cannot be serialized to JSON.\" }}); }}\nif (typeof json !== \"string\") {{ return JSON.stringify({{ ok: false, error: \"The plugin surface returned no document.\" }}); }}\nreturn JSON.stringify({{ ok: true, document: JSON.parse(json) }});\n}})()"
    )
}

fn js_error_message(ctx: &Ctx<'_>, error: rquickjs::Error) -> String {
    if matches!(error, rquickjs::Error::Exception) {
        let caught = ctx.catch();
        if let Some(obj) = caught.as_object() {
            if let Some(exception) = Exception::from_object(obj.clone()) {
                if let Some(message) = exception.message() {
                    return truncate_text(&message, 400);
                }
            }
        }
        if let Ok(text) = caught.get::<String>() {
            return truncate_text(&text, 400);
        }
        if let Ok(Some(json)) = ctx.json_stringify(caught) {
            if let Ok(text) = json.to_string() {
                if !text.is_empty() && text != "{}" {
                    return truncate_text(&text, 400);
                }
            }
        }
        return "The plugin stopped with a JavaScript error.".to_string();
    }
    truncate_text(&error.to_string(), 400)
}

fn install_globals<'js>(
    ctx: &Ctx<'js>,
    repo_root: PathBuf,
    allowed: HashSet<String>,
) -> rquickjs::Result<()> {
    let tern = Object::new(ctx.clone())?;
    let read_file = Function::new(
        ctx.clone(),
        move |call_ctx: Ctx<'js>, path: String| -> rquickjs::Result<String> {
            match read_file_guarded(&repo_root, &allowed, &path) {
                Ok(text) => Ok(text),
                Err(message) => Err(Exception::throw_message(&call_ctx, &message)),
            }
        },
    )?;
    tern.set("readFile", read_file)?;
    let lang = Object::new(ctx.clone())?;
    lang.set("tern", tern)?;
    ctx.globals().set("lang", lang)?;
    Ok(())
}

fn run_in_quickjs(request: &HostRequest) -> HostResponse {
    let plugin_root = match expand_repo_path(&request.plugin_dir) {
        Ok(path) => path,
        Err(_) => return HostResponse::fail(format!("Plugin folder not found: {}", request.plugin_dir)),
    };
    if !is_valid_entry_name(&request.entry) {
        return HostResponse::fail("The plugin entry must be a single file name ending in .js.");
    }
    let script_path = plugin_root.join(&request.entry);
    let meta = match fs::metadata(&script_path) {
        Ok(meta) if meta.is_file() => meta,
        _ => {
            return HostResponse::fail(format!(
                "The plugin entry {} was not found in its folder.",
                request.entry
            ))
        }
    };
    if meta.len() as usize > MAX_SCRIPT_BYTES {
        return HostResponse::fail("The plugin entry is larger than 256 KB.");
    }
    let plugin_code = match fs::read_to_string(&script_path) {
        Ok(code) => code,
        Err(_) => return HostResponse::fail("The plugin entry is not readable UTF-8 text."),
    };
    let repo_root = match expand_repo_path(&request.repo_path) {
        Ok(path) => path,
        Err(_) => return HostResponse::fail("The repository folder for this plugin is no longer available."),
    };
    let mut files: Vec<String> = Vec::new();
    let mut allowed: HashSet<String> = HashSet::new();
    for raw in request.repo_files.iter().take(MAX_REPO_FILES) {
        if let Some(rel) = normalize_relative_path(raw) {
            if allowed.insert(rel.clone()) {
                files.push(rel);
            }
        }
    }
    let repo_name = if request.repo_name.trim().is_empty() {
        repo_root
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "repository".to_string())
    } else {
        request.repo_name.trim().to_string()
    };
    let timeout_ms = request
        .timeout_ms
        .unwrap_or(DEFAULT_TIMEOUT_MS)
        .clamp(MIN_TIMEOUT_MS, MAX_TIMEOUT_MS);
    let context_json = json!({ "repoName": repo_name, "files": files }).to_string();
    let script = build_script(&plugin_code, &context_json);

    let runtime = match Runtime::new() {
        Ok(runtime) => runtime,
        Err(error) => return HostResponse::fail(format!("Could not start the extension host runtime: {error}")),
    };
    runtime.set_memory_limit(MEMORY_LIMIT_BYTES);
    runtime.set_max_stack_size(MAX_STACK_BYTES);
    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > deadline)));
    let context = match Context::full(&runtime) {
        Ok(context) => context,
        Err(error) => return HostResponse::fail(format!("Could not start the extension host context: {error}")),
    };
    let outcome: Result<String, String> = context.with(|ctx| {
        if let Err(error) = install_globals(&ctx, repo_root, allowed) {
            return Err(format!("Could not prepare the plugin host: {error}"));
        }
        match ctx.eval::<String, _>(script) {
            Ok(text) => Ok(text),
            Err(error) => Err(js_error_message(&ctx, error)),
        }
    });
    let raw = match outcome {
        Ok(raw) => raw,
        Err(message) => return HostResponse::fail(message),
    };
    match serde_json::from_str::<HostResponse>(&raw) {
        Ok(response) => response,
        Err(_) => HostResponse::fail("The plugin host returned an unreadable result."),
    }
}

/// Run one plugin surface request in-process (also used by Rust unit tests).
pub fn execute_plugin_request(request: &HostRequest) -> HostResponse {
    let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| run_in_quickjs(request)));
    match outcome {
        Ok(response) => response,
        Err(_) => HostResponse::fail("The plugin host stopped unexpectedly."),
    }
}

/// Entry point for `lantern --plugin-host`: read one request from stdin, print one JSON response.
pub fn run_from_stdio() -> i32 {
    let mut input = String::new();
    let read = io::stdin()
        .take((MAX_REQUEST_BYTES + 1) as u64)
        .read_to_string(&mut input);
    let response = if read.is_err() || input.len() > MAX_REQUEST_BYTES {
        HostResponse::fail("Could not read the plugin host request.")
    } else {
        match serde_json::from_str::<HostRequest>(&input) {
            Ok(request) => execute_plugin_request(&request),
            Err(_) => HostResponse::fail("Invalid plugin host request."),
        }
    };
    let json = serde_json::to_string(&response).unwrap_or_else(|_| "{\"ok\":false,\"error\":\"Plugin host error\"}".to_string());
    let mut stdout = io::stdout();
    let _ = stdout.write_all(json.as_bytes());
    let _ = stdout.write_all(b"\n");
    let _ = stdout.flush();
    if response.ok { 0 } else { 0 }
}

fn spawn_host_process(exe: &Path, request: &HostRequest, wait: Duration) -> Result<HostResponse, String> {
    let payload = serde_json::to_vec(request).map_err(|error| format!("Could not encode the plugin request: {error}"))?;
    let mut child = Command::new(exe)
        .arg(HOST_MODE_ARG)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("Could not start the extension host: {error}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(&payload);
    }
    let Some(stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return Err("Could not read the extension host output.".to_string());
    };
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut reader = stdout.take((MAX_OUTPUT_BYTES + 1) as u64);
        let mut buffer = Vec::new();
        let _ = reader.read_to_end(&mut buffer);
        let _ = tx.send(buffer);
    });
    let buffer = match rx.recv_timeout(wait) {
        Ok(buffer) => buffer,
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err("The plugin took too long and was stopped.".to_string());
        }
    };
    let status = child.wait().map_err(|error| format!("The extension host did not exit cleanly: {error}"))?;
    let text = String::from_utf8_lossy(&buffer);
    let last_line = text.lines().rev().find(|line| !line.trim().is_empty()).map(|line| line.trim()).unwrap_or("");
    if last_line.is_empty() {
        return Err(if status.success() {
            "The extension host returned no result.".to_string()
        } else {
            "The extension host stopped unexpectedly.".to_string()
        });
    }
    serde_json::from_str::<HostResponse>(last_line)
        .map_err(|_| "The extension host returned an unreadable result.".to_string())
}

/// Spawn `current_exe --plugin-host`, send one request and read one response with a hard timeout.
pub fn run_surface_process(
    plugin_dir: &str,
    entry: &str,
    repo_path: &str,
    repo_files: &[String],
    repo_name: &str,
) -> Result<HostResponse, String> {
    let plugin_root = expand_repo_path(plugin_dir).map_err(|_| format!("Plugin folder not found: {plugin_dir}"))?;
    if !is_valid_entry_name(entry) {
        return Err("The plugin entry must be a single file name ending in .js.".to_string());
    }
    let entry_path = plugin_root.join(entry);
    let meta = fs::metadata(&entry_path).map_err(|_| format!("The plugin entry {entry} was not found in its folder."))?;
    if !meta.is_file() {
        return Err(format!("The plugin entry {entry} was not found in its folder."));
    }
    if meta.len() as usize > MAX_SCRIPT_BYTES {
        return Err("The plugin entry is larger than 256 KB.".to_string());
    }
    let request = HostRequest {
        plugin_dir: plugin_root.to_string_lossy().to_string(),
        entry: entry.to_string(),
        repo_path: repo_path.to_string(),
        repo_files: repo_files.to_vec(),
        repo_name: repo_name.to_string(),
        timeout_ms: Some(DEFAULT_TIMEOUT_MS),
    };
    let exe = std::env::current_exe().map_err(|error| format!("Could not locate the Lantern executable: {error}"))?;
    spawn_host_process(&exe, &request, Duration::from_millis(HOST_WAIT_MS))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_dir(name: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("lantern-plugin-host-{name}-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write(path: &Path, text: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, text).unwrap();
    }

    fn request_for(plugin_dir: &Path, repo_dir: &Path, repo_files: Vec<String>, timeout_ms: Option<u64>) -> HostRequest {
        HostRequest {
            plugin_dir: plugin_dir.to_string_lossy().to_string(),
            entry: "main.js".to_string(),
            repo_path: repo_dir.to_string_lossy().to_string(),
            repo_files,
            repo_name: "fixture".to_string(),
            timeout_ms,
        }
    }

    #[test]
    fn runs_plugin_javascript_and_reads_tracked_repo_files() {
        let root = temp_dir("ok");
        let plugin = root.join("plugin");
        let repo = root.join("repo");
        write(&plugin.join("main.js"), r#"
module.exports = {
  surface(context) {
    const spec = lang.tern.readFile("specs/0001-a.md");
    let blocked = "none";
    try { lang.tern.readFile("../outside.txt"); } catch (error) { blocked = String(error.message); }
    return {
      title: "From the extension host",
      lede: "Repo " + context.repoName + " with " + context.files.length + " files.",
      stats: [[String(spec.length > 0), "has spec"]],
      sections: [{ heading: "Rows", rows: [
        { ref: "specs/0001-a.md", title: "Spec A", status: "Verified", text: spec.trim() },
        { title: "Blocked", text: blocked }
      ] }]
    };
  }
};
"#);
        write(&repo.join("specs/0001-a.md"), "Spec A body");
        write(&root.join("outside.txt"), "secret");
        let response = execute_plugin_request(&request_for(&plugin, &repo, vec!["specs/0001-a.md".into()], None));
        assert!(response.ok, "expected ok, got {:?}", response.error);
        let doc = response.document.unwrap();
        assert_eq!(doc["title"], "From the extension host");
        assert_eq!(doc["sections"][0]["rows"][0]["text"], "Spec A body");
        assert!(doc["sections"][0]["rows"][1]["text"].as_str().unwrap().contains("Only tracked repository files"));
        assert_eq!(doc["sections"][0]["rows"][1]["title"], "Blocked");
    }

    #[test]
    fn rejects_untracked_files_and_path_traversal() {
        let root = temp_dir("guard");
        let repo = root.join("repo");
        write(&repo.join("README.md"), "tracked");
        write(&root.join("secret.txt"), "secret");
        let canonical = fs::canonicalize(&repo).unwrap();
        let allowed: HashSet<String> = ["README.md".to_string()].into_iter().collect();
        assert_eq!(read_file_guarded(&canonical, &allowed, "README.md").unwrap(), "tracked");
        assert!(read_file_guarded(&canonical, &allowed, "secret.txt").unwrap_err().contains("Not a tracked"));
        assert!(read_file_guarded(&canonical, &allowed, "../secret.txt").is_err());
        assert!(read_file_guarded(&canonical, &allowed, "/etc/passwd").is_err());
    }

    #[test]
    fn reports_plugin_errors_as_failed_responses() {
        let root = temp_dir("errors");
        let plugin = root.join("plugin");
        let repo = root.join("repo");
        write(&repo.join("README.md"), "x");
        write(&plugin.join("main.js"), "module.exports = { surface() { throw new Error('boom from plugin'); } };");
        let thrown = execute_plugin_request(&request_for(&plugin, &repo, vec!["README.md".into()], None));
        assert!(!thrown.ok);
        assert_eq!(thrown.error.as_deref(), Some("boom from plugin"));

        write(&plugin.join("main.js"), "module.exports = { notSurface() {} };");
        let missing = execute_plugin_request(&request_for(&plugin, &repo, vec!["README.md".into()], None));
        assert!(!missing.ok);
        assert!(missing.error.unwrap().contains("surface(context)"));

        write(&plugin.join("main.js"), "module.exports = { surface() { return ");
        let syntax = execute_plugin_request(&request_for(&plugin, &repo, vec!["README.md".into()], None));
        assert!(!syntax.ok);
    }

    #[test]
    fn stops_infinite_loops_with_the_timeout() {
        let root = temp_dir("loop");
        let plugin = root.join("plugin");
        let repo = root.join("repo");
        write(&repo.join("README.md"), "x");
        write(&plugin.join("main.js"), "module.exports = { surface() { while (true) {} } };");
        let started = Instant::now();
        let response = execute_plugin_request(&request_for(&plugin, &repo, vec!["README.md".into()], Some(120)));
        assert!(!response.ok, "loop should be interrupted");
        assert!(started.elapsed() < Duration::from_secs(2), "interrupt took {:?}", started.elapsed());
    }

    #[test]
    fn validates_entry_names_and_sizes() {
        assert!(is_valid_entry_name("main.js"));
        assert!(is_valid_entry_name("index.mjs"));
        assert!(!is_valid_entry_name("../main.js"));
        assert!(!is_valid_entry_name("lib/main.js"));
        assert!(!is_valid_entry_name("main.ts"));
        assert!(!is_valid_entry_name(""));
    }
}