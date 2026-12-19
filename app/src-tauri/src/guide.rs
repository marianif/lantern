use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MAX_PROMPT_BYTES: usize = 120_000;
const DEFAULT_TIMEOUT_SECS: u64 = 120;
const MAX_ERROR_CHARS: usize = 700;

const GUIDE_SCHEMA: &str = r#"{
  "type": "object",
  "properties": {
    "claims": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "text": { "type": "string" },
          "anchors": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "path": { "type": "string" },
                "startLine": { "type": "integer" },
                "endLine": { "type": "integer" }
              },
              "required": ["path", "startLine", "endLine"],
              "additionalProperties": false
            }
          }
        },
        "required": ["text", "anchors"],
        "additionalProperties": false
      }
    }
  },
  "required": ["claims"],
  "additionalProperties": false
}"#;

fn resolve_guide_bin() -> Result<PathBuf, String> {
    if let Some(explicit) = std::env::var_os("LANTERN_GUIDE_BIN") {
        let candidate = PathBuf::from(explicit);
        if crate::is_executable_file(&candidate) {
            return Ok(candidate);
        }
        return Err("LANTERN_GUIDE_BIN does not point to an executable file.".into());
    }
    let mut dirs = crate::extra_bin_dirs();
    dirs.extend(crate::path_dirs());
    for dir in dirs {
        let candidate = dir.join("codex");
        if crate::is_executable_file(&candidate) {
            return Ok(candidate);
        }
    }
    Err("Local guide unavailable: Codex CLI not found on PATH. Install codex or set LANTERN_GUIDE_BIN.".into())
}

fn guide_env_path(bin: &PathBuf) -> String {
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

fn trim_error(input: &str) -> String {
    let cleaned: String = input
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
    if cleaned.chars().count() > MAX_ERROR_CHARS {
        cleaned.chars().take(MAX_ERROR_CHARS).collect::<String>() + "…"
    } else {
        cleaned
    }
}

fn timeout_from_env() -> Duration {
    let seconds = std::env::var("LANTERN_GUIDE_TIMEOUT_SECS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .filter(|value| *value >= 1 && *value <= 600)
        .unwrap_or(DEFAULT_TIMEOUT_SECS);
    Duration::from_secs(seconds)
}

fn now_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0)
}

fn cleanup_dir(dir: &PathBuf) {
    let _ = fs::remove_dir_all(dir);
}

#[tauri::command]
pub fn guide_ask(repo_path: String, prompt: String) -> Result<String, String> {
    if prompt.trim().is_empty() {
        return Err("Ask a question first.".into());
    }
    if prompt.len() > MAX_PROMPT_BYTES {
        return Err("The bounded guide prompt is too large.".into());
    }
    let root = crate::expand_repo_path(&repo_path)?;
    let binary = resolve_guide_bin()?;
    let timeout = timeout_from_env();
    let work_dir = std::env::temp_dir().join(format!("lantern-guide-{}-{}", std::process::id(), now_nanos()));
    fs::create_dir_all(&work_dir).map_err(|error| format!("Could not create guide temp dir: {error}"))?;
    let schema_path = work_dir.join("schema.json");
    let output_path = work_dir.join("answer.json");
    if let Err(error) = fs::write(&schema_path, GUIDE_SCHEMA) {
        cleanup_dir(&work_dir);
        return Err(format!("Could not write guide schema: {error}"));
    }

    let mut command = Command::new(&binary);
    command
        .args([
            "exec",
            "--sandbox",
            "read-only",
            "--skip-git-repo-check",
            "--ephemeral",
            "--color",
            "never",
        ])
        .arg("-C")
        .arg(&root)
        .arg("--output-schema")
        .arg(&schema_path)
        .arg("-o")
        .arg(&output_path)
        .arg("-")
        .current_dir(&root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", guide_env_path(&binary))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            cleanup_dir(&work_dir);
            return Err(format!("Could not start local guide: {error}"));
        }
    };

    if let Some(mut stdin) = child.stdin.take() {
        if let Err(error) = stdin.write_all(prompt.as_bytes()) {
            let _ = child.kill();
            let _ = child.wait();
            cleanup_dir(&work_dir);
            return Err(format!("Could not send prompt to local guide: {error}"));
        }
    }

    let mut stdout_pipe = child.stdout.take();
    let stdout_handle = thread::spawn(move || {
        let mut text = String::new();
        if let Some(pipe) = stdout_pipe.as_mut() {
            let _ = pipe.read_to_string(&mut text);
        }
        text
    });
    let mut stderr_pipe = child.stderr.take();
    let stderr_handle = thread::spawn(move || {
        let mut text = String::new();
        if let Some(pipe) = stderr_pipe.as_mut() {
            let _ = pipe.read_to_string(&mut text);
        }
        text
    });

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {
                if started.elapsed() > timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                thread::sleep(Duration::from_millis(100));
            }
            Err(_) => break None,
        }
    };
    let stdout = stdout_handle.join().unwrap_or_default();
    let stderr = stderr_handle.join().unwrap_or_default();

    let result = match status {
        None => Err(format!(
            "Local guide timed out after {}s without returning an answer.",
            timeout.as_secs()
        )),
        Some(status) if !status.success() => {
            let detail = if !stderr.trim().is_empty() { stderr } else { stdout };
            let trimmed = trim_error(&detail);
            Err(if trimmed.is_empty() {
                "Local guide failed without an error message.".into()
            } else {
                format!("Local guide failed: {trimmed}")
            })
        }
        Some(_) => {
            let answer = fs::read_to_string(&output_path).map(|text| text.trim().to_string());
            match answer {
                Ok(text) if !text.is_empty() => Ok(text),
                Ok(_) => {
                    let fallback = stdout.trim();
                    if fallback.is_empty() {
                        Err("Local guide returned no answer.".into())
                    } else {
                        Ok(fallback.to_string())
                    }
                }
                Err(_) => Err("Local guide returned no answer.".into()),
            }
        }
    };
    cleanup_dir(&work_dir);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    static ENV_LOCK: Mutex<()> = Mutex::new(());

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

    #[test]
    fn guide_schema_is_valid_json() {
        let value: serde_json::Value = serde_json::from_str(GUIDE_SCHEMA).expect("schema json");
        assert_eq!(value["required"][0], "claims");
        assert_eq!(value["properties"]["claims"]["items"]["required"][1], "anchors");
    }

    #[test]
    fn trim_error_collapses_lines_and_bounds_length() {
        assert_eq!(trim_error("\n  first line\n\nsecond\tline  \n"), "first line · second\tline");
        let long = "x".repeat(MAX_ERROR_CHARS + 50);
        assert!(trim_error(&long).ends_with('…'));
        assert!(trim_error(&long).chars().count() <= MAX_ERROR_CHARS + 1);
    }

    #[test]
    #[cfg(unix)]
    fn guide_ask_invokes_local_binary_and_reads_output_schema_file() {
        let _guard = ENV_LOCK.lock().unwrap();
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        let tmp = std::env::temp_dir().join(format!("lantern-guide-test-{}-{}", std::process::id(), now_nanos()));
        fs::create_dir_all(&tmp).unwrap();
        let script = write_script(
            &tmp,
            "fake-codex.sh",
            r#"#!/bin/sh
out=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "-o" ]; then out="$arg"; fi
  prev="$arg"
done
cat >/dev/null
printf '%s' '{"claims":[{"text":"Anchored test claim.","anchors":[{"path":"app/src/App.tsx","startLine":1,"endLine":5}]}]}' > "$out"
"#,
        );
        unsafe {
            std::env::set_var("LANTERN_GUIDE_BIN", &script);
            std::env::set_var("LANTERN_GUIDE_TIMEOUT_SECS", "10");
        }
        let answer = guide_ask(repo.to_string_lossy().to_string(), "Why this file?".into());
        unsafe {
            std::env::remove_var("LANTERN_GUIDE_BIN");
            std::env::remove_var("LANTERN_GUIDE_TIMEOUT_SECS");
        }
        cleanup_dir(&tmp);
        let answer = answer.expect("guide answer");
        assert!(answer.contains("Anchored test claim."));
    }

    #[test]
    #[cfg(unix)]
    fn guide_ask_reports_missing_binary_override() {
        let _guard = ENV_LOCK.lock().unwrap();
        let repo = crate::expand_repo_path("~/Developer/lantern").expect("repo");
        unsafe {
            std::env::set_var("LANTERN_GUIDE_BIN", "/nonexistent/lantern-fake-agent");
        }
        let result = guide_ask(repo.to_string_lossy().to_string(), "Question".into());
        unsafe {
            std::env::remove_var("LANTERN_GUIDE_BIN");
        }
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("LANTERN_GUIDE_BIN"));
    }
}
