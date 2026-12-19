use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::io::{Read, Write};
use std::sync::Mutex;
use std::thread;
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct TerminalManager {
    session: Mutex<Option<TerminalSession>>,
}

struct TerminalSession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

impl TerminalSession {
    fn stop(mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        // Dropping the master closes the PTY and ends the reader thread.
        drop(self.master);
        let _ = self.writer.flush();
    }
}

impl Drop for TerminalManager {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.session.lock() {
            if let Some(session) = guard.take() {
                session.stop();
            }
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TerminalInfo {
    pub shell: String,
    pub cwd: String,
    pub cols: u16,
    pub rows: u16,
}

fn resolve_shell() -> String {
    std::env::var("SHELL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "/bin/zsh".to_string())
}

fn stop_current(manager: &TerminalManager) {
    if let Ok(mut guard) = manager.session.lock() {
        if let Some(session) = guard.take() {
            session.stop();
        }
    }
}

#[tauri::command]
pub fn terminal_start(
    state: State<'_, TerminalManager>,
    app: AppHandle,
    repo_path: String,
    cols: u16,
    rows: u16,
) -> Result<TerminalInfo, String> {
    stop_current(&state);
    let cwd = crate::expand_repo_path(&repo_path)?;
    let cols = cols.clamp(20, 400);
    let rows = rows.clamp(5, 200);
    let shell = resolve_shell();
    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|error| format!("Could not open PTY: {error}"))?;
    let mut command = CommandBuilder::new(&shell);
    command.arg("-l");
    command.cwd(&cwd);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|error| format!("Could not start {shell}: {error}"))?;
    drop(pair.slave);
    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|error| format!("Could not read PTY: {error}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|error| format!("Could not write PTY: {error}"))?;

    let emitter = app.clone();
    thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(count) => {
                    let chunk = String::from_utf8_lossy(&buffer[..count]).to_string();
                    if emitter.emit("terminal://output", chunk).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        let _ = emitter.emit("terminal://closed", ());
    });

    let info = TerminalInfo {
        shell: shell.clone(),
        cwd: cwd.to_string_lossy().to_string(),
        cols,
        rows,
    };
    let mut guard = state.session.lock().map_err(|_| "Terminal lock poisoned".to_string())?;
    *guard = Some(TerminalSession {
        master: pair.master,
        writer,
        child,
    });
    Ok(info)
}

#[tauri::command]
pub fn terminal_write(state: State<'_, TerminalManager>, data: String) -> Result<(), String> {
    let mut guard = state.session.lock().map_err(|_| "Terminal lock poisoned".to_string())?;
    let Some(session) = guard.as_mut() else {
        return Err("Terminal is not running.".into());
    };
    session
        .writer
        .write_all(data.as_bytes())
        .map_err(|error| format!("Terminal write failed: {error}"))?;
    session
        .writer
        .flush()
        .map_err(|error| format!("Terminal flush failed: {error}"))
}

#[tauri::command]
pub fn terminal_resize(
    state: State<'_, TerminalManager>,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let guard = state.session.lock().map_err(|_| "Terminal lock poisoned".to_string())?;
    let Some(session) = guard.as_ref() else {
        return Ok(());
    };
    session
        .master
        .resize(PtySize {
            rows: rows.clamp(5, 200),
            cols: cols.clamp(20, 400),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|error| format!("Terminal resize failed: {error}"))
}

impl TerminalManager {
    pub fn stop_session(&self) {
        stop_current(self);
    }
}

#[tauri::command]
pub fn terminal_stop(state: State<'_, TerminalManager>) {
    stop_current(&state);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn pty_spawns_echoes_input_and_stops() {
        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
            .expect("openpty");
        let mut command = CommandBuilder::new("/bin/sh");
        command.env("TERM", "xterm-256color");
        pair.master
            .resize(PtySize { rows: 30, cols: 100, pixel_width: 0, pixel_height: 0 })
            .expect("resize pty");
        let mut child = pair.slave.spawn_command(command).expect("spawn shell");
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().expect("reader");
        let mut writer = pair.master.take_writer().expect("writer");
        let (tx, rx) = mpsc::channel::<Vec<u8>>();
        thread::spawn(move || {
            let mut buf = [0u8; 1024];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(count) => {
                        if tx.send(buf[..count].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        });
        writer.write_all(b"printf PTY_TERMINAL_OK\nexit\n").expect("write");
        writer.flush().expect("flush");
        let mut output = String::new();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while std::time::Instant::now() < deadline && !output.contains("PTY_TERMINAL_OK") {
            if let Ok(chunk) = rx.recv_timeout(Duration::from_millis(200)) {
                output.push_str(&String::from_utf8_lossy(&chunk));
            }
        }
        let _ = child.kill();
        let _ = child.wait();
        assert!(output.contains("PTY_TERMINAL_OK"), "pty output was: {output:?}");
    }

    #[test]
    fn shell_resolution_prefers_shell_env() {
        let shell = resolve_shell();
        assert!(shell.starts_with('/'), "shell should be an absolute path: {shell}");
    }
}
