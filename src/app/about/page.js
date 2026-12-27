'use client';

import { useState } from 'react';
import Link from 'next/link';
import { HardDrive, Lock, Shield } from 'lucide-react';
import Chips from '@/components/Chips';
import InfoPage, { InfoCard, InfoSection } from '@/components/InfoPage';
import SearchBox from '@/components/SearchBox';
import { TOOLS, TOOL_GROUPS } from '@/lib/tools';

const HOW = [
  { icon: Lock, title: 'Logs stay in your browser', text: 'Logs and trade blotters are read and analysed on your device. The last log you load is kept in this browser so every tool can use it, until you clear or replace it.' },
  { icon: HardDrive, title: 'Built for large logs', text: 'The log tools read files up to 100 MB in full, not a cut-off copy. The largest take a little while, and tell you if they had to leave anything out.' },
  { icon: Shield, title: 'Encrypted when you share', text: 'Team Chat messages and FixDrop room and link transfers are encrypted in your browser before they are sent. There are no tracking cookies or analytics scripts.' },
];

export default function AboutPage() {
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const word = query.trim().toLowerCase();
  // The same list as the menus and search, so this page always shows what the app has.
  const groups = TOOL_GROUPS.filter((g) => group === 'all' || g.title === group)
    .map((g) => ({ ...g, tools: g.tools.filter((t) => `${t.label} ${t.desc} ${g.title}`.toLowerCase().includes(word)) })).filter((g) => g.tools.length);
  return (
    <InfoPage
      title="About FIXify" lead="FIXify brings the everyday work of FIX integration into one place: reading session logs, finding what went wrong, building test messages and working with your team. It is made for integration engineers, support analysts and algorithmic traders."
      actions={<><Link href="/" className="fx-btn-primary">Open a log</Link><Link href="/privacy" className="fx-btn-secondary">Privacy</Link><Link href="/contact" className="fx-btn-secondary">Contact</Link></>}
    >
      <InfoSection title={`All ${TOOLS.length} tools`} lead="They cover FIX 4.0 to 5.0 and FIXT 1.1. Choose one to open it." actions={<SearchBox label="Find a tool" placeholder="Find a tool" value={query} onChange={setQuery} className="w-full sm:w-64" />}>
        <Chips label="Kind of tool" value={group} onChange={setGroup} options={[{ id: 'all', label: 'All' }, ...TOOL_GROUPS.map((g) => ({ id: g.title, label: g.title }))]} />
        {groups.map((g) => (
          <div key={g.title} className="space-y-2 pt-2">
            <h3 className="text-sm font-medium text-[var(--text-muted)]">{g.title}</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{g.tools.map((t) => <InfoCard key={t.href} as={Link} href={t.href} icon={t.icon} title={t.label} text={t.desc} className="hover:border-[var(--primary-border)] hover:bg-[var(--card-hover)]" />)}</div>
          </div>
        ))}
        {!groups.length && <p role="status" className="text-sm text-[var(--text-muted)]">No tool matches “{query}”.</p>}
      </InfoSection>
      <InfoSection title="What happens to your data" lead="In short. The privacy page has the details.">
        <div className="grid gap-2 lg:grid-cols-3">{HOW.map((h) => <InfoCard key={h.title} {...h} />)}</div>
      </InfoSection>
    </InfoPage>
  );
}
