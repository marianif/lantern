use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::http::header;
use tauri::http::{Request, Response, StatusCode};

pub const PLUGIN_UI_SCHEME: &str = "lantern-plugin";

const MAX_UI_PATH_CHARS: usize = 120;
const MAX_UI_PATH_DEPTH: usize = 4;
const MAX_UI_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_SKILL_FILES: usize = 8;
const MAX_SKILL_FILE_BYTES: u64 = 8 * 1024;
const MAX_SKILL_TOTAL_BYTES: usize = 40 * 1024;

#[derive(Clone, Debug)]
struct UiRoot {
    dir: PathBuf,
    entry: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PluginSkillFile {
    pub path: String,
    pub text: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PluginUiTarget {
    pub url: String,
}

fn ui_roots() -> &'static Mutex<HashMap<String, UiRoot>> {
    static ROOTS: OnceLock<Mutex<HashMap<String, UiRoot>>> = OnceLock::new();
    ROOTS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Validate the manifest's `ui` field: a short relative path to an HTML entry inside the plugin folder.
pub fn validate_ui_entry(ui: &str) -> Result<String, String> {
    let trimmed = ui.trim();
    if trimmed.is_empty() {
        return Err("The ui field needs a relative path to an HTML file (for example ui/index.html).".into());
    }
    if trimmed.len() > MAX_UI_PATH_CHARS {
        return Err(format!("The ui path is longer than {MAX_UI_PATH_CHARS} characters."));
    }
    if trimmed.contains('\\') || trimmed.contains('\0') || trimmed.starts_with('/') {
        return Err("The ui path must be a relative path inside the plugin folder.".into());
    }
    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() > MAX_UI_PATH_DEPTH {
        return Err(format!("The ui path can be at most {MAX_UI_PATH_DEPTH} folders deep."));
    }
    for part in &parts {
        if part.is_empty() || *part == "." || *part == ".." {
            return Err("The ui path cannot contain empty, . or .. segments.".into());
        }
        let mut chars = part.chars();
        let Some(first) = chars.next() else {
            return Err("The ui path has an empty segment.".into());
        };
        if !(first.is_ascii_alphanumeric() || first == '_') {
            return Err("Each ui path segment must start with a letter, digit or underscore.".into());
        }
        if !chars.all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '.' | '-')) {
            return Err("The ui path can contain only letters, digits, dots, underscores and hyphens.".into());
        }
    }
    let last = parts.last().copied().unwrap_or("");
    if !last.to_ascii_lowercase().ends_with(".html") {
        return Err("The ui field must point to an .html file.".into());
    }
    Ok(trimmed.to_string())
}

/// Validate a skill file path from a local manifest: relative .md path inside the plugin folder.
pub fn validate_skill_path(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("Each skills entry needs a relative path to a .md file.".into());
    }
    if trimmed.len() > MAX_UI_PATH_CHARS {
        return Err(format!("A skill path is longer than {MAX_UI_PATH_CHARS} characters."));
    }
    if trimmed.contains('\\') || trimmed.contains('\0') || trimmed.starts_with('/') {
        return Err("Skill paths must be relative paths inside the plugin folder.".into());
    }
    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() > MAX_UI_PATH_DEPTH {
        return Err(format!("A skill path can be at most {MAX_UI_PATH_DEPTH} folders deep."));
    }
    for part in &parts {
        if part.is_empty() || *part == "." || *part == ".." {
            return Err("Skill paths cannot contain empty, . or .. segments.".into());
        }
        let mut chars = part.chars();
        let Some(first) = chars.next() else {
            return Err("A skill path has an empty segment.".into());
        };
        if !(first.is_ascii_alphanumeric() || first == '_') {
            return Err("Each skill path segment must start with a letter, digit or underscore.".into());
        }
        if !chars.all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '.' | '-')) {
            return Err("Skill paths can contain only letters, digits, dots, underscores and hyphens.".into());
        }
    }
    if !parts.last().unwrap_or(&"").to_ascii_lowercase().ends_with(".md") {
        return Err("Skill files must end in .md.".into());
    }
    Ok(trimmed.to_string())
}

/// Read a local plugin's declared skill markdown files with size and containment guards.
#[tauri::command]
pub fn read_local_plugin_skills(plugin_dir: String, skills: Vec<String>) -> Result<Vec<PluginSkillFile>, String> {
    let trimmed_dir = plugin_dir.trim();
    if trimmed_dir.is_empty() {
        return Err("A plugin folder path is required.".into());
    }
    let expanded = crate::expand_repo_path(trimmed_dir).map_err(|_| format!("Folder not found: {trimmed_dir}"))?;
    let root = fs::canonicalize(&expanded).map_err(|_| format!("Folder not found: {trimmed_dir}"))?;
    if !root.is_dir() {
        return Err(format!("Not a folder: {trimmed_dir}"));
    }
    if skills.is_empty() {
        return Err("The plugin does not declare any skill files.".into());
    }
    if skills.len() > MAX_SKILL_FILES {
        return Err(format!("A plugin can declare at most {MAX_SKILL_FILES} skill files."));
    }
    let mut out = Vec::with_capacity(skills.len());
    let mut total: usize = 0;
    for raw in skills {
        let path = validate_skill_path(&raw)?;
        let canonical = fs::canonicalize(root.join(&path))
            .map_err(|_| format!("The skill file {path} was not found in the plugin folder."))?;
        if !canonical.starts_with(&root) {
            return Err("The skill file must stay inside the plugin folder.".into());
        }
        let meta = fs::metadata(&canonical).map_err(|_| format!("The skill file {path} is not readable."))?;
        if !meta.is_file() {
            return Err(format!("The skill file {path} is not a file."));
        }
        if meta.len() > MAX_SKILL_FILE_BYTES {
            return Err(format!("The skill file {path} is larger than 8 KB."));
        }
        let bytes = fs::read(&canonical).map_err(|_| format!("The skill file {path} is not readable."))?;
        if bytes.contains(&0) {
            return Err(format!("The skill file {path} is not plain text."));
        }
        let text = String::from_utf8(bytes).map_err(|_| format!("The skill file {path} is not valid UTF-8 text."))?;
        total += text.len();
        if total > MAX_SKILL_TOTAL_BYTES {
            return Err("Plugin skills are larger than 40 KB in total.".into());
        }
        out.push(PluginSkillFile { path, text });
    }
    Ok(out)
}

fn make_token(root: &Path, ui: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(root.to_string_lossy().as_bytes());
    hasher.update([0]);
    hasher.update(ui.as_bytes());
    let digest = hasher.finalize();
    hex_prefix(&digest, 16)
}

fn hex_prefix(bytes: &[u8], count: usize) -> String {
    let mut out = String::with_capacity(count * 2);
    for byte in bytes.iter().take(count) {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Canonicalize and register a local plugin's UI entry, returning the isolated URL the workbench loads.
pub fn prepare_local_plugin_ui(plugin_dir: &str, ui: &str) -> Result<PluginUiTarget, String> {
    let trimmed_dir = plugin_dir.trim();
    if trimmed_dir.is_empty() {
        return Err("A plugin folder path is required.".into());
    }
    let expanded = crate::expand_repo_path(trimmed_dir).map_err(|_| format!("Folder not found: {trimmed_dir}"))?;
    let root = fs::canonicalize(&expanded).map_err(|_| format!("Folder not found: {trimmed_dir}"))?;
    if !root.is_dir() {
        return Err(format!("Not a folder: {trimmed_dir}"));
    }
    let ui = validate_ui_entry(ui)?;
    let entry_path = root.join(&ui);
    let entry = fs::canonicalize(&entry_path)
        .map_err(|_| format!("The interface file {ui} was not found in the plugin folder."))?;
    if !entry.starts_with(&root) {
        return Err("The interface file must stay inside the plugin folder.".into());
    }
    let meta = fs::metadata(&entry).map_err(|_| format!("The interface file {ui} is not readable."))?;
    if !meta.is_file() {
        return Err(format!("The interface file {ui} is not a file."));
    }
    if meta.len() > MAX_UI_FILE_BYTES {
        return Err("The interface HTML file is larger than 2 MB.".into());
    }
    let dir = entry
        .parent()
        .ok_or_else(|| "The interface file has no parent folder.".to_string())?
        .to_path_buf();
    if !dir.starts_with(&root) {
        return Err("The interface folder must stay inside the plugin folder.".into());
    }
    let entry_name = entry
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "The interface file name is not valid UTF-8.".to_string())?
        .to_string();
    let token = make_token(&root, &ui);
    if let Ok(mut roots) = ui_roots().lock() {
        if roots.len() >= 64 && !roots.contains_key(&token) {
            roots.clear();
        }
        roots.insert(token.clone(), UiRoot { dir, entry: entry_name.clone() });
    }
    let url = if cfg!(target_os = "windows") {
        format!("http://{PLUGIN_UI_SCHEME}.localhost/{token}/{entry_name}")
    } else {
        format!("{PLUGIN_UI_SCHEME}://localhost/{token}/{entry_name}")
    };
    Ok(PluginUiTarget { url })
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

fn safe_relative_path(raw: &str) -> Option<String> {
    if raw.is_empty() {
        return None;
    }
    if raw.contains('\\') || raw.contains('\0') {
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
    if parts.is_empty() || parts.len() > 8 {
        return None;
    }
    Some(parts.join("/"))
}

pub(crate) fn content_type_for(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" | "cjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "wasm" => "application/wasm",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

pub(crate) fn response_with(
    status: StatusCode,
    content_type: &'static str,
    body: Vec<u8>,
    html_csp: Option<&str>,
) -> Response<Vec<u8>> {
    let mut builder = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "no-store");
    if let Some(csp) = html_csp {
        builder = builder.header(header::CONTENT_SECURITY_POLICY, csp);
    }
    builder.body(body).unwrap_or_else(|_| Response::new(Vec::new()))
}

pub(crate) fn error_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    response_with(status, "text/plain; charset=utf-8", message.as_bytes().to_vec(), None)
}

fn ui_csp(token: &str) -> String {
    let origin = if cfg!(target_os = "windows") {
        "http://lantern-plugin.localhost"
    } else {
        "lantern-plugin://localhost"
    };
    let scope = format!("{origin}/{token}/");
    let asset_frames = if cfg!(target_os = "windows") {
        "http://lantern-asset.localhost"
    } else {
        "lantern-asset:"
    };
    format!(
        "default-src 'none'; script-src {scope}; style-src {scope} 'unsafe-inline'; img-src {scope} data: blob:; font-src {scope} data:; connect-src 'none'; frame-src {asset_frames}; object-src 'none'; base-uri 'none'; form-action 'none'"
    )
}

fn serve_ui_file(token: &str, rel_raw: &str) -> Response<Vec<u8>> {
    let root = match ui_roots().lock() {
        Ok(roots) => roots.get(token).cloned(),
        Err(_) => None,
    };
    let Some(root) = root else {
        return error_response(StatusCode::NOT_FOUND, "Plugin interface not registered.");
    };
    let relative = if rel_raw.trim_matches('/').is_empty() {
        root.entry.clone()
    } else {
        let Some(relative) = safe_relative_path(rel_raw.trim_start_matches('/')) else {
            return error_response(StatusCode::BAD_REQUEST, "Invalid plugin interface path.");
        };
        relative
    };
    let candidate = root.dir.join(&relative);
    let Ok(canonical) = fs::canonicalize(&candidate) else {
        return error_response(StatusCode::NOT_FOUND, "Plugin interface file not found.");
    };
    if !canonical.starts_with(&root.dir) {
        return error_response(StatusCode::FORBIDDEN, "Plugin interface file is outside its folder.");
    }
    let meta = match fs::metadata(&canonical) {
        Ok(meta) if meta.is_file() => meta,
        _ => return error_response(StatusCode::NOT_FOUND, "Plugin interface file not found."),
    };
    if meta.len() > MAX_UI_FILE_BYTES {
        return error_response(StatusCode::PAYLOAD_TOO_LARGE, "Plugin interface file is larger than 2 MB.");
    }
    let bytes = match fs::read(&canonical) {
        Ok(bytes) => bytes,
        Err(_) => return error_response(StatusCode::NOT_FOUND, "Plugin interface file not readable."),
    };
    let content_type = content_type_for(&canonical);
    let csp = if content_type.starts_with("text/html") { Some(ui_csp(token)) } else { None };
    response_with(StatusCode::OK, content_type, bytes, csp.as_deref())
}

/// Tauri custom-protocol handler for plugin interface files.
pub fn handle_protocol_request(request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let method = request.method().as_str();
    if method != "GET" && method != "HEAD" {
        return error_response(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed.");
    }
    let path = request.uri().path();
    let trimmed = path.trim_start_matches('/');
    let mut parts = trimmed.splitn(2, '/');
    let token = percent_decode(parts.next().unwrap_or("")).unwrap_or_default();
    let rel = parts.next().unwrap_or("");
    if token.is_empty() {
        return error_response(StatusCode::NOT_FOUND, "Plugin interface not found.");
    }
    serve_ui_file(&token, rel)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TempPlugin {
        root: PathBuf,
    }

    impl TempPlugin {
        fn new(label: &str) -> Self {
            let unique = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|value| value.as_nanos())
                .unwrap_or(0);
            let root = std::env::temp_dir().join(format!("lantern-ui-{label}-{}-{unique}", std::process::id()));
            fs::create_dir_all(root.join("ui")).unwrap();
            Self { root }
        }
    }

    impl Drop for TempPlugin {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn validates_ui_entry_paths() {
        assert_eq!(validate_ui_entry("index.html").unwrap(), "index.html");
        assert_eq!(validate_ui_entry("ui/index.html").unwrap(), "ui/index.html");
        assert_eq!(validate_ui_entry("ui/v2/canvas-main.html").unwrap(), "ui/v2/canvas-main.html");
        for bad in ["", "ui/app.js", "/ui/index.html", "../index.html", "ui/../index.html", "ui//index.html", "a/b/c/d/e.html", "ui\\index.html", "ui/in dex.html", "ui/.index.html"] {
            assert!(validate_ui_entry(bad).is_err(), "expected rejection for {bad:?}");
        }
    }

    #[test]
    fn registers_and_serves_ui_files_with_csp() {
        let plugin = TempPlugin::new("serve");
        fs::write(plugin.root.join("ui/index.html"), "<!doctype html><title>Canvas</title>").unwrap();
        fs::write(plugin.root.join("ui/app.js"), "console.log('canvas');").unwrap();
        fs::write(plugin.root.join("plugin.json"), "{}").unwrap();
        let root = fs::canonicalize(&plugin.root).unwrap();
        let target = prepare_local_plugin_ui(root.to_str().unwrap(), "ui/index.html").unwrap();
        assert!(target.url.starts_with(&format!("{PLUGIN_UI_SCHEME}://localhost/")));
        assert!(target.url.ends_with("/index.html"));
        let token = target.url.trim_start_matches(&format!("{PLUGIN_UI_SCHEME}://localhost/")).trim_end_matches("/index.html").to_string();
        let html = serve_ui_file(&token, "index.html");
        assert_eq!(html.status(), StatusCode::OK);
        assert_eq!(html.headers().get(header::CONTENT_TYPE).unwrap(), "text/html; charset=utf-8");
        let csp = html.headers().get(header::CONTENT_SECURITY_POLICY).unwrap().to_str().unwrap().to_string();
        assert!(csp.contains("connect-src 'none'"));
        assert!(csp.contains(&format!("script-src lantern-plugin://localhost/{token}/")));
        let js = serve_ui_file(&token, "app.js");
        assert_eq!(js.status(), StatusCode::OK);
        assert!(js.headers().get(header::CONTENT_SECURITY_POLICY).is_none());
        assert_eq!(js.headers().get(header::CONTENT_TYPE).unwrap(), "text/javascript; charset=utf-8");
    }

    #[test]
    fn blocks_missing_files_traversal_and_unknown_tokens() {
        let plugin = TempPlugin::new("guard");
        fs::write(plugin.root.join("ui/index.html"), "<!doctype html>").unwrap();
        fs::write(plugin.root.join("secret.txt"), "outside the ui folder").unwrap();
        let root = fs::canonicalize(&plugin.root).unwrap();
        let target = prepare_local_plugin_ui(root.to_str().unwrap(), "ui/index.html").unwrap();
        let token = target.url.trim_start_matches(&format!("{PLUGIN_UI_SCHEME}://localhost/")).trim_end_matches("/index.html").to_string();
        assert_eq!(serve_ui_file(&token, "../secret.txt").status(), StatusCode::BAD_REQUEST);
        assert_eq!(serve_ui_file(&token, "%2e%2e/secret.txt").status(), StatusCode::BAD_REQUEST);
        assert_eq!(serve_ui_file(&token, "missing.js").status(), StatusCode::NOT_FOUND);
        assert_eq!(serve_ui_file("unknown-token", "index.html").status(), StatusCode::NOT_FOUND);
        let missing = prepare_local_plugin_ui(root.to_str().unwrap(), "ui/missing.html").unwrap_err();
        assert!(missing.contains("was not found"));
        assert!(prepare_local_plugin_ui(root.to_str().unwrap(), "../plugin.json").is_err());
    }

    #[test]
    fn validates_and_reads_plugin_skills_with_limits() {
        assert_eq!(validate_skill_path("skills/flow/SKILL.md").unwrap(), "skills/flow/SKILL.md");
        for bad in ["", "skills/main.js", "/skills/SKILL.md", "../SKILL.md", "skills/../SKILL.md", "skills/SKILL.md.txt", "a/b/c/d/e.md", "skills\\SKILL.md"] {
            assert!(validate_skill_path(bad).is_err(), "expected rejection for {bad:?}");
        }
        let plugin = TempPlugin::new("skills");
        fs::create_dir_all(plugin.root.join("skills/flow")).unwrap();
        fs::write(plugin.root.join("skills/flow/SKILL.md"), "---\nname: flow\ndescription: Use the canvas\n---\n# Flow\n").unwrap();
        fs::write(plugin.root.join("outside.md"), "secret").unwrap();
        let root = fs::canonicalize(&plugin.root).unwrap();
        let files = read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["skills/flow/SKILL.md".into()]).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].path, "skills/flow/SKILL.md");
        assert!(files[0].text.contains("name: flow"));
        let missing = read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["skills/none.md".into()]).unwrap_err();
        assert!(missing.contains("was not found"));
        let traversal = read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["../outside.md".into()]).unwrap_err();
        assert!(traversal.contains("relative") || traversal.contains(".."));
        fs::write(plugin.root.join("skills/big.md"), "x".repeat(8 * 1024 + 1)).unwrap();
        assert!(read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["skills/big.md".into()]).unwrap_err().contains("8 KB"));
        fs::write(plugin.root.join("skills/one.md"), "x".repeat(7000)).unwrap();
        fs::write(plugin.root.join("skills/two.md"), "x".repeat(7000)).unwrap();
        assert_eq!(read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["skills/one.md".into(), "skills/two.md".into()]).unwrap().len(), 2);
        let mut many = Vec::new();
        for index in 0..6 {
            let name = format!("skills/many-{index}.md");
            fs::write(plugin.root.join(&name), "x".repeat(7000)).unwrap();
            many.push(name);
        }
        assert!(read_local_plugin_skills(root.to_string_lossy().to_string(), many).unwrap_err().contains("40 KB"));
        fs::write(plugin.root.join("skills/bin.md"), [0u8, 1, 2]).unwrap();
        assert!(read_local_plugin_skills(root.to_string_lossy().to_string(), vec!["skills/bin.md".into()]).unwrap_err().contains("plain text"));
        let empty = read_local_plugin_skills(root.to_string_lossy().to_string(), vec![]).unwrap_err();
        assert!(empty.contains("does not declare"));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinks_that_leave_the_ui_folder() {
        use std::os::unix::fs::symlink;
        let plugin = TempPlugin::new("symlink");
        fs::write(plugin.root.join("ui/index.html"), "<!doctype html>").unwrap();
        let outside = plugin.root.join("outside.txt");
        fs::write(&outside, "secret").unwrap();
        symlink(&outside, plugin.root.join("ui/leak.txt")).unwrap();
        let root = fs::canonicalize(&plugin.root).unwrap();
        let target = prepare_local_plugin_ui(root.to_str().unwrap(), "ui/index.html").unwrap();
        let token = target.url.trim_start_matches(&format!("{PLUGIN_UI_SCHEME}://localhost/")).trim_end_matches("/index.html").to_string();
        assert_eq!(serve_ui_file(&token, "leak.txt").status(), StatusCode::FORBIDDEN);
    }
}
