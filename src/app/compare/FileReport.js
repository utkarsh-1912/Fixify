import { useMemo, useState } from 'react';
import { FileDiff, ListTree } from 'lucide-react';
import { looksLikeFix } from '@/lib/fixFileDiff';
import OrderDiff from './OrderDiff';
import TextDiff from './TextDiff';

/** Two compared files: a line-by-line view for any text, and an order view when both hold FIX messages. */
export default function FileReport({ files, onSelectTag }) {
  const isFix = useMemo(() => looksLikeFix(files.text1) && looksLikeFix(files.text2), [files]);
  const [chosen, setChosen] = useState('orders');
  const view = isFix ? chosen : 'text';
  return (
    <section aria-label="File comparison result" className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
      {isFix && (
        <div className="fx-tab-group w-fit">
          {[['orders', 'FIX orders', ListTree], ['text', 'Text', FileDiff]].map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setChosen(id)} className={`fx-tab${view === id ? ' active' : ''}`}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      )}
      {view === 'orders' ? <OrderDiff files={files} onSelectTag={onSelectTag} /> : <TextDiff files={files} />}
    </section>
  );
}
