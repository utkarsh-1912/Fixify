'use client';

import { useEffect, useState } from 'react';
import { PanelLeft, PanelRight, X } from 'lucide-react';
import PageTitle from './PageTitle';
import FoldButton from './FoldButton';
import Loader from './Loader';
import useClosed from './useClosed';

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
 * `leftFooter` holds the main button of the left pane; it stays in view while the pane scrolls.
 * `flush` drops the padding around the results, for canvases and editors.
 */
export default function Workspace({
  id, icon, title, description, onInfo, extra, actions,
  left, leftFooter, leftTitle = 'Input', leftWidth = 340,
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
              {leftFooter && <div className="ws-side-foot">{leftFooter}</div>}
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

/** A faint sketch of the results, so an empty screen shows what will be there. */
function Preview() {
  const line = 'rounded-full bg-[var(--shade-4)]';
  return (
    <div aria-hidden="true" className="fx-preview pointer-events-none absolute inset-0 flex flex-col gap-3 p-4">
      <div className="grid grid-cols-4 gap-3">
        {[50, 70, 40, 60].map((w, i) => <div key={i} className="space-y-3 rounded-2xl border border-[var(--border)] p-4"><div className={`${line} h-2`} style={{ width: `${w}%` }} /><div className={`${line} h-5 w-1/3`} /></div>)}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr] gap-3">
        <div className="flex items-end gap-[3%] rounded-2xl border border-[var(--border)] p-5">
          {[38, 55, 46, 72, 60, 88, 64, 79, 52, 67, 43, 58].map((h, i) => <div key={i} className="flex-1 rounded-t-md bg-[var(--shade-4)]" style={{ height: `${h}%` }} />)}
        </div>
        <div className="space-y-5 rounded-2xl border border-[var(--border)] p-5">
          {[80, 60, 90, 50, 70, 65].map((w, i) => <div key={i} className="flex items-center gap-3"><div className="h-6 w-6 shrink-0 rounded-lg bg-[var(--shade-4)]" /><div className={`${line} h-2`} style={{ width: `${w}%` }} /></div>)}
        </div>
      </div>
    </div>
  );
}

/** What the results area says before there are any results. `onExample` offers to fill it with the sample. */
export function EmptyState({ icon: Icon, title, children, onExample, preview = false, busy = false }) {
  return (
    <div className={`${(preview || onExample) && !busy ? 'fx-start' : ''} relative flex h-full min-h-72 flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-center`}>
      {(preview || onExample) && <Preview />}
      <div className="relative flex max-w-xl flex-col items-center gap-3 rounded-3xl bg-[var(--card)] px-6 py-5 shadow-[0_0_2.5rem_2rem_var(--card)]">
      {busy && <Loader className="mb-2 h-16 w-16 text-[var(--primary)]" />}
      {Icon && !busy && <span className="mb-1 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-raised)]"><Icon className="h-6 w-6 text-[var(--primary)]" aria-hidden="true" /></span>}
      <p className="text-lg font-semibold tracking-tight text-[var(--foreground)]">{title}</p>
      {children && <div className="max-w-md text-sm text-[var(--text-muted)]">{children}</div>}
      {onExample && <button type="button" onClick={onExample} className="fx-btn-primary mt-2">See an example</button>}
      </div>
    </div>
  );
}

/** A titled block of a side pane. With `collapsible` its title folds it away, and that is remembered. */
export function PaneSection({ title, actions, collapsible = false, children }) {
  const [closed, toggle] = useClosed(title, collapsible);
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h2 className="min-w-0 text-sm font-semibold text-[var(--foreground)]">{collapsible ? <FoldButton closed={closed} onClick={toggle}>{title}</FoldButton> : title}</h2>
        {!closed && actions}
      </div>
      <div hidden={closed} className="space-y-2">{children}</div>
    </section>
  );
}
