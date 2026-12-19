import type { CSSProperties, ReactElement } from 'react';

export type IconName =
  | 'map'
  | 'files'
  | 'folder'
  | 'search'
  | 'changes'
  | 'coverage'
  | 'settings'
  | 'sun'
  | 'moon'
  | 'command'
  | 'chevronRight'
  | 'chevronDown'
  | 'arrowRight'
  | 'x'
  | 'refresh'
  | 'info'
  | 'book'
  | 'shield'
  | 'fileText'
  | 'code'
  | 'alert'
  | 'check';

const PATHS: Record<IconName, ReactElement> = {
  map: (
    <>
      <circle cx="5" cy="5.5" r="2" />
      <circle cx="19" cy="6.5" r="2" />
      <circle cx="12" cy="18" r="2" />
      <path d="M6.8 6.6l8.4 9.8M17.2 7.8l-3.7 8.4M7.1 5.9l9.9.6" />
    </>
  ),
  files: (
    <>
      <path d="M7 3.5h7l3 3v10.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-12.5a1 1 0 0 1 1-1z" />
      <path d="M14 3.5v3h3" />
      <path d="M4 7.5v11a2 2 0 0 0 2 2h9" />
    </>
  ),
  folder: (
    <>
      <path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5v-10z" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="M15 15l4.5 4.5" />
    </>
  ),
  changes: (
    <>
      <circle cx="6.5" cy="6" r="2" />
      <circle cx="6.5" cy="18" r="2" />
      <circle cx="17.5" cy="8" r="2" />
      <path d="M6.5 8v8M17.5 10c0 4-5 4-9 4.5" />
    </>
  ),
  coverage: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 4v2M20 12h-2M12 20v-2M4 12h2" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </>
  ),
  moon: (
    <>
      <path d="M19 14.2A7.6 7.6 0 0 1 9.8 5 7.8 7.8 0 1 0 19 14.2z" />
    </>
  ),
  command: (
    <>
      <path d="M9 6.5a2.5 2.5 0 1 0-2.5 2.5H17a2.5 2.5 0 1 0-2.5-2.5v11a2.5 2.5 0 1 0 2.5-2.5H6.5A2.5 2.5 0 1 0 9 17.5v-11z" />
    </>
  ),
  chevronRight: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  chevronDown: <path d="M5.5 9l6.5 6.5L18.5 9" />,
  arrowRight: <path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  refresh: (
    <>
      <path d="M19 8.5V4.5l-2.2 2.2A7.5 7.5 0 1 0 19.3 13" />
      <path d="M19 4.5h-4" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 7.8v.4" />
    </>
  ),
  book: (
    <>
      <path d="M4.5 5.5A1.5 1.5 0 0 1 6 4h13v14.5H6a1.5 1.5 0 0 0-1.5 1.5V5.5z" />
      <path d="M4.5 19.5A1.5 1.5 0 0 1 6 18h13v2H6a1.5 1.5 0 0 1-1.5-.5zM8 8h7M8 11.5h5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5l7 2.7v5.4c0 4.3-2.7 7.5-7 9-4.3-1.5-7-4.7-7-9V6.2l7-2.7z" />
      <path d="M9 12.2l2.1 2.1 4-4.2" />
    </>
  ),
  fileText: (
    <>
      <path d="M6.5 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5z" />
      <path d="M13.5 3.5v4h4M8.5 12h7M8.5 15.5h5" />
    </>
  ),
  code: (
    <>
      <path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4l8.5 15H3.5L12 4z" />
      <path d="M12 10v4M12 16.6v.4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
};

export function Icon({ name, size = 16, className, style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      {PATHS[name]}
    </svg>
  );
}

export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size - 6} height={size - 6}>
        <path className="mark-shape" d="M12 3.2L19 12l-7 8.8L5 12l7-8.8z" fill="currentColor" />
        <circle className="mark-dot" cx="12" cy="12" r="2.4" fill="var(--panel)" />
      </svg>
    </span>
  );
}
