use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, OnceLock};

pub(crate) const CODEX_ACP_PACKAGE: &str = "@agentclientprotocol/codex-acp";
pub(crate) const CODEX_ACP_VERSION: &str = "2.18.0";
pub(crate) const CLAUDE_AGENT_ACP_PACKAGE: &str = "@agentclientprotocol/claude-agent-acp";
pub(crate) const CLAUDE_AGENT_ACP_VERSION: &str = "0.119.2";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) enum ProviderId {
    OpenCode,
    Codex,
    Claude,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PermissionProfile {
    ReadOnly,
    Agent,
}

impl ProviderId {
    pub(crate) fn all() -> [Self; 3] {
        [Self::OpenCode, Self::Codex, Self::Claude]
    }

    pub(crate) fn parse(raw: Option<&str>) -> Result<Self, String> {
        let value = raw.unwrap_or("").trim();
        if value.is_empty() || value.eq_ignore_ascii_case("opencode") {
            return Ok(Self::OpenCode);
        }
        if value.eq_ignore_ascii_case("codex") {
            return Ok(Self::Codex);
        }
        if value.eq_ignore_ascii_case("claude") {
            return Ok(Self::Claude);
        }
        Err(format!("Unknown agent provider: {value}"))
    }

    pub(crate) fn id(self) -> &'static str {
        match self {
            Self::OpenCode => "opencode",
            Self::Codex => "codex",
            Self::Claude => "claude",
        }
    }

    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::OpenCode => "OpenCode",
            Self::Codex => "Codex",
            Self::Claude => "Claude",
        }
    }

    pub(crate) fn acp_label(self) -> &'static str {
        match self {
            Self::OpenCode => "OpenCode ACP",
            Self::Codex => "Codex ACP",
            Self::Claude => "Claude ACP",
        }
    }

    pub(crate) fn env_var(self) -> &'static str {
        match self {
            Self::OpenCode => "LANTERN_OPENCODE_BIN",
            Self::Codex => "LANTERN_CODEX_ACP_BIN",
            Self::Claude => "LANTERN_CLAUDE_AGENT_ACP_BIN",
        }
    }

    pub(crate) fn binary_name(self) -> &'static str {
        match self {
            Self::OpenCode => "opencode",
            Self::Codex => "codex-acp",
            Self::Claude => "claude-agent-acp",
        }
    }

    /// Name of the provider's own CLI on the machine (the ACP adapter is separate for Codex/Claude).
    pub(crate) fn cli_binary_name(self) -> &'static str {
        match self {
            Self::OpenCode => "opencode",
            Self::Codex => "codex",
            Self::Claude => "claude",
        }
    }

    pub(crate) fn acp_args(self) -> &'static [&'static str] {
        match self {
            Self::OpenCode => &["acp"],
            Self::Codex | Self::Claude => &[],
        }
    }

    pub(crate) fn adapter_package(self) -> Option<(&'static str, &'static str)> {
        match self {
            Self::OpenCode => None,
            Self::Codex => Some((CODEX_ACP_PACKAGE, CODEX_ACP_VERSION)),
            Self::Claude => Some((CLAUDE_AGENT_ACP_PACKAGE, CLAUDE_AGENT_ACP_VERSION)),
        }
    }

    pub(crate) fn is_adapter(self) -> bool {
        self.adapter_package().is_some()
    }
}

static MANAGED_TOOLS_DIR: OnceLock<PathBuf> = OnceLock::new();
static PROVISION_LOCK: Mutex<()> = Mutex::new(());
static PROVISIONED: Mutex<Option<HashSet<&'static str>>> = Mutex::new(None);

pub(crate) fn set_managed_tools_dir(dir: PathBuf) {
    let _ = MANAGED_TOOLS_DIR.set(dir);
}

pub(crate) fn managed_tools_dir() -> Option<PathBuf> {
    if let Some(explicit) = std::env::var_os("LANTERN_TOOLS_DIR") {
        let path = PathBuf::from(explicit);
        if !path.as_os_str().is_empty() {
            return Some(path);
        }
    }
    MANAGED_TOOLS_DIR.get().cloned()
}

fn managed_bin_dir() -> Option<PathBuf> {
    managed_tools_dir().map(|dir| dir.join("node_modules").join(".bin"))
}

fn explicit_binary(provider: ProviderId) -> Result<Option<PathBuf>, String> {
    let Some(value) = std::env::var_os(provider.env_var()) else {
        return Ok(None);
    };
    if value.is_empty() {
        return Ok(None);
    }
    let candidate = PathBuf::from(value);
    if crate::is_executable_file(&candidate) {
        Ok(Some(candidate))
    } else {
        Err(format!(
            "{} does not point to an executable file.",
            provider.env_var()
        ))
    }
}

/// Resolve a provider binary without installing anything: env override, PATH, common dirs, managed tools.
pub(crate) fn find_binary(provider: ProviderId) -> Result<Option<PathBuf>, String> {
    if let Some(explicit) = explicit_binary(provider)? {
        return Ok(Some(explicit));
    }
    let mut dirs = crate::path_dirs();
    dirs.extend(crate::extra_bin_dirs());
    if let Some(bin_dir) = managed_bin_dir() {
        dirs.push(bin_dir);
    }
    let name = provider.binary_name();
    Ok(dirs
        .into_iter()
        .map(|dir| dir.join(name))
        .find(|candidate| crate::is_executable_file(candidate)))
}

fn cli_dirs() -> Vec<PathBuf> {
    let mut dirs = crate::path_dirs();
    dirs.extend(crate::extra_bin_dirs());
    dirs
}

fn find_cli_in_dirs(provider: ProviderId, dirs: &[PathBuf]) -> Option<PathBuf> {
    let name = provider.cli_binary_name();
    dirs.iter()
        .map(|dir| dir.join(name))
        .find(|candidate| crate::is_executable_file(candidate))
}

/// Find the provider's own CLI without installing anything: PATH, common dirs and nvm.
pub(crate) fn find_cli(provider: ProviderId) -> Option<PathBuf> {
    find_cli_in_dirs(provider, &cli_dirs())
}

fn provider_env_path(binary: &Path) -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = binary.parent() {
        dirs.push(parent.to_path_buf());
    }
    if let Some(bin_dir) = managed_bin_dir() {
        dirs.push(bin_dir);
    }
    if let Some(tools) = managed_tools_dir() {
        dirs.push(tools.join("node_modules").join(".bin"));
    }
    dirs.extend(crate::extra_bin_dirs());
    dirs.extend(crate::path_dirs());
    let mut seen: HashSet<PathBuf> = HashSet::new();
    dirs.retain(|dir| seen.insert(dir.clone()));
    std::env::join_paths(dirs)
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn resolve_npm() -> Result<PathBuf, String> {
    if let Some(explicit) = std::env::var_os("LANTERN_NPM_BIN") {
        if explicit.is_empty() {
            return Err("npm was not found on PATH; cannot install the ACP adapter.".to_string());
        }
        let candidate = PathBuf::from(explicit);
        if crate::is_executable_file(&candidate) {
            return Ok(candidate);
        }
        return Err("LANTERN_NPM_BIN does not point to an executable file.".to_string());
    }
    let mut dirs = crate::path_dirs();
    dirs.extend(crate::extra_bin_dirs());
    dirs.into_iter()
        .map(|dir| dir.join("npm"))
        .find(|candidate| crate::is_executable_file(candidate))
        .ok_or_else(|| "npm was not found on PATH; cannot install the ACP adapter.".to_string())
}

fn installer_path(npm: &Path) -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = npm.parent() {
        dirs.push(parent.to_path_buf());
    }
    dirs.extend(crate::extra_bin_dirs());
    dirs.extend(crate::path_dirs());
    let mut seen: HashSet<PathBuf> = HashSet::new();
    dirs.retain(|dir| seen.insert(dir.clone()));
    std::env::join_paths(dirs)
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn tail_text(text: &str, limit: usize) -> String {
    let trimmed = text.trim();
    if trimmed.chars().count() <= limit {
        return trimmed.to_string();
    }
    let cut: String = trimmed.chars().rev().take(limit).collect::<Vec<_>>().into_iter().rev().collect();
    format!("…{cut}")
}

fn provision_adapter(provider: ProviderId) -> Result<PathBuf, String> {
    let Some((package, version)) = provider.adapter_package() else {
        return Err(format!("{} is not an npm adapter.", provider.name()));
    };
    let _guard = PROVISION_LOCK
        .lock()
        .map_err(|_| "Adapter installer lock poisoned.".to_string())?;
    if let Some(existing) = find_binary(provider)? {
        return Ok(existing);
    }
    let tools_dir = managed_tools_dir()
        .ok_or_else(|| format!("No managed tools folder is available to install {}.", provider.name()))?;
    fs::create_dir_all(&tools_dir)
        .map_err(|error| format!("Could not create the managed tools folder: {error}"))?;
    let npm = resolve_npm()?;
    let spec = format!("{package}@{version}");
    let output = Command::new(&npm)
        .args([
            "install",
            "--prefix",
            &tools_dir.to_string_lossy(),
            "--no-audit",
            "--no-fund",
            "--loglevel=error",
            &spec,
        ])
        .current_dir(&tools_dir)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("npm_config_update_notifier", "false")
        .env("PATH", installer_path(&npm))
        .output()
        .map_err(|error| format!("Could not start npm to install {spec}: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let detail = if !stderr.trim().is_empty() { stderr } else { stdout };
        return Err(format!(
            "Could not install the {} ACP adapter ({spec}): {}",
            provider.name(),
            tail_text(&detail, 500)
        ));
    }
    let bin_dir = tools_dir.join("node_modules").join(".bin");
    let candidate = bin_dir.join(provider.binary_name());
    if crate::is_executable_file(&candidate) {
        if let Ok(mut guard) = PROVISIONED.lock() {
            guard.get_or_insert_with(HashSet::new).insert(provider.id());
        }
        Ok(candidate)
    } else {
        Err(format!(
            "npm finished but {} was not created in {}.",
            provider.binary_name(),
            bin_dir.to_string_lossy()
        ))
    }
}

/// Resolve a provider binary, installing the pinned ACP adapter into the app-managed tools folder when needed.
pub(crate) fn resolve_binary(provider: ProviderId) -> Result<PathBuf, String> {
    if let Some(found) = find_binary(provider)? {
        return Ok(found);
    }
    if provider.is_adapter() && managed_tools_dir().is_some() {
        return provision_adapter(provider);
    }
    Err(match provider {
        ProviderId::OpenCode => {
            "OpenCode CLI not found on PATH. Install OpenCode or set LANTERN_OPENCODE_BIN.".to_string()
        }
        ProviderId::Codex => {
            "Codex ACP adapter not found. Set LANTERN_CODEX_ACP_BIN or configure a managed tools folder for npm installation.".to_string()
        }
        ProviderId::Claude => {
            "Claude ACP adapter not found. Set LANTERN_CLAUDE_AGENT_ACP_BIN or configure a managed tools folder for npm installation.".to_string()
        }
    })
}

pub(crate) fn spawn_acp(
    provider: ProviderId,
    binary: &Path,
    root: &Path,
    profile: PermissionProfile,
    opencode_read_only_json: &str,
    opencode_agent_json: &str,
) -> Result<Child, String> {
    let mut command = Command::new(binary);
    command
        .args(provider.acp_args())
        .current_dir(root)
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .env("PATH", provider_env_path(binary))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if provider == ProviderId::OpenCode {
        let config = match profile {
            PermissionProfile::ReadOnly => opencode_read_only_json,
            PermissionProfile::Agent => opencode_agent_json,
        };
        command.env("OPENCODE_CONFIG_CONTENT", config);
    }
    command
        .spawn()
        .map_err(|error| format!("Could not start {}: {error}", provider.acp_label()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lantern-{tag}-{}-{}", std::process::id(), crate::now_millis()));
        fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    #[cfg(unix)]
    fn touch_executable(dir: &Path, name: &str) {
        use std::os::unix::fs::PermissionsExt;
        let path = dir.join(name);
        fs::write(&path, "#!/bin/sh\nexit 0\n").expect("write fake cli");
        let mut perms = fs::metadata(&path).expect("metadata").permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&path, perms).expect("chmod fake cli");
    }

    #[test]
    fn cli_binary_names_are_the_provider_clis_not_the_adapters() {
        assert_eq!(ProviderId::OpenCode.cli_binary_name(), "opencode");
        assert_eq!(ProviderId::Codex.cli_binary_name(), "codex");
        assert_eq!(ProviderId::Claude.cli_binary_name(), "claude");
        assert_eq!(ProviderId::Codex.binary_name(), "codex-acp");
        assert_eq!(ProviderId::Claude.binary_name(), "claude-agent-acp");
    }

    #[cfg(unix)]
    #[test]
    fn find_cli_in_dirs_matches_only_the_provider_own_cli() {
        let tmp = temp_dir("provider-cli");
        let bin = tmp.join("bin");
        fs::create_dir_all(&bin).unwrap();
        assert!(find_cli_in_dirs(ProviderId::Claude, &[bin.clone()]).is_none());
        touch_executable(&bin, "claude");
        assert_eq!(find_cli_in_dirs(ProviderId::Claude, &[bin.clone()]), Some(bin.join("claude")));
        assert!(find_cli_in_dirs(ProviderId::Codex, &[bin.clone()]).is_none());
        assert!(find_cli_in_dirs(ProviderId::OpenCode, &[bin.clone()]).is_none());
        // An adapter binary must not be mistaken for the provider CLI.
        touch_executable(&bin, "claude-agent-acp");
        assert_eq!(find_cli_in_dirs(ProviderId::Claude, &[bin.clone()]), Some(bin.join("claude")));
        let _ = fs::remove_dir_all(&tmp);
    }
}

