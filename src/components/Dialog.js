'use client';

import { X } from 'lucide-react';
import Overlay from './Overlay';

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-xl', wide: 'max-w-3xl', lg: 'max-w-5xl', full: 'max-w-6xl h-[90vh]' };

/**
 * The one frame for pop-ups: a title, a scrolling body and an optional footer. `side` makes it a drawer on
 * the right; `actions` go next to the close button; `label` names it for screen readers when the title varies.
 */
export default function Dialog({ title, subtitle, label = title, icon: Icon, onClose, size = 'md', side = false, dismissable = true, actions, footer, children }) {
  return (
    <Overlay label={label} onClose={onClose} dismissable={dismissable} className={side ? 'flex justify-end' : 'flex items-center justify-center p-2.5 sm:p-3'}>
      <div className={`fx-dialog ${WIDTHS[size]} ${side ? 'fx-dialog-side' : ''}`}>
        <header className="shrink-0 space-y-2 px-4 pb-3 pt-4 sm:px-5">
          <div className="flex items-center gap-x-3">
          {Icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-faint)] text-[var(--primary)]"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold leading-snug tracking-tight">{title}</h2>
            {subtitle && <p className="text-sm text-[var(--text-muted)]">{subtitle}</p>}
          </div>
          {actions && <div className="hidden items-center gap-2 sm:flex">{actions}</div>}
          <button type="button" onClick={onClose} className="fx-icon-btn self-start" title="Close" aria-label="Close"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 sm:hidden">{actions}</div>}
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5 pt-1 sm:px-5 text-sm">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-4 py-3 sm:px-5">{footer}</footer>}
      </div>
    </Overlay>
  );
}
