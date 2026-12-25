import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { AGENT_DOCK_DEFAULT_WIDTH, AGENT_DOCK_KEYBOARD_STEP, AGENT_DOCK_MIN_WIDTH } from '../model/dock';
import { Icon } from './Icon';

interface AgentDockProps {
  open: boolean;
  width: number;
  maxWidth: number;
  ready: boolean;
  onResize: (width: number) => void;
  onClose: () => void;
  /** `workspace` turns the dock into the central Agent-mode column (no dock chrome or resizer). */
  variant?: 'dock' | 'workspace';
  /** Optional thread header rendered above the Agent panel in workspace mode. */
  header?: ReactNode;
  children: ReactNode;
}

/**
 * Right dock: the Agent chat only. The panel stays mounted when hidden so the
 * ACP session and transcript survive closing it. Width is dragged from the
 * left edge or stepped with the keyboard; double-click resets to the default.
 */
export function AgentDock({ open, width, maxWidth, ready, onResize, onClose, variant = 'dock', header = null, children }: AgentDockProps) {
  const dragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    return () => {
      document.body.classList.remove('resizing-dock');
    };
  }, []);

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    document.body.classList.remove('resizing-dock');
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released by the browser.
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width };
    document.body.classList.add('resizing-dock');
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    onResize(drag.startWidth + (drag.startX - event.clientX));
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onResize(width + AGENT_DOCK_KEYBOARD_STEP);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onResize(width - AGENT_DOCK_KEYBOARD_STEP);
    } else if (event.key === 'Home') {
      event.preventDefault();
      onResize(AGENT_DOCK_DEFAULT_WIDTH);
    }
  };

  const workspaceMode = variant === 'workspace';
  return (
    <aside
      className={'right-dock' + (workspaceMode ? ' agent-workspace-dock' : '')}
      id="agent-dock"
      hidden={workspaceMode ? undefined : !open}
      style={workspaceMode ? undefined : { width }}
      aria-label={workspaceMode ? 'Agent workspace thread' : 'Agent panel'}
    >
      {!workspaceMode && (
        <div
          key="resizer"
          className="dock-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize agent panel"
          aria-valuemin={AGENT_DOCK_MIN_WIDTH}
          aria-valuemax={Math.round(maxWidth)}
          aria-valuenow={Math.round(width)}
          tabIndex={0}
          title="Drag to resize · double-click to reset"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
          onDoubleClick={() => onResize(AGENT_DOCK_DEFAULT_WIDTH)}
        />
      )}
      {!workspaceMode && (
        <div key="dock-head" className="right-dock-head">
          <div className="right-dock-title">
            <span className={`agent-tab-dot ${ready ? 'ready' : 'off'}`} aria-hidden="true" />
            <span>Agent</span>
          </div>
          <button type="button" className="ag-close" onClick={onClose} aria-label="Close agent panel" title="Close agent panel">
            <Icon name="x" size={14} />
          </button>
        </div>
      )}
      {workspaceMode && header ? <div key="workspace-header" className="agent-thread-head-slot">{header}</div> : null}
      <div key="dock-body" className="right-dock-body">{children}</div>
    </aside>
  );
}