'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Mail, Send, ShieldCheck, Terminal } from 'lucide-react';
import InfoPage, { InfoCard, InfoSection } from '@/components/InfoPage';
import { Field } from '@/components/Option';
import { copyText } from '@/lib/copyText';

const TOPICS = [
  { id: 'support', icon: Mail, title: 'General help', text: 'Questions about a tool, a log, or an idea for something new.', email: 'support@fixify.tools' },
  { id: 'schema', icon: Terminal, title: 'Dictionaries and FIXatdl', text: 'Custom QuickFIX dictionaries, wrong tag names and strategy files.', email: 'schema@fixify.tools' },
  { id: 'security', icon: ShieldCheck, title: 'Security', text: 'Report a vulnerability, or ask about running FIXify on your own server.', email: 'security@fixify.tools' },
];

const QUESTIONS = [
  {
    q: "Are my uploaded FIX logs or messages sent to your support servers?",
    a: "No. Logs are analysed in your browser, and nothing is attached to a support message unless you add it. Mask a log with the Log Sanitizer before you send any of it."
  },
  {
    q: "How do I request support for a custom QuickFIX XML dialect?",
    a: "You can load custom tags directly using the Custom FIX Dictionary tool. For complex broker specs, email your XML schema to schema@fixify.tools for validation."
  },
  {
    q: "Can FIXify be deployed on-premise in an air-gapped corporate environment?",
    a: "Yes. FIXify is a Node.js app that needs no database. Without internet access, the log tools, message tools and AURA answers work. Live market prices, Gemini and the Code Sandbox don’t, unless you host those services too."
  },
  {
    q: "What protocols and FIX versions are natively supported?",
    a: "The built-in dictionaries cover FIX 4.0, 4.1, 4.2, 4.3, 4.4, 5.0 and FIXT 1.1. For a venue’s own tags, upload its QuickFIX XML dictionary. The Binary Decoder reads SBE and FAST messages."
  }
];

export default function ContactPage() {
  const [topic, setTopic] = useState('support');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');
  const { title, email } = TOPICS.find((t) => t.id === topic);
  const copy = async (address) => { if (await copyText(address)) { setCopied(address); setTimeout(() => setCopied(''), 2000); } };
  const send = (e) => {
    e.preventDefault();
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(`[${title}] ${subject}`)}&body=${encodeURIComponent(message)}`;
  };
  return (
    <InfoPage title="Contact" lead="Ask about a tool, a custom dictionary, security, or running FIXify yourself. Mask any log with the Log Sanitizer first, and never send live client data." actions={<Link href="/log-sanitizer" className="fx-btn-secondary">Open the Log Sanitizer</Link>}>
      <div className="grid items-start gap-2 lg:grid-cols-[2fr_3fr]">
        <div className="grid gap-2">
          {TOPICS.map((t) => (
            <InfoCard key={t.id} icon={t.icon} title={t.title} text={t.text}>
              <p className="flex items-center gap-1 text-sm"><a href={`mailto:${t.email}`} className="truncate font-medium underline underline-offset-4">{t.email}</a><button type="button" title={`Copy ${t.email}`} aria-label={`Copy ${t.email}`} onClick={() => copy(t.email)} className="fx-icon-btn">{copied === t.email ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button></p>
            </InfoCard>
          ))}
        </div>
        <form onSubmit={send} aria-label="Write a message" className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)]">
          <h2 className="text-lg font-semibold tracking-tight">Write a message</h2>
          <Field label="About"><select value={topic} onChange={(e) => setTopic(e.target.value)} className="fx-input w-full">{TOPICS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></Field>
          <Field label="Subject"><input required value={subject} onChange={(e) => setSubject(e.target.value)} className="fx-input w-full" /></Field>
          <Field label="Message" hint="Say which tool you used and what you expected."><textarea required rows={7} value={message} onChange={(e) => setMessage(e.target.value)} className="fx-input w-full resize-y" /></Field>
          <div className="flex flex-wrap items-center gap-3"><button type="submit" className="fx-btn-primary"><Send className="h-4 w-4" aria-hidden="true" /> Open in my email app</button><p className="text-sm text-[var(--text-muted)]">Nothing is sent from this page.</p></div>
        </form>
      </div>
      <InfoSection title="Questions and answers">
        <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">{QUESTIONS.map((f) => <details key={f.q} className="px-4 py-3"><summary className="cursor-pointer font-medium">{f.q}</summary><p className="pt-2 text-sm text-[var(--text-muted)]">{f.a}</p></details>)}</div>
      </InfoSection>
    </InfoPage>
  );
}
