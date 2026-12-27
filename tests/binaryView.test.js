import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { bytesToHex, hexToBytes } from '@/lib/binaryCodec';
import { PRESETS } from '@/lib/binaryPresets';
import { byteOwners, decodeMessage, encodeMessage, fieldKey, fileToHex, MAX_PAYLOAD_BYTES, shownValue, toFix } from '@/lib/binaryView';

const options = (p) => ({ encoding: p.encoding, xml: p.schema, Parser: DOMParser });
const decode = (p) => decodeMessage(hexToBytes(p.payload), options(p));

describe('binaryView', () => {
  it.each(Object.entries(PRESETS))('%s decodes, and encodes back to the same bytes', (_, preset) => {
    const result = decode(preset);
    expect(result.warnings).toEqual([]);
    const again = decodeMessage(encodeMessage(result, {}, options(preset)), options(preset));
    expect(again.fields.map((f) => [f.name, f.raw])).toEqual(result.fields.map((f) => [f.name, f.raw]));
    if (preset.encoding === 'sbe') expect(bytesToHex(encodeMessage(result, {}, options(preset)))).toBe(preset.payload);
  });

  it('encodes the message that was decoded, not the first one of the schema', () => {
    const xml = `<messageSchema id="1" version="0" byteOrder="littleEndian">
      <message id="1" name="First" blockLength="4"><field name="A" id="1" type="uint32" offset="0"/></message>
      <message id="2" name="Second" blockLength="2"><field name="B" id="2" type="uint16" offset="0"/></message></messageSchema>`;
    const o = { encoding: 'sbe', xml, Parser: DOMParser };
    const result = decodeMessage(hexToBytes('0200020001000000 0700'), o);
    expect(result.messageName).toBe('Second');
    expect(bytesToHex(encodeMessage(result, { B: '9' }, o))).toBe('02000200010000000900');
  });

  it('changes only the repeated tag that was edited', () => {
    const bytes = [...'8=FIX.4.4\x0135=D\x0149=A\x0156=B\x0158=one\x0158=two\x01'].map((c) => c.charCodeAt(0));
    const result = decodeMessage(bytes, { encoding: 'ascii_hex' });
    const index = result.fields.findIndex((f) => f.raw === 'two');
    const changed = encodeMessage(result, { [fieldKey('ascii_hex', result.fields[index], index)]: 'three' }, { encoding: 'ascii_hex' });
    expect(String.fromCharCode(...changed)).toContain('58=one\x0158=three\x01');
  });

  it('knows which field every byte belongs to', () => {
    const { header, fields } = decode(PRESETS.sbe_cme);
    const owners = byteOwners(49, [...header, ...fields]);
    expect([owners[0], owners[7], owners[8], owners[48]]).toEqual([0, 3, 4, 10]);
    expect([...byteOwners(3, [{ offset: 1, size: 9 }])]).toEqual([-1, 0, 0]); // a field that runs past the end
  });

  it('writes FIX with a length and a checksum, and does not repeat plain values', () => {
    expect(toFix(decode(PRESETS.sbe_cme), 'sbe')).toMatch(/^8=FIX.*\x019=\d+\x01.*38=100\x01.*10=\d{3}\x01$/);
    const { fields } = decode(PRESETS.fix_nos);
    expect(shownValue(fields.find((f) => f.tag === '55'))).toBe('AAPL');
    expect(shownValue(fields.find((f) => f.tag === '54'))).toMatch(/\(1\)$/);
  });

  it('reads a text dump as the bytes it spells, and anything else as it is', () => {
    const text = (s) => new TextEncoder().encode(s);
    expect(fileToHex(text('29 00\n65 00'))).toBe('29006500');
    expect(fileToHex(text('8=FIX'))).toBe('383D464958');
    expect(fileToHex(text('123'))).toBe('313233');
    expect(fileToHex(new Uint8Array([0, 255]))).toBe('00FF');
  });

  it('refuses more than one message can be', () => {
    expect(() => decodeMessage(new Array(MAX_PAYLOAD_BYTES + 1).fill(0), { encoding: 'ascii_hex' })).toThrow(/up to/);
  });
});
