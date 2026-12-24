import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import RowPager from '@/components/RowPager';
import { diffLines, diffWords } from '@/lib/textDiff';

const CONTEXT = 3; // unchanged lines shown around a difference
const TINT = { changed: 'bg-yellow-500/10', removed: 'bg-red-500/10', added: 'bg-emerald-500/10' };
const SIGN = { changed: '~', removed: '−', added: '+' };

/** Flattens the diff into table rows, folding long unchanged stretches. */
function toRows(blocks, open) {
  const rows = [];
  const starts = []; // index of the first row of each difference
  blocks.forEach((block, n) => {
    if (!block.same) {
      starts.push(rows.length);
      for (const row of block.rows) rows.push(row);
      return;
    }
    const before = n === 0 ? 0 : CONTEXT;
    const after = n === blocks.length - 1 ? 0 : CONTEXT;
    const line = (k) => rows.push({ type: 'same', a: block.a + k, b: block.b + k });
    const folded = block.count - before - after;
    if (folded <= 1 || open.has(block.a)) {
      for (let k = 0; k < block.count; k++) line(k);
      return;
    }
    for (let k = 0; k < before; k++) line(k);
    rows.push({ type: 'fold', at: block.a, count: folded });
    for (let k = block.count - after; k < block.count; k++) line(k);
  });
  return { rows, starts };
}

// SOH and other control characters have no visible form of their own.
const visible = (text) => text.replace(/[\x00-\x08\x0b-\x1f]/g, (c) => String.fromCharCode(0x2400 + c.charCodeAt(0)));

function Side({ number, sign, tint, parts }) {
  return (
    <>
      <td className={`w-14 select-none px-2 text-right align-top text-[var(--text-muted)] ${tint}`}>{number}</td>
      <td className={`whitespace-pre-wrap break-all px-2 align-top ${tint}`}>
        <span className="mr-2 inline-block w-2 select-none text-[var(--text-muted)]">{sign}</span>
        {parts.map((p, i) => (p.changed ? <mark key={i} className="rounded-sm bg-yellow-400/40 text-[var(--foreground)]">{visible(p.text)}</mark> : visible(p.text)))}
      </td>
    </>
  );
}

function Row({ row, diff, options, id, current }) {
  const [one, two] = useMemo(() => {
    const line1 = row.a === null ? null : diff.lines1[row.a];
    const line2 = row.b === null ? null : diff.lines2[row.b];
    if (row.type === 'changed') return diffWords(line1, line2, options);
    return [line1, line2].map((text) => (text === null ? [] : [{ text, changed: false }]));
  }, [row, diff, options]);
  const tint = TINT[row.type] ?? '';
  const side = (index, parts) => <Side number={index === null ? '' : index + 1} sign={index === null ? '' : SIGN[row.type]} tint={index === null ? 'bg-[var(--background)]' : tint} parts={parts} />;
  return (
    <tr id={id} data-type={row.type} className={current ? 'outline outline-1 outline-[var(--primary)]' : ''}>
      {side(row.a, one)}
      {side(row.b, two)}
    </tr>
  );
}

export default function TextDiff({ files }) {
  const [options, setOptions] = useState({ ignoreSpace: false, ignoreCase: false });
  const [open, setOpen] = useState(() => new Set());
  const [jump, setJump] = useState({ to: -1 }); // a new object on every jump, so jumping to the same place works
  const [busy, startTransition] = useTransition();
  const table = useRef(null);

  const diff = useMemo(() => diffLines(files.text1, files.text2, options), [files, options]);
  const { rows, starts } = useMemo(() => toRows(diff.blocks, open), [diff, open]);
  const current = Math.min(jump.to, starts.length - 1);
  const focus = current < 0 ? -1 : starts[current];

  useEffect(() => {
    if (jump.to >= 0) table.current?.querySelector('#current-difference')?.scrollIntoView({ block: 'center' });
  }, [jump]);

  const option = (name, label) => (
    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
      <input type="checkbox" checked={options[name]} onChange={(e) => { const on = e.target.checked; startTransition(() => { setOptions({ ...options, [name]: on }); setJump({ to: -1 }); }); }} /> {label}
    </label>
  );
  const { changed, removed, added } = diff.counts;
  const total = starts.length;

  return (
    <div className={`space-y-4 ${busy ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-sm font-bold">
          {total === 0 ? 'No differences' : `${total.toLocaleString('en-US')} ${total === 1 ? 'difference' : 'differences'}`}
          {total > 0 && <span className="ml-2 font-normal text-[var(--text-muted)]">{[[changed, 'changed'], [removed, `only in ${files.name1}`], [added, `only in ${files.name2}`]].filter(([n]) => n).map(([n, text]) => `${n.toLocaleString('en-US')} ${n === 1 ? 'line' : 'lines'} ${text}`).join(', ')}</span>}
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {option('ignoreSpace', 'Ignore spaces')}
          {option('ignoreCase', 'Ignore case')}
          {total > 0 && (
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
              <button type="button" title="Previous difference" aria-label="Previous difference" disabled={current <= 0} onClick={() => setJump({ to: current - 1 })} className="fx-btn-secondary p-1.5"><ArrowUp className="h-3.5 w-3.5" /></button>
              {current + 1} / {total}
              <button type="button" title="Next difference" aria-label="Next difference" disabled={current >= total - 1} onClick={() => setJump({ to: current + 1 })} className="fx-btn-secondary p-1.5"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
          )}
        </div>
      </div>
      {diff.lineEndingsDiffer && <p role="status" className="text-[11px] text-[var(--text-muted)]">The files use different line endings (Windows and Unix). That is not counted as a difference.</p>}

      {rows.length > 0 && (
        <div ref={table} className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full min-w-[700px] table-fixed font-mono text-[11px] leading-5">
            <thead className="border-b border-[var(--border)] bg-[var(--background)] text-left text-[var(--text-muted)]">
              <tr>
                <th className="w-14" /><th className="truncate px-2 py-2 font-semibold">{files.name1}</th>
                <th className="w-14" /><th className="truncate px-2 py-2 font-semibold">{files.name2}</th>
              </tr>
            </thead>
            <tbody>
              <RowPager items={rows} pageSize={500} focusIndex={focus} colSpan={4}>
                {(row, i) =>
                  row.type === 'fold' ? (
                    <tr key={`fold-${row.at}`}>
                      <td colSpan={4} className="border-y border-[var(--border-subtle)] bg-[var(--background)] p-0">
                        <button type="button" onClick={() => { setOpen(new Set(open).add(row.at)); setJump({ to: -1 }); /* stay here instead of following the last jump */ }} className="flex w-full cursor-pointer items-center justify-center gap-2 py-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--foreground)]">
                          <ChevronsUpDown className="h-3 w-3" /> Show {row.count.toLocaleString('en-US')} unchanged lines
                        </button>
                      </td>
                    </tr>
                  ) : (
                    <Row key={`${row.a}-${row.b}`} row={row} diff={diff} options={options} id={i === focus ? 'current-difference' : undefined} current={i === focus} />
                  )
                }
              </RowPager>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
