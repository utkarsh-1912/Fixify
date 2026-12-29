import { describe, expect, it } from 'vitest';
import { MASK_CHOICES, MASK_DEFAULT, MASK_PRESETS, prepare, previewMask, tagsOf } from '@/lib/fixdrop/mask';

const LOG = 'start of day\n8=FIX.4.4|9=5|35=A|49=BANK|554=secret|10=000|\n8=FIX.4.4|9=5|35=D|49=BANK|11=ORD1|1=ACC77|44=10.5|38=100|10=000|\n';
const file = (text = LOG, name = 'a.log') => new File([text], name);

describe('masking preview', () => {
  it('shows the changed fields only, with their line', async () => {
    expect(await previewMask(file(), MASK_DEFAULT)).toEqual({
      more: false,
      messages: [
        { line: 2, changes: [{ tag: '554', before: 'secret', after: '[MASKED]' }] },
        { line: 3, changes: [{ tag: '1', before: 'ACC77', after: '[MASKED]' }] },
      ],
    });
  });
  it('agrees with what is sent', async () => {
    const mask = { on: true, ...Object.fromEntries(MASK_CHOICES.map((c) => [c.id, true])) };
    const { messages } = await previewMask(file(), mask);
    const sent = await prepare(file(), mask);
    expect(messages.flatMap((m) => m.changes)).toHaveLength(sent.masked);
    const text = await sent.file.text();
    for (const { before } of messages.flatMap((m) => m.changes)) expect(text).not.toContain(`=${before}|`);
  });
  it('stops at the limit, reads only the start of a large file, and leaves other files alone', async () => {
    const many = file(`${'8=FIX.4.4|9=5|35=D|1=ACC|10=000|\n'.repeat(9000)}`);
    const { messages, more } = await previewMask(many, MASK_DEFAULT, 3);
    expect([messages.length, more]).toEqual([3, true]);
    expect((await previewMask(file(LOG, 'a.pcap'), MASK_DEFAULT)).messages).toEqual([]);
    expect((await previewMask(file(), { ...MASK_DEFAULT, on: false })).messages).toEqual([]);
  });
  it('names the tags of every choice, and presets use known choices', () => {
    for (const c of MASK_CHOICES) expect(tagsOf(c).length, c.id).toBeGreaterThan(0);
    for (const p of MASK_PRESETS) for (const id of p.choices) expect(MASK_CHOICES.some((c) => c.id === id)).toBe(true);
  });
});
