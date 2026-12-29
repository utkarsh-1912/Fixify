'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileLock2, History, Link2, MonitorSmartphone, Share2, Shredder, Trash2 } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState } from '@/components/Workspace';
import { canEncrypt, readCode } from '@/lib/fixdrop/crypto';
import { DirectRoom, api } from '@/lib/fixdrop/directRoom';
import { deviceName, formatBytes, saveBlob } from '@/lib/fixdrop/format';
import { HISTORY_KEY, historyCsv, readHistory, record } from '@/lib/fixdrop/history';
import { MASK_DEFAULT, prepare } from '@/lib/fixdrop/mask';
import { useStoredState } from '@/lib/useStoredState';
import DirectPanel from './DirectPanel';
import { FilePanel, NearbyPanel } from './FilePanel';
import LinkPanel, { CollectPanel } from './LinkPanel';
import Received from './Received';
import SendPane from './SendPane';

const WAYS = [
  { id: 'direct', label: 'Direct', icon: MonitorSmartphone },
  { id: 'link', label: 'Secure link', icon: Link2 },
  { id: 'nearby', label: 'Nearby', icon: Share2 },
  { id: 'file', label: 'Encrypted file', icon: FileLock2 },
];
const RESULTS = { done: 'Verified', cancelled: 'Cancelled', failed: 'Failed', declined: 'Declined' };
let lastKey = 0;
const keys = new WeakMap();
const keyOf = (file) => keys.get(file) || (keys.set(file, ++lastKey), lastKey);

// Text is short, was approved with the device, and is only shown, so it arrives without another question.
const TEXT_LIMIT = 256 * 1024;

const textFile = (text) => {
  const file = new File([text], `message-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.txt`, { type: 'text/plain' });
  file.kind = 'text';
  return file;
};

/** The chosen items with masking applied: { key, name, source, file, masked, error }. `file` is null while it runs. */
function usePrepared(items, mask) {
  const [done, setDone] = useState(new Map());
  const recipe = JSON.stringify(mask);
  const ready = useRef(new WeakMap()); // typing changes one item; the others are not masked again
  useEffect(() => {
    let live = true;
    (async () => {
      const next = new Map();
      for (const item of items) {
        let result = ready.current.get(item);
        if (result?.recipe !== recipe) result = { recipe, ...(await prepare(item, JSON.parse(recipe)).catch((e) => ({ error: e.message }))) };
        if (!live) return;
        ready.current.set(item, result);
        next.set(item, result);
        setDone(new Map(next));
      }
    })();
    return () => { live = false; };
  }, [items, recipe]);
  return useMemo(() => items.map((source) => {
    const result = done.get(source);
    return { key: keyOf(source), name: source.name, kind: source.kind, source, file: null, ...(result?.recipe === recipe && result) };
  }), [items, done, recipe]);
}

export default function FixDropPage() {
  const [way, setWay] = useState('direct');
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState(''); // text being typed counts as an item right away
  const [mask, setMask] = useStoredState('fixify-fixdrop-mask', MASK_DEFAULT, { parse: (t) => ({ ...MASK_DEFAULT, ...JSON.parse(t) }), format: JSON.stringify });
  const [received, setReceived] = useState([]);
  const [collect, setCollect] = useState(null);
  const [history, setHistory] = useState(null);
  const [guide, setGuide] = useState(false);
  const [notice, setNotice] = useState('');
  const [able, setAble] = useState(true);
  const [limits, setLimits] = useState({ maxLinkBytes: 6 * 1024 * 1024 });
  const [relay, setRelay] = useState(null); // whether a relay server is set up; null until known
  const [autoAccept, setAutoAccept] = useState(false);
  const auto = useRef(false);
  const roomRef = useRef(null);
  const main = useRef(null);
  const [, redraw] = useState(0);
  const room = roomRef.current;

  const everything = useMemo(() => (draft.trim() ? [...items, textFile(draft)] : items), [items, draft]);
  const prepared = usePrepared(everything, mask);
  const clear = () => { setItems([]); setDraft(''); };
  const keepText = () => { setItems((list) => [...list, textFile(draft)]); setDraft(''); };
  const waiting = prepared.some((p) => !p.file);
  const files = useMemo(() => prepared.filter((p) => p.file).map((p) => p.file), [prepared]);

  const log = useCallback((entry) => {
    const list = record(entry);
    setHistory((open) => open && list);
  }, []);
  const receive = useCallback((list, from, wayName) => {
    setReceived((old) => [...list.map((f) => ({ ...f, from, key: ++lastKey })), ...old]);
    list.forEach((f) => log({ action: 'Received', way: wayName, name: f.name, size: f.size, peer: from, result: f.fingerprint ? 'Verified' : 'Decrypted', fingerprint: f.fingerprint }));
  }, [log]);
  const sent = (wayName, result) => (list) => {
    list.forEach((f) => log({ action: 'Sent', way: wayName, name: f.name, size: f.size, result }));
    clear();
  };

  // ── Direct room ────────────────────────────────────────────────────────────

  const start = useCallback(async (begin) => {
    roomRef.current?.close();
    let drawn = 0;
    const r = new DirectRoom({
      name: deviceName(),
      onChange: () => { // progress arrives many times a second
        if (drawn) return;
        drawn = setTimeout(() => { drawn = 0; redraw((n) => n + 1); }, 80);
      },
      onOffer: (t, peer) => (auto.current || (t.kind === 'text' && t.size <= TEXT_LIMIT)) && peer.session.accept(t),
      onEnd: (t, peer) => {
        if (t.dir === 'in' && t.state === 'done') receive([{ ...t, address: peer.address }], peer.name, 'Direct');
        else log({ action: t.dir === 'in' ? 'Received' : 'Sent', way: 'Direct', name: t.name, size: t.size, peer: peer.name, result: RESULTS[t.state], fingerprint: t.fingerprint });
      },
    });
    roomRef.current = r;
    try {
      await begin(r);
    } catch (e) {
      r.close('failed', e.status === 404 ? 'There is no open room with this code. Check it, or ask for a new one.' : e.message);
    }
  }, [log, receive]);
  const join = useCallback((code) => start((r) => r.join(code)), [start]);

  // The part of a link after # never reaches the server. It is removed from the address once read.
  useEffect(() => {
    const read = () => {
      const [, kind, value] = window.location.hash.match(/^#(room|get)=(.+)$/) || [];
      if (new URLSearchParams(window.location.search).has('pin')) setNotice('This is an old PIN link. PIN rooms were replaced by private codes, so ask for a new link.');
      if (!kind) return;
      window.history.replaceState(null, '', '/fixdrop');
      main.current?.scrollIntoView({ block: 'start' }); // on phones the send pane comes first
      const [id, secret] = value.split('.');
      if (kind === 'room' && readCode(value)) { setWay('direct'); join(readCode(value)); }
      else if (kind === 'get' && id && /^[\w-]{43}$/.test(secret || '')) setCollect({ id, secret });
      else setNotice('This link is incomplete. Copy all of it and try again.');
    };
    setAble(canEncrypt());
    if (canEncrypt()) read();
    api('/api/fixdrop').then((c) => { setLimits(c); setRelay(c.iceServers.some((s) => [s.urls].flat().some((url) => /^turns?:/.test(url)))); }, () => {});
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [join]);

  useEffect(() => {
    const warn = (e) => { if (roomRef.current?.busy) e.preventDefault(); };
    const leave = () => roomRef.current?.close();
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  // What was added before the room opened is shared with it. Nothing leaves until a device is let in.
  const openRoom = () => start(async (r) => {
    await r.open();
    if (waiting || !files.length) return;
    r.share(files);
    clear();
  });
  const sendDirect = () => {
    room.share(files);
    clear();
  };
  // Devices only connect to the one that opened the room, so its owner passes things on.
  const passOn = room?.role === 'host' && room.status === 'open' && ((item) => {
    const file = new File([item.blob], item.name, { type: item.blob.type });
    file.kind = item.kind;
    file.from = item.address;
    room.share([file]);
    setReceived((list) => list.map((i) => (i === item ? { ...i, passedOn: room.code } : i)));
  });
  const changeAuto = (on) => {
    auto.current = on;
    setAutoAccept(on);
    if (on) room?.peers.forEach((peer) => peer.session.list().forEach((t) => peer.session.accept(t)));
  };

  return (
    <Workspace
      id="fixdrop"
      icon={Shredder}
      title="FixDrop Secure Transfer"
      description="Send files and FIX messages between devices, encrypted before they leave your browser."
      onInfo={() => setGuide(true)}
      actions={<button type="button" onClick={() => setHistory(readHistory())} className="fx-icon-btn" title="Transfer history" aria-label="Transfer history"><History aria-hidden="true" /></button>}
      leftTitle="Send"
      left={<SendPane items={prepared} onItems={setItems} onClear={clear} draft={draft} onDraft={setDraft} onKeepText={keepText} mask={mask} onMask={setMask} />}
    >
      {!able ? (
        <EmptyState icon={Shredder} title="FixDrop needs a secure address">Browsers only allow encryption on https:// pages or on localhost. Open FIXify that way on every device you want to use.</EmptyState>
      ) : (
        <div ref={main} className="scroll-mt-20 space-y-3">
          {notice && <p role="status" className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">{notice}</p>}
          {collect && <CollectPanel key={collect.id} link={collect} onClose={() => setCollect(null)} onCollected={(list) => { receive(list, 'a secure link', 'Secure link'); setCollect(null); }} />}
          <div className="fx-tabs-scroll"><Tabs line label="Way to send" options={WAYS} value={way} onChange={setWay} /></div>
          {way === 'direct' && <DirectPanel room={room} onOpen={openRoom} onJoin={join} onSend={sendDirect} sendable={waiting ? 0 : files.length} autoAccept={autoAccept} onAutoAccept={changeAuto} onOtherWay={() => setWay('link')} />}
          {way === 'link' && <LinkPanel files={files} waiting={waiting} maxBytes={limits.maxLinkBytes} last={limits.linksLast} onSent={sent('Secure link', 'Link created')} />}
          {way === 'nearby' && <NearbyPanel files={files} waiting={waiting} onSent={sent('Nearby', 'Handed to the share menu')} />}
          {way === 'file' && <FilePanel files={files} waiting={waiting} onSent={sent('Encrypted file', 'File saved')} onOpened={(list, name) => receive(list, name, 'Encrypted file')} />}
          <Received items={received} onPassOn={passOn} roomCode={room?.code} onClear={() => setReceived([])} />
        </div>
      )}

      {history && (
        <Dialog title="Transfer history" icon={History} size="lg" onClose={() => setHistory(null)} subtitle="Kept only in this browser: the last 500 entries, without file contents."
          footer={history.length > 0 && <>
            <button type="button" className="fx-btn-secondary" onClick={() => { localStorage.removeItem(HISTORY_KEY); setHistory([]); }}><Trash2 className="h-4 w-4" aria-hidden="true" /> Clear</button>
            <button type="button" className="fx-btn-primary" onClick={() => saveBlob(new Blob(['\uFEFF', historyCsv(history)], { type: 'text/csv;charset=utf-8' }), 'fixdrop-history.csv')}><Download className="h-4 w-4" aria-hidden="true" /> Export CSV</button>
          </>}>
          {!history.length ? <p className="text-[var(--text-muted)]">Nothing sent or received yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[var(--text-muted)]"><tr>{['Time', 'Action', 'Method', 'Name', 'Size', 'Other device', 'Result', 'Fingerprint'].map((h) => <th key={h} scope="col" className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {history.map((e, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap py-2 pr-4 tabular-nums">{new Date(e.at).toLocaleString()}</td><td className="pr-4">{e.action}</td><td className="whitespace-nowrap pr-4">{e.way}</td>
                      <td className="max-w-56 truncate pr-4" title={e.name}>{e.name}</td><td className="whitespace-nowrap pr-4">{formatBytes(e.size)}</td><td className="whitespace-nowrap pr-4">{e.peer}</td>
                      <td className="whitespace-nowrap pr-4">{e.result}</td><td className="font-mono text-xs" title={e.fingerprint}>{e.fingerprint?.slice(0, 12)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Dialog>
      )}
      {guide && (
        <Dialog title="About FixDrop" icon={Shredder} onClose={() => setGuide(false)}>
          <p>Add files or text on the left, then choose how to send them.</p>
          <dl className="space-y-3">
            {[
              ['Direct', 'For large files when both devices are online. Start a room, share its code, and let each device in when the numbers match. Whoever joins later is offered the same items while the room is open. Files go straight between the browsers, and each one is checked against its fingerprint before it counts as delivered.', `WebRTC with DTLS, SHA-256 check of every block${relay === null ? '' : relay ? ', a relay server may pass on the encrypted data' : ', no relay server'}`],
              ['Secure link', 'For something small that is collected later. The key is part of the link, so anyone who has the whole link can open it, unless you add a passcode.', 'AES-256-GCM in your browser'],
              ['Nearby', 'Uses your device’s own share menu, such as AirDrop, Quick Share or Bluetooth.', 'Encryption depends on the app you share with'],
              ['Encrypted file', 'One file protected by a passphrase, for USB or email.', 'AES-256-GCM, with a key made from the passphrase (PBKDF2)'],
            ].map(([name, text, spec]) => <div key={name}><dt className="font-semibold">{name}</dt><dd className="text-[var(--text-muted)]">{text}<span className="mt-0.5 block text-xs">{spec}</span></dd></div>)}
          </dl>
          <p className="text-[var(--text-muted)]">The server never sees your files, names or keys. It does see that two devices are connecting, and their network addresses. Received items stay in this page until you save them or close it.</p>
        </Dialog>
      )}
    </Workspace>
  );
}
