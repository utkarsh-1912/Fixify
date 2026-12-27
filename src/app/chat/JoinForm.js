'use client';

import { useState } from 'react';
import { Eye, EyeOff, MessageSquare } from 'lucide-react';
import { Field } from '@/components/Option';
import { validatePassphrase } from '@/lib/chatCrypto';

export const DEFAULT_ROOM = 'conformance-desk';
/** The old shared default key is never reused: every room needs a passphrase its people chose. */
export const savedKey = () => { const key = localStorage.getItem('fixify-chat-secretKey') || ''; return key === 'fix-sec-key-101' ? '' : key; };

export function PassphraseField({ value, onChange, onBlur }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Field label="Room passphrase" hint="At least 8 characters. Everyone in the room needs the same one, and it is never sent to the server.">
        <input type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} autoComplete="off" placeholder="Secret key" className="fx-input w-full !pr-10" />
      </Field>
      <button type="button" title={shown ? 'Hide the passphrase' : 'Show the passphrase'} aria-label={shown ? 'Hide the passphrase' : 'Show the passphrase'} onClick={() => setShown(!shown)} className="fx-icon-btn absolute right-0.5 top-5">{shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
    </div>
  );
}

/** Asks for a name, a room and its passphrase. With `room` the room is fixed. */
export default function JoinForm({ room, rooms = [], onJoin }) {
  const [form, setForm] = useState(() => ({ room: room || localStorage.getItem('fixify-chat-roomId') || DEFAULT_ROOM, name: localStorage.getItem('fixify-chat-username') || '', key: savedKey() }));
  const ready = form.name.trim() && form.room.trim() && !validatePassphrase(form.key);
  const join = (e) => {
    e.preventDefault();
    if (!ready) return;
    const id = form.room.trim().toLowerCase();
    localStorage.setItem('fixify-chat-roomId', id);
    localStorage.setItem('fixify-chat-username', form.name.trim());
    localStorage.setItem('fixify-chat-secretKey', form.key.trim());
    localStorage.setItem('fixify-chat-isJoined', 'true');
    onJoin({ room: id, name: form.name.trim(), key: form.key.trim() });
  };
  const forget = () => {
    ['fixify-chat-username', 'fixify-chat-secretKey'].forEach((key) => localStorage.removeItem(key));
    localStorage.setItem('fixify-chat-roomId', DEFAULT_ROOM);
    localStorage.setItem('fixify-chat-isJoined', 'false');
    setForm({ room: room || DEFAULT_ROOM, name: '', key: '' });
  };
  return (
    <div className="flex min-h-[70vh] items-center justify-center py-4">
      <form onSubmit={join} className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] shadow-[var(--shadow-raised)]"><MessageSquare className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0"><h1 className="truncate text-xl font-bold tracking-tight">{room ? `Join ${room}` : 'Team Chat'}</h1><p className="text-sm text-[var(--text-muted)]">Messages are encrypted in your browser. The server cannot read them.</p></div>
        </div>
        <Field label="Your name"><input value={form.name} maxLength={64} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Jammie" className="fx-input w-full" /></Field>
        {!room && <Field label="Room"><input value={form.room} maxLength={64} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="e.g. general" list="chat-rooms" className="fx-input w-full" /></Field>}
        <PassphraseField value={form.key} onChange={(key) => setForm({ ...form, key })} />
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} title={ready ? undefined : 'Enter your name, a room and a passphrase of at least 8 characters'} className="fx-btn-primary flex-1">Join room</button>
          <button type="button" onClick={forget} title="Clear the name, room and passphrase saved in this browser" className="fx-btn-secondary">Reset</button>
        </div>
        {rooms.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border)] pt-3"><p className="text-xs text-[var(--text-muted)]">Rooms in use now</p>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{rooms.map((r) => <button key={r} type="button" aria-pressed={form.room === r} onClick={() => setForm({ ...form, room: r })} className="fx-btn-secondary fx-btn-sm max-w-full"><span className="truncate">{r}</span></button>)}</div></div>
        )}
      </form>
    </div>
  );
}
