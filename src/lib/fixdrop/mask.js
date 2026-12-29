// Masking before anything is shared, with the Log Sanitizer's engine, so the messages stay valid FIX.

import { detectDelimiter } from '../fixWire';
import { TAG_GROUPS, sanitizeLog } from '../sanitizer';

export const MASK_CHOICES = [
  { id: 'credentials', label: 'Passwords and signatures' },
  { id: 'accounts', label: 'Accounts and parties', tags: '1,109,448' },
  { id: 'firms', label: 'Firm and user IDs' },
  { id: 'orders', label: 'Order IDs', tags: '11,41,37' },
  { id: 'prices', label: 'Prices' },
  { id: 'sizes', label: 'Quantities' },
];
export const MASK_DEFAULT = { on: true, credentials: true, accounts: true };
const GROUP_OF = { credentials: 'credentials', firms: 'compIds', prices: 'prices', sizes: 'sizes' };
/** The tags a choice hides. */
export const tagsOf = (choice) => (choice.tags ? choice.tags.split(',') : TAG_GROUPS[GROUP_OF[choice.id]]);
/** Ready-made sets of choices. */
export const MASK_PRESETS = [
  { id: 'minimal', label: 'Minimal', choices: ['credentials', 'accounts'] },
  { id: 'identities', label: 'All identities', choices: ['credentials', 'accounts', 'firms', 'orders'] },
  { id: 'everything', label: 'Everything', choices: MASK_CHOICES.map((c) => c.id) },
];
export const MAX_MASKED = 100 * 1024 * 1024;
const TEXT = /\.(txt|log|fix|csv)$/i;

export const canMask = (item) => item.kind === 'text' || TEXT.test(item.name);

/** Masks FIX text: { output, stats }. Lines that are not FIX stay as they are. */
export const maskText = (text, mask) => sanitizeLog(text, {
  groups: { credentials: mask.credentials, compIds: mask.firms, prices: mask.prices, sizes: mask.sizes },
  customTags: MASK_CHOICES.filter((c) => c.tags && mask[c.id]).map((c) => c.tags).join(','),
});

const PREVIEW_BYTES = 256 * 1024;
const fieldsOf = (line) => {
  const message = line.slice(Math.max(0, line.search(/8=FIXT?\.\d/)));
  const sep = detectDelimiter(message);
  return (sep ? message.split(sep) : [message]).filter(Boolean);
};

/** What masking changes at the start of an item: { messages: [{ line, changes: [{ tag, before, after }] }], more }. */
export async function previewMask(item, mask, limit = 20) {
  if (!mask.on || !canMask(item)) return { messages: [], more: false };
  let text = await item.slice(0, PREVIEW_BYTES).text();
  const cut = item.size > PREVIEW_BYTES;
  if (cut && text.includes('\n')) text = text.slice(0, text.lastIndexOf('\n'));
  const before = text.split(/\r?\n/);
  const after = (await maskText(text, mask)).output.split('\n');
  const messages = [];
  let more = cut;
  for (let i = 0; i < before.length; i++) {
    if (before[i] === after[i]) continue;
    const next = fieldsOf(after[i]);
    const changes = fieldsOf(before[i]).flatMap((field, n) => {
      const at = field.indexOf('=');
      const tag = field.slice(0, at).trim();
      if (at < 1 || field === next[n] || tag === '9' || tag === '10') return [];
      return [{ tag, before: field.slice(at + 1), after: next[n].slice(next[n].indexOf('=') + 1) }];
    });
    if (!changes.length) continue;
    if (messages.length === limit) { more = true; break; }
    messages.push({ line: i + 1, changes });
  }
  return { messages, more };
}

/**
 * One item ready to share: { file, masked } where `masked` is the number of fields hidden, or null if masking does
 * not apply. Throws rather than letting a log it cannot mask go out unmasked.
 */
export async function prepare(item, mask) {
  if (!mask.on || !canMask(item)) return { file: item, masked: null };
  if (item.size > MAX_MASKED) throw new Error(`"${item.name}" is over 100 MB, which is too large to mask. Turn masking off to send it as it is.`);
  const { output, stats } = await maskText(await item.text(), mask);
  if (!stats.fieldsMasked) return { file: item, masked: stats.messageCount ? 0 : null };
  const file = new File([output], item.name, { type: 'text/plain' });
  file.kind = item.kind;
  return { file, masked: stats.fieldsMasked };
}
