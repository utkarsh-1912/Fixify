import SohVisualizer from '@/components/SohVisualizer';
import { copyText } from '@/lib/copyText';

export const looksLikeFix = (text) => /^\s*8=FIXT?\./i.test(text) || text.includes('\x01') || (text.includes('|') && text.includes('8=FIX'));

/** Bold, code, italic, and the names of the two answerers, which open what they are. */
function Inline({ text, onAbout }) {
  return text.split(/(\*\*.+?\*\*|__.+?__|`[^`]+`|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (/^(\*\*|__).+\1$/.test(part)) return <strong key={i} className="font-semibold text-[var(--foreground)]"><Inline text={part.slice(2, -2)} onAbout={onAbout} /></strong>;
    if (/^`.+`$/.test(part)) return <code key={i} className="rounded border border-[var(--border)] bg-[var(--card)] px-1 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
    if (/^\*.+\*$/.test(part)) return <em key={i} className="text-[var(--text-muted)]">{part.slice(1, -1)}</em>;
    if (!onAbout) return part;
    return part.split(/\b(AURA|Gemini)\b/gi).map((word, k) => (k % 2 ? <button key={`${i}-${k}`} type="button" title={`What is ${word}?`} onClick={() => onAbout(word.toLowerCase())} className="cursor-pointer font-semibold hover:underline">{word}</button> : word));
  });
}

function Code({ text }) {
  if (looksLikeFix(text)) return <div className="my-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5"><SohVisualizer content={text} /></div>;
  return <button type="button" title="Copy" onClick={() => copyText(text)} className="my-2 block w-full cursor-copy overflow-x-auto whitespace-pre rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-left font-mono text-xs leading-relaxed">{text}</button>;
}

/** Text written in simple Markdown: headings, lists, bold, code and code blocks. With `onAbout`, the names of the answerers are buttons. */
export default function Markdown({ text, onAbout }) {
  // Every second piece between ``` marks is code; an unclosed block still counts.
  return String(text || '').split(/^```.*$/m).map((block, i) => {
    if (i % 2) return <Code key={i} text={block.replace(/^\n|\n$/g, '')} />;
    return block.split('\n').map((line, k) => {
      const heading = line.match(/^#{1,3} (.*)/);
      const bullet = line.match(/^\s*[-*] (.*)/);
      const inline = <Inline text={(heading || bullet)?.[1] ?? line} onAbout={onAbout} />;
      if (heading) return <h3 key={`${i}-${k}`} className="pb-0.5 pt-2 text-sm font-semibold first:pt-0">{inline}</h3>;
      if (bullet) return <p key={`${i}-${k}`} className="flex gap-2 pl-1"><span aria-hidden="true" className="text-[var(--text-muted)]">•</span><span className="min-w-0 flex-1">{inline}</span></p>;
      return line.trim() ? <p key={`${i}-${k}`}>{inline}</p> : <div key={`${i}-${k}`} className="h-2" />;
    });
  });
}
