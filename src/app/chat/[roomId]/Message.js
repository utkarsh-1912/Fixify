'use client';

import { useState } from 'react';
import { Check, Copy, Package, Pin, Plus, RotateCcw, SmilePlus, Undo2 } from 'lucide-react';
import SohVisualizer from '@/components/SohVisualizer';
import { copyText } from '@/lib/copyText';
import { QUICK_REACTIONS } from '@/lib/emoji';
import { WORKSTATE_PREFIX, inspectWorkstate } from '@/lib/workstate';

export const PARTS = { dialect: 'Custom dictionary', tasks: 'Task board', whiteboard: 'Whiteboard' };
const isFix = (text) => /^8=FIX/i.test(text.trim()) || text.includes('\x01') || (text.includes('|') && /(^|\|)35=/.test(text));

/** The text of a message; a FIX message is shown field by field. */
export function MessageText({ message }) {
  if (message.plain === null) return <p className="opacity-70">Decrypting…</p>;
  if (!message.readable) return <p>This message was written with another passphrase, so it cannot be read.</p>;
  if (message.plain.startsWith(WORKSTATE_PREFIX)) return <p>Shared parts of a workspace</p>;
  if (isFix(message.plain)) return <div className="rounded-lg bg-[var(--card)] p-2 text-[var(--foreground)]"><SohVisualizer content={message.plain} /></div>;
  return <p className="whitespace-pre-wrap break-words">{message.plain}</p>;
}

function Bundle({ message, applied, onApply, onUndo }) {
  const result = inspectWorkstate(message.plain);
  return (
    <div className="min-w-56 space-y-2 rounded-lg bg-[var(--card)] p-2.5 text-[var(--foreground)]">
      <p className="flex items-center gap-2 font-semibold"><Package className="h-4 w-4" aria-hidden="true" /> Shared from a workspace</p>
      <ul className="text-xs text-[var(--text-muted)]">
        {Object.entries(result.accepted).map(([part, v]) => <li key={part}>{PARTS[part]}: {v.summary}</li>)}
        {Object.entries(result.rejected).map(([part, why]) => <li key={part} className="text-bad">{PARTS[part]} cannot be used: {why}</li>)}
        {!result.ok && result.error && <li className="text-bad">{result.error}</li>}
      </ul>
      {message.legacy ? <p className="text-xs text-warn">Sent with an old, unprotected method, so it cannot be used. Ask for it again.</p>
        : applied ? <button type="button" onClick={onUndo} className="fx-btn-secondary fx-btn-sm"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Bring my own data back</button>
          : result.ok && <button type="button" onClick={() => onApply(result)} className="fx-btn-secondary fx-btn-sm">Use these here</button>}
    </div>
  );
}

export default function Message({ message, own, me, flash, applied, onReact, onMore, onPin, onApply, onUndo, onRetry, onDrop }) {
  const [open, setOpen] = useState(false); // the tools, on a touch screen
  const [copied, setCopied] = useState(false);
  const bundle = message.readable && message.plain?.startsWith(WORKSTATE_PREFIX);
  const settled = !message.sending && !message.error;
  const copy = async () => { if (await copyText(message.plain)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } };
  const tool = 'flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md text-sm hover:bg-[var(--card-hover)] [&>svg]:h-3.5 [&>svg]:w-3.5';
  return (
    <li id={`chat-msg-${message.id}`} className={`group flex ${own ? 'justify-end' : ''}`}>
      <div className="relative w-fit max-w-[88%] sm:max-w-xl">
        <p className={`mb-0.5 flex items-center gap-1.5 px-1 text-xs text-[var(--text-muted)] ${own ? 'justify-end' : ''}`}>
          {!own && <span className="font-semibold text-[var(--foreground)]">{message.sender}</span>}
          <time dateTime={message.timestamp} title={new Date(message.timestamp).toLocaleString()}>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          {message.isPinned && <span className="flex items-center gap-1"><Pin className="h-3 w-3" aria-hidden="true" /> Pinned</span>}
          {message.sending && <span>Sending…</span>}
        </p>
        <div onClick={() => setOpen(!open)} className={`rounded-2xl border px-2.5 py-2 text-sm transition-shadow ${own ? 'rounded-tr-md border-transparent bg-[var(--primary)] text-[var(--background)]' : 'rounded-tl-md border-[var(--border)] bg-[var(--background)]'} ${flash ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--card)]' : ''}`}>
          {bundle ? <Bundle message={message} applied={applied} onApply={onApply} onUndo={onUndo} /> : <MessageText message={message} />}
        </div>
        {message.error && <p role="alert" className="mt-1 flex flex-wrap items-center justify-end gap-2 text-xs text-bad">Not sent. {message.error} <button type="button" onClick={onRetry} className="fx-btn-secondary fx-btn-sm"><RotateCcw className="h-3 w-3" aria-hidden="true" /> Try again</button><button type="button" onClick={onDrop} className="cursor-pointer underline">Remove</button></p>}
        {Object.keys(message.reactions || {}).length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${own ? 'justify-end' : ''}`}>{Object.entries(message.reactions).map(([emoji, users]) => <button key={emoji} type="button" aria-pressed={users.includes(me)} title={users.join(', ')} aria-label={`${emoji} from ${users.join(', ')}`} onClick={() => onReact(emoji)} className={`cursor-pointer rounded-full border px-2 py-0.5 text-xs ${users.includes(me) ? 'border-[var(--primary)]' : 'border-[var(--border)]'} hover:bg-[var(--card-hover)]`}>{emoji} {users.length}</button>)}</div>
        )}
        {settled && (
          <div className={`absolute -top-3 z-10 flex rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5 shadow-[var(--shadow-raised)] ${own ? 'right-2' : 'left-2'} ${open ? '' : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100'}`}>
            <button type="button" aria-pressed={Boolean(message.isPinned)} title={message.isPinned ? 'Unpin' : 'Pin'} aria-label={message.isPinned ? 'Unpin' : 'Pin'} onClick={onPin} className={tool}><Pin className={message.isPinned ? 'fill-current' : ''} aria-hidden="true" /></button>
            {message.readable && !bundle && <button type="button" title="Copy" aria-label="Copy" onClick={copy} className={tool}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>}
            {QUICK_REACTIONS.map((emoji) => <button key={emoji} type="button" aria-label={`React with ${emoji}`} onClick={() => onReact(emoji)} className={`${tool} hidden sm:flex`}>{emoji}</button>)}
            <button type="button" title="Another reaction" aria-label="Another reaction" onClick={onMore} className={tool}><SmilePlus className="sm:hidden" aria-hidden="true" /><Plus className="hidden sm:block" aria-hidden="true" /></button>
          </div>
        )}
      </div>
    </li>
  );
}
