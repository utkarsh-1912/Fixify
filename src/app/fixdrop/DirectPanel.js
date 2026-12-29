'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, DoorOpen, LogIn, MonitorSmartphone, Pause, Play, Send, X } from 'lucide-react';
import Loader from '@/components/Loader';
import Panel from '@/components/Panel';
import Tabs from '@/components/Tabs';
import { readCode, showCode } from '@/lib/fixdrop/crypto';
import { formatBytes, pace } from '@/lib/fixdrop/format';
import { isFinal } from '@/lib/fixdrop/transfer';
import ShareBox from './ShareBox';

const ROLES = [{ id: 'open', label: 'Create', icon: DoorOpen }, { id: 'join', label: 'Join', icon: LogIn }];
const STEPS = [
  ['Start a room', 'You get a private code, a link and a QR code.'],
  ['Let the other device in', 'It enters the code. Approve it when both show the same number.'],
  ['Send', 'Files go straight between the browsers, and each one is checked on arrival.'],
];
const STATES = { waiting: 'Waiting for approval', connecting: 'Connecting', connected: 'Connected', lost: 'Reconnecting' };

function Transfer({ t, session, connected }) {
  const percent = t.size ? Math.floor((t.bytes / t.size) * 100) : t.state === 'done' ? 100 : 0;
  const note = {
    waiting: t.dir === 'in' ? 'Wants to send you this' : 'Waiting for the other device to accept',
    moving: !connected ? 'Waiting for the connection' : t.paused ? 'Paused' : percent === 100 ? 'Checking' : pace(t) || 'Starting',
    done: t.dir === 'in' ? 'Received and verified' : 'Delivered and verified',
    cancelled: 'Cancelled',
    declined: 'Declined',
    failed: t.reason || 'Failed',
  }[t.state];
  const Arrow = t.dir === 'in' ? ArrowDown : ArrowUp;
  return (
    <li className="fx-item space-y-1.5 py-2 first:pt-0 last:pb-0" aria-label={t.name}>
      <div className="flex flex-wrap items-center gap-2">
        <Arrow className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-label={t.dir === 'in' ? 'Receiving' : 'Sending'} />
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate text-sm font-medium" title={t.name}>{t.name}</p>
          <p className={`text-xs ${t.state === 'failed' ? 'text-bad' : 'text-[var(--text-muted)]'}`}>{formatBytes(t.size)} · {note}</p>
        </div>
        {t.state === 'waiting' && t.dir === 'in' && <>
          <button type="button" disabled={!connected} onClick={() => session.accept(t)} className="fx-btn-primary fx-btn-sm"><Check className="h-3.5 w-3.5" aria-hidden="true" /> Accept</button>
          <button type="button" onClick={() => session.decline(t)} className="fx-btn-secondary fx-btn-sm">Decline</button>
        </>}
        {t.state === 'moving' && <button type="button" onClick={() => session.pause(t, !t.paused)} className="fx-icon-btn" title={t.paused ? 'Resume' : 'Pause'} aria-label={`${t.paused ? 'Resume' : 'Pause'} ${t.name}`}>{t.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}</button>}
        {!isFinal(t) && !(t.state === 'waiting' && t.dir === 'in') && <button type="button" onClick={() => session.cancel(t)} className="fx-icon-btn" title="Cancel" aria-label={`Cancel ${t.name}`}><X aria-hidden="true" /></button>}
      </div>
      {t.state === 'moving' && (
        <div role="progressbar" aria-label={`Progress of ${t.name}`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-[var(--shade-4)]">
          <div className="fx-bar-fill h-full rounded-full bg-[var(--primary)]" style={{ width: `${percent}%` }} />
        </div>
      )}
    </li>
  );
}

/** Sending straight between browsers: open or join a room, let devices in, and follow the transfers. */
export default function DirectPanel({ room, onOpen, onJoin, onSend, sendable, autoAccept, onAutoAccept, onOtherWay }) {
  const [typed, setTyped] = useState('');
  const [role, setRole] = useState('open');
  const active = room && ['starting', 'asking', 'open'].includes(room.status);

  if (!active) {
    const code = readCode(typed);
    return (
      <div className="space-y-3">
        {room?.error && <p role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">{room.error}</p>}
        <Panel title="Direct transfer" className="fx-item" actions={<Tabs label="Start or join" options={ROLES} value={role} onChange={setRole} />}>
          {role === 'open' ? <>
            <p className="mb-3 text-sm text-[var(--text-muted)]">You get a private code to share, and you approve each device that joins. Files can go both ways, and devices that join later get what you already shared.</p>
            <button type="button" onClick={onOpen} className="fx-btn-primary">Start a room{sendable > 0 && ` with ${sendable} item${sendable > 1 ? 's' : ''}`}</button>
          </> : (
            <form className="max-w-sm space-y-3" onSubmit={(e) => { e.preventDefault(); if (code) onJoin(code); }}>
              <label className="block space-y-1 text-sm text-[var(--text-muted)]">Code from the other device
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="XXXXX-XXXXX" autoComplete="off" spellCheck={false} maxLength={14} className="fx-input w-full font-mono uppercase tracking-wider" />
              </label>
              <button type="submit" disabled={!code} className="fx-btn-primary">Join room</button>
            </form>
          )}
        </Panel>
        <Panel collapsible title="How it works">
          <ol className="grid gap-2.5 sm:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <span className="mb-2 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--shade-5)] text-xs font-semibold" aria-hidden="true">{i + 1}</span>
                <p className="text-sm font-medium">{title}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{text}</p>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    );
  }

  if (room.status === 'starting') return <Panel title="Room"><p role="status" className="flex items-center gap-2 text-sm"><Loader /> Getting ready…</p></Panel>;

  const peers = [...room.peers.values()];
  const transfers = peers.flatMap((peer) => peer.session.list().map((t) => ({ t, peer }))).sort((a, b) => b.t.at - a.t.at || b.t.id - a.t.id);
  const url = `${window.location.origin}/fixdrop#room=${room.code}`;
  return (
    <>
      {room.error && <p role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">{room.error}</p>}
      <Panel icon={DoorOpen} title={room.role === 'host' ? 'Your room' : 'Joined room'} actions={<button type="button" onClick={() => room.close()} className="fx-btn-secondary fx-btn-sm">{room.role === 'host' ? 'End room' : 'Leave'}</button>}>
        {room.role === 'host' ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--text-muted)]">Room code <strong className="ml-1 font-mono text-xl font-semibold tracking-wider text-[var(--foreground)]" data-testid="room-code">{showCode(room.code)}</strong></p>
            <ShareBox url={url} label="Room link" />
          </div>
        ) : room.status === 'asking' ? (
          <p role="status" className="text-sm">Ask the other device to let you in. It should show the number <strong className="font-mono text-lg">{room.check}</strong>.</p>
        ) : <p className="text-sm text-[var(--text-muted)]">Files you send go to the device that opened the room.</p>}
      </Panel>

      <Panel icon={MonitorSmartphone} title="Devices" actions={
        <button type="button" disabled={!sendable || (room.role === 'guest' && !room.connected.length)} onClick={onSend} className="fx-btn-primary fx-btn-sm"><Send className="h-3.5 w-3.5" aria-hidden="true" /> {sendable ? `Send ${sendable} item${sendable > 1 ? 's' : ''}` : 'Send'}</button>
      }>
        {!peers.length ? <p className="text-sm text-[var(--text-muted)]">No devices yet. Share the code, the link or the QR code. You can already add items: they wait for the first device.</p> : (
          <ul className="divide-y divide-[var(--border)]">
            {peers.map((peer) => (
              <li key={peer.address} className="fx-item flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-sm font-medium">{peer.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{peer.approved ? STATES[peer.state] : <>Wants to join. Let it in only if it shows <strong className="font-mono text-sm text-[var(--foreground)]">{peer.check}</strong></>}</p>
                  {room.stuck(peer) && (
                    <p className="mt-1 text-xs text-warn">A direct connection isn&apos;t getting through, which is common on strict company networks. <button type="button" onClick={onOtherWay} className="font-semibold underline">Send a secure link instead</button></p>
                  )}
                </div>
                {!peer.approved && <button type="button" onClick={() => room.approve(peer)} className="fx-btn-primary fx-btn-sm">Let in</button>}
                {room.role === 'host' && <button type="button" onClick={() => room.remove(peer)} className="fx-btn-secondary fx-btn-sm">{peer.approved ? 'Remove' : 'Refuse'}</button>}
              </li>
            ))}
          </ul>
        )}
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={autoAccept} onChange={(e) => onAutoAccept(e.target.checked)} className="h-4 w-4 accent-[var(--action)]" /> Accept files without asking
        </label>
      </Panel>

      {room.shared.length > 0 && room.role === 'host' && (
        <Panel icon={Send} collapsible title="Shared in this room">
          <p className="mb-2 text-xs text-[var(--text-muted)]">Every device you let in is offered these, also when it joins later.</p>
          <ul className="space-y-1">
            {room.shared.map((file, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
                <span className="text-xs text-[var(--text-muted)]">{formatBytes(file.size)}</span>
                <button type="button" onClick={() => room.unshare(file)} className="fx-icon-btn" title="Stop offering it to devices that join later" aria-label={`Stop sharing ${file.name}`}><X aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {transfers.length > 0 && (
        <Panel icon={Send} title="Transfers">
          <ul className="divide-y divide-[var(--border)]">{transfers.map(({ t, peer }) => <Transfer key={`${peer.address}${t.dir}${t.id}`} t={t} session={peer.session} connected={peer.state === 'connected'} />)}</ul>
          <p className="mt-3 text-xs text-[var(--text-muted)]">Keep this page open on both devices until transfers finish. After a lost connection they continue where they stopped.</p>
        </Panel>
      )}
    </>
  );
}
