// What the Binary Decoder page needs around the codecs: one decode call for every encoding, and which byte
// belongs to which field. No React here.
import { bytesToHex, decodeAsciiFix, decodeFAST, decodeSBE, encodeAsciiFix, encodeFAST, encodeSBE, hexToBytes } from './binaryCodec';
import { getTagName, getValueMeaning, validateFIXMessage } from './fixParser';
import { buildFixMessage, SOH } from './fixWire';

/** One framed message is decoded at a time; more than this is cut off, so the page stays quick. */
export const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;

/** ASCII FIX can repeat a tag (repeating groups), so its fields are told apart by position. */
export const fieldKey = (encoding, field, index) => (encoding === 'ascii_hex' ? `${field.tag}#${index}` : field.name);

export function decodeMessage(bytes, { encoding, xml, history = 1, Parser }) {
  if (bytes.length > MAX_PAYLOAD_BYTES) throw new Error(`This is ${bytes.length.toLocaleString('en-US')} bytes. The decoder reads one message of up to ${MAX_PAYLOAD_BYTES.toLocaleString('en-US')} bytes.`);
  if (encoding === 'sbe') return decodeSBE(bytes, xml, Parser);
  if (encoding === 'fast') return decodeFAST(bytes, xml, { seed: { MsgSeqNum: BigInt(history), Symbol: 'AAPL' }, Parser });
  return decodeAsciiFix(bytes, validateFIXMessage, { name: getTagName, meaning: getValueMeaning });
}

/** The bytes of `result` with some values replaced (`edits` by fieldKey). Encodes the message that was decoded, not the schema's first. */
export function encodeMessage(result, edits, { encoding, xml, Parser }) {
  const value = (f, i) => edits[fieldKey(encoding, f, i)] ?? f.raw;
  if (encoding === 'ascii_hex') return encodeAsciiFix(result.fields.map((f, i) => ({ tag: f.tag, val: value(f, i) })));
  const values = Object.fromEntries(result.fields.map((f, i) => [f.name, value(f, i)]));
  return (encoding === 'sbe' ? encodeSBE : encodeFAST)(xml, values, { templateId: result.templateId, Parser });
}

/** For every byte the index of the row it belongs to, or -1. */
export function byteOwners(length, rows) {
  const owners = new Int32Array(length).fill(-1);
  rows.forEach((row, index) => {
    for (let i = row.offset; i < Math.min(length, row.offset + row.size); i++) if (owners[i] === -1) owners[i] = index;
  });
  return owners;
}

/** "AAPL (AAPL)" says nothing twice; "Buy (1)" does. */
export const shownValue = (field) => (field.value === `${field.raw} (${field.raw})` ? field.raw : field.value);

export const printable = (byte) => (byte > 31 && byte < 127 ? String.fromCharCode(byte) : '·');

/** The decoded fields as a FIX tag=value message; BodyLength and CheckSum are worked out. */
export function toFix(result, encoding) {
  if (encoding === 'ascii_hex') return result.fields.map((f) => `${f.tag}=${f.raw}${SOH}`).join('');
  const fields = result.fields.filter((f) => f.status !== 'error' && /^\d+$/.test(String(f.tag)) && f.tag !== '0').map((f) => ({ tag: f.tag, val: f.raw }));
  return fields.length ? buildFixMessage(fields).message : '';
}

/** The hex of a file: its own text when that already is hex (a .hex dump), its bytes otherwise. */
export function fileToHex(bytes) {
  const text = bytes.length < 2 ? '' : new TextDecoder('latin1').decode(bytes);
  if (/^[0-9a-fA-F\s,:-]+$/.test(text)) {
    try {
      const read = hexToBytes(text);
      if (read.length) return bytesToHex(read);
    } catch {} // an odd number of digits: not a dump after all
  }
  return bytesToHex(bytes);
}
