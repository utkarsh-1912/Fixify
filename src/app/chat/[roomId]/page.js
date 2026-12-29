'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Code2, Copy, Eraser, EyeOff, Hash, KeyRound, Link2, LogOut, MessageSquare, Package, Pencil, Pin, Plus, Send, Settings2, Smile, Trash2, Users, Volume2, VolumeX } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Loader from '@/components/Loader';
import Option, { Field } from '@/components/Option';
import Workspace, { PaneSection } from '@/components/Workspace';
import { roomCheckCode, validatePassphrase } from '@/lib/chatCrypto';
import { playChatSound } from '@/lib/chatSounds';
import { copyText } from '@/lib/copyText';
import { clearCustomDialectCache } from '@/lib/dialect';
import { MASK_DEFAULT, maskText } from '@/lib/fixdrop/mask';
import { KEYS, WORKSTATE_PREFIX, applyWorkstate, undoWorkstate } from '@/lib/workstate';
import { useStoredState } from '@/lib/useStoredState';
import JoinForm, { PassphraseField, RoomField, savedKey } from '../JoinForm';
import EmojiPicker from './EmojiPicker';
import Message, { FixFields, MessageText, PARTS, isFix } from './Message';
import { useRoom } from './useRoom';

const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const name = (id) => { try { return decodeURIComponent(id); } catch { return id; } };

export default function RoomPage({ params }) {
  const roomId = name(use(params).roomId).trim().toLowerCase();
  const [me, setMe] = useState(null); // null while reading, false when this room was not joined yet
  useEffect(() => {
    const user = localStorage.getItem('fixify-chat-username');
    const joined = localStorage.getItem('fixify-chat-isJoined') === 'true' && localStorage.getItem('fixify-chat-roomId') === roomId;
    setMe(joined && user && !validatePassphrase(savedKey()) ? { name: user, key: savedKey() } : false);
  }, [roomId]);
  if (me === null) return <div className="flex min-h-[50vh] items-center justify-center"><Loader className="h-12 w-12" /></div>;
  if (!me) return <JoinForm room={roomId} onJoin={setMe} />;
  return <Room key={roomId} roomId={roomId} me={me} onMe={setMe} />;
}

function Room({ roomId, me, onMe }) {
  const router = useRouter();
  const room = useRoom(roomId, me.name, me.key, true);
  const { messages, people, userId } = room;
  const [input, setInput] = useState('');
  const [popup, setPopup] = useState(null); // 'emoji' | 'share' | 'pinned' | 'settings' | 'key' | 'rooms' | 'join' | { react } | { remove } | { clear } | { apply }
  const [draft, setDraft] = useState(me);
  const [next, setNext] = useState({ room: '', key: me.key });
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useStoredState('fixify-chat-isMuted', false, { parse: (t) => t === 'true' });
  const [sound, setSound] = useStoredState('fixify-chat-soundType', 'chime');
  const [parts, setParts] = useState({ dialect: true, tasks: true, whiteboard: false });
  const [applied, setApplied] = useState('');
  const [note, setNote] = useState('');
  const [flash, setFlash] = useState('');
  const [check, setCheck] = useState(''); // the same for everyone with this passphrase
  const [keyCopied, setKeyCopied] = useState(false);
  const list = useRef(null);
  const box = useRef(null);
  const last = useRef(null);

  useEffect(() => {
    let live = true;
    setCheck('');
    roomCheckCode(me.key, roomId).then((code) => live && setCheck(code), () => {});
    return () => { live = false; };
  }, [me.key, roomId]);
  useEffect(() => { document.title = `#${roomId} - FIXify Team Chat`; }, [roomId]);

  // Follow new messages, unless the reader has scrolled up. Others' messages make a sound.
  const newest = messages.at(-1);
  useEffect(() => {
    if (!newest || last.current === newest.id) return;
    const first = last.current === null;
    last.current = newest.id;
    const el = list.current;
    const own = newest.senderId === userId;
    if (first || own || el.scrollHeight - el.scrollTop - el.clientHeight < 240) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight }));
    if (!first && !own && !muted) playChatSound(sound);
  }, [newest, userId, muted, sound]);

  const attempt = async (work) => { setNote(''); try { return await work(); } catch (e) { setNote(e.message); return undefined; } };
  const close = () => setPopup(null);
  const send = async () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    if (!muted) playChatSound('sent');
    await attempt(() => room.send(text));
  };
  const insert = (emoji) => {
    const { selectionStart: a, selectionEnd: b } = box.current;
    setInput(input.slice(0, a) + emoji + input.slice(b));
    close();
    setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(a + emoji.length, a + emoji.length); }, 30);
  };
  const asCode = () => {
    const { selectionStart: a, selectionEnd: b } = box.current;
    setInput(`${input.slice(0, a)}\`\`\`\n${input.slice(a, b)}\n\`\`\`${input.slice(b)}`);
    setTimeout(() => { box.current?.focus(); box.current?.setSelectionRange(a + 4, a + 4 + b - a); }, 30);
  };
  const maskInput = () => attempt(async () => {
    const { output, stats } = await maskText(input, MASK_DEFAULT);
    setInput(output);
    if (!stats.fieldsMasked) setNote('No passwords, signatures or accounts were found to mask.');
  });
  const copyKey = async () => { if (await copyText(me.key)) { setKeyCopied(true); setTimeout(() => setKeyCopied(false), 2000); } };
  const editMe = () => { setDraft(me); setPopup('settings'); };
  const share = () => {
    const bundle = Object.fromEntries(Object.keys(PARTS).filter((p) => parts[p]).map((p) => [p, localStorage.getItem(KEYS[p]) || null]));
    close();
    if (!Object.values(bundle).some(Boolean)) { setNote('There is nothing to share yet: the chosen parts are empty.'); return; }
    attempt(() => room.send(WORKSTATE_PREFIX + JSON.stringify(bundle)));
  };
  // What a bundle holds comes from someone else, so it is checked, confirmed, and can be undone.
  const apply = ({ id, result }) => {
    const done = applyWorkstate(localStorage, result.accepted);
    close();
    if (!done.ok) { setNote(done.error); return; }
    if (result.accepted.dialect) clearCustomDialectCache();
    setApplied(id);
  };
  const undo = () => { const done = undoWorkstate(localStorage); if (!done.ok) { setNote(done.error); return; } clearCustomDialectCache(); setApplied(''); };
  const go = (id) => { localStorage.setItem('fixify-chat-roomId', id); router.push(`/chat/${encodeURIComponent(id)}`); };
  const open = async (id) => { close(); if (id === roomId) return; await room.leave(); go(id); };
  const joinNext = async (e) => {
    e.preventDefault();
    const id = next.room.trim().toLowerCase();
    if (!id || validatePassphrase(next.key)) return;
    close();
    if (id !== roomId) await room.leave();
    localStorage.setItem('fixify-chat-secretKey', next.key.trim());
    if (id === roomId) onMe({ ...me, key: next.key.trim() }); else go(id);
  };
  const invite = async () => { if (await copyText(`${window.location.origin}/chat/${encodeURIComponent(roomId)}`)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } };
  const leave = async () => { await room.leave(); localStorage.setItem('fixify-chat-isJoined', 'false'); router.push('/chat'); };
  const remove = (id) => attempt(async () => {
    close();
    const rest = await room.removeRoom(id);
    if (id !== roomId) return;
    if (rest.length) go(rest[0]); else { localStorage.setItem('fixify-chat-isJoined', 'false'); router.push('/chat'); }
  });
  const saveMe = () => {
    const next = { name: draft.name.trim(), key: draft.key.trim() };
    if (!next.name || validatePassphrase(next.key)) return;
    localStorage.setItem('fixify-chat-username', next.name);
    localStorage.setItem('fixify-chat-secretKey', next.key);
    onMe(next);
    close();
  };
  const jump = (id) => { close(); setTimeout(() => { document.getElementById(`chat-msg-${id}`)?.scrollIntoView({ block: 'center' }); setFlash(id); setTimeout(() => setFlash(''), 2000); }, 100); };

  const locked = messages.filter((m) => m.plain !== null && !m.readable).length;
  const fixInput = isFix(input) && !input.includes('```');
  const pinned = messages.filter((m) => m.isPinned);
  const status = room.online === null ? 'Connecting' : room.online ? 'Connected' : 'Not connected';
  const roomList = (<>
    <ul className="-mx-1.5">{room.rooms.map((r) => (
      <li key={r} className={`group flex items-center rounded-lg ${r === roomId ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
        <button type="button" aria-current={r === roomId || undefined} onClick={() => open(r)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-sm font-medium"><Hash className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /><span className="truncate">{r}</span></button>
        <button type="button" title={`Delete ${r} for everyone`} aria-label={`Delete ${r}`} onClick={() => setPopup({ remove: r })} className="fx-icon-btn hover:text-bad focus-visible:!opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"><Trash2 aria-hidden="true" /></button>
      </li>
    ))}</ul>
    <button type="button" onClick={() => { setNext({ room: '', key: me.key }); setPopup('join'); }} className="fx-btn-secondary fx-btn-sm w-full"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Join or create a room</button>
  </>);
  const peopleList = (
    <ul className="space-y-1 text-sm">
      {people.present.map((p, i) => <li key={i} className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full bg-ok" aria-hidden="true" /><span className="truncate">{p.username}{p.username === me.name && ' (you)'}</span>{p.username === me.name && <button type="button" title="Change your name" aria-label="Change your name" onClick={editMe} className="fx-icon-btn -my-1.5 ml-auto"><Pencil aria-hidden="true" /></button>}</li>)}
      {people.left.map((p, i) => <li key={`left${i}`} className="flex items-center gap-2 text-[var(--text-muted)]"><span className="h-2 w-2 shrink-0 rounded-full border border-[var(--text-muted)]" aria-hidden="true" /><span className="truncate">{p.username}</span><span className="ml-auto text-xs">left</span></li>)}
    </ul>
  );
  return (
    <Workspace
      id="chat" icon={MessageSquare} title={roomId} description="Messages are encrypted in your browser. Names and times are not." flush
      extra={<span role="status" title={status} className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-1.5 py-1.5 text-xs font-medium tracking-normal sm:px-2.5 sm:py-1 ${room.online === false ? 'text-warn' : room.online ? '' : 'text-[var(--text-muted)]'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${room.online ? 'bg-ok' : 'border border-current'}`} /><span className="max-sm:sr-only">{status}</span></span>}
      actions={<>
        <button type="button" title="Rooms and people" aria-label="Rooms and people" onClick={() => setPopup('rooms')} className="fx-icon-btn lg:!hidden"><Users aria-hidden="true" /></button>
        {pinned.length > 0 && <button type="button" title={`Pinned messages (${pinned.length})`} aria-label={`Pinned messages (${pinned.length})`} onClick={() => setPopup('pinned')} className="fx-icon-btn"><Pin aria-hidden="true" /></button>}
        <button type="button" title={muted ? 'Turn sounds on' : 'Turn sounds off'} aria-label={muted ? 'Turn sounds on' : 'Turn sounds off'} onClick={() => setMuted(!muted)} className="fx-icon-btn">{muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}</button>
        <button type="button" title="Chat settings" aria-label="Chat settings" onClick={editMe} className="fx-icon-btn"><Settings2 aria-hidden="true" /></button>
        <button type="button" title="Passphrase and room security" aria-label="Passphrase and room security" onClick={() => setPopup('key')} className="fx-icon-btn"><KeyRound aria-hidden="true" /></button>
        <span aria-hidden="true" className="h-4 w-px bg-[var(--border)]" />
        <button type="button" title="Leave the room" aria-label="Leave the room" onClick={leave} className="fx-icon-btn text-bad"><LogOut aria-hidden="true" /></button>
        <span aria-hidden="true" className="h-4 w-px bg-[var(--border)] max-lg:hidden" />
      </>}
      className="ws-main-only ws-tall" left={<><PaneSection collapsible title="Rooms">{roomList}</PaneSection><PaneSection collapsible title={`People (${people.present.length} here)`}>{peopleList}</PaneSection></>}
      leftTitle="Rooms and people" leftWidth={260}
    >
      <div className="flex h-[calc(100dvh-13rem)] min-h-80 flex-col lg:h-auto lg:min-h-0 lg:flex-1">
        <div ref={list} role="log" aria-label="Messages" className="min-h-0 flex-1 overflow-y-auto px-2.5 py-4 sm:px-3">
          {messages.length === 0 ? <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-[var(--text-muted)]"><MessageSquare className="h-8 w-8" aria-hidden="true" /><p>No messages yet. Everyone with the passphrase can read what you write here.</p><button type="button" onClick={invite} className="fx-btn-secondary mt-1">{copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />} {copied ? 'Link copied' : 'Copy invite link'}</button><p className="text-xs">The link does not hold the passphrase. Send that separately.</p></div> : (
            <ul className="space-y-4">{messages.map((m) => (
              <Message
                key={m.id} message={m} own={m.senderId === userId} me={me.name} flash={flash === m.id} applied={applied === m.id}
                onReact={(emoji) => attempt(() => room.react(m.id, emoji))} onMore={() => setPopup({ react: m.id })} onPin={() => attempt(() => room.pin(m.id))}
                onApply={(result) => setPopup({ apply: { id: m.id, sender: m.sender, result } })} onUndo={undo} onRetry={() => room.retry(m)} onDrop={() => room.drop(m.id)}
              />
            ))}</ul>
          )}
        </div>
        {locked > 0 && (
          <div role="status" className="fx-item mx-2.5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-sm">
            <span>{locked === 1 ? '1 message was' : `${locked} messages were`} written with another passphrase. Compare check codes with your team.</span>
            <button type="button" onClick={() => setPopup('key')} className="fx-btn-secondary fx-btn-sm">Check the passphrase</button>
          </div>
        )}
        {fixInput && (
          <div className="fx-item mx-2.5 mb-2 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>FIX message found</span><button type="button" onClick={maskInput} className="fx-btn-secondary fx-btn-sm"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Mask passwords and accounts</button></div>
            <FixFields text={input} />
          </div>
        )}
        {note && <p role="alert" className="px-3 pb-2 text-sm text-bad">{note}</p>}
        <div className="flex items-end gap-1.5 border-t border-[var(--border)] p-2.5">
          <button type="button" title="Add an emoji" aria-label="Add an emoji" onClick={() => setPopup('emoji')} className="fx-icon-btn"><Smile aria-hidden="true" /></button>
          <button type="button" title="Share parts of your workspace" aria-label="Share parts of your workspace" onClick={() => setPopup('share')} className="fx-icon-btn"><Package aria-hidden="true" /></button>
          <button type="button" title="Code block" aria-label="Code block" onClick={asCode} className="fx-icon-btn max-sm:!hidden"><Code2 aria-hidden="true" /></button>
          <textarea ref={box} rows={1} aria-label="Message" title="Enter sends, Shift + Enter starts a new line" placeholder="Write a message" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} className="fx-input field-sizing-content max-h-40 min-h-10 min-w-0 flex-1 resize-none" />
          <button type="button" title="Send" aria-label="Send" onClick={send} disabled={!input.trim()} className="fx-btn-primary !h-10 !w-10 !p-0"><Send className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      </div>

      {(popup === 'emoji' || popup?.react) && <EmojiPicker title={popup.react ? 'React' : 'Add an emoji'} onClose={close} onPick={(emoji) => { if (popup.react) { attempt(() => room.react(popup.react, emoji)); close(); } else insert(emoji); }} />}
      {popup === 'rooms' && <Dialog title="Rooms and people" icon={Users} size="sm" onClose={close}><section aria-label="Rooms" className="space-y-1"><h3 className="font-semibold">Rooms</h3>{roomList}</section><section aria-label="People" className="space-y-1.5"><h3 className="font-semibold">People ({people.present.length} here)</h3>{peopleList}</section></Dialog>}
      {popup === 'join' && (
        <Dialog title="Join or create a room" subtitle="You leave this room. Its messages stay." icon={Plus} size="sm" onClose={close} footer={<button type="submit" form="next-room" disabled={!next.room.trim() || Boolean(validatePassphrase(next.key))} className="fx-btn-primary">Join room</button>}>
          <form id="next-room" onSubmit={joinNext} className="space-y-3">
            <RoomField value={next.room} onChange={(value) => setNext({ ...next, room: value })} />
            <PassphraseField value={next.key} onChange={(key) => setNext({ ...next, key })} />
          </form>
        </Dialog>
      )}
      {popup === 'share' && (
        <Dialog title="Share parts of your workspace" subtitle="Sent encrypted. The others choose whether to use them." icon={Package} size="sm" onClose={close} footer={<button type="button" onClick={share} disabled={!Object.values(parts).some(Boolean)} className="fx-btn-primary">Share</button>}>
          {Object.entries(PARTS).map(([id, label]) => <Option key={id} label={label} checked={parts[id]} onChange={(on) => setParts({ ...parts, [id]: on })} />)}
        </Dialog>
      )}
      {popup === 'pinned' && (
        <Dialog title="Pinned messages" icon={Pin} size="md" onClose={close}>
          {pinned.length === 0 && <p className="text-[var(--text-muted)]">Nothing is pinned any more.</p>}
          {pinned.map((m) => <article key={m.id} className="space-y-1.5 rounded-xl border border-[var(--border)] p-2.5"><p className="text-xs text-[var(--text-muted)]"><strong className="text-[var(--foreground)]">{m.sender}</strong> {time(m.timestamp)}</p><MessageText message={m} /><div className="flex gap-2"><button type="button" onClick={() => jump(m.id)} className="fx-btn-secondary fx-btn-sm">Show in the chat</button><button type="button" onClick={() => attempt(() => room.pin(m.id))} className="fx-btn-secondary fx-btn-sm">Unpin</button></div></article>)}
        </Dialog>
      )}
      {popup === 'key' && (
        <Dialog title="Room passphrase" icon={KeyRound} size="sm" onClose={close} footer={<><button type="button" onClick={editMe} className="fx-btn-secondary">Change it</button><button type="button" onClick={copyKey} className="fx-btn-primary">{keyCopied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {keyCopied ? 'Copied' : 'Copy passphrase'}</button></>}>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-center"><p className="text-xs text-[var(--text-muted)]">Check code</p><p data-testid="check-code" className="font-mono text-2xl font-semibold tracking-wider">{check || '…'}</p></div>
          <p>Ask your teammate for theirs. The same code means the same passphrase. With another one, messages show as unreadable.</p>
          <p className="text-[var(--text-muted)]">Send the passphrase another way than the invite link. The server never gets it.</p>
          <p className="text-[var(--text-muted)]">Messages are encrypted here with AES-256-GCM; names, times and reactions are not. They stay until the person who opened the room deletes them, but can also go after a day without use or when the server restarts.</p>
        </Dialog>
      )}
      {popup === 'settings' && (
        <Dialog title="Chat settings" icon={Settings2} onClose={close} footer={<button type="button" onClick={saveMe} disabled={!draft.name.trim() || Boolean(validatePassphrase(draft.key))} className="fx-btn-primary">Save</button>}>
          <Field label="Your name"><input value={draft.name} maxLength={64} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="fx-input w-full" /></Field>
          <PassphraseField value={draft.key} onChange={(key) => setDraft({ ...draft, key })} />
          <Field label="Sound of a new message"><select value={sound} onChange={(e) => { setSound(e.target.value); playChatSound(e.target.value); }} className="fx-input w-full"><option value="chime">Chime</option><option value="bubble">Bubble</option><option value="retro">8-bit</option></select></Field>
          <section aria-label="Who came and went" className="space-y-1"><h3 className="font-semibold">Who came and went</h3>
            <ul className="max-h-40 overflow-y-auto text-[var(--text-muted)]">{people.history.length === 0 ? <li>Nobody yet.</li> : people.history.toReversed().map((h, i) => <li key={i}>{time(h.timestamp)} {h.username} {h.type === 'join' ? 'joined' : 'left'}</li>)}</ul></section>
          <button type="button" onClick={() => setPopup({ clear: true })} className="fx-btn-secondary text-bad"><Eraser className="h-4 w-4" aria-hidden="true" /> Delete all messages</button>
        </Dialog>
      )}
      {(popup?.remove || popup?.clear) && (
        <Dialog title={popup.clear ? 'Delete all messages?' : `Delete ${popup.remove}?`} size="sm" onClose={close} footer={<><button type="button" onClick={close} className="fx-btn-secondary">Cancel</button><button type="button" onClick={() => { if (popup.remove) remove(popup.remove); else { close(); attempt(room.clear); } }} className="fx-btn-primary">Delete</button></>}>
          <p>{popup.clear ? 'The messages are deleted for everyone in this room.' : 'The room and its messages are deleted for everyone.'} This cannot be undone. Only the person who opened the room can do it.</p>
        </Dialog>
      )}
      {popup?.apply && (
        <Dialog title="Use this shared data?" subtitle={`From ${popup.apply.sender}`} size="sm" onClose={close} footer={<><button type="button" onClick={close} className="fx-btn-secondary">Cancel</button><button type="button" onClick={() => apply(popup.apply)} className="fx-btn-primary">Replace mine</button></>}>
          <p>This replaces your current:</p><ul className="list-disc pl-5">{Object.entries(popup.apply.result.accepted).map(([p, v]) => <li key={p}>{PARTS[p]} ({v.summary})</li>)}</ul>
          <p className="text-[var(--text-muted)]">Your own data is kept, and you can bring it back from the message. Close other tabs with these tools first, because they may save over it.</p>
        </Dialog>
      )}
    </Workspace>
  );
}
