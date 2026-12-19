import type { ReactNode } from 'react';
import type { ResolvedTheme } from '../types';
import { BrandMark, Icon } from './Icon';

export type ProvenanceType = 'graph' | 'derived' | 'narrated' | 'diff' | 'history';

export function ProvChip({ type, label }: { type: ProvenanceType; label?: string }) {
  return (
    <span className={`prov ${type}`} title={`Provenance: ${type}`}>
      <i aria-hidden="true" />
      {label ?? type}
    </span>
  );
}

export function ThemeButton({ resolvedTheme, onToggle }: { resolvedTheme: ResolvedTheme; onToggle: () => void }) {
  const next = resolvedTheme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={onToggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      data-action="toggle-theme"
    >
      <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={16} />
    </button>
  );
}

export function LayerTop({ resolvedTheme, onToggle, children }: { resolvedTheme: ResolvedTheme; onToggle: () => void; children?: ReactNode }) {
  return (
    <header className="layer-top">
      <div className="brand">
        <BrandMark size={22} />
        <span>Lantern</span>
      </div>
      <div className="layer-spacer" />
      {children}
      <ThemeButton resolvedTheme={resolvedTheme} onToggle={onToggle} />
    </header>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      {message}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
