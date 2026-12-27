'use client';

import { useEffect, useState } from 'react';
import { FileLock2, LockOpen, Share2 } from 'lucide-react';
import DropArea from '@/components/DropArea';
import Loader from '@/components/Loader';
import Panel from '@/components/Panel';
import { MIN_PASSPHRASE_LENGTH } from '@/lib/chatCrypto';
import { openBundle, sealBundle } from '@/lib/fixdrop/crypto';
import { saveBlob } from '@/lib/fixdrop/format';

/** Packs the items into one encrypted file to move any way you like, and opens such files. */
export function FilePanel({ files, waiting, onSent, onOpened }) {
  const [passphrase, setPassphrase] = useState('');
  const [sealed, setSealed] = useState(null);
  const [key, setKey] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');

  const run = async (work) => {
    setError('');
    setProgress(0);
    try {
      await work(setProgress);
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
  };
  const busy = progress !== null;
  return (
    <>
      <Panel icon={FileLock2} title="Make an encrypted file">
        <p className="mb-3 text-sm text-[var(--text-muted)]">Puts everything into one .fixdrop file for USB, email or a shared drive. Nothing is uploaded. The passphrase can&apos;t be recovered, so send it separately and don&apos;t lose it.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          run(async (onProgress) => {
            saveBlob(await sealBundle(files, { passphrase }, { onProgress }), `FixDrop-${new Date().toISOString().slice(0, 10)}.fixdrop`);
            onSent(files);
          });
        }}>
          <label className="space-y-1 text-sm">Passphrase, at least {MIN_PASSPHRASE_LENGTH} characters
            <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="new-password" className="fx-input block w-64 max-w-full" />
          </label>
          <button type="submit" disabled={busy || waiting || !files.length || passphrase.length < MIN_PASSPHRASE_LENGTH} className="fx-btn-primary">Save encrypted file</button>
        </form>
        {!files.length && <p className="mt-3 text-sm text-[var(--text-muted)]">Add files or text first.</p>}
      </Panel>
      <Panel icon={LockOpen} title="Open an encrypted file">
        {!sealed ? <DropArea label="Encrypted file" title="Drop a .fixdrop file, or click to choose" className="min-h-28" onFiles={([f]) => { setSealed(f); setError(''); }} /> : (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
            e.preventDefault();
            run(async (onProgress) => {
              onOpened(await openBundle(sealed, { passphrase: key }, { onProgress }), sealed.name);
              setSealed(null);
              setKey('');
            });
          }}>
            <label className="min-w-0 space-y-1 text-sm"><span className="block truncate">Passphrase for {sealed.name}</span>
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" className="fx-input block w-64 max-w-full" />
            </label>
            <button type="submit" disabled={busy || !key} className="fx-btn-primary">Open</button>
            <button type="button" onClick={() => setSealed(null)} className="fx-btn-secondary">Choose another</button>
          </form>
        )}
      </Panel>
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader /> Working, {Math.round(progress * 100)}%</p>}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
    </>
  );
}

/** Hands the items to the device's own share menu, which knows about AirDrop, Quick Share, Bluetooth and installed apps. */
export function NearbyPanel({ files, waiting, onSent }) {
  const [able, setAble] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setAble(Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })));
  }, []);
  const share = async () => {
    setError('');
    const list = files.map((f) => (/\.(log|fix)$/i.test(f.name) ? new File([f], `${f.name}.txt`, { type: 'text/plain' }) : f)); // share menus refuse unknown types
    if (!navigator.canShare({ files: list })) return setError('Your device will not share one of these file types. Use another way, or put it in an encrypted file.');
    try {
      await navigator.share({ files: list });
      return onSent(files);
    } catch (e) {
      return e.name === 'AbortError' ? undefined : setError(`The share menu could not open: ${e.message}`);
    }
  };
  return (
    <Panel icon={Share2} title="Share with a nearby device">
      <p className="mb-3 text-sm text-[var(--text-muted)]">Opens your device&apos;s own share menu. Depending on the device, it offers AirDrop, Quick Share, Bluetooth, or your installed apps. FixDrop doesn&apos;t encrypt these items: the app you pick handles them.</p>
      {able === false
        ? <p role="status" className="text-sm">This browser can&apos;t open a share menu for files. It works on most phones, and in Chrome, Edge or Safari on many computers.</p>
        : <button type="button" disabled={!able || waiting || !files.length} onClick={share} className="fx-btn-primary">Open share menu</button>}
      {able && !files.length && <p className="mt-3 text-sm text-[var(--text-muted)]">Add files or text first.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
    </Panel>
  );
}
