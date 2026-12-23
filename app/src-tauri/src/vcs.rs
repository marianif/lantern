use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

const MAX_CHANGE_FILES: usize = 200;
const MAX_HISTORY_COMMITS: usize = 40;
const MAX_DIFF_CHARS: usize = 180_000;
const MAX_COMMIT_PATCH_CHARS: usize = 180_000;
const MAX_ADR_BODY_CHARS: usize = 4200;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChangeStats {
    pub files: usize,
    pub added: u32,
    pub removed: u32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub status: String,
    pub added: u32,
    pub removed: u32,
    pub diff: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChangeSet {
    pub repo_path: String,
    pub branch: Option<String>,
    pub files: Vec<ChangedFile>,
    pub stats: ChangeStats,
    pub fetched_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DecisionRecord {
    pub id: String,
    pub title: String,
    pub date: Option<String>,
    pub status: String,
    pub source: String,
    pub source_ref: String,
    pub quote: String,
    pub body: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommitSummary {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub subject: String,
    pub body: String,
    pub parents: Vec<String>,
    pub refs: Vec<String>,
    pub files: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HistoryData {
    pub decisions: Vec<DecisionRecord>,
    pub commits: Vec<CommitSummary>,
    pub generated_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileStat {
    pub path: String,
    pub old_path: Option<String>,
    pub status: String,
    pub added: u32,
    pub removed: u32,
    pub binary: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub subject: String,
    pub body: String,
    pub files: Vec<CommitFileStat>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CommitFileDiff {
    pub path: String,
    pub diff: String,
    pub binary: bool,
    pub truncated: bool,
}

fn truncate_chars(input: &str, max: usize) -> String {
    if input.chars().count() <= max {
        return input.to_string();
    }
    let mut out: String = input.chars().take(max).collect();
    out.push('…');
    out
}

fn run_git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .map_err(|error| format!("Could not run git: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() { "git command failed.".into() } else { stderr });
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn run_git_allow_failure(root: &Path, args: &[&str]) -> Option<String> {
    let output = Command::new("git").arg("-C").arg(root).args(args).output().ok()?;
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

fn count_patch_lines(diff: &str) -> (u32, u32) {
    let mut added = 0u32;
    let mut removed = 0u32;
    for line in diff.lines() {
        if line.starts_with("+++") || line.starts_with("---") {
            continue;
        }
        if line.starts_with('+') {
            added += 1;
        } else if line.starts_with('-') {
            removed += 1;
        }
    }
    (added, removed)
}

fn normalize_status(raw: &str) -> &'static str {
    let chars: Vec<char> = raw.chars().collect();
    let x = chars.first().copied().unwrap_or(' ');
    let y = chars.get(1).copied().unwrap_or(' ');
    if x == '?' && y == '?' {
        "untracked"
    } else if x == 'A' || y == 'A' {
        "added"
    } else if x == 'D' || y == 'D' {
        "deleted"
    } else if x == 'R' || y == 'R' {
        "renamed"
    } else if x == 'C' || y == 'C' {
        "copied"
    } else {
        "modified"
    }
}

fn change_set_cache() -> &'static Mutex<HashMap<String, (String, ChangeSet)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (String, ChangeSet)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

#[tauri::command]
pub(crate) async fn read_change_set(repo_path: String) -> Result<ChangeSet, String> {
    tauri::async_runtime::spawn_blocking(move || read_change_set_blocking(repo_path))
        .await
        .map_err(|error| format!("read_change_set failed: {error}"))?
}

pub(crate) fn read_change_set_blocking(repo_path: String) -> Result<ChangeSet, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let inside = run_git(&root, &["rev-parse", "--is-inside-work-tree"]);
    if inside.as_deref().map(str::trim) != Ok("true") {
        return Err("Not a git working tree. Change entry needs local git history.".into());
    }
    let branch = run_git(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|value| value.trim().to_string())
        .ok()
        .filter(|value| !value.is_empty() && value != "HEAD");
    let status = run_git(&root, &["status", "--porcelain=v1", "-uall"])?;
    let mut entries: Vec<(String, String)> = Vec::new();
    for line in status.lines() {
        if entries.len() >= MAX_CHANGE_FILES || line.len() < 4 {
            continue;
        }
        let status_code = &line[..2];
        let mut raw_path = line[3..].trim().to_string();
        if let Some((_, new_path)) = raw_path.split_once(" -> ") {
            raw_path = new_path.trim().to_string();
        }
        let path = raw_path.trim_matches('"').to_string();
        if path.is_empty() || path.contains("..") {
            continue;
        }
        entries.push((path, normalize_status(status_code).to_string()));
    }
    let head = run_git(&root, &["rev-parse", "HEAD"])
        .map(|value| value.trim().to_string())
        .unwrap_or_default();
    let mut cache_key = format!("{branch:?}|{head}|{status}");
    for (path, _) in &entries {
        let meta = fs::metadata(root.join(path)).ok();
        let mtime = meta
            .as_ref()
            .and_then(|item| item.modified().ok())
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|span| span.as_nanos())
            .unwrap_or(0);
        let len = meta.as_ref().map(|item| item.len()).unwrap_or(0);
        #[cfg(unix)]
        let extra = {
            use std::os::unix::fs::MetadataExt;
            meta.as_ref()
                .map(|item| format!(":{}:{}", item.ctime(), item.ctime_nsec() as i64))
                .unwrap_or_default()
        };
        #[cfg(not(unix))]
        let extra = String::new();
        cache_key.push_str(&format!("|{path}:{mtime}:{len}{extra}"));
    }
    let repo_key = root.to_string_lossy().to_string();
    if let Ok(cache) = change_set_cache().lock() {
        if let Some((key, cached)) = cache.get(&repo_key) {
            if key == &cache_key {
                let mut copy = cached.clone();
                copy.fetched_at = crate::now_millis();
                return Ok(copy);
            }
        }
    }
    let mut files: Vec<ChangedFile> = Vec::new();
    for (path, normalized) in entries {
        let diff = if normalized == "untracked" {
            let absolute = root.join(&path);
            run_git_allow_failure(
                &root,
                &[
                    "diff",
                    "--no-index",
                    "--no-color",
                    "--",
                    "/dev/null",
                    &absolute.to_string_lossy(),
                ],
            )
            .unwrap_or_default()
        } else {
            let mut value = run_git_allow_failure(&root, &["diff", "--no-color", "HEAD", "--", &path]).unwrap_or_default();
            if value.trim().is_empty() {
                value = run_git_allow_failure(&root, &["diff", "--no-color", "--cached", "--", &path]).unwrap_or_default();
            }
            value
        };
        let (added, removed) = count_patch_lines(&diff);
        files.push(ChangedFile {
            path,
            status: normalized,
            added,
            removed,
            diff: truncate_chars(&diff, MAX_DIFF_CHARS),
        });
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    let stats = ChangeStats {
        files: files.len(),
        added: files.iter().map(|file| file.added).sum(),
        removed: files.iter().map(|file| file.removed).sum(),
    };
    let change_set = ChangeSet {
        repo_path: repo_key.clone(),
        branch,
        files,
        stats,
        fetched_at: crate::now_millis(),
    };
    if let Ok(mut cache) = change_set_cache().lock() {
        if cache.len() >= 8 {
            cache.clear();
        }
        cache.insert(repo_key, (cache_key, change_set.clone()));
    }
    Ok(change_set)
}

fn strip_md(input: &str) -> String {
    input
        .replace("**", "")
        .replace("__", "")
        .replace('`', "")
        .lines()
        .map(str::trim)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

fn first_date(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    if bytes.len() < 10 {
        return None;
    }
    for i in 0..=bytes.len() - 10 {
        let w = &bytes[i..i + 10];
        let looks_like_date = w[0..4].iter().all(u8::is_ascii_digit)
            && w[4] == b'-'
            && w[5..7].iter().all(u8::is_ascii_digit)
            && w[7] == b'-'
            && w[8..10].iter().all(u8::is_ascii_digit);
        if looks_like_date {
            return Some(text[i..i + 10].to_string());
        }
    }
    None
}

fn parse_adr(path: &Path, root: &Path) -> Option<DecisionRecord> {
    let text = fs::read_to_string(path).ok()?;
    let rel = path.strip_prefix(root).ok()?.to_string_lossy().replace('\\', "/");
    let title = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("# ").map(|value| value.trim().to_string()))
        .unwrap_or_else(|| rel.clone());
    let status = text
        .lines()
        .find(|line| line.to_lowercase().contains("status:"))
        .map(|line| strip_md(line.split_once(':').map(|(_, value)| value).unwrap_or(line)))
        .unwrap_or_else(|| "recorded".into());
    let date = first_date(&text.lines().take(20).collect::<Vec<_>>().join("\n"));
    let mut decision_lines: Vec<&str> = Vec::new();
    let mut in_decision = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("## ") {
            if in_decision {
                break;
            }
            in_decision = trimmed.eq_ignore_ascii_case("## Decision")
                || trimmed.eq_ignore_ascii_case("## Decision record");
            continue;
        }
        if in_decision {
            decision_lines.push(line);
        }
    }
    let quote_source = if decision_lines.is_empty() {
        text.lines()
            .filter(|line| !line.trim_start().starts_with('#') && !line.contains("Status:") && !line.contains("Date:"))
            .take(14)
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        decision_lines.join("\n")
    };
    let quote = truncate_chars(&strip_md(&quote_source), 760);
    let stem = path.file_stem().map(|value| value.to_string_lossy().to_string()).unwrap_or_else(|| "adr".into());
    Some(DecisionRecord {
        id: format!("adr:{stem}"),
        title,
        date,
        status: truncate_chars(&status, 140),
        source: "adr".into(),
        source_ref: rel,
        quote,
        body: truncate_chars(&text, MAX_ADR_BODY_CHARS),
    })
}

fn read_decisions(root: &Path) -> Vec<DecisionRecord> {
    let dir = root.join("docs").join("adr");
    let Ok(entries) = fs::read_dir(&dir) else { return Vec::new() };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok().map(|item| item.path()))
        .filter(|path| path.extension().map(|ext| ext == "md").unwrap_or(false))
        .collect();
    files.sort();
    files.iter().filter_map(|path| parse_adr(path, root)).collect()
}

fn read_commits(root: &Path) -> Result<Vec<CommitSummary>, String> {
    let output = run_git(
        root,
        &[
            "log",
            "--branches",
            "--tags",
            "HEAD",
            "--topo-order",
            "--diff-merges=first-parent",
            &format!("-n{}", MAX_HISTORY_COMMITS),
            "--name-only",
            "--pretty=format:%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b%x1f%P%x1f%D%x1f",
        ],
    )?;
    let mut commits = Vec::new();
    for record in output.split('\u{1e}') {
        let record = record.trim_start_matches(['\r', '\n']);
        if record.trim().is_empty() {
            continue;
        }
        let parts: Vec<&str> = record.splitn(9, '\u{1f}').collect();
        if parts.len() < 9 {
            continue;
        }
        let mut files: Vec<String> = parts[8]
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(|line| line.to_string())
            .collect();
        files.sort();
        files.dedup();
        let parents: Vec<String> = parts[6]
            .split_whitespace()
            .map(|value| value.to_string())
            .collect();
        let refs: Vec<String> = parts[7]
            .split(',')
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(|value| value.to_string())
            .collect();
        commits.push(CommitSummary {
            hash: parts[0].trim().to_string(),
            short_hash: parts[1].trim().to_string(),
            author: parts[2].trim().to_string(),
            date: parts[3].trim().to_string(),
            subject: parts[4].trim().to_string(),
            body: parts[5].trim().to_string(),
            parents,
            refs,
            files,
        });
    }
    Ok(commits)
}

#[tauri::command]
pub(crate) async fn read_history(repo_path: String) -> Result<HistoryData, String> {
    tauri::async_runtime::spawn_blocking(move || read_history_blocking(repo_path))
        .await
        .map_err(|error| format!("read_history failed: {error}"))?
}

pub(crate) fn read_history_blocking(repo_path: String) -> Result<HistoryData, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let decisions = read_decisions(&root);
    let commits = read_commits(&root).unwrap_or_default();
    Ok(HistoryData { decisions, commits, generated_at: crate::now_millis() })
}

fn valid_hash(hash: &str) -> bool {
    (7..=40).contains(&hash.len()) && hash.chars().all(|ch| ch.is_ascii_hexdigit())
}

fn valid_rel_path(path: &str) -> bool {
    !path.is_empty()
        && !path.starts_with('/')
        && !path.contains('\0')
        && !path.contains('\n')
        && path.split('/').all(|segment| !segment.is_empty() && segment != "." && segment != "..")
}

#[derive(Clone, Debug, PartialEq)]
struct NameStatusEntry {
    path: String,
    old_path: Option<String>,
    status: String,
}

fn parse_name_status_z(raw: &str) -> Vec<NameStatusEntry> {
    let tokens: Vec<&str> = raw.split('\0').filter(|token| !token.is_empty()).collect();
    let mut entries = Vec::new();
    let mut index = 0;
    while index < tokens.len() {
        let code = tokens[index].chars().next().unwrap_or('M');
        let status = match code {
            'A' => "A",
            'D' => "D",
            'R' => "R",
            _ => "M",
        };
        if code == 'R' || code == 'C' {
            if index + 2 >= tokens.len() {
                break;
            }
            entries.push(NameStatusEntry {
                path: tokens[index + 2].to_string(),
                old_path: Some(tokens[index + 1].to_string()),
                status: if code == 'C' { "A".to_string() } else { status.to_string() },
            });
            index += 3;
        } else {
            if index + 1 >= tokens.len() {
                break;
            }
            entries.push(NameStatusEntry {
                path: tokens[index + 1].to_string(),
                old_path: None,
                status: status.to_string(),
            });
            index += 2;
        }
    }
    entries
}

fn parse_numstat_z(raw: &str) -> HashMap<String, (u32, u32, bool)> {
    let tokens: Vec<&str> = raw.split('\0').collect();
    let mut stats = HashMap::new();
    let mut index = 0;
    while index < tokens.len() {
        let token = tokens[index];
        if token.is_empty() {
            index += 1;
            continue;
        }
        let fields: Vec<&str> = token.split('\t').collect();
        if fields.len() < 3 {
            index += 1;
            continue;
        }
        let binary = fields[0] == "-" || fields[1] == "-";
        let added = fields[0].parse::<u32>().unwrap_or(0);
        let removed = fields[1].parse::<u32>().unwrap_or(0);
        let path = fields[2..].join("\t");
        if path.is_empty() && index + 2 < tokens.len() {
            stats.insert(tokens[index + 2].to_string(), (added, removed, binary));
            index += 3;
        } else if !path.is_empty() {
            stats.insert(path, (added, removed, binary));
            index += 1;
        } else {
            index += 1;
        }
    }
    stats
}

#[tauri::command]
pub(crate) async fn read_commit_detail(repo_path: String, hash: String) -> Result<CommitDetail, String> {
    tauri::async_runtime::spawn_blocking(move || read_commit_detail_blocking(repo_path, hash))
        .await
        .map_err(|error| format!("read_commit_detail failed: {error}"))?
}

pub(crate) fn read_commit_detail_blocking(repo_path: String, hash: String) -> Result<CommitDetail, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    if !valid_hash(&hash) {
        return Err("Invalid commit hash.".into());
    }
    let meta = run_git(&root, &["show", "-s", "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b", &hash])?;
    let parts: Vec<&str> = meta.splitn(6, '\u{1f}').collect();
    if parts.len() < 6 {
        return Err("Commit metadata could not be read.".into());
    }
    let numstat = run_git(
        &root,
        &["show", "--numstat", "--format=", "-M", "-m", "--first-parent", "-z", &hash],
    )
    .unwrap_or_default();
    let stats = parse_numstat_z(&numstat);
    let name_status = run_git(
        &root,
        &["show", "--name-status", "--format=", "-M", "-m", "--first-parent", "-z", &hash],
    )
    .unwrap_or_default();
    let mut files = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for entry in parse_name_status_z(&name_status) {
        let (added, removed, binary) = stats.get(&entry.path).copied().unwrap_or((0, 0, false));
        seen.push(entry.path.clone());
        files.push(CommitFileStat {
            path: entry.path,
            old_path: entry.old_path,
            status: entry.status,
            added,
            removed,
            binary,
        });
    }
    for (path, (added, removed, binary)) in stats {
        if seen.contains(&path) {
            continue;
        }
        files.push(CommitFileStat {
            path,
            old_path: None,
            status: "M".to_string(),
            added,
            removed,
            binary,
        });
    }
    Ok(CommitDetail {
        hash: parts[0].trim().to_string(),
        short_hash: parts[1].trim().to_string(),
        author: parts[2].trim().to_string(),
        date: parts[3].trim().to_string(),
        subject: parts[4].trim().to_string(),
        body: parts[5].trim().to_string(),
        files,
    })
}

#[tauri::command]
pub(crate) async fn read_commit_file_diff(
    repo_path: String,
    hash: String,
    path: String,
    old_path: Option<String>,
) -> Result<CommitFileDiff, String> {
    tauri::async_runtime::spawn_blocking(move || read_commit_file_diff_blocking(repo_path, hash, path, old_path))
        .await
        .map_err(|error| format!("read_commit_file_diff failed: {error}"))?
}

pub(crate) fn read_commit_file_diff_blocking(
    repo_path: String,
    hash: String,
    path: String,
    old_path: Option<String>,
) -> Result<CommitFileDiff, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    if !valid_hash(&hash) {
        return Err("Invalid commit hash.".into());
    }
    if !valid_rel_path(&path) {
        return Err("Invalid file path.".into());
    }
    if let Some(old) = old_path.as_deref() {
        if !valid_rel_path(old) {
            return Err("Invalid file path.".into());
        }
    }
    let mut args: Vec<&str> = vec![
        "show",
        "--format=",
        "--no-color",
        "--unified=3",
        "-M",
        "-m",
        "--first-parent",
        &hash,
        "--",
        &path,
    ];
    if let Some(old) = old_path.as_deref() {
        args.push(old);
    }
    let patch = run_git(&root, &args)?;
    let binary = patch.contains("Binary files ") || patch.contains("GIT binary patch");
    let truncated = patch.chars().count() > MAX_COMMIT_PATCH_CHARS;
    Ok(CommitFileDiff {
        path,
        diff: truncate_chars(&patch, MAX_COMMIT_PATCH_CHARS),
        binary,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn patch_line_counts_ignore_file_headers() {
        let diff = "--- a/x.py\n+++ b/x.py\n@@ -1,2 +1,3 @@\n-old\n+new\n+extra\n context\n";
        assert_eq!(count_patch_lines(diff), (2, 1));
    }

    #[test]
    fn status_normalization_and_hash_validation() {
        assert_eq!(normalize_status("??"), "untracked");
        assert_eq!(normalize_status(" M"), "modified");
        assert_eq!(normalize_status("A "), "added");
        assert_eq!(normalize_status("D "), "deleted");
        assert_eq!(normalize_status("R "), "renamed");
        assert!(valid_hash("04305d3"));
        assert!(valid_hash("04305d3deadbeef04305d3deadbeef04305d3d"));
        assert!(!valid_hash("nothex!"));
        assert!(!valid_hash("abc"));
    }

    #[test]
    fn first_date_finds_iso_dates() {
        assert_eq!(first_date("- **Date:** 2026-12-13\n"), Some("2026-12-13".into()));
        assert_eq!(first_date("no date here"), None);
    }

    #[test]
    fn parses_nul_separated_git_status_and_numstat() {
        let status = parse_name_status_z("M\0README.md\0R061\0src/old.py\0src/new.py\0A\0docs/new.md\0");
        assert_eq!(status.len(), 3);
        assert_eq!(status[1].status, "R");
        assert_eq!(status[1].old_path.as_deref(), Some("src/old.py"));
        assert_eq!(status[1].path, "src/new.py");
        let stats = parse_numstat_z("1\t0\tREADME.md\0" ) ;
        assert_eq!(stats.get("README.md"), Some(&(1, 0, false)));
        let rename_stats = parse_numstat_z("1\t1\t\0src/old.py\0src/new.py\0-\t-\tassets/hero.png\0");
        assert_eq!(rename_stats.get("src/new.py"), Some(&(1, 1, false)));
        assert_eq!(rename_stats.get("assets/hero.png"), Some(&(0, 0, true)));
        assert_eq!(stats.get("missing"), None);
    }

    #[test]
    fn rejects_unsafe_commit_paths() {
        assert!(valid_rel_path("src/app.py"));
        assert!(!valid_rel_path(""));
        assert!(!valid_rel_path("../secret"));
        assert!(!valid_rel_path("/etc/passwd"));
        assert!(!valid_rel_path("a/../b"));
        assert!(!valid_rel_path("a//b"));
        assert!(valid_rel_path("packages/binder/binder.py"));
    }

    fn run_fixture_git(root: &Path, args: &[&str]) {
        let status = Command::new("git")
            .arg("-C")
            .arg(root)
            .args(args)
            .status()
            .expect("git should run");
        assert!(status.success(), "git {:?} failed", args);
    }

    #[test]
    fn history_handles_branches_merges_renames_and_binary_files() {
        let root = std::env::temp_dir().join(format!("lantern-vcs-git-area-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("temp repo dir");
        run_fixture_git(&root, &["init", "-q", "-b", "main"]);
        run_fixture_git(&root, &["config", "user.email", "test@example.com"]);
        run_fixture_git(&root, &["config", "user.name", "Test"]);
        fs::write(root.join("app.py"), "alpha\nbeta\ngamma\ndelta\n").expect("write app.py");
        fs::write(root.join("hero.bin"), [0u8, 1, 2, 0, 3, 4]).expect("write binary");
        run_fixture_git(&root, &["add", "."]);
        run_fixture_git(&root, &["commit", "-qm", "init"]);

        run_fixture_git(&root, &["checkout", "-qb", "feature"]);
        fs::rename(root.join("app.py"), root.join("main.py")).expect("rename");
        fs::write(root.join("main.py"), "alpha\nBETA\ngamma\ndelta\n").expect("write renamed");
        run_fixture_git(&root, &["add", "-A"]);
        run_fixture_git(&root, &["commit", "-qm", "feat: rename app"]);

        run_fixture_git(&root, &["checkout", "-q", "main"]);
        fs::write(root.join("other.py"), "other = True\n").expect("write other.py");
        run_fixture_git(&root, &["add", "."]);
        run_fixture_git(&root, &["commit", "-qm", "feat: add other"]);
        run_fixture_git(&root, &["merge", "-q", "--no-ff", "feature", "-m", "Merge feature"]);
        run_fixture_git(&root, &["tag", "v1.0.0"]);

        fs::write(root.join("hero.bin"), [0u8, 9, 8, 0, 7, 6, 0]).expect("write binary update");
        run_fixture_git(&root, &["add", "."]);
        run_fixture_git(&root, &["commit", "-qm", "chore: update binary"]);

        run_fixture_git(&root, &["checkout", "-qb", "fix/unmerged"]);
        fs::write(root.join("fix.py"), "fixed = True\n").expect("write fix.py");
        run_fixture_git(&root, &["add", "."]);
        run_fixture_git(&root, &["commit", "-qm", "fix: unmerged change"]);
        run_fixture_git(&root, &["checkout", "-q", "main"]);

        let repo = root.to_string_lossy().to_string();
        let history = read_history_blocking(repo.clone()).expect("history");
        assert!(history.commits.len() >= 5);
        assert!(history.commits.iter().any(|commit| commit.refs.iter().any(|r| r == "HEAD -> main")));
        assert!(history.commits.iter().any(|commit| commit.refs.iter().any(|r| r == "fix/unmerged")));
        assert!(history.commits.iter().any(|commit| commit.refs.iter().any(|r| r == "tag: v1.0.0")));
        assert!(history.commits.iter().any(|commit| commit.refs.iter().any(|r| r == "feature")));

        let merge = history.commits.iter().find(|commit| commit.subject.starts_with("Merge")).expect("merge commit");
        assert_eq!(merge.parents.len(), 2);
        let merge_detail = read_commit_detail_blocking(repo.clone(), merge.hash.clone()).expect("merge detail");
        assert!(!merge_detail.files.is_empty());

        let feature = history.commits.iter().find(|commit| commit.subject == "feat: rename app").expect("rename commit");
        let feature_detail = read_commit_detail_blocking(repo.clone(), feature.hash.clone()).expect("rename detail");
        let renamed = feature_detail.files.iter().find(|file| file.path == "main.py").expect("renamed file");
        assert_eq!(renamed.status, "R");
        assert_eq!(renamed.old_path.as_deref(), Some("app.py"));
        let patch = read_commit_file_diff_blocking(repo.clone(), feature.hash.clone(), "main.py".into(), Some("app.py".into())).expect("rename patch");
        assert!(!patch.binary);
        assert!(patch.diff.contains("main.py"));

        let binary_commit = history.commits.iter().find(|commit| commit.subject == "chore: update binary").expect("binary commit");
        let binary_detail = read_commit_detail_blocking(repo.clone(), binary_commit.hash.clone()).expect("binary detail");
        let binary_file = binary_detail.files.iter().find(|file| file.path == "hero.bin").expect("binary file");
        assert!(binary_file.binary);
        let binary_patch = read_commit_file_diff_blocking(repo.clone(), binary_commit.hash.clone(), "hero.bin".into(), None).expect("binary patch");
        assert!(binary_patch.binary);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn storyroom_history_and_changes_are_real() {
        let root = match crate::expand_repo_path("~/Developer/storyroom") {
            Ok(path) if path.join(".git").exists() => path,
            _ => return,
        };
        let history = read_history_blocking(root.to_string_lossy().to_string()).expect("history");
        assert!(!history.commits.is_empty());
        assert!(history.decisions.iter().any(|decision| decision.id.starts_with("adr:")));
        assert!(history.commits[0].parents.len() <= 2);
        assert!(history.commits.iter().any(|commit| !commit.refs.is_empty()));
        let detail = read_commit_detail_blocking(root.to_string_lossy().to_string(), history.commits[0].hash.clone()).expect("commit detail");
        assert_eq!(detail.hash.len(), 40);
        if let Some(first_file) = detail.files.first() {
            let patch = read_commit_file_diff_blocking(
                root.to_string_lossy().to_string(),
                detail.hash.clone(),
                first_file.path.clone(),
                first_file.old_path.clone(),
            )
            .expect("commit file diff");
            assert_eq!(patch.path, first_file.path);
            assert!(!patch.truncated);
        } else {
            assert!(!history.commits[0].files.is_empty());
        }
        let changes = read_change_set_blocking(root.to_string_lossy().to_string()).expect("changes");
        assert_eq!(changes.stats.files, changes.files.len());
    }

    #[test]
    fn change_set_cache_hits_and_invalidates_when_a_file_changes() {
        let root = std::env::temp_dir().join(format!("lantern-vcs-cache-{}-{}", std::process::id(), crate::now_millis()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("temp repo dir");
        run_fixture_git(&root, &["init", "-q", "-b", "main"]);
        run_fixture_git(&root, &["config", "user.email", "test@example.com"]);
        run_fixture_git(&root, &["config", "user.name", "Test"]);
        fs::write(root.join("app.py"), "one = 1\n").expect("write");
        run_fixture_git(&root, &["add", "."]);
        run_fixture_git(&root, &["commit", "-qm", "init"]);
        fs::write(root.join("app.py"), "two = 2\n").expect("modify");
        let repo = root.to_string_lossy().to_string();
        let first = read_change_set_blocking(repo.clone()).expect("first change set");
        assert_eq!(first.files.len(), 1);
        assert!(first.files[0].diff.contains("+two = 2"));
        let second = read_change_set_blocking(repo.clone()).expect("cached change set");
        assert_eq!(second.files.len(), 1);
        assert_eq!(second.files[0].diff, first.files[0].diff);
        std::thread::sleep(std::time::Duration::from_millis(10));
        fs::write(root.join("app.py"), "three = 333\n").expect("modify again");
        let third = read_change_set_blocking(repo.clone()).expect("invalidated change set");
        assert!(third.files[0].diff.contains("+three = 333"), "cache must invalidate on content change");
        let _ = fs::remove_dir_all(&root);
    }
}
