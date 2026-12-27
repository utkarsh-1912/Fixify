'use client';

import { useState } from 'react';
import { FileText, Paperclip, Plus, X } from 'lucide-react';
import DropArea from '@/components/DropArea';
import Loader from '@/components/Loader';
import { PaneSection } from '@/components/Workspace';
import { MASK_CHOICES } from '@/lib/fixdrop/mask';
import { MAX_FILE } from '@/lib/fixdrop/transfer';
import { formatBytes } from '@/lib/fixdrop/format';

/** What will be sent, whichever way is chosen: files, pasted text, and what to hide in them. */
export default function SendPane({ items, onItems, mask, onMask }) {
  const [text, setText] = useState('');

  const add = (files) => {
    const large = files.find((f) => f.size > MAX_FILE);
    if (large) throw new Error(`"${large.name}" is over 4 GB, the largest file FixDrop sends.`);
    onItems((list) => [...list, ...files]);
  };
  const addText = () => {
    const file = new File([text], `message-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.txt`, { type: 'text/plain' });
    file.kind = 'text';
    add([file]);
    setText('');
  };

  return (
    <>
      <PaneSection title="Files">
        <DropArea label="Files to share" title="Drop files, or click to choose" hint="Any type, up to 4 GB each" multiple className="min-h-32" onFiles={add} />
      </PaneSection>
      <PaneSection title="Text">
        <textarea aria-label="Text to share" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a FIX message or a note" className="fx-input h-24 w-full resize-y font-mono text-xs" />
        <button type="button" disabled={!text.trim()} onClick={addText} className="fx-btn-secondary"><Plus className="h-4 w-4" aria-hidden="true" /> Add text</button>
      </PaneSection>
      {items.length > 0 && (
        <PaneSection title={`Ready to send (${items.length})`} actions={<button type="button" onClick={() => onItems([])} className="fx-btn-secondary fx-btn-sm">Clear</button>}>
          <ul className="space-y-1.5">
            {items.map((item) => (
              <li key={item.key} className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] py-1 pl-3 pr-1 text-sm">
                {item.kind === 'text' ? <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : <Paperclip className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" title={item.name}>{item.name}</span>
                  <span className={`block text-xs ${item.error ? 'text-bad' : 'text-[var(--text-muted)]'}`}>
                    {item.error || (item.file ? `${formatBytes(item.file.size)}${item.masked ? `, ${item.masked.toLocaleString('en-US')} field${item.masked === 1 ? '' : 's'} masked` : item.masked === 0 ? ', nothing to mask' : ''}` : 'Masking…')}
                  </span>
                </span>
                {!item.file && !item.error && <Loader />}
                <button type="button" onClick={() => onItems((list) => list.filter((i) => i !== item.source))} className="fx-icon-btn" title={`Remove ${item.name}`} aria-label={`Remove ${item.name}`}><X aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        </PaneSection>
      )}
      <PaneSection title="Mask FIX fields" actions={<input type="checkbox" aria-label="Mask FIX fields" checked={mask.on} onChange={(e) => onMask({ ...mask, on: e.target.checked })} className="h-4 w-4 accent-[var(--action)]" />}>
        <p className="text-xs text-[var(--text-muted)]">Applies to pasted text and .log, .txt, .fix and .csv files. Everything else is sent as it is.</p>
        {mask.on && (
          <div className="grid gap-1.5 text-sm">
            {MASK_CHOICES.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={Boolean(mask[c.id])} onChange={(e) => onMask({ ...mask, [c.id]: e.target.checked })} className="h-4 w-4 accent-[var(--action)]" /> {c.label}
              </label>
            ))}
          </div>
        )}
      </PaneSection>
    </>
  );
}
