// Masking before anything is shared, with the Log Sanitizer's engine, so the messages stay valid FIX.

import { sanitizeLog } from '../sanitizer';

export const MASK_CHOICES = [
  { id: 'credentials', label: 'Passwords and signatures' },
  { id: 'accounts', label: 'Accounts and parties', tags: '1,109,448' },
  { id: 'firms', label: 'Firm and user IDs' },
  { id: 'orders', label: 'Order IDs', tags: '11,41,37' },
  { id: 'prices', label: 'Prices' },
  { id: 'sizes', label: 'Quantities' },
];
export const MASK_DEFAULT = { on: true, credentials: true, accounts: true };
export const MAX_MASKED = 100 * 1024 * 1024;
const TEXT = /\.(txt|log|fix|csv)$/i;

export const canMask = (item) => item.kind === 'text' || TEXT.test(item.name);

/**
 * One item ready to share: { file, masked } where `masked` is the number of fields hidden, or null if masking does
 * not apply. Throws rather than letting a log it cannot mask go out unmasked.
 */
export async function prepare(item, mask) {
  if (!mask.on || !canMask(item)) return { file: item, masked: null };
  if (item.size > MAX_MASKED) throw new Error(`"${item.name}" is over 100 MB, which is too large to mask. Turn masking off to send it as it is.`);
  const { output, stats } = await sanitizeLog(await item.text(), {
    groups: { credentials: mask.credentials, compIds: mask.firms, prices: mask.prices, sizes: mask.sizes },
    customTags: MASK_CHOICES.filter((c) => c.tags && mask[c.id]).map((c) => c.tags).join(','),
  });
  if (!stats.fieldsMasked) return { file: item, masked: stats.messageCount ? 0 : null };
  const file = new File([output], item.name, { type: 'text/plain' });
  file.kind = item.kind;
  return { file, masked: stats.fieldsMasked };
}
