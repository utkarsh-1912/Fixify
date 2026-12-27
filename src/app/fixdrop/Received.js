'use client';

import { copyText } from '@/lib/copyText';
import { useEffect, useState } from 'react';
import { Archive, Check, Copy, Download, ExternalLink, GitCompare, Inbox, Users } from 'lucide-react';
import Panel from '@/components/Panel';
import { formatBytes, saveBlob } from '@/lib/fixdrop/format';
import { previewMimeFor } from '@/lib/safeFile';

function TextItem({ blob }) {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    blob.slice(0, 200_000).text().then((t) => live && setText(t));
    return () => { live = false; };
  }, [blob]);
  const copy = async () => {
    await copyText(await blob.text());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="space-y-2">
      <pre className="fx-custom-scroll max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 font-mono text-xs">{text}</pre>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="fx-btn-secondary fx-btn-sm">{copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}</button>
        {/8=FIXT?\.\d/.test(text) && (
          <button type="button" className="fx-btn-secondary fx-btn-sm" title="Opens in a new tab, so your transfers continue" onClick={() => { localStorage.setItem('fixify-compare-msg1', text); window.open('/compare', '_blank', 'noopener'); }}>
            <GitCompare className="h-3.5 w-3.5" aria-hidden="true" /> Compare
          </button>
        )}
      </div>
    </div>
  );
}

// Files come from other people. Opening one shows it from our own address, so only harmless types are previewed.
function preview(item) {
  const url = URL.createObjectURL(new Blob([item.blob], { type: previewMimeFor(item.name) }));
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function saveAll(items) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const taken = new Set();
  for (const item of items) {
    let name = item.name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = item.name.replace(/(\.[^.]*)?$/, ` (${n})$1`);
    taken.add(name.toLowerCase());
    zip.file(name, item.blob);
  }
  saveBlob(await zip.generateAsync({ type: 'blob' }), `FixDrop-${new Date().toISOString().slice(0, 10)}.zip`);
}

/** Everything received on this page, however it arrived. Kept until the page is closed. */
export default function Received({ items, onClear, onPassOn, roomCode }) {
  if (!items.length) return null;
  return (
    <Panel icon={Inbox} title="Received" actions={<>
      {items.length > 1 && <button type="button" onClick={() => saveAll(items)} className="fx-btn-secondary fx-btn-sm"><Archive className="h-3.5 w-3.5" aria-hidden="true" /> Save all as ZIP</button>}
      <button type="button" onClick={onClear} className="fx-btn-secondary fx-btn-sm">Clear</button>
    </>}>
      <ul className="divide-y divide-[var(--border)]">
        {items.map((item) => (
          <li key={item.key} className="space-y-2 py-2 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-medium" title={item.name}>{item.name}</p>
                <p className="truncate text-xs text-[var(--text-muted)]">{formatBytes(item.size)}, from {item.from}</p>
              </div>
              {previewMimeFor(item.name) && item.kind !== 'text' && <button type="button" onClick={() => preview(item)} className="fx-icon-btn" title={`Open ${item.name}`} aria-label={`Open ${item.name}`}><ExternalLink aria-hidden="true" /></button>}
              {onPassOn && item.address && <button type="button" disabled={item.passedOn === roomCode} onClick={() => onPassOn(item)} className="fx-icon-btn" title={item.passedOn === roomCode ? 'Shared with the room' : 'Share with the other devices in the room'} aria-label={`Share ${item.name} with the room`}><Users aria-hidden="true" /></button>}
              <button type="button" onClick={() => saveBlob(item.blob, item.name)} className="fx-btn-secondary fx-btn-sm"><Download className="h-3.5 w-3.5" aria-hidden="true" /> Save</button>
            </div>
            {item.kind === 'text' && <TextItem blob={item.blob} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
