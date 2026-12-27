import { describe, expect, it } from 'vitest';
import { cleanName, linkKeys, newCode, newIdentity, newLinkSecret, open, openBundle, readCode, roomKeys, seal, sealBundle, showCode } from '@/lib/fixdrop/crypto';
import { prepare } from '@/lib/fixdrop/mask';
import { historyCsv } from '@/lib/fixdrop/history';

const fast = { iterations: 1000 };
const file = (body, name, kind) => Object.assign(new File([body], name), { kind });
const text = (f) => f.blob.text();

describe('room codes and keys', () => {
  it('reads a code however it was typed, and nothing else', () => {
    const code = newCode();
    expect(readCode(showCode(code).toLowerCase())).toBe(code);
    expect(readCode(' o1il0-abcde ')).toBe('01110ABCDE');
    expect(['7492', 'ABCDE-FGHJ', 'ABCDE-FGHJU', ''].map(readCode)).toEqual(['', '', '', '']);
  });

  it('gives both devices the same key, and the server an id that says nothing about it', async () => {
    const [a, b, other] = await Promise.all([roomKeys('ABCDE12345', 1000), roomKeys('ABCDE12345', 1000), roomKeys('ABCDE12346', 1000)]);
    expect(a.room).toBe(b.room);
    expect(a.room).toMatch(/^[\w-]{22}$/);
    expect(other.room).not.toBe(a.room);
    const sealed = await seal(a.key, { sdp: 'secret' }, 'room|x|y');
    expect(await open(b.key, sealed, 'room|x|y')).toEqual({ sdp: 'secret' });
    await expect(open(b.key, sealed, 'room|x|z')).rejects.toThrow();
    await expect(open(other.key, sealed, 'room|x|y')).rejects.toThrow();
  });

  it('gives each device its own address', async () => {
    const [a, b] = [await newIdentity(), await newIdentity()];
    expect(a.address).toMatch(/^[\w-]{43}$/);
    expect(a.address).not.toBe(b.address);
  });
});

describe('sealed bundles', () => {
  const files = [file('8=FIX.4.4|35=0|', 'a.log'), file(new Uint8Array(0), 'empty.bin'), file('hi é', 'Message', 'text')];

  it('returns every file unchanged', async () => {
    const out = await openBundle(await sealBundle(files, { passphrase: 'long enough' }, fast), { passphrase: 'long enough' }, fast);
    expect(out.map((f) => [f.name, f.kind, f.size])).toEqual([['a.log', 'file', 15], ['empty.bin', 'file', 0], ['Message', 'text', 5]]);
    expect(await text(out[0])).toBe('8=FIX.4.4|35=0|');
    expect(await text(out[2])).toBe('hi é');
  });

  it('survives crossing a part boundary, and notices a missing or swapped part', async () => {
    const big = new Uint8Array(9 * 1024 * 1024).map((_, i) => (i * 31) >> 3);
    const lock = { passphrase: 'long enough' };
    const sealed = await sealBundle([file(big, 'big.bin')], lock, fast);
    const [back] = await openBundle(sealed, lock, fast);
    expect(Buffer.compare(Buffer.from(await back.blob.arrayBuffer()), Buffer.from(big))).toBe(0);
    const step = 4 * 1024 * 1024 + 16;
    await expect(openBundle(sealed.slice(0, 28 + 2 * step), lock, fast)).rejects.toThrow(/damaged or incomplete/);
    const swapped = new Blob([sealed.slice(0, 28), sealed.slice(28 + step, 28 + 2 * step), sealed.slice(28, 28 + step), sealed.slice(28 + 2 * step)]);
    await expect(openBundle(swapped, lock, fast)).rejects.toThrow();
  });

  it('refuses a wrong passphrase, a changed byte and other files', async () => {
    const sealed = await sealBundle(files, { passphrase: 'long enough' }, fast);
    await expect(openBundle(sealed, { passphrase: 'wrong one!' }, fast)).rejects.toThrow(/passphrase is wrong/);
    const bytes = new Uint8Array(await sealed.arrayBuffer());
    bytes[60] ^= 1;
    await expect(openBundle(new Blob([bytes]), { passphrase: 'long enough' }, fast)).rejects.toThrow();
    await expect(openBundle(new Blob(['PK zip file, not ours at all....']), { passphrase: 'x' }, fast)).rejects.toThrow(/not a FixDrop file/);
  });

  it('needs both the link and its passcode', async () => {
    const secret = newLinkSecret();
    const right = await linkKeys(secret, 'desk', 1000);
    const wrong = await linkKeys(secret, 'disk', 1000);
    const none = await linkKeys(secret);
    expect(new Set([right.proof, wrong.proof, none.proof]).size).toBe(3);
    const sealed = await sealBundle(files, { key: right.key }, fast);
    expect(await openBundle(sealed, { key: right.key }, fast)).toHaveLength(3);
    await expect(openBundle(sealed, { key: none.key }, fast)).rejects.toThrow(/passcode is wrong/);
  });
});

describe('what goes out and what is saved', () => {
  const order = '8=FIX.4.4|9=5|35=D|11=ORD_9910|1=ACC77|554=pw|55=AAPL|44=10|10=000|';

  it('masks the account and leaves the order ID alone', async () => {
    const { file: out, masked } = await prepare(file(order, 'a.log'), { on: true, credentials: true, accounts: true });
    const body = await out.text();
    expect(masked).toBe(2);
    expect(body).toContain('|11=ORD_9910|1=[MASKED]|554=[MASKED]|55=AAPL|44=10|');
    expect(body).not.toMatch(/ACC77|=pw/);
  });

  it('masks only what was chosen, and only logs', async () => {
    const orders = await prepare(file(order, 'a.log'), { on: true, orders: true });
    expect(await orders.file.text()).toMatch(/11=\[MASKED\]\|1=ACC77/);
    const same = file(order, 'a.log');
    expect(await prepare(same, { on: false, accounts: true })).toEqual({ file: same, masked: null });
    const pdf = file(order, 'a.pdf');
    expect((await prepare(pdf, { on: true, accounts: true })).file).toBe(pdf);
  });

  it('stops rather than sending a log it cannot mask', async () => {
    await expect(prepare({ name: 'big.log', size: 200 * 1024 * 1024 }, { on: true })).rejects.toThrow(/too large to mask/);
  });

  it('cleans received names and keeps spreadsheet formulas inert', () => {
    expect(['../../etc/passwd', 'a\u202egnp.exe', '', 'con:1.txt'].map(cleanName)).toEqual(['etc_passwd', 'agnp.exe', 'file', 'con_1.txt']);
    expect(historyCsv([{ at: 't', name: '=HYPERLINK("x")', size: 3 }])).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
