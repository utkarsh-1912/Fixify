import SohVisualizer from './SohVisualizer';

const firstMessages = (text) => text.slice(0, 50_000).split('\n').filter((l) => l.includes('8=FIX')).slice(0, 3);

/** The first few messages of pasted text, split into tags. Shows nothing when there are none. */
export default function MessagePreview({ text, delimiter }) {
  const lines = firstMessages(text);
  if (!lines.length) return null;
  return (
    <details className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs">
      <summary className="cursor-pointer text-[var(--text-muted)]">Preview the first messages</summary>
      <div className="max-h-48 space-y-2 overflow-y-auto pt-2.5">
        {lines.map((line, i) => <SohVisualizer key={i} content={line} delimiter={delimiter} />)}
      </div>
    </details>
  );
}
