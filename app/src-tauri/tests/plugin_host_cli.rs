use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("lantern-plugin-cli-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn plugin_host_mode_runs_one_request_over_stdio() {
    let root = temp_dir("stdio");
    let plugin = root.join("plugin");
    let repo = root.join("repo");
    fs::create_dir_all(&plugin).unwrap();
    fs::create_dir_all(repo.join("specs")).unwrap();
    fs::write(repo.join("specs/0001-a.md"), "# Spec A\n\nStatus: verified\n\nA body that is long enough for the plugin to read.\n").unwrap();
    fs::write(
        plugin.join("main.js"),
        r#"
module.exports = {
  surface(context) {
    const text = lang.tern.readFile("specs/0001-a.md");
    return {
      title: "CLI host",
      lede: "Read in a separate process for " + context.repoName + ".",
      sections: [{ heading: "Rows", rows: [{ ref: "specs/0001-a.md", title: "Spec A", status: "Verified", text: String(text.length) + " chars" }] }]
    };
  }
};
"#,
    )
    .unwrap();
    let request = serde_json::json!({
        "pluginDir": plugin.to_string_lossy(),
        "entry": "main.js",
        "repoPath": repo.to_string_lossy(),
        "repoName": "cli-fixture",
        "repoFiles": ["specs/0001-a.md"],
        "timeoutMs": 2000
    });
    let mut child = Command::new(env!("CARGO_BIN_EXE_lantern"))
        .arg("--plugin-host")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("lantern binary should spawn");
    child
        .stdin
        .take()
        .unwrap()
        .write_all(request.to_string().as_bytes())
        .unwrap();
    let output = child.wait_with_output().unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let line = stdout.lines().rev().find(|line| !line.trim().is_empty()).expect("one JSON line on stdout");
    let response: serde_json::Value = serde_json::from_str(line).expect("response should be JSON");
    assert_eq!(response["ok"], true, "response: {response}");
    assert_eq!(response["document"]["title"], "CLI host");
    assert_eq!(response["document"]["sections"][0]["rows"][0]["title"], "Spec A");
    assert_eq!(response["document"]["sections"][0]["rows"][0]["status"], "Verified");
    let _ = fs::remove_dir_all(&root);
}