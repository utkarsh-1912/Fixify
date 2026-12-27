'use client';

import { X } from 'lucide-react';
import Overlay from './Overlay';

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-xl', lg: 'max-w-5xl' };

/** The one frame for pop-ups: a title, a scrolling body and an optional footer. `side` makes it a drawer on the right. */
export default function Dialog({ title, icon: Icon, onClose, size = 'md', side = false, dismissable = true, footer, children }) {
  return (
    <Overlay label={title} onClose={onClose} dismissable={dismissable} className={side ? 'flex justify-end' : 'flex items-center justify-center p-4'}>
      <div className={`fx-dialog ${WIDTHS[size]} ${side ? 'fx-dialog-side' : ''}`}>
        <header className="flex shrink-0 items-center gap-2.5 px-6 pb-3 pt-5">
          {Icon && <Icon className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />}
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">{title}</h2>
          <button type="button" onClick={onClose} className="fx-icon-btn" title="Close" aria-label="Close"><X className="h-4 w-4" aria-hidden="true" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6 pt-1">{children}</div>
        {footer && <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-[var(--border)] px-6 py-4">{footer}</footer>}
      </div>
    </Overlay>
  );
}
