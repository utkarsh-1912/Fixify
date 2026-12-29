'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { decryptMessage, encryptMessage } from '@/lib/chatCrypto';

const URL = '/chat/api/messages';

/** The id this browser is known by. The first one in a room owns it. */
function userIdOf() {
  let id = localStorage.getItem('fixify-chat-userId');
  if (!id) { id = uuid(); localStorage.setItem('fixify-chat-userId', id); }
  return id;
}
const saved = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Throws with a message for people when the server refuses or cannot be reached. */
async function post(body) {
  let res;
  try {
    res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('The server could not be reached.');
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The server refused this.');
}

/** One chat room: its messages (decrypted here), its people, and what can be done in it. */
export function useRoom(roomId, name, secret, joined) {
  const [userId] = useState(() => (typeof window === 'undefined' ? '' : userIdOf()));
  const [stored, setStored] = useState([]); // as the server has them
  const [unsent, setUnsent] = useState([]); // written here and not confirmed yet: [{ ...message, plain, error? }]
  const [people, setPeople] = useState({ present: [], left: [], history: [] });
  const [rooms, setRooms] = useState([]);
  const [online, setOnline] = useState(null); // null until the first answer
  const [plain, setPlain] = useState({ context: '', byId: {} });
  const busy = useRef(false);

  useEffect(() => {
    setStored(saved(`fixify_chat_cache_${roomId}`));
    setRooms([...new Set([roomId, ...saved('fixify-chat-recentRooms')])].slice(0, 15));
    setUnsent([]);
  }, [roomId]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetch(`${URL}?${new URLSearchParams({ roomId, userId, username: name })}`);
      if (!res.ok) throw new Error('refused');
      const data = await res.json();
      const messages = data.messages || [];
      setStored((old) => (JSON.stringify(old) === JSON.stringify(messages) ? old : messages));
      setUnsent((list) => list.filter((m) => !messages.some((s) => s.id === m.id)));
      localStorage.setItem(`fixify_chat_cache_${roomId}`, JSON.stringify(messages));
      if (data.analytics) setPeople(data.analytics);
      setRooms((old) => {
        const next = [...new Set([roomId, ...old, ...(data.rooms || [])])].slice(0, 15);
        localStorage.setItem('fixify-chat-recentRooms', JSON.stringify(next));
        return next;
      });
      setOnline(true);
    } catch {
      setOnline(false);
    } finally {
      busy.current = false;
    }
  }, [roomId, userId, name]);

  // Asks every 2 seconds, or every 15 while the tab is in the background.
  useEffect(() => {
    if (!joined) return undefined;
    let timer;
    const start = () => { clearInterval(timer); refresh(); timer = setInterval(refresh, document.visibilityState === 'visible' ? 2000 : 15000); };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', start); };
  }, [joined, refresh]);

  // Decrypting takes a moment, so each result is kept until the room or the passphrase changes.
  const context = `${roomId}\n${secret}`;
  useEffect(() => {
    let old = false;
    (async () => {
      const known = plain.context === context ? plain.byId : {};
      const todo = stored.filter((m) => !(m.id in known));
      if (plain.context === context && !todo.length) return;
      const entries = await Promise.all(todo.map(async (m) => [m.id, await decryptMessage(m.text, secret, roomId)]));
      if (!old) setPlain((now) => ({ context, byId: { ...(now.context === context && now.byId), ...Object.fromEntries(entries) } }));
    })();
    return () => { old = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, context]);

  const messages = [
    ...stored.map((m) => ({ ...m, ...(plain.context === context && plain.byId[m.id] ? { plain: plain.byId[m.id].text, readable: plain.byId[m.id].ok, legacy: plain.byId[m.id].legacy } : { plain: null }) })),
    ...unsent.filter((m) => !stored.some((s) => s.id === m.id)).map((m) => ({ ...m, readable: true, sending: !m.error })),
  ];

  const deliver = async (message) => {
    const { plain: text, error, ...body } = message;
    setUnsent((list) => [...list.filter((m) => m.id !== message.id), { ...body, plain: text }]);
    try {
      await post({ action: 'send', roomId, message: body });
      refresh();
    } catch (e) {
      setUnsent((list) => list.map((m) => (m.id === message.id ? { ...m, error: e.message } : m)));
    }
  };
  /** Encrypts and sends. Throws when the text cannot be encrypted. */
  const send = async (text) => {
    const encrypted = await encryptMessage(text, secret, roomId);
    const id = uuid();
    // Known already: decrypting it again would redraw the message once the server has it.
    setPlain((now) => (now.context === context ? { context, byId: { ...now.byId, [id]: { ok: true, text, legacy: false } } } : now));
    await deliver({ id, sender: name, senderId: userId, text: encrypted, plain: text, timestamp: new Date().toISOString(), reactions: {}, isPinned: false, roomId });
  };
  const act = async (body) => { await post({ roomId, userId, username: name, ...body }); await refresh(); };

  return {
    userId, messages, people, rooms, online, send, retry: deliver,
    drop: (id) => setUnsent((list) => list.filter((m) => m.id !== id)),
    react: (msgId, emoji) => act({ action: 'react', msgId, emoji }),
    pin: (msgId) => act({ action: 'pin', msgId }),
    clear: () => act({ action: 'clear' }),
    leave: () => post({ action: 'leave', roomId, userId, username: name }).catch(() => {}), // leaving works offline too
    removeRoom: async (room) => {
      await post({ action: 'delete_room', roomId: room, userId });
      const next = rooms.filter((r) => r !== room);
      setRooms(next);
      localStorage.setItem('fixify-chat-recentRooms', JSON.stringify(next));
      localStorage.removeItem(`fixify_chat_cache_${room}`);
      return next;
    },
  };
}
