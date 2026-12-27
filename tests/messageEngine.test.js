import { describe, expect, it } from 'vitest';
import { VERSIONS, buildMessage, checkMessage, defaultValues, getSpec, listMessages, valueProblem } from '@/lib/messageEngine';
import { FAULTS, SCENARIOS, applyFault, buildScenario } from '@/lib/messageScenarios';
import { validateFIXMessage } from '@/lib/fixParser';
import { byteLength, SOH } from '@/lib/fixWire';

const now = new Date(Date.UTC(2027, 0, 15, 14, 30));
const header = { sender: 'CLIENT', target: 'BROKER', seqNum: 7, sendingTime: '20270115-14:30:00.000' };
const make = (version, msgType, over = {}) => ({ version, msgType, header, ...defaultValues(version, msgType, now), ...over });
const texts = (input) => checkMessage(input).map((p) => p.text);
const tagsOf = (msg) => msg.split(SOH).filter(Boolean).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]);

describe('every message of every version', () => {
  it.each(VERSIONS)('%s: prefilled messages pass their own checks', (version) => {
    const failures = listMessages(version).flatMap(({ msgType }) => texts(make(version, msgType)).map((t) => `${msgType}: ${t}`));
    expect(failures).toEqual([]);
    expect(listMessages(version).length).toBeGreaterThan(25);
  });
  it('FIX 5.0 has the session messages, on FIXT.1.1', () => {
    expect(listMessages('FIX.5.0').map((m) => m.msgType)).toEqual(expect.arrayContaining(['A', '0', 'D', '8']));
    const logon = buildMessage(make('FIX.5.0', 'A'));
    expect(logon.pipe).toMatch(/^8=FIXT\.1\.1\|/);
    expect(logon.pipe).toContain('|1137=7|');
  });
});

describe('building', () => {
  it('a FIX 4.4 order has symbol and quantity, though the dictionary leaves them out', () => {
    expect(getSpec('FIX.4.4', 'D').required.map((f) => f.tag)).toEqual(expect.arrayContaining(['11', '54', '60', '40', '55', '38']));
    const { pipe, soh } = buildMessage(make('FIX.4.4', 'D'));
    expect(pipe).toMatch(/^8=FIX\.4\.4\|9=\d+\|35=D\|49=CLIENT\|56=BROKER\|34=7\|52=/);
    expect(validateFIXMessage(soh).isValid).toBe(true);
  });
  it('counts bytes, not characters', () => {
    const input = make('FIX.4.4', 'D');
    const { soh, bodyLength } = buildMessage({ ...input, values: { ...input.values, 58: 'Zürich €' } });
    const body = soh.slice(soh.indexOf(`${SOH}35=`) + 1, soh.lastIndexOf('10='));
    expect(bodyLength).toBe(byteLength(body));
    expect(bodyLength).toBeGreaterThan(body.length);
  });
  it('writes each group entry in order after its counter', () => {
    const input = make('FIX.4.4', 'V', { groups: { 267: [{ 269: '0' }, { 269: '1' }], 146: [{ 55: 'AAPL' }, { 55: 'MSFT' }] } });
    expect(buildMessage(input).pipe).toContain('|267=2|269=0|269=1|146=2|55=AAPL|55=MSFT|');
    expect(checkMessage(input)).toEqual([]);
  });
  it('leaves out empty values and keeps extra fields', () => {
    const input = make('FIX.4.4', 'D', { extra: [{ tag: '5001', val: 'X' }, { tag: '', val: 'ignored' }] });
    const { pipe } = buildMessage({ ...input, values: { ...input.values, 58: '' } });
    expect(pipe).toContain('|5001=X|10=');
    expect(pipe).not.toContain('|58=');
  });
});

describe('checks', () => {
  const order = (over) => { const i = make('FIX.4.4', 'D'); return { ...i, values: { ...i.values, ...over } }; };
  it.each([
    [{ 55: '' }, 'Symbol (55) is required.'],
    [{ 54: 'X' }, '"X" is not an allowed value'],
    [{ 38: 'ten' }, 'must be a number'],
    [{ 38: '0' }, 'more than zero'],
    [{ 60: '2027-01-15' }, 'must be a UTC time'],
    [{ 40: '1' }, 'must not carry a price'],
    [{ 44: '' }, 'needs a price'],
    [{ 40: '4' }, 'needs a stop price'],
    [{ 59: '6' }, 'needs an expiry'],
    [{ 48: 'US0378331005' }, 'must be sent together'],
    [{ 58: `a${SOH}10=000` }, 'field separator'],
  ])('%j', (over, message) => expect(texts(order(over)).join(' ')).toContain(message));
  it('accepts a security ID instead of a symbol, and cash instead of a quantity', () => {
    expect(texts(order({ 55: '', 48: 'US0378331005', 22: '4', 38: '', 152: '5000' }))).toEqual([]);
  });
  it('flags bad, repeated and header tags in extra fields', () => {
    const t = texts(make('FIX.4.4', 'D', { extra: [{ tag: 'abc', val: '1' }, { tag: '55', val: 'X' }, { tag: '49', val: 'X' }] }));
    expect(t).toHaveLength(3);
  });
  it('flags an empty group, a missing first field and an unknown message', () => {
    expect(texts(make('FIX.4.4', 'V', { groups: {} }))).toHaveLength(2);
    expect(texts(make('FIX.4.4', 'V', { groups: { 267: [{}], 146: [{ 55: 'A' }] } }))[0]).toContain('must start with');
    expect(texts({ version: 'FIX.4.0', msgType: 'AE', header })).toEqual(['FIX.4.0 has no message type AE.']);
  });
  it('allows several values where the field does', () => {
    expect(valueProblem('FIX.4.4', '18', '1 2')).toBeNull();
    expect(valueProblem('FIX.4.4', '54', '1 2')).toContain('not an allowed value');
  });
});

describe('scenarios', () => {
  const cases = VERSIONS.flatMap((v) => SCENARIOS.map((s) => [v, s.id]));
  it.each(cases)('%s %s: every message is valid and numbered per side', (version, id) => {
    const steps = buildScenario(id, { version, start: now, qty: 101 });
    expect(steps.flatMap((s) => s.problems.map((p) => `${s.label}: ${p.text}`))).toEqual([]);
    const next = { client: 1, broker: 1 };
    let time = '';
    for (const step of steps) {
      const t = Object.fromEntries(tagsOf(step.message));
      expect(Number(t[34])).toBe(next[step.from]++);
      expect(t[52] > time).toBe(true);
      time = t[52];
    }
  });
  it('fills add up to the order', () => {
    const fills = buildScenario('fill', { qty: 101, start: now }).map((s) => Object.fromEntries(tagsOf(s.message))).filter((t) => t[150] === 'F');
    expect(fills.map((t) => [t[32], t[14], t[151], t[39]])).toEqual([['50', '50', '51', '1'], ['51', '101', '0', '2']]);
  });
  it('cancelling keeps what was filled and leaves nothing open', () => {
    const last = Object.fromEntries(tagsOf(buildScenario('cancel', { start: now }).at(-1).message));
    expect([last[39], last[14], last[151], last[41]]).toEqual(['4', '50', '0', 'ORD-1001']);
  });
  it('refuses quantities it cannot split', () => expect(() => buildScenario('fill', { qty: 1 })).toThrow('at least 2'));
});

describe('faults', () => {
  const good = buildMessage(make('FIX.4.4', 'D')).soh;
  const goodTags = tagsOf(good);
  it.each(FAULTS.map((f) => f.id))('%s breaks one thing only', (id) => {
    const { message, tag } = applyFault(good, id, 'FIX.4.4');
    expect(message).not.toBe(good);
    const changed = tagsOf(message).filter(([t]) => !['9', '10'].includes(t));
    const before = goodTags.filter(([t]) => !['9', '10'].includes(t));
    if (['checksum', 'length'].includes(id)) {
      expect(changed).toEqual(before);
      expect(validateFIXMessage(message).errors).toHaveLength(1);
    } else {
      const others = (list) => list.filter(([t]) => t !== tag);
      expect(others(changed)).toEqual(others(before));
      const { checksum, length } = { checksum: message.match(/10=(\d+)/)[1], length: message.match(/9=(\d+)/)[1] };
      const rebuilt = buildMessageFrom(message);
      expect([rebuilt.checksum, String(rebuilt.bodyLength)]).toEqual([checksum, length]);
    }
  });
  it('says when a message has nothing to break that way', () => {
    expect(applyFault(buildMessage(make('FIX.4.4', '0')).soh, 'missing', 'FIX.4.4')).toBeNull();
  });
});

import { buildFixMessage } from '@/lib/fixWire';
const buildMessageFrom = (message) => buildFixMessage(tagsOf(message).map(([tag, val]) => ({ tag, val })));
