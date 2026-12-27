import { Brain, Code, HardDrive, LineChart, Lock, MessageSquare, ScanEyeIcon, Server, Shredder } from 'lucide-react';
import Link from 'next/link';
import InfoPage, { InfoCard, InfoSection } from '@/components/InfoPage';

export const metadata = { title: 'Privacy and security' };

const PARTS = [
  { icon: HardDrive, title: 'Logs and files', where: 'On your device', text: 'Logs, trade blotters, XML and dialect files are read and analysed in your browser. They are not uploaded.' },
  { icon: Lock, title: 'What this browser keeps', where: 'On your device', text: 'Your last log, settings, tasks, drawings and dialect are saved in this browser until you clear them or its site data. On a shared computer, clear them when you finish.' },
  { icon: ScanEyeIcon, title: 'Masking', where: 'On your device', text: 'The Log Sanitizer masks credentials, IDs, accounts, prices and sizes in your browser. It can also replace values with salted HMAC-SHA256 pseudonyms.' },
  { icon: MessageSquare, title: 'Team Chat', where: 'Encrypted', text: 'Messages are encrypted in your browser with AES-256-GCM, using a key made from your room passphrase. The server can see user names, room names and times, but not the messages.' },
  { icon: Shredder, title: 'FixDrop', where: 'Encrypted', text: 'Room and link transfers are encrypted before they leave your browser, and the server never gets the key. Direct transfers go between the two devices, which can see each other’s network address. Nearby sharing uses your device’s own share menu.' },
  { icon: Brain, title: 'FIXi AI', where: 'Sent to the server', text: 'Questions about your loaded log are answered in your browser. Other questions go to the FIXify server. They go on to Google Gemini only when a Gemini key is set up, by you or by whoever runs the server.' },
  { icon: Code, title: 'Code Sandbox', where: 'Sent to a service', text: 'Code and input you run are sent through the FIXify server to a Judge0 code execution service. Don’t include real credentials or client data.' },
  { icon: LineChart, title: 'Market data', where: 'Sent to a service', text: 'Multi-Algo Studio asks the FIXify server for prices, and the server asks Yahoo Finance. Only the symbols you look up are sent.' },
  { icon: Server, title: 'Server memory', where: 'Temporary', text: 'The server holds encrypted chat messages and FixDrop links. FixDrop links expire after at most 24 hours. With the standard setup everything is in memory and disappears when the server restarts.' },
];

const FACTS = [
  { title: 'No trackers', text: 'There are no analytics scripts, advertising or tracking cookies.' },
  { title: 'No accounts', text: 'You don’t sign up, so there is no profile of you. It also means FIXify has no company sign-in or admin roles.' },
  { title: 'Outside connections', text: 'Gemini, Judge0 and Yahoo Finance as described above. The code editor loads from cdn.jsdelivr.net, and FixDrop asks public STUN servers how to connect two devices.' },
  { title: 'Run it yourself', text: 'FIXify is open source under GPL-3.0. On your own server the log tools work without internet access; the services above need it.' },
];

const PLACES = [
  { where: 'On your device', lead: 'These never leave your browser.' },
  { where: 'Encrypted', lead: 'These are sent, but the server cannot read them.' },
  { where: 'Sent to the server', lead: 'The FIXify server sees these.' },
  { where: 'Sent to a service', lead: 'These go through the FIXify server to another company.' },
  { where: 'Temporary', title: 'Kept for a while', lead: 'What the server remembers, and for how long.' },
];

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy and security" lead="Trading logs are confidential, so FIXify analyses them in your browser. A few tools need a server or an outside service to work. This page lists each one and what it sends."
      actions={<Link href="/contact" className="fx-btn-secondary">Ask about security</Link>}
    >
      {PLACES.map(({ where, title = where, lead }) => (
        <InfoSection key={where} title={title} lead={lead}>
          <div className="grid gap-2 sm:grid-cols-2">{PARTS.filter((p) => p.where === where).map((p) => <InfoCard key={p.title} icon={p.icon} title={p.title} text={p.text} />)}</div>
        </InfoSection>
      ))}
      <InfoSection title="For security and compliance teams" lead="Facts to check before you approve FIXify.">
        <dl className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">{FACTS.map((f) => <div key={f.title} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4"><dt className="font-semibold">{f.title}</dt><dd className="text-sm text-[var(--text-muted)]">{f.text}</dd></div>)}</dl>
      </InfoSection>
    </InfoPage>
  );
}
