'use client';

import { useState } from 'react';
import { Check, FileText, Info, Minus, Paperclip, Plus, UploadCloud, X } from 'lucide-react';
import Chips from '@/components/Chips';
import Dialog from '@/components/Dialog';
import DropArea from '@/components/DropArea';
import Loader from '@/components/Loader';
import Tabs from '@/components/Tabs';
import { PaneSection } from '@/components/Workspace';
import { MASK_CHOICES, MASK_PRESETS, tagsOf } from '@/lib/fixdrop/mask';
import { MAX_FILE } from '@/lib/fixdrop/transfer';
import { formatBytes } from '@/lib/fixdrop/format';
import { getTagName } from '@/lib/fixParser';
import { PLAIN_TEXT } from '@/lib/plainText';
import MaskPreview from './MaskPreview';

const KINDS = [{ id: 'files', label: 'Files', icon: UploadCloud }, { id: 'text', label: 'Text', icon: FileText }];

/** What will be sent, whichever way is chosen: files, pasted text, and what to hide in them. */
export default function SendPane({ items, onItems, onClear, draft, onDraft, onKeepText, mask, onMask }) {
  const [kind, setKind] = useState('files');
  const [preview, setPreview] = useState(false);
  const chosen = MASK_CHOICES.filter((c) => mask[c.id]).map((c) => c.id).join();
  const preset = MASK_PRESETS.find((p) => p.choices.join() === chosen)?.id;
  const usePreset = (id) => onMask({ ...mask, ...Object.fromEntries(MASK_CHOICES.map((c) => [c.id, MASK_PRESETS.find((p) => p.id === id).choices.includes(c.id)])) });

  const add = (files) => {
    const large = files.find((f) => f.size > MAX_FILE);
    if (large) throw new Error(`"${large.name}" is over 4 GB, the largest file FixDrop sends.`);
    onItems((list) => [...list, ...files]);
  };

  return (
    <>
      <PaneSection collapsible title="Add" actions={<Tabs label="What to add" options={KINDS} value={kind} onChange={setKind} />}>
        {kind === 'files' ? <DropArea label="Files to share" title="Drop files, or click to choose" hint="Any type, up to 4 GB each" multiple className="min-h-28" onFiles={add} /> : <>
          <textarea {...PLAIN_TEXT} aria-label="Text to share" value={draft} onChange={(e) => onDraft(e.target.value)} placeholder="Paste a FIX message or a note" className="fx-input block h-36 w-full resize-y font-mono text-xs" />
          <button type="button" disabled={!draft.trim()} onClick={onKeepText} className="fx-btn-secondary fx-btn-sm"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add another text</button>
        </>}
      </PaneSection>
      {items.length > 0 && (
        <PaneSection collapsible title={`Ready to send (${items.length})`} actions={<button type="button" onClick={onClear} className="fx-btn-secondary fx-btn-sm">Clear</button>}>
          <ul className="space-y-1.5">
            {items.map((item, index) => (
              <li key={draft && index === items.length - 1 ? 'draft' : item.key} className="fx-item flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] py-1 pl-3 pr-1 text-sm">
                {item.kind === 'text' ? <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : <Paperclip className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" title={item.name}>{item.name}</span>
                  <span className={`block text-xs ${item.error ? 'text-bad' : 'text-[var(--text-muted)]'}`}>
                    {item.error || (item.file ? `${formatBytes(item.file.size)}${item.masked ? `, ${item.masked.toLocaleString('en-US')} field${item.masked === 1 ? '' : 's'} masked` : item.masked === 0 ? ', nothing to mask' : ''}` : 'Masking…')}
                  </span>
                </span>
                {!item.file && !item.error && <Loader />}
                <button type="button" onClick={() => (draft && index === items.length - 1 ? onDraft('') : onItems((list) => list.filter((i) => i !== item.source)))} className="fx-icon-btn" title={`Remove ${item.name}`} aria-label={`Remove ${item.name}`}><X aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        </PaneSection>
      )}
      <PaneSection collapsible={mask.on} keepActions title="Mask FIX fields" actions={<span className="flex items-center gap-1.5">
        <button type="button" onClick={() => setPreview(true)} title="About masking" aria-label="About masking" className="fx-icon-btn"><Info aria-hidden="true" /></button>
        <input type="checkbox" aria-label="Mask FIX fields" checked={mask.on} onChange={(e) => onMask({ ...mask, on: e.target.checked })} />
      </span>}>
        {mask.on && (
          <div className="fx-unfold grid gap-1.5 text-sm">
            <Chips label="Masking presets" options={MASK_PRESETS} value={preset} onChange={usePreset} />
            {MASK_CHOICES.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center justify-between gap-3">
                {c.label} <input type="checkbox" checked={Boolean(mask[c.id])} onChange={(e) => onMask({ ...mask, [c.id]: e.target.checked })} />
              </label>
            ))}
          </div>
        )}
      </PaneSection>
      {preview && (
        <Dialog title="About masking" subtitle="Hides the values you choose before anything is sent." icon={Info} size="wide" onClose={() => setPreview(false)}>
          <section aria-label="What masking changes" className="space-y-2.5"><h3 className="font-semibold">Preview</h3><MaskPreview items={items} mask={mask} /></section>
          <section aria-label="Fields" className="space-y-2.5">
            <h3 className="font-semibold">Fields</h3>
            <dl className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {MASK_CHOICES.map((c) => {
                const on = mask.on && mask[c.id];
                return (
                  <div key={c.id} className="grid gap-x-4 gap-y-2 px-3.5 py-3 sm:grid-cols-[12.5rem_1fr]">
                    <dt className="flex items-center gap-2 self-start font-medium leading-6">{on ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Minus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}{c.label}<span className="sr-only">{on ? ', masked' : ', not masked'}</span></dt>
                    <dd className="flex flex-wrap gap-1.5">{tagsOf(c).map((tag) => <span key={tag} className="rounded-md bg-[var(--background)] px-2 py-0.5 text-xs leading-5 text-[var(--text-muted)]"><b className="font-mono font-semibold text-[var(--foreground)]">{tag}</b> {getTagName(tag)}</span>)}</dd>
                  </div>
                );
              })}
            </dl>
          </section>
          <p className="text-xs text-[var(--text-muted)]">Works on pasted text and on .log, .txt, .fix and .csv files up to 100 MB. Everything else is sent as it is. Body length and checksum are worked out again, so masked messages stay valid.</p>
        </Dialog>
      )}
    </>
  );
}
