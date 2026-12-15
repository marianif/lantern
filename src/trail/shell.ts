import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PATH_DELIMITER = ":";

/** Pick the PATH line from login-shell output; startup files may print other lines. */
export function pickPathFromShellOutput(output: string): string | null {
  const lines = output
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.includes(PATH_DELIMITER) && line.includes("/")) return line;
  }
  return null;
}

export function expandHome(value: string): string {
  if (value === "~") return os.homedir();
  if (value.startsWith("~/")) return path.join(os.homedir(), value.slice(2));
  return value;
}

function isExecutable(file: string): boolean {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return false;
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a binary setting: values with a path separator (or `~`) are checked
 * as paths; bare names are searched on the supplied PATH (the login-shell PATH).
 */
export function resolveBinary(settingValue: string, pathValue: string): string | null {
  const value = settingValue.trim();
  if (!value) return null;
  if (value.includes("/") || value.startsWith("~")) {
    const candidate = path.resolve(expandHome(value));
    return isExecutable(candidate) ? candidate : null;
  }
  for (const dir of pathValue.split(PATH_DELIMITER)) {
    if (!dir) continue;
    const candidate = path.join(dir, value);
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

export function loginShell(): string {
  if (process.env.SHELL && fs.existsSync(process.env.SHELL)) return process.env.SHELL;
  if (process.platform === "darwin" && fs.existsSync("/bin/zsh")) return "/bin/zsh";
  return "/bin/bash";
}

export function captureLoginShellPath(timeoutMs = 5000): Promise<string | null> {
  return new Promise((resolve) => {
    const shell = loginShell();
    const child = spawn(shell, ["-ilc", 'print -r -- "$PATH"'], {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(null);
    }, timeoutMs);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve(pickPathFromShellOutput(stdout));
    });
  });
}

let loginPathPromise: Promise<string> | null = null;

export function getLoginPath(): Promise<string> {
  if (!loginPathPromise) {
    loginPathPromise = captureLoginShellPath().then((captured) => captured ?? process.env.PATH ?? "");
  }
  return loginPathPromise;
}

/** Test-only: drop the cached login-shell PATH. */
export function resetLoginPathCache(): void {
  loginPathPromise = null;
}