'use client';

import { useState } from 'react';
import { Check, Dices, Eye, EyeOff, MessageSquare } from 'lucide-react';
import { Field } from '@/components/Option';
import { MIN_PASSPHRASE_LENGTH, validatePassphrase } from '@/lib/chatCrypto';

export const DEFAULT_ROOM = 'conformance-desk';
const KEYS = 'fixify-chat-keys'; // { room: passphrase }
const roomIdOf = (room) => room.trim().toLowerCase();
const allKeys = () => { try { const keys = JSON.parse(localStorage.getItem(KEYS)); return keys && typeof keys === 'object' ? keys : null; } catch { return null; } };

/**
 * The passphrase this browser knows for a room, or ''. Before each room had its own there was one, which belongs to
 * the room used last. The old shared default key is never reused: every room needs a passphrase its people chose.
 */
export function savedKey(room) {
  const id = roomIdOf(room);
  const keys = allKeys();
  if (keys) return typeof keys[id] === 'string' ? keys[id] : '';
  const key = localStorage.getItem('fixify-chat-secretKey') || '';
  return key === 'fix-sec-key-101' || id !== (localStorage.getItem('fixify-chat-roomId') || DEFAULT_ROOM) ? '' : key;
}
/** Call it before the room used last is changed. */
export function saveKey(room, key) {
  const last = localStorage.getItem('fixify-chat-roomId') || DEFAULT_ROOM;
  const keys = allKeys() ?? { [last]: savedKey(last) };
  localStorage.setItem(KEYS, JSON.stringify({ ...keys, [roomIdOf(room)]: key }));
  localStorage.setItem('fixify-chat-secretKey', key);
}
/** The form for another room: its own passphrase when known, else what was typed, but never the one saved for the room before. */
export const withRoom = (form, room) => ({ ...form, room, key: savedKey(room) || (form.key === savedKey(form.room) ? '' : form.key) });

const letters = (count) => Array.from(crypto.getRandomValues(new Uint8Array(count)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
/** A room name nobody else will pick by accident. */
const newRoom = () => `room-${letters(8)}`;
/** e.g. "k7mq-x2pd-9fhw-t3ba": easy to read out, and too long to guess. */
const newPassphrase = () => letters(16).match(/.{4}/g).join('-');

export function RoomField({ value, onChange }) {
  return (
    <div className="relative">
      <Field label="Room" hint="Same name, same room. The dice makes up a new one."><input value={value} maxLength={64} onChange={(e) => onChange(e.target.value)} placeholder="e.g. general" list="chat-rooms" className="fx-input w-full !pr-10" /></Field>
      <button type="button" title="Make up a new room name" aria-label="Make up a new room name" onClick={() => onChange(newRoom())} className="fx-icon-btn absolute right-0.5 top-5"><Dices aria-hidden="true" /></button>
    </div>
  );
}

export function PassphraseField({ value, onChange, onBlur }) {
  const [shown, setShown] = useState(false);
  const length = Math.min(value.trim().length, MIN_PASSPHRASE_LENGTH);
  const enough = length === MIN_PASSPHRASE_LENGTH;
  return (
    <div className="relative">
      <span aria-hidden="true" data-testid="passphrase-length" className={`absolute right-0 top-0 flex items-center gap-1 text-xs tabular-nums ${enough ? 'font-semibold text-ok' : 'text-[var(--text-muted)]'}`}>{enough && <Check className="h-3 w-3" />}{length}/{MIN_PASSPHRASE_LENGTH}</span>
      <Field label="Room passphrase" hint="At least 8 characters. Everyone in the room needs exactly the same one, and it is never sent to the server. The dice makes up a new one.">
        <input type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Secret key" className="fx-input w-full !pr-20" />
      </Field>
      <button type="button" title="Make up a passphrase" aria-label="Make up a passphrase" onClick={() => { onChange(newPassphrase()); setShown(true); }} className="fx-icon-btn absolute right-9 top-5"><Dices aria-hidden="true" /></button>
      <button type="button" title={shown ? 'Hide the passphrase' : 'Show the passphrase'} aria-label={shown ? 'Hide the passphrase' : 'Show the passphrase'} onClick={() => setShown(!shown)} className="fx-icon-btn absolute right-0.5 top-5">{shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
    </div>
  );
}

/** Asks for a name, a room and its passphrase. With `room` the room is fixed. */
export default function JoinForm({ room, rooms = [], onJoin }) {
  const [form, setForm] = useState(() => {
    const first = room || localStorage.getItem('fixify-chat-roomId') || DEFAULT_ROOM;
    return { room: first, name: localStorage.getItem('fixify-chat-username') || '', key: savedKey(first) };
  });
  const canEncrypt = Boolean(globalThis.crypto?.subtle); // browsers offer it on https and localhost only
  const ready = canEncrypt && form.name.trim() && form.room.trim() && !validatePassphrase(form.key);
  const untouched = !form.name && !form.key && form.room === (room || DEFAULT_ROOM) && !localStorage.getItem('fixify-chat-username') && !savedKey(form.room);
  const join = (e) => {
    e.preventDefault();
    if (!ready) return;
    const id = roomIdOf(form.room);
    saveKey(id, form.key.trim());
    localStorage.setItem('fixify-chat-roomId', id);
    localStorage.setItem('fixify-chat-username', form.name.trim());
    localStorage.setItem('fixify-chat-isJoined', 'true');
    onJoin({ room: id, name: form.name.trim(), key: form.key.trim() });
  };
  const forget = () => {
    ['fixify-chat-username', 'fixify-chat-secretKey', KEYS].forEach((key) => localStorage.removeItem(key));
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
        <Field label="Your name"><input value={form.name} maxLength={64} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Jamie" className="fx-input w-full" /></Field>
        {!room && <RoomField value={form.room} onChange={(name) => setForm(withRoom(form, name))} />}
        <PassphraseField value={form.key} onChange={(key) => setForm({ ...form, key })} />
        {!canEncrypt && <p role="alert" className="text-sm text-bad">This browser cannot encrypt on this address. Open the page with https, or as localhost.</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={!ready} title={ready ? undefined : 'Enter your name, a room and a passphrase of at least 8 characters'} className="fx-btn-primary flex-1">Join room</button>
          <button type="button" onClick={forget} disabled={untouched} title="Clear the name, room and passphrases saved in this browser" className="fx-btn-ghost">Reset</button>
        </div>
        {rooms.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border)] pt-3"><p className="text-xs text-[var(--text-muted)]">Rooms in use now</p>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{rooms.map((r) => <button key={r} type="button" aria-pressed={form.room === r} onClick={() => setForm(withRoom(form, r))} className="fx-btn-secondary fx-btn-sm max-w-full"><span className="truncate">{r}</span></button>)}</div></div>
        )}
      </form>
    </div>
  );
}
