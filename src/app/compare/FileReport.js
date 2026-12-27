import { useMemo, useState } from 'react';
import { FileDiff, ListTree } from 'lucide-react';
import { compareFixFiles, looksLikeFix, parseFixFile, suggestMode } from '@/lib/fixFileDiff';
import { diffLines } from '@/lib/textDiff';
import OrderDiff from './OrderDiff';
import TextDiff from './TextDiff';

/** Two compared files: a line-by-line view for any text, and an order view when both hold FIX messages. */
export default function FileReport({ files, onSelectTag }) {
  const isFix = useMemo(() => looksLikeFix(files.text1) && looksLikeFix(files.text2), [files]);
  const [chosen, setChosen] = useState(null);
  const lines = useMemo(() => {
    const { counts } = diffLines(files.text1, files.text2, {});
    return counts.changed + counts.removed + counts.added;
  }, [files]);
  const parsed = useMemo(() => isFix && [parseFixFile(files.text1), parseFixFile(files.text2)], [files, isFix]);
  const suggested = useMemo(() => parsed && suggestMode(...parsed), [parsed]);
  const inOrders = useMemo(() => parsed && compareFixFiles(...parsed, suggested).groups.reduce((n, g) => n + g.different, 0), [parsed, suggested]);
  // Start where there is something to see: the order view leaves out times and IDs, the line view nothing.
  const view = isFix ? chosen ?? (inOrders === 0 && lines > 0 ? 'text' : 'orders') : 'text';
  if (files.text1 === files.text2) {
    return (
      <section aria-label="File comparison result" className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-center">
        <h2 className="text-base font-semibold">The two files are identical</h2>
        <p className="text-sm text-[var(--text-muted)]">{files.name1} and {files.name2} have exactly the same content. If you expected differences, check that you loaded the right files.</p>
      </section>
    );
  }
  return (
    <section aria-label="File comparison result" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5">
      {isFix && (
        <div className="fx-tab-group w-fit">
          {[['orders', 'By order', ListTree, inOrders], ['text', 'By line', FileDiff, lines]].map(([id, label, Icon, n]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setChosen(id)} className={`fx-tab${view === id ? ' active' : ''}`}>
              <Icon className="h-3.5 w-3.5" /> {label} <span className="font-normal tabular-nums text-[var(--text-muted)]">{n.toLocaleString('en-US')}</span>
            </button>
          ))}
        </div>
      )}
      {view === 'orders' ? <OrderDiff files={files} parsed={parsed} suggested={suggested} onShowLines={() => setChosen('text')} onSelectTag={onSelectTag} /> : <TextDiff files={files} />}
    </section>
  );
}
