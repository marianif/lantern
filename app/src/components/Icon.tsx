import type { CSSProperties } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveUp2,
  ArrowDown,
  ArrowLeft5,
  ArrowUp,
  ArrowRight5,
  Ban,
  Book2,
  Book6,
  Check,
  Copy3,
  ChevronDown,
  ChevronRight,
  Code,
  Command3,
  DocumentText,
  Download,
  Edit,
  Files,
  Folder4,
  FolderPlus,
  Hierarchy2,
  History,
  InfoCircle,
  Layers,
  Lock,
  Magnifier,
  MoreH,
  Pin,
  Play,
  PuzzlePiece,
  Map,
  Moon3,
  Plus,
  Refresh2,
  Route,
  Setting2,
  ShieldTick,
  SidebarLeft,
  Sort,
  Sparkle,
  SidebarRight,
  Sun2,
  Trash2,
  Xmark,
} from 'reicon-react';
import type { IconComponent } from 'reicon-react';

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
  | 'arrowLeft'
  | 'arrowRight'
  | 'x'
  | 'refresh'
  | 'info'
  | 'book'
  | 'shield'
  | 'fileText'
  | 'code'
  | 'alert'
  | 'check'
  | 'panelLeft'
  | 'panelRight'
  | 'flow'
  | 'puzzle'
  | 'download'
  | 'trash'
  | 'play'
  | 'folderPlus'
  | 'history'
  | 'ban'
  | 'plus'
  | 'edit'
  | 'lock'
  | 'copy'
  | 'pin'
  | 'more'
  | 'sort'
  | 'arrowUp'
  | 'arrowDown'
  | 'sparkle'
  | 'layers'
  | 'archive'
  | 'archiveRestore';

// Reicon Outline icons are drawn at a 1.5 px stroke on a 24x24 grid and in
// currentColor; 1.5 maps to exactly 1 css px at 16 px, keeping the flat line look.
const STROKE_WIDTH = 1.5;

const ICONS: Record<IconName, IconComponent> = {
  map: Map,
  files: Files,
  folder: Folder4,
  search: Magnifier,
  changes: Hierarchy2,
  coverage: Book2,
  settings: Setting2,
  sun: Sun2,
  moon: Moon3,
  command: Command3,
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
  arrowLeft: ArrowLeft5,
  arrowRight: ArrowRight5,
  x: Xmark,
  refresh: Refresh2,
  info: InfoCircle,
  book: Book6,
  shield: ShieldTick,
  fileText: DocumentText,
  code: Code,
  alert: AlertTriangle,
  check: Check,
  panelLeft: SidebarLeft,
  panelRight: SidebarRight,
  flow: Route,
  puzzle: PuzzlePiece,
  download: Download,
  trash: Trash2,
  play: Play,
  folderPlus: FolderPlus,
  history: History,
  ban: Ban,
  plus: Plus,
  edit: Edit,
  lock: Lock,
  copy: Copy3,
  pin: Pin,
  more: MoreH,
  sort: Sort,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
  sparkle: Sparkle,
  layers: Layers,
  archive: Archive,
  archiveRestore: ArchiveUp2,
};

export function Icon({ name, size = 16, className, style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      weight="Outline"
      strokeWidth={STROKE_WIDTH}
      className={className ? `icon ${className}` : 'icon'}
      style={style}
      aria-hidden="true"
      focusable="false"
    />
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
