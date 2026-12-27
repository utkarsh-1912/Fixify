'use client';

import { PLAIN_TEXT } from '@/lib/plainText';

// Browsers freeze when a text box holds tens of megabytes. Above this size only the start is shown,
// read-only; the caller still holds, and analyses, the whole text.
const MAX_EDITABLE_CHARS = 1_000_000;

export default function LogTextarea({ value, onChange, ...props }) {
  if (value.length <= MAX_EDITABLE_CHARS) return <textarea {...PLAIN_TEXT} value={value} onChange={onChange} {...props} />;
  return (
    <>
      <textarea {...PLAIN_TEXT} value={value.slice(0, 100_000)} readOnly {...props} />
      <p role="status" className="px-1 text-xs font-mono text-[var(--text-muted)]">
        Large log ({(value.length / 1_000_000).toFixed(1)} million characters). This is a read-only preview of the start;
        all of it is analysed. Clear it to paste something else.
      </p>
    </>
  );
}
