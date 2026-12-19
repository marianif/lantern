import { useEffect, useRef, useState } from 'react';
import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import '@xterm/xterm/css/xterm.css';
import { terminalResize, terminalStart, terminalStop, terminalWrite } from '../api/bridge';
import { errorMessage } from '../model/state';
import type { ResolvedTheme, TerminalInfo } from '../types';
import { Icon } from './Icon';

const DARK_THEME: ITheme = {
  background: '#1e1e1e',
  foreground: '#d6d6d6',
  cursor: '#6aa6f8',
  cursorAccent: '#1e1e1e',
  selectionBackground: '#264f78',
  black: '#1e1e1e',
  red: '#e58780',
  green: '#7fc99a',
  yellow: '#e0a36b',
  blue: '#6aa6f8',
  magenta: '#c7a3e0',
  cyan: '#86c8e8',
  white: '#d6d6d6',
  brightBlack: '#6e6e6e',
  brightRed: '#f09b95',
  brightGreen: '#9bdab1',
  brightYellow: '#f0ba86',
  brightBlue: '#8ab8fb',
  brightMagenta: '#d6b9ea',
  brightCyan: '#a3d7ef',
  brightWhite: '#ebebeb',
};

const LIGHT_THEME: ITheme = {
  background: '#f7f7f5',
  foreground: '#37352f',
  cursor: '#2383e2',
  cursorAccent: '#f7f7f5',
  selectionBackground: '#d6e8fa',
  black: '#37352f',
  red: '#c2685f',
  green: '#2f8f5b',
  yellow: '#c2772f',
  blue: '#2383e2',
  magenta: '#8b3dbb',
  cyan: '#1f6fb2',
  white: '#e8e8e6',
  brightBlack: '#9b9a97',
  brightRed: '#d47f77',
  brightGreen: '#4ba474',
  brightYellow: '#d6954f',
  brightBlue: '#4f9be8',
  brightMagenta: '#a25cc9',
  brightCyan: '#3f88c7',
  brightWhite: '#ffffff',
};

export function TerminalView({ repoPath, theme }: { repoPath: string; theme: ResolvedTheme }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<TerminalInfo | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let unlistenOutput: UnlistenFn | undefined;
    let unlistenClosed: UnlistenFn | undefined;
    let fitTimer: number | undefined;
    setError(null);
    setInfo(null);

    const term = new Terminal({
      fontFamily: '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: 11.5,
      lineHeight: 1.2,
      cursorBlink: true,
      scrollback: 2000,
      theme: theme === 'dark' ? DARK_THEME : LIGHT_THEME,
      allowTransparency: false,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    fitRef.current = fit;

    const fitNow = () => {
      if (disposed) return;
      try {
        fit.fit();
      } catch {
        // The panel can be mid-layout when fit is requested.
      }
    };

    const boot = async () => {
      try {
        fitNow();
        const offOutput = await listen<string>('terminal://output', (event) => {
          if (!disposed) term.write(String(event.payload));
        });
        if (disposed) {
          offOutput();
          return;
        }
        unlistenOutput = offOutput;
        const offClosed = await listen('terminal://closed', () => {
          if (!disposed) term.writeln('\r\n[terminal session closed]');
        });
        if (disposed) {
          offClosed();
          return;
        }
        unlistenClosed = offClosed;
        const started = await terminalStart(repoPath, Math.max(20, term.cols), Math.max(5, term.rows));
        if (disposed) {
          void terminalStop().catch(() => undefined);
          return;
        }
        setInfo(started);
        fitNow();
        term.focus();
      } catch (bootError) {
        if (!disposed) setError(errorMessage(bootError));
      }
    };
    void boot();

    const dataDisposable = term.onData((data) => {
      void terminalWrite(data).catch((writeError) => {
        if (!disposed) setError(errorMessage(writeError));
      });
    });
    const resizeDisposable = term.onResize(({ cols, rows }) => {
      void terminalResize(cols, rows).catch(() => undefined);
    });
    const observer = new ResizeObserver(() => {
      window.clearTimeout(fitTimer);
      fitTimer = window.setTimeout(fitNow, 80);
    });
    observer.observe(host);

    return () => {
      disposed = true;
      observer.disconnect();
      window.clearTimeout(fitTimer);
      dataDisposable.dispose();
      resizeDisposable.dispose();
      unlistenOutput?.();
      unlistenClosed?.();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      void terminalStop().catch(() => undefined);
    };
    // Theme changes are applied in the separate effect below without restarting the shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoPath, attempt]);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = theme === 'dark' ? DARK_THEME : LIGHT_THEME;
    }
  }, [theme]);

  if (error) {
    return (
      <div className="terminal-view terminal-error">
        <div className="panel-empty">
          <b>Terminal unavailable.</b> {error}
        </div>
        <button type="button" className="btn secondary small" onClick={() => setAttempt((tick) => tick + 1)}>
          <Icon name="refresh" size={12} /> Start shell again
        </button>
      </div>
    );
  }

  return (
    <div className="terminal-view">
      <div className="terminal-host" ref={hostRef} data-terminal="pty" />
      <div className="terminal-meta">
        <span>{info ? `${info.shell} · ${info.cwd}` : 'Starting local shell…'}</span>
        <span className="terminal-meta-right">Local PTY · user-typed only · no auto-run</span>
      </div>
    </div>
  );
}
