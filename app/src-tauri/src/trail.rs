use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

const DEFAULT_TRAIL_PACKAGE: &str = "@trailhq/trail-code@0.32.0";

static TOOLS_DIR: OnceLock<PathBuf> = OnceLock::new();
static ENSURE_LOCK: Mutex<()> = Mutex::new(());

pub(crate) fn init_tools_dir(path: PathBuf) {
    let _ = TOOLS_DIR.set(path);
}

pub(crate) fn tools_dir() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("LANTERN_TRAIL_TOOLS_DIR") {
        let text = explicit.to_string_lossy().trim().to_string();
        if !text.is_empty() {
            return Some(PathBuf::from(text));
        }
    }
    TOOLS_DIR.get().cloned()
}

pub(crate) fn managed_trail_bin() -> Option<PathBuf> {
    tools_dir().map(|dir| dir.join("node_modules").join(".bin").join("trail"))
}

fn trail_package() -> String {
    std::env::var("LANTERN_TRAIL_PACKAGE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_TRAIL_PACKAGE.to_string())
}

fn tail(text: &str, max_chars: usize) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if compact.chars().count() <= max_chars {
        return compact;
    }
    let suffix: String = compact.chars().rev().take(max_chars).collect::<Vec<_>>().into_iter().rev().collect();
    format!("…{suffix}")
}

fn resolve_npm() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("LANTERN_NPM_BIN") {
        let candidate = PathBuf::from(explicit);
        if crate::is_executable_file(&candidate) {
            return Some(candidate);
        }
    }
    let mut candidates: Vec<PathBuf> = crate::path_dirs().iter().map(|dir| dir.join("npm")).collect();
    candidates.extend(crate::extra_bin_dirs().iter().map(|dir| dir.join("npm")));
    candidates.into_iter().find(|candidate| crate::is_executable_file(candidate))
}

fn node_env_with_path(bin: &Path) -> Option<String> {
    let mut parts: Vec<PathBuf> = Vec::new();
    if let Some(parent) = bin.parent() {
        parts.push(parent.to_path_buf());
    }
    parts.extend(crate::path_dirs());
    parts.extend(crate::extra_bin_dirs());
    std::env::join_paths(parts).ok().map(|value| value.to_string_lossy().to_string())
}

fn install_trail(tools: &Path) -> Result<(), String> {
    let npm = resolve_npm().ok_or_else(|| {
        "Trail is not installed and npm was not found, so Lantern cannot install it automatically. Install Node.js/npm and try again.".to_string()
    })?;
    fs::create_dir_all(tools).map_err(|error| format!("Could not create the Trail tools folder: {error}"))?;
    let package = trail_package();
    let mut command = Command::new(&npm);
    command
        .args([
            "install",
            "--prefix",
            &tools.to_string_lossy(),
            "--no-audit",
            "--no-fund",
            "--loglevel=error",
            &package,
        ])
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0");
    if let Some(path) = node_env_with_path(&npm) {
        command.env("PATH", path);
    }
    let output = command.output().map_err(|error| format!("Could not start npm to install Trail: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let detail = if !stderr.trim().is_empty() { stderr } else { stdout };
        return Err(format!("Trail installation failed ({package}): {}", tail(&detail, 400)));
    }
    let installed = tools.join("node_modules").join(".bin").join("trail");
    if !crate::is_executable_file(&installed) {
        return Err("npm finished but the Trail executable was not created.".into());
    }
    Ok(())
}

fn code_map_ready(root: &Path) -> bool {
    let wiring = root.join(".trail").join("cache").join(".graph").join("wiring.json");
    let Ok(raw) = fs::read(&wiring) else { return false };
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(&raw) else { return false };
    value
        .get("nodes")
        .and_then(serde_json::Value::as_array)
        .map(|nodes| !nodes.is_empty())
        .unwrap_or(false)
}

fn prepare_trail_layout(root: &Path) -> Result<(), String> {
    let trail_dir = root.join(".trail");
    let cache_dir = trail_dir.join("cache");
    if !cache_dir.is_dir() {
        fs::create_dir_all(&cache_dir).map_err(|error| format!("Could not create .trail/cache: {error}"))?;
    }
    let gitignore = trail_dir.join(".gitignore");
    if !gitignore.exists() {
        fs::write(&gitignore, "cache/\n").map_err(|error| format!("Could not write .trail/.gitignore: {error}"))?;
    }
    Ok(())
}

pub(crate) fn run_trail_build(trail: &Path, root: &Path) -> Result<(), String> {
    prepare_trail_layout(root)?;
    let output = Command::new(trail)
        .arg("build")
        .current_dir(root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", crate::env_with_trail_path(trail))
        .output()
        .map_err(|error| format!("Could not start trail build: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let detail = if !stderr.trim().is_empty() { stderr } else { stdout };
        return Err(format!("trail build failed: {}", tail(&detail, 400)));
    }
    if !code_map_ready(root) {
        return Err("trail build finished without writing a readable .trail/cache/.graph/wiring.json.".into());
    }
    Ok(())
}

/// Guarantees a Trail binary (installing one into the app tools folder when missing) and a readable code map.
pub(crate) fn ensure_trail_ready(root: &Path) -> Result<PathBuf, String> {
    let _guard = ENSURE_LOCK.lock().map_err(|_| "Trail setup lock poisoned".to_string())?;
    let trail = match crate::resolve_trail() {
        Some(trail) => trail,
        None => {
            let tools = tools_dir().ok_or_else(|| {
                "Trail CLI is not installed and Lantern has no tools folder to install it into.".to_string()
            })?;
            install_trail(&tools)?;
            crate::resolve_trail().ok_or_else(|| "Trail was installed but its executable could not be found.".to_string())?
        }
    };
    if !code_map_ready(root) {
        run_trail_build(&trail, root)?;
    }
    Ok(trail)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trail_package_default_is_pinned() {
        assert_eq!(trail_package(), "@trailhq/trail-code@0.32.0");
    }

    #[test]
    fn code_map_ready_rejects_missing_or_invalid_graph() {
        let root = std::env::temp_dir().join(format!("lantern-trail-ready-{}-{}", std::process::id(), crate::now_millis()));
        let wiring = root.join(".trail").join("cache").join(".graph").join("wiring.json");
        assert!(!code_map_ready(&root));
        fs::create_dir_all(wiring.parent().unwrap()).unwrap();
        fs::write(&wiring, "not json").unwrap();
        assert!(!code_map_ready(&root));
        fs::write(&wiring, r#"{"nodes":[],"edges":[]}"#).unwrap();
        assert!(!code_map_ready(&root));
        fs::write(&wiring, r#"{"nodes":[{"id":"a"}],"edges":[]}"#).unwrap();
        assert!(code_map_ready(&root));
        let _ = fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[test]
    fn run_trail_build_prepares_trail_layout_for_a_new_repo() {
        use std::os::unix::fs::PermissionsExt;
        let root = std::env::temp_dir().join(format!("lantern-trail-build-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&root).unwrap();
        let script = root.join("fake-trail.sh");
        fs::write(
            &script,
            "#!/bin/sh\nmkdir -p .trail/cache/.graph\nprintf '{\"nodes\":[{\"id\":\"app/a.py\"}],\"edges\":[]}' > .trail/cache/.graph/wiring.json\n",
        )
        .unwrap();
        let mut perms = fs::metadata(&script).unwrap().permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&script, perms).unwrap();
        run_trail_build(&script, &root).expect("fake trail build should succeed");
        assert!(code_map_ready(&root), "wiring should be written under .trail/cache");
        assert!(root.join(".trail").join(".gitignore").is_file());
        assert!(!root.join("graft").exists(), "must not fall back to legacy graft/ layout");
        let _ = fs::remove_dir_all(root);
    }
}
