'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, RefreshCw, Trash2 } from 'lucide-react';
import Loader from '@/components/Loader';
import Panel from '@/components/Panel';
import { linkKeys, newIdentity, newLinkSecret, openBundle, sealBundle } from '@/lib/fixdrop/crypto';
import { api } from '@/lib/fixdrop/directRoom';
import { formatBytes } from '@/lib/fixdrop/format';
import ShareBox from './ShareBox';

const API = '/api/fixdrop/link';
const KEY = 'fixify-fixdrop-links'; // ids and owner keys only: enough to manage a link, not to open it
const saved = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
};
// Said before a link is made when the server cannot promise the chosen time.
const LAST = {
  minutes: 'This site has no storage for links yet, so one can stop working after a few minutes, whatever time you choose. Use Direct or Encrypted file instead.',
  restart: 'Links are lost if the server restarts before then.',
};
const time = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function LinkPanel({ files, waiting, maxBytes, last, onSent }) {
  const [hours, setHours] = useState(24);
  const [downloads, setDownloads] = useState('all');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState(null);
  const [links, setLinks] = useState([]);
  const size = files.reduce((n, f) => n + f.size, 0);

  const refresh = useCallback(async () => {
    const list = await Promise.all(saved().map(async (l) => {
      try {
        return { ...l, ...(await api(`${API}?id=${l.id}&mine=1`, { secret: l.owner })) };
      } catch {
        return { ...l, unknown: true };
      }
    }));
    const kept = list.filter((l) => !l.gone);
    localStorage.setItem(KEY, JSON.stringify(kept.map(({ id, owner, name, expires }) => ({ id, owner, name, expires }))));
    setLinks(kept);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const secret = newLinkSecret();
      const [{ proof, key }, owner] = await Promise.all([linkKeys(secret, passcode), newIdentity()]);
      const bundle = await sealBundle(files, { key });
      if (bundle.size > maxBytes) throw new Error(`Links hold up to ${formatBytes(maxBytes)}. Use a direct transfer for more.`);
      const { id, expires } = await api(`${API}?hours=${hours}&downloads=${downloads}&passcode=${passcode ? 1 : 0}`, { method: 'PUT', secret: owner.secret, headers: { 'X-FixDrop-Proof': proof, 'Content-Type': 'application/octet-stream' }, body: bundle });
      const name = files.length === 1 ? files[0].name : `${files.length} items`;
      localStorage.setItem(KEY, JSON.stringify([{ id, owner: owner.secret, name, expires }, ...saved()].slice(0, 50)));
      setMade({ url: `${window.location.origin}/fixdrop#get=${id}.${secret}`, expires, downloads, passcode: Boolean(passcode) });
      setPasscode('');
      onSent(files);
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (link) => {
    try {
      await api(`${API}?id=${link.id}`, { method: 'DELETE', secret: link.owner });
    } catch (e) {
      if (e.status !== 404) return setError(e.message);
    }
    return refresh();
  };

  return (
    <>
      <Panel icon={Link2} title="Create a secure link">
        <p className="mb-3 text-sm text-[var(--text-muted)]">Items are encrypted here first. The key is only in the link, so the server can&apos;t read them. Up to {formatBytes(maxBytes)} in total.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm">Expires after
            <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="fx-input block"><option value={1}>1 hour</option><option value={8}>8 hours</option><option value={24}>24 hours</option></select>
          </label>
          <label className="space-y-1 text-sm">Can be collected
            <select value={downloads} onChange={(e) => setDownloads(e.target.value === 'all' ? 'all' : Number(e.target.value))} className="fx-input block"><option value="all">until it expires</option><option value={1}>once</option><option value={5}>5 times</option><option value={25}>25 times</option></select>
          </label>
          <label className="space-y-1 text-sm">Passcode (optional)
            <input value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="off" maxLength={100} className="fx-input block w-44" />
          </label>
          <button type="button" disabled={busy || waiting || !files.length || size > maxBytes} onClick={create} className="fx-btn-primary">{busy && <Loader />} Create link</button>
        </div>
        {LAST[last] && <p role={last === 'minutes' ? 'alert' : undefined} className={`mt-3 text-sm ${last === 'minutes' ? 'text-warn' : 'text-[var(--text-muted)]'}`}>{LAST[last]}</p>}
        {!files.length && !made && <p className="mt-3 text-sm text-[var(--text-muted)]">Add files or text first.</p>}
        {size > maxBytes && <p role="alert" className="mt-3 text-sm text-warn">These items are {formatBytes(size)}, too large for a link. Use a direct transfer or an encrypted file.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      </Panel>
      {made && (
        <Panel title="Your link is ready">
          <ShareBox url={made.url} label="Secure link" />
          <p className="mt-3 text-sm text-[var(--text-muted)]">Copy it now: it can&apos;t be shown again. It expires {time(made.expires)}{made.downloads !== 'all' && `, or after ${made.downloads === 1 ? 'one download' : `${made.downloads} downloads`}`}.{made.passcode && ' Send the passcode separately from the link.'}</p>
        </Panel>
      )}
      {links.length > 0 && (
        <Panel collapsible title="Active links" actions={<button type="button" onClick={refresh} className="fx-icon-btn" title="Refresh" aria-label="Refresh links"><RefreshCw aria-hidden="true" /></button>}>
          <ul className="divide-y divide-[var(--border)]">
            {links.map((l) => (
              <li key={l.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{l.unknown ? 'Status not available right now' : l.locked ? 'Locked after too many wrong passcodes' : `Collected ${l.used.length} ${l.downloads === 'all' ? (l.used.length === 1 ? 'time' : 'times') : `of ${l.downloads}`}${l.used.length ? `, last ${time(l.used.at(-1))}` : ''}`} · expires {time(l.expires)}</p>
                </div>
                <button type="button" onClick={() => remove(l)} className="fx-icon-btn hover:text-bad" title="Delete this link and its items" aria-label={`Delete the link for ${l.name}`}><Trash2 aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** What someone sees when they open a secure link. Nothing is used up until they press Collect. */
export function CollectPanel({ link, onCollected, onClose }) {
  const [info, setInfo] = useState(null);
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`${API}?id=${link.id}`).then(setInfo, (e) => setError(e.message));
  }, [link]);

  const collect = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { proof, key } = await linkKeys(link.secret, info.passcode ? passcode : '');
      const res = await fetch(`${API}?id=${link.id}`, { method: 'POST', headers: { 'X-FixDrop-Proof': proof }, cache: 'no-store' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `The server answered ${res.status}.`);
      onCollected(await openBundle(await res.blob(), { key }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Panel icon={Link2} title="Someone shared items with you" actions={<button type="button" onClick={onClose} className="fx-btn-secondary fx-btn-sm">Close</button>}>
      {info && (
        <form onSubmit={collect} className="space-y-3">
          <p className="text-sm text-[var(--text-muted)]">{formatBytes(info.bytes)}, {info.left !== null && `can be collected ${info.left === 1 ? 'one more time' : `${info.left} more times`}, `}expires {time(info.expires)}.</p>
          <div className="flex flex-wrap items-end gap-3">
            {info.passcode && <label className="space-y-1 text-sm">Passcode<input value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="off" className="fx-input block w-44" /></label>}
            <button type="submit" disabled={busy || (info.passcode && !passcode)} className="fx-btn-primary">{busy && <Loader />} Collect</button>
          </div>
        </form>
      )}
      {!info && !error && <p role="status" className="flex items-center gap-2 text-sm"><Loader /> Checking the link…</p>}
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
    </Panel>
  );
}
