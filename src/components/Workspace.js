'use client';

import { useEffect, useState } from 'react';
import { PanelLeft, PanelRight, X } from 'lucide-react';
import PageTitle from './PageTitle';

const LIMITS = { left: [260, 560], right: [280, 720] };
const clamp = (side, width) => Math.round(Math.min(LIMITS[side][1], Math.max(LIMITS[side][0], width)));

function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}

/** The edge of a side pane: drag it, or focus it and use the arrow keys. */
function Divider({ side, label, width, onWidth }) {
  const grow = side === 'left' ? 1 : -1;
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      aria-valuenow={width}
      aria-valuemin={LIMITS[side][0]}
      aria-valuemax={LIMITS[side][1]}
      className="ws-divider"
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const frame = e.currentTarget.parentElement.getBoundingClientRect();
        onWidth(clamp(side, side === 'left' ? e.clientX - frame.left : frame.right - e.clientX));
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
        if (!step) return;
        e.preventDefault();
        onWidth(clamp(side, width + step * grow));
      }}
    />
  );
}

/**
 * The screen every tool uses: a title bar, then input and settings (`left`), the results (children) and the
 * details of the selected item (`right`). On a desktop it fills the window and each pane scrolls by itself;
 * on smaller screens the panes stack. Pane widths and hidden panes are remembered per tool (`id`); a hidden pane
 * stays mounted, so nothing typed in it is lost.
 * With `onCloseRight` the right pane holds the selected item: it opens when `right` is set and closes with its
 * button or Escape. Set `rightTitle={null}` when the content brings its own heading and close button.
 * `flush` drops the padding around the results, for canvases and editors.
 */
export default function Workspace({
  id, icon, title, description, onInfo, extra, actions,
  left, leftTitle = 'Input', leftWidth = 340,
  right, rightTitle = 'Details', rightWidth = 380, onCloseRight,
  flush = false, className = '', children,
}) {
  const key = `fixify-workspace-${id}`;
  const [view, setView] = useState({});
  useEffect(() => {
    setView(readSaved(key));
  }, [key]);

  // Escape closes the selected item, unless a popup is open or a text box has the focus.
  const open = Boolean(right && onCloseRight);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && !e.target.closest?.('input, textarea, select')) onCloseRight();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, onCloseRight]);

  const change = (patch) => {
    const next = { ...view, ...patch };
    setView(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  const width = { left: view.left || leftWidth, right: view.right || rightWidth };
  const showLeft = Boolean(left) && !view.hideLeft;
  const showRight = Boolean(right) && (Boolean(onCloseRight) || !view.hideRight);

  return (
    <div className={`ws ${className}`}>
      <header className="ws-bar">
        <PageTitle compact icon={icon} title={title} description={description} onInfo={onInfo} extra={extra} />
        <div className="ws-actions">
          {actions}
          {left && (
            <button type="button" className="ws-toggle" aria-pressed={showLeft} title={`${showLeft ? 'Hide' : 'Show'} ${leftTitle.toLowerCase()}`} aria-label={`${leftTitle} panel`} onClick={() => change({ hideLeft: showLeft })}>
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {right && !onCloseRight && (
            <button type="button" className="ws-toggle" aria-pressed={showRight} title={`${showRight ? 'Hide' : 'Show'} ${rightTitle.toLowerCase()}`} aria-label={`${rightTitle} panel`} onClick={() => change({ hideRight: showRight })}>
              <PanelRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      <div className="ws-body">
        {left && (
          <>
            <aside aria-label={leftTitle} className={`ws-side ws-left ${showLeft ? '' : 'ws-hidden'}`} style={{ '--ws-width': `${width.left}px` }}>
              <div className="ws-side-body">{left}</div>
            </aside>
            {showLeft && <Divider side="left" label={leftTitle.toLowerCase()} width={width.left} onWidth={(w) => change({ left: w })} />}
          </>
        )}
        <div className={`ws-main ${flush ? 'ws-flush' : ''}`}>{children}</div>
        {right && (
          <>
            {showRight && <Divider side="right" label={(rightTitle || 'Details').toLowerCase()} width={width.right} onWidth={(w) => change({ right: w })} />}
            <aside aria-label={rightTitle || 'Details'} className={`ws-side ws-right ${onCloseRight ? 'ws-item' : ''} ${showRight ? '' : 'ws-hidden'}`} style={{ '--ws-width': `${width.right}px` }}>
              {rightTitle && <div className="ws-side-title">
                <h2>{rightTitle}</h2>
                {onCloseRight && <button type="button" className="ws-toggle" title="Close details" aria-label="Close details" onClick={onCloseRight}><X className="h-4 w-4" aria-hidden="true" /></button>}
              </div>}
              <div className="ws-side-body">{right}</div>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

/** What the results area says before there are any results. */
export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center gap-3 p-8 text-center">
      {Icon && <Icon className="h-8 w-8 text-[var(--text-faint)]" aria-hidden="true" />}
      <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
      {children && <div className="max-w-md text-sm text-[var(--text-muted)]">{children}</div>}
    </div>
  );
}

/** A titled block in a side pane. */
export function PaneSection({ title, actions, children }) {
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[var(--foreground)]">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
