import { useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import { lineReader } from '@/lib/xmlView';

const LOOK = { tag: 'font-semibold text-[var(--foreground)]', name: 'text-[var(--text-muted)]', sign: 'text-[var(--text-faint)]', value: 'text-[var(--foreground)]', text: 'text-[var(--foreground)]', comment: 'italic text-[var(--text-muted)]' };
const LONG = 20_000; // a line this long, such as a whole minified file, is shown without colours

/** The text of a line, with its kinds told apart and the found words marked. */
function Text({ text, pieces, marks = [], active }) {
  const out = [];
  for (const { kind, from, to } of pieces) {
    let at = from;
    for (const m of marks) {
      const a = Math.max(at, m.at);
      const b = Math.min(to, m.end);
      if (a >= b) continue;
      if (a > at) out.push([at, a, kind]);
      out.push([a, b, kind, m]);
      at = b;
    }
    if (at < to) out.push([at, to, kind]);
  }
  return out.map(([a, b, kind, mark]) => (mark
    ? <mark key={a} data-active={mark === active || undefined} className={`rounded-sm ${mark === active ? 'bg-[var(--primary)] text-[var(--background)]' : 'bg-[var(--primary-faint)] text-[var(--foreground)] underline'}`}>{text.slice(a, b)}</mark>
    : <span key={a} className={LOOK[kind]}>{text.slice(a, b)}</span>));
}

/** Numbered lines of XML. `rows` are the lines to draw; `ends` says which can be folded, and `folded` which are. */
export default function XmlLines({ lines, rows, ends, folded, onFold, marks, active, target, issues }) {
  const read = useMemo(() => lineReader(lines), [lines]);
  return (
    <div className="font-mono text-xs leading-relaxed [tab-size:4]" style={{ '--digits': `${String(lines.length).length}ch` }}>
      {rows.map((i) => {
        const text = lines[i];
        const closed = folded.has(i);
        return (
          <div key={i} data-line={i + 1} className={`flex ${target === i ? 'bg-[var(--primary-faint)]' : ''}`}>
            <span className={`w-[calc(var(--digits)+0.5rem)] shrink-0 select-none text-right tabular-nums ${issues.has(i) ? 'font-semibold text-bad' : 'text-[var(--text-faint)]'}`}>{i + 1}</span>
            <span className="w-5 shrink-0 select-none text-center">
              {ends.has(i) && <button type="button" aria-expanded={!closed} aria-label={`${closed ? 'Unfold' : 'Fold'} line ${i + 1}`} onClick={() => onFold(i)} className="cursor-pointer align-middle text-[var(--text-muted)] hover:text-[var(--foreground)]"><ChevronDown className={`h-3 w-3 ${closed ? '-rotate-90' : ''}`} aria-hidden="true" /></button>}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              <Text text={text} pieces={text.length > LONG ? [{ kind: 'text', from: 0, to: text.length }] : read(i)} marks={marks.get(i)} active={active} />
              {closed && <button type="button" onClick={() => onFold(i)} title="Unfold" className="ml-1 cursor-pointer select-none rounded-md bg-[var(--shade-5)] px-1.5 font-sans text-[var(--text-muted)]">{(ends.get(i) - i).toLocaleString('en-US')} lines</button>}
            </span>
          </div>
        );
      })}
    </div>
  );
}
