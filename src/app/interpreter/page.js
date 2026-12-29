'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, BookText, Bot, Brain, Check, CheckCircle2, ChevronRight, CircleAlert, Copy, Globe2, ListChecks, ScanLine, Send, Sparkles, SquarePen, Undo2, User, X } from 'lucide-react';
import Chips from '@/components/Chips';
import Dialog from '@/components/Dialog';
import Loader from '@/components/Loader';
import SohVisualizer from '@/components/SohVisualizer';
import TagDetailsModal from '@/components/TagDetailsModal';
import Workspace, { PaneSection } from '@/components/Workspace';
import { answerFromLog, mayBeAboutLog } from '@/lib/aura/logAnswers';
import { SUBJECTS, suggestQuestions } from '@/lib/aura/suggestions';
import { copyText } from '@/lib/copyText';
import { getCustomDialect } from '@/lib/dialect';
import { validateFIXMessage } from '@/lib/fixParser';
import { loadSharedLog } from '@/lib/sharedLog';
import { useStoredState } from '@/lib/useStoredState';
import { getWorkspaceSession } from '@/lib/workspaceSession';
import Answer, { looksLikeFix } from './Answer';

const HELLO = { role: 'bot', text: "Hello, I'm AURA. Ask me about FIX, about the log you have loaded, or paste a message that starts with 8=FIX and I'll read it for you." };
const STARTERS = [
  { icon: BookText, title: 'Look up a tag', query: 'What is tag 150?' },
  { icon: ListChecks, title: 'Required fields', query: 'what tags are mandatory in a New Order Single 35=D?' },
  { icon: CircleAlert, title: 'Understand a reject', query: 'Any rejects in my log?' },
  { icon: ScanLine, title: 'Read a message', query: '8=FIX.4.4|9=63|35=0|49=CLIENT|56=BROKER|34=12|52=20261201-09:30:00.000|10=000|' },
];
const STORED = { parse: (text) => { const saved = JSON.parse(text); return Array.isArray(saved) && saved.length ? saved : [HELLO]; }, format: JSON.stringify };
const ABOUT = {
  aura: { title: 'AURA', subtitle: 'Answers without an outside AI service', text: [
    "AURA answers from FIXify's own FIX dictionaries and written notes. Your question goes to the FIXify server you are using.",
    'It knows the fields, messages and values of FIX 4.0 to 5.0, how sessions and orders work, reject codes, and market hours.',
    'Questions about your loaded log are answered in this browser. The log is never sent.',
    'If you save a Gemini key in Settings, your questions and pasted messages go to Google instead.',
  ] },
  gemini: { title: 'Gemini 2.5 Flash', subtitle: "Google's model, with your own key", text: [
    'Gemini understands freely worded questions and explains longer, more unusual problems.',
    'It needs a Gemini key, which you add in Settings. Your questions and the messages you paste then go to Google.',
    'AURA’s notes go along with each question. If Gemini fails, you get AURA’s answer when it has one.',
  ] },
};

async function ask(query, customDialect, history) {
  const res = await fetch('/interpreter/api/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gemini-key': localStorage.getItem('fixify-gemini-key') || '' },
    body: JSON.stringify({ query, customDialect, history }),
  });
  return res.json();
}

/** The answer as plain text for a ticket or a chat, with the fields below it. */
const asText = ({ text, table }) => [
  text.replace(/^```.*\r?\n?/gm, '').replace(/\*\*|__|`|^#{1,3} /gm, '').replace(/\*(Response resolved by AURA\.)\*/, '').trim(),
  ...(table?.length ? ['', ...table.map(([tag, value, name, meaning]) => `${tag} ${name} = ${value}${meaning && meaning !== value ? ` (${meaning})` : ''}`)] : []),
].join('\n');

function CopyAnswer({ message, className = '' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { if (await copyText(asText(message))) { setCopied(true); setTimeout(() => setCopied(false), 2000); } };
  return <button type="button" title={copied ? 'Copied' : 'Copy the answer'} aria-label="Copy the answer" onClick={copy} className={`fx-icon-btn ${className}`}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>;
}

function Verdict({ validation, action }) {
  const ok = validation.errors.length === 0;
  return (
    <section aria-label="Integrity check" className="rounded-xl border border-[var(--border)] bg-[var(--card)] py-1.5 pl-2.5 pr-1.5 text-sm">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Integrity check</h3>
        <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${ok ? 'border-[var(--border)] text-ok' : 'border-bad/30 bg-bad/10 text-bad'}`}>{ok ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <AlertCircle className="h-3 w-3" aria-hidden="true" />}{ok ? 'Passed' : 'Failed'}</span>
        <span className="ml-auto">{action}</span>
      </div>
      {ok ? <p className="pb-1 text-[var(--text-muted)]">The checksum, length and header are right.</p>
        : <ul className="list-disc space-y-0.5 pb-1 pl-5 pr-1">{validation.errors.map((e, i) => <li key={i} className="break-words">{e}</li>)}</ul>}
    </section>
  );
}

function Fields({ table, onTag }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--card)]">
      <table className="fx-table fx-table-compact">
        <thead><tr><th>Tag</th><th>Field</th><th>Value</th><th>Meaning</th></tr></thead>
        <tbody>{table.map(([tag, value, name, meaning], i) => (
          <tr key={i} onClick={() => onTag(tag, table.find((r) => String(r[0]) === '8')?.[1])} className="cursor-pointer hover:bg-[var(--card-hover)]">
            <td className="font-semibold">{tag}</td><td><button type="button" className="cursor-pointer text-left hover:underline">{name}</button></td><td className="break-all font-medium text-[var(--foreground)]">{value}</td><td>{meaning}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function InterpreterPage() {
  const [messages, setMessages] = useStoredState('fixify-interpreter-messages', [HELLO], STORED);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [gemini, setGemini] = useState(false);
  const [cleared, setCleared] = useState(null);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState('history');
  const [tag, setTag] = useState(null);
  const [about, setAbout] = useState('');
  const [markets, setMarkets] = useState(false);
  const list = useRef(null);
  const box = useRef(null);

  useEffect(() => {
    const check = () => setMarkets(getWorkspaceSession()?.source === 'Global Market Hours');
    check();
    window.addEventListener('fixify-workspace-update', check);
    ask('8=FIX.4.2|9=5|35=0|10=123|').then((d) => setGemini(Boolean(d.hfConnected)), () => setGemini(false)); // which of the two answers
    return () => window.removeEventListener('fixify-workspace-update', check);
  }, []);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }); }, [messages, loading]);
  useEffect(() => { if (box.current) { box.current.style.height = 'auto'; box.current.style.height = `${Math.min(160, box.current.scrollHeight + 2)}px`; } }, [input]);

  const clear = () => {
    if (messages.length > 1) setCleared(messages);
    setMessages([HELLO]);
  };
  const keys = useRef(null);
  keys.current = (e) => {
    const key = (e.ctrlKey || e.metaKey) && e.key.toLowerCase();
    if (key === 'i' || key === 'f') { e.preventDefault(); box.current?.focus(); } else if (key === 'l') { e.preventDefault(); clear(); }
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = async (text) => {
    const query = text.trim();
    if (!query || loading) return;
    const before = messages;
    const asked = [...before, { role: 'user', text: query }];
    const answer = (message) => setMessages([...asked, { role: 'bot', ...message }]);
    setMessages(asked);
    setInput('');
    setCleared(null);
    setLoading(true);
    try {
      const validation = /^8=FIXT?\./.test(query) ? validateFIXMessage(query) : null;
      // Questions about the loaded log are answered here in the browser. The log is not sent.
      if (!validation && mayBeAboutLog(query)) {
        const log = await loadSharedLog();
        const own = answerFromLog(query, log.text);
        if (own) { answer({ text: own.answer + (log.text && log.incomplete.length ? '\n\n*Only part of this log was saved, so the counts can be too low.*' : ''), related: own.related, local: true }); return; }
      }
      // Earlier turns give a follow-up its meaning. Turns about the loaded log stay out.
      const history = before.filter((m, i) => i > 0 && !m.local && !(m.role === 'user' && before[i + 1]?.local)).slice(-6).map((m) => ({ role: m.role, text: String(m.text).slice(0, 2000) }));
      const data = await ask(query, getCustomDialect() || null, history);
      answer({ text: data.answer || data.error || 'There was no answer. Please try again.', table: data.table || null, related: Array.isArray(data.related) ? data.related : [], validation });
      if (data.hfConnected !== undefined) setGemini(data.hfConnected);
    } catch (e) {
      answer({ text: `The question could not be sent: ${e.message}` });
    } finally { setLoading(false); }
  };

  const face = (Icon, mine) => <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${mine ? 'border border-[var(--border)] bg-[var(--card)]' : 'bg-[var(--primary)] text-[var(--background)]'}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>;

  return (
    <Workspace
      id="interpreter" icon={Brain} title="FIXi Interpreter" description="Ask about FIX in your own words, or about the log you have loaded." flush
      actions={<>
        <button type="button" title={`Answers come from ${gemini ? 'Gemini' : 'AURA'}. Click to read more.`} onClick={() => setAbout(gemini ? 'gemini' : 'aura')} className="fx-btn-secondary !inline-flex"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ok" />{gemini ? 'Gemini' : 'AURA'}</button>
        {cleared && <button type="button" title="Bring the chat back" aria-label="Bring the chat back" onClick={() => { setMessages(cleared); setCleared(null); }} className="fx-icon-btn"><Undo2 aria-hidden="true" /></button>}
        <button type="button" title="New chat" aria-label="New chat" onClick={clear} disabled={messages.length < 2} className="fx-icon-btn"><SquarePen aria-hidden="true" /></button>
      </>}
      right={open && (
        <PaneSection collapsible title="Subject">
          <Chips label="Subject" value={subject} onChange={setSubject} options={SUBJECTS.map(([id, label]) => ({ id, label }))} />
          <div className="space-y-2 pt-1">
            {suggestQuestions(subject, messages.filter((m) => m.role === 'user').map((m) => m.text), getCustomDialect()).map(({ label, query }) => (
              <button key={label} type="button" disabled={loading} onClick={() => { send(query); if (window.innerWidth < 1024) setOpen(false); }} className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-2.5 py-2 text-left text-sm hover:bg-[var(--card-hover)]">{label}<ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /></button>
            ))}
          </div>
        </PaneSection>
      )}
      rightTitle={open && 'Common questions'} rightWidth={320} onCloseRight={() => setOpen(false)}
    >
      <div className="flex min-h-[60vh] flex-1 flex-col lg:min-h-0">
        {markets && (
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-2.5 py-2 text-sm">
            <Globe2 className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">Market hours are loaded.</span>
            <button type="button" onClick={() => setInput('Explain current global market hours impact on FIX order routing and execution latency')} className="fx-btn-secondary fx-btn-sm">What they change</button>
            <button type="button" title="Hide" aria-label="Hide" onClick={() => setMarkets(false)} className="fx-icon-btn"><X aria-hidden="true" /></button>
          </div>
        )}
        <div ref={list} aria-live="polite" aria-label="Chat" className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mx-auto w-full max-w-4xl space-y-4">
            {messages.map((m, i) => {
              const mine = m.role === 'user';
              return (
                <div key={i} className={`flex items-start gap-2.5 ${mine ? 'flex-row-reverse' : ''}`}>
                  {face(mine ? User : Bot, mine)}
                  <div className={`min-w-0 max-w-[85%] space-y-3 rounded-2xl border px-3 py-2 text-sm leading-relaxed ${mine ? 'rounded-tr-md border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'rounded-tl-md border-[var(--border)] bg-[var(--background)]'}`}>
                    {mine ? (looksLikeFix(m.text) ? <SohVisualizer content={m.text} /> : <p className="whitespace-pre-wrap break-words">{m.text}</p>) : <>
                      {m.validation && <Verdict validation={m.validation} action={<CopyAnswer message={m} />} />}
                      <div className="space-y-1 break-words">
                        {!m.validation && i > 0 && <CopyAnswer message={m} className="float-right -mr-1.5 -mt-1 ml-1" />}
                        <Answer text={m.validation ? m.text.replace(/^- \*\*Integrity Check\*\*.*\n?/m, '') : m.text} onAbout={setAbout} />
                      </div>
                    </>}
                    {m.table && <Fields table={m.table} onTag={(id, version) => setTag({ id, version: version || 'FIX.4.4' })} />}
                    {!mine && !loading && i === messages.length - 1 && m.related?.length > 0 && <div role="group" aria-label="Ask next" className="flex flex-wrap gap-2">{m.related.slice(0, 3).map((q) => <button key={q} type="button" onClick={() => send(q)} className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-left text-sm hover:bg-[var(--card-hover)]">{q}</button>)}</div>}
                  </div>
                </div>
              );
            })}
            {messages.length === 1 && !loading && (
              <div className="grid gap-2.5 sm:ml-[2.625rem] sm:grid-cols-2">{STARTERS.map(({ icon: Icon, title, query }) => (
                <button key={title} type="button" onClick={() => { setInput(query); box.current?.focus(); }} className="flex min-w-0 cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border)] p-2.5 text-left hover:bg-[var(--card-hover)]">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-faint)]"><Icon className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 line-clamp-2 break-all text-xs text-[var(--text-muted)]">{query}</span></span>
                </button>
              ))}</div>
            )}
            {loading && <div role="status" className="flex items-center gap-2.5 text-sm text-[var(--text-muted)]">{face(Bot, false)}<Loader className="h-5 w-5 text-[var(--primary)]" /> Looking that up…</div>}
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex shrink-0 items-end gap-2 border-t border-[var(--border)] p-2.5">
          <button type="button" title="Common questions" aria-label="Common questions" aria-expanded={open} onClick={() => setOpen(!open)} className="fx-icon-btn"><Sparkles aria-hidden="true" /></button>
          <textarea ref={box} rows={1} aria-label="Your question" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } else if (e.key === 'Escape') setInput(''); }} placeholder="Ask about FIX, or paste a message" className="fx-input min-w-0 flex-1 resize-none" />
          <button type="submit" title="Send" aria-label="Send" disabled={loading || !input.trim()} className="fx-btn-primary"><Send className="h-4 w-4" aria-hidden="true" /></button>
        </form>
      </div>
      {tag && <TagDetailsModal isOpen tag={tag.id} version={tag.version} onClose={() => setTag(null)} onTagSelect={(id) => setTag({ ...tag, id })} />}
      {about && <Dialog title={ABOUT[about].title} subtitle={ABOUT[about].subtitle} icon={Bot} onClose={() => setAbout('')}><div className="space-y-3 text-[var(--text-muted)]">{ABOUT[about].text.map((p) => <p key={p}>{p}</p>)}</div></Dialog>}
    </Workspace>
  );
}
