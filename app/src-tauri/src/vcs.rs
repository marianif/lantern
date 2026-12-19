use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const MAX_CHANGE_FILES: usize = 200;
const MAX_HISTORY_COMMITS: usize = 20;
const MAX_DIFF_CHARS: usize = 180_000;
const MAX_FULL_DIFF_CHARS: usize = 120_000;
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
    pub added: u32,
    pub removed: u32,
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
    pub diff: String,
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

#[tauri::command]
pub fn read_change_set(repo_path: String) -> Result<ChangeSet, String> {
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
    let mut files: Vec<ChangedFile> = Vec::new();
    for line in status.lines() {
        if files.len() >= MAX_CHANGE_FILES || line.len() < 4 {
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
        let normalized = normalize_status(status_code).to_string();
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
    Ok(ChangeSet {
        repo_path: root.to_string_lossy().to_string(),
        branch,
        files,
        stats,
        fetched_at: crate::now_millis(),
    })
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
            &format!("-n{MAX_HISTORY_COMMITS}"),
            "--name-only",
            "--pretty=format:%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b%x1f",
        ],
    )?;
    let mut commits = Vec::new();
    for record in output.split('\u{1e}') {
        let record = record.trim_start_matches(['\r', '\n']);
        if record.trim().is_empty() {
            continue;
        }
        let parts: Vec<&str> = record.splitn(7, '\u{1f}').collect();
        if parts.len() < 7 {
            continue;
        }
        let mut files: Vec<String> = parts[6]
            .lines()
            .map(str::trim)
            .filter(|line| !line.is_empty())
            .map(|line| line.to_string())
            .collect();
        files.sort();
        files.dedup();
        commits.push(CommitSummary {
            hash: parts[0].trim().to_string(),
            short_hash: parts[1].trim().to_string(),
            author: parts[2].trim().to_string(),
            date: parts[3].trim().to_string(),
            subject: parts[4].trim().to_string(),
            body: parts[5].trim().to_string(),
            files,
        });
    }
    Ok(commits)
}

#[tauri::command]
pub fn read_history(repo_path: String) -> Result<HistoryData, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    let decisions = read_decisions(&root);
    let commits = read_commits(&root).unwrap_or_default();
    Ok(HistoryData { decisions, commits, generated_at: crate::now_millis() })
}

fn valid_hash(hash: &str) -> bool {
    (7..=40).contains(&hash.len()) && hash.chars().all(|ch| ch.is_ascii_hexdigit())
}

#[tauri::command]
pub fn read_commit_detail(repo_path: String, hash: String) -> Result<CommitDetail, String> {
    let root = crate::expand_repo_path(&repo_path)?;
    if !valid_hash(&hash) {
        return Err("Invalid commit hash.".into());
    }
    let meta = run_git(&root, &["show", "-s", "--format=%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b", &hash])?;
    let parts: Vec<&str> = meta.splitn(6, '\u{1f}').collect();
    if parts.len() < 6 {
        return Err("Commit metadata could not be read.".into());
    }
    let numstat = run_git(&root, &["show", "--numstat", "--format=", &hash]).unwrap_or_default();
    let mut files = Vec::new();
    for line in numstat.lines() {
        let fields: Vec<&str> = line.split('\t').collect();
        if fields.len() < 3 {
            continue;
        }
        let added = fields[0].parse::<u32>().unwrap_or(0);
        let removed = fields[1].parse::<u32>().unwrap_or(0);
        let path = fields[2..].join("\t");
        files.push(CommitFileStat { path, added, removed });
    }
    let diff = run_git(&root, &["show", "--format=", "--no-color", "--unified=3", &hash]).unwrap_or_default();
    Ok(CommitDetail {
        hash: parts[0].trim().to_string(),
        short_hash: parts[1].trim().to_string(),
        author: parts[2].trim().to_string(),
        date: parts[3].trim().to_string(),
        subject: parts[4].trim().to_string(),
        body: parts[5].trim().to_string(),
        files,
        diff: truncate_chars(&diff, MAX_FULL_DIFF_CHARS),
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
    fn storyroom_history_and_changes_are_real() {
        let root = match crate::expand_repo_path("~/Developer/storyroom") {
            Ok(path) if path.join(".git").exists() => path,
            _ => return,
        };
        let history = read_history(root.to_string_lossy().to_string()).expect("history");
        assert!(!history.commits.is_empty());
        assert!(history.decisions.iter().any(|decision| decision.id.starts_with("adr:")));
        let detail = read_commit_detail(root.to_string_lossy().to_string(), history.commits[0].hash.clone()).expect("commit detail");
        assert_eq!(detail.hash.len(), 40);
        let changes = read_change_set(root.to_string_lossy().to_string()).expect("changes");
        assert_eq!(changes.stats.files, changes.files.len());
    }
}
