'use client';

import { useEffect, useState } from 'react';
import { getTagName } from '@/lib/fixParser';
import { canMask, previewMask } from '@/lib/fixdrop/mask';

const EXAMPLE = '8=FIX.4.4|9=5|35=A|49=BANKA|56=BROKER|34=1|96=secret-key|553=trader1|554=pa55word|10=000|\n8=FIX.4.4|9=5|35=D|49=BANKA|56=BROKER|34=2|11=ORD-1001|1=ACC-7788|55=MSFT|54=1|38=500|44=412.5|10=000|';

/** Before and after of every field the current masking changes. Without a maskable item it shows an example. */
export default function MaskPreview({ items, mask, limit = 20 }) {
  const [result, setResult] = useState(null);
  const recipe = JSON.stringify(mask);
  useEffect(() => {
    let live = true;
    const sources = items.map((i) => i.source).filter(canMask).slice(0, 5);
    const wanted = sources.length ? sources : [Object.assign(new File([EXAMPLE], 'Example messages'), { kind: 'text' })];
    Promise.all(wanted.map(async (source) => ({ name: source.name, ...(await previewMask(source, JSON.parse(recipe), limit)) })))
      .then((files) => live && setResult({ files, example: !sources.length }), () => live && setResult({ files: [], failed: true }));
    return () => { live = false; };
  }, [items, recipe, limit]);

  if (!result) return <p className="text-sm text-[var(--text-muted)]">Reading…</p>;
  if (result.failed) return <p className="text-sm text-bad">The preview could not be made.</p>;
  return (
    <div className="space-y-4">
      {result.example && <p className="text-xs text-[var(--text-muted)]">Nothing to mask is added yet, so this is an example.</p>}
      {result.files.map((file, i) => (
        <section key={i} aria-label={file.name} className="space-y-1.5">
          <h3 className="truncate text-sm font-medium">{file.name}</h3>
          {!file.messages.length ? <p className="text-sm text-[var(--text-muted)]">{mask.on ? 'The chosen fields do not appear here, so nothing changes.' : 'Masking is off, so nothing changes.'}</p> : (
            <div className="overflow-x-auto">
              <table className="fx-table fx-table-compact">
                <thead><tr>{['Line', 'Field', 'Now', 'Sent as'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {file.messages.flatMap(({ line, changes }) => changes.map((c, n) => (
                    <tr key={`${line}-${n}`}>
                      <td className="tabular-nums">{n === 0 ? line : ''}</td>
                      <td className="whitespace-nowrap"><span className="font-mono font-semibold text-[var(--foreground)]">{c.tag}</span> {getTagName(c.tag)}</td>
                      <td className="max-w-52 truncate font-mono" title={c.before}>{c.before}</td>
                      <td className="max-w-52 truncate font-mono text-[var(--foreground)]" title={c.after}>{c.after}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          )}
          {file.more && <p className="text-xs text-[var(--text-muted)]">Only the first messages are shown. The whole item is masked.</p>}
        </section>
      ))}
      <p className="text-xs text-[var(--text-muted)]">Body length (9) and checksum (10) are worked out again, so masked messages stay valid.</p>
    </div>
  );
}
