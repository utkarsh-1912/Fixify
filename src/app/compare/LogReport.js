import { useState } from 'react';
import RowPager from '@/components/RowPager';
import SohVisualizer from '@/components/SohVisualizer';

/** The result of matching two logs: tabs for the pairs and for what each side has alone. */
export default function LogReport({ result, delimiter }) {
  const [tab, setTab] = useState('matches');
  const tabs = [
    { id: 'matches', label: 'Matched transactions', count: result.matches.length },
    { id: 'unmatched1', label: 'Only in log 1', count: result.unmatched1.length },
    { id: 'unmatched2', label: 'Only in log 2', count: result.unmatched2.length },
  ];
  const items = result[tab];
  return (
    <section aria-label="Log comparison result" className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)} className={`cursor-pointer rounded-xl border p-4 text-left ${tab === t.id ? 'border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`}>
            <span className="block text-[11px] text-[var(--text-muted)]">{t.label}</span>
            <span className="font-mono text-xl font-bold">{t.count.toLocaleString('en-US')}</span>
          </button>
        ))}
      </div>
      {items.length === 0 && <p className="p-8 text-center text-xs text-[var(--text-muted)]">Nothing here.</p>}
      <div className="space-y-3">
        <RowPager key={tab} items={items} pageSize={100}>
          {(item, i) =>
            tab === 'matches' ? (
              <article key={i} className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
                <p className="flex justify-between font-mono text-[10px] text-[var(--text-muted)]">
                  <b>Pair #{i + 1}</b> <span>line {item.msg1.lineNumber} ↔ line {item.msg2.lineNumber}</span>
                </p>
                <SohVisualizer content={item.msg1.line} delimiter={delimiter} />
                <div className="border-t border-[var(--border)] pt-2"><SohVisualizer content={item.msg2.line} delimiter={delimiter} /></div>
              </article>
            ) : (
              <article key={i} className="flex gap-4 rounded-lg border border-[var(--border)] bg-[var(--background)] p-3">
                <span className="w-12 shrink-0 text-right font-mono text-[10px] font-bold text-[var(--text-muted)]">{item.lineNumber}</span>
                <div className="min-w-0 flex-1"><SohVisualizer content={item.line} delimiter={delimiter} /></div>
              </article>
            )
          }
        </RowPager>
      </div>
    </section>
  );
}
