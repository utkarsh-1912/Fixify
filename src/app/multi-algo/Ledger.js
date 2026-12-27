'use client';

import { useState } from 'react';
import { Briefcase, Trash2, Undo2, Upload } from 'lucide-react';
import { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import { calculatePortfolioPositions, mergeExecutions, parseFixExecutionReport } from '@/lib/portfolioEngine';
import { PLAIN_TEXT } from '@/lib/plainText';

/** Positions worked out from execution reports, valued at the loaded prices. */
export default function Ledger({ executions, onChange, quotes, money }) {
  const [input, setInput] = useState('');
  const [note, setNote] = useState(null);
  const [undo, setUndo] = useState(null);
  const result = calculatePortfolioPositions(executions, Object.fromEntries(Object.entries(quotes).map(([s, q]) => [s, { currentPrice: q.price }])));
  const mixed = new Set(result.positions.map((p) => quotes[p.symbol]?.currency || 'USD'));
  const total = (n, signed) => money(n, signed, mixed.size > 1 ? null : [...mixed][0]);

  const add = () => {
    const found = input.split(/\r?\n/).map((line) => line.trim() && parseFixExecutionReport(line.replaceAll('\x01', '|'))).filter(Boolean);
    const { merged, added, duplicates } = mergeExecutions(executions, found);
    if (!added) { setNote({ bad: true, text: found.length ? 'These fills are already in the ledger.' : 'No fills found. Paste Execution Reports (35=8) that report a trade.' }); return; }
    onChange(merged);
    setInput('');
    setNote({ text: `${added} ${added === 1 ? 'fill' : 'fills'} added${duplicates ? `, ${duplicates} already there` : ''}.` });
  };

  return (
    <Panel
      collapsible icon={Briefcase} title="Your ledger"
      actions={<>
        {undo && <button type="button" title="Bring the ledger back" aria-label="Bring the ledger back" onClick={() => { onChange(undo); setUndo(null); }} className="fx-icon-btn"><Undo2 aria-hidden="true" /></button>}
        {executions.length > 0 && <button type="button" title="Empty the ledger" aria-label="Empty the ledger" onClick={() => { setUndo(executions); onChange([]); setNote(null); }} className="fx-icon-btn"><Trash2 aria-hidden="true" /></button>}
      </>}
    >
      <div className="space-y-3">
        {result.positions.length === 0 ? <p className="text-sm text-[var(--text-muted)]">Record an order above, or paste Execution Reports here, to see positions and profit.</p> : <>
          <Stats items={[
            { label: 'Value of positions', value: total(result.totalPortfolioValue), hint: mixed.size > 1 ? 'Added up without converting currencies' : undefined },
            { label: 'Open profit', value: total(result.totalUnrealizedPnL, true), tone: result.totalUnrealizedPnL < 0 ? 'bad' : result.totalUnrealizedPnL > 0 ? 'ok' : undefined },
            { label: 'Closed profit', value: total(result.totalRealizedPnL, true), tone: result.totalRealizedPnL < 0 ? 'bad' : result.totalRealizedPnL > 0 ? 'ok' : undefined },
          ]} />
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]"><table className="fx-table">
            <thead><tr><th>Symbol</th><th>Position</th><th className="!text-right">Average price</th><th className="!text-right">Price now</th><th className="!text-right">Value</th><th className="!text-right">Open profit</th><th className="!text-right">Return</th></tr></thead>
            <tbody>{result.positions.map((p) => {
              const currency = quotes[p.symbol]?.currency;
              const tone = p.unrealizedPnL > 0 ? 'text-ok' : p.unrealizedPnL < 0 ? 'text-bad' : '';
              return (
                <tr key={p.symbol}>
                  <td className="font-semibold">{p.symbol}</td><td>{p.netQty > 0 ? `Long ${p.netQty}` : p.netQty < 0 ? `Short ${-p.netQty}` : 'Closed'}</td>
                  <td className="text-right">{p.netQty ? money(p.avgEntryPrice, false, currency) : ''}</td>
                  <td className="text-right">{quotes[p.symbol] ? money(p.currentPrice, false, currency) : <span title="Add this symbol to the watchlist">Not loaded</span>}</td>
                  <td className="text-right">{money(p.marketValue, false, currency)}</td><td className={`text-right font-semibold ${tone}`}>{money(p.unrealizedPnL, true, currency)}</td><td className={`text-right ${tone}`}>{p.returnPct > 0 ? '+' : ''}{p.returnPct.toFixed(2)}%</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </>}
        <Field label="Add fills from Execution Reports (35=8)"><textarea {...PLAIN_TEXT} rows={2} value={input} onChange={(e) => setInput(e.target.value)} placeholder="8=FIX.4.4|35=8|17=EX1|150=F|39=2|55=AAPL|54=1|32=100|31=180.50|…" className="fx-input block w-full resize-y !p-2.5 font-mono" /></Field>
        <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={add} disabled={!input.trim()} className="fx-btn-secondary"><Upload className="h-4 w-4" aria-hidden="true" /> Add fills</button>{note && <p role="status" className={`text-sm ${note.bad ? 'text-bad' : 'text-[var(--text-muted)]'}`}>{note.text}</p>}</div>
      </div>
    </Panel>
  );
}
