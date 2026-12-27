'use client';

import { ArrowUpRight, Brain, CheckCircle2, Code, HardDrive, LineChart, Lock, MessageSquare, ScanEyeIcon, Server, Shredder } from 'lucide-react';
import Link from 'next/link';

export default function PrivacyPage() {
  const securityCheckpoints = [
    { icon: HardDrive, title: 'Logs and files', badge: 'On your device', desc: 'Logs, trade blotters, XML and dialect files are read and analysed in your browser. They are not uploaded.' },
    { icon: Lock, title: 'What this browser keeps', badge: 'On your device', desc: 'Your last log, settings, tasks, drawings and dialect are saved in this browser until you clear them or its site data. On a shared computer, clear them when you finish.' },
    { icon: ScanEyeIcon, title: 'Masking', badge: 'On your device', desc: 'The Log Sanitizer masks credentials, IDs, accounts, prices and sizes in your browser. It can also replace values with salted HMAC-SHA256 pseudonyms.' },
    { icon: MessageSquare, title: 'Team Chat', badge: 'Encrypted', desc: 'Messages are encrypted in your browser with AES-256-GCM, using a key made from your room passphrase. The server can see user names, room names and times, but not the messages.' },
    { icon: Shredder, title: 'FixDrop', badge: 'Encrypted', desc: 'Room and link transfers are encrypted before they leave your browser, and the server never gets the key. Direct transfers go between the two devices, which can see each other’s network address. Nearby sharing uses your device’s own share menu.' },
    { icon: Brain, title: 'FIXi AI', badge: 'Sent to the server', desc: 'Questions about your loaded log are answered in your browser. Other questions go to the FIXify server. They go on to Google Gemini only when a Gemini key is set up, by you or by whoever runs the server.' },
    { icon: Code, title: 'Code Sandbox', badge: 'Sent to a service', desc: 'Code and input you run are sent through the FIXify server to a Judge0 code execution service. Don’t include real credentials or client data.' },
    { icon: LineChart, title: 'Market data', badge: 'Sent to a service', desc: 'Multi-Algo Studio asks the FIXify server for prices, and the server asks Yahoo Finance. Only the symbols you look up are sent.' },
    { icon: Server, title: 'Server memory', badge: 'Temporary', desc: 'The server holds encrypted chat messages and FixDrop links. FixDrop links expire after at most 24 hours. With the standard setup everything is in memory and disappears when the server restarts.' },
  ];

  const complianceGuarantees = [
    { title: 'No trackers', detail: 'There are no analytics scripts, advertising or tracking cookies.' },
    { title: 'No accounts', detail: 'You don’t sign up, so there is no profile of you. It also means FIXify has no company sign-in or admin roles.' },
    { title: 'Outside connections', detail: 'Gemini, Judge0 and Yahoo Finance as described above. The code editor loads from cdn.jsdelivr.net, and FixDrop asks public STUN servers how to connect two devices.' },
    { title: 'Run it yourself', detail: 'FIXify is open source under GPL-3.0. On your own server the log tools work without internet access; the services above need it.' },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-8">

      {/* ── Hero Banner ── */}
      <div 
        className="relative rounded-xl sm:rounded-3xl p-5 sm:p-8 md:p-10 overflow-hidden border shadow-2xl transition-all"
        style={{ 
          background: 'linear-gradient(135deg, var(--card) 0%, var(--primary-faint) 100%)',
          borderColor: 'var(--primary-border)' 
        }}
      >
        <div className="absolute top-0 right-0 h-64 w-64 bg-[var(--primary)] opacity-[0.06] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4 sm:space-y-5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs sm:text-xs font-mono font-semibold border"
               style={{ background: 'var(--card)', borderColor: 'var(--primary-border)', color: 'var(--primary)' }}>
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Where your data goes</span>
          </div>

          <div className="space-y-2 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight" style={{ color: 'var(--foreground)' }}>
              Privacy and <span style={{ color: 'var(--primary)' }}>security</span>
            </h1>
            <p className="text-xs sm:text-sm md:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Trading logs are confidential, so FIXify analyses them in your browser. A few tools need a server or an outside service to work. This page lists each one and what it sends.
            </p>
          </div>
        </div>
      </div>

      {/* ── Security Checkpoints Grid ── */}
      <div className="space-y-4 sm:space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            What each part does with your data
          </h2>
          <p className="text-xs sm:text-xs text-[var(--text-muted)] mt-0.5">
            The label on each card shows where the data goes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-5">
          {securityCheckpoints.map((pt, idx) => (
            <div 
              key={idx} 
              className="p-5 sm:p-6 rounded-xl border flex flex-col justify-between space-y-3.5 sm:space-y-4 transition-all hover:scale-[1.01] hover:shadow-lg group"
              style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-2.5 sm:space-y-3">
                <div className="flex items-center justify-between">
                  <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center border" style={{ background: 'var(--primary-faint)', borderColor: 'var(--border)' }}>
                    <pt.icon className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-[var(--primary)]" />
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold " style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                    {pt.badge}
                  </span>
                </div>
                <h3 className="text-xs font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors">
                  {pt.title}
                </h3>
                <p className="text-xs sm:text-xs leading-relaxed text-[var(--text-muted)]">
                  {pt.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Compliance Checklist ── */}
      <div 
        className="rounded-xl sm:rounded-3xl p-5 sm:p-8 border space-y-4 sm:space-y-6"
        style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
          <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--primary-faint)' }}>
            <CheckCircle2 className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-[var(--primary)]" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--foreground)]">For security and compliance teams</h3>
            <p className="text-xs sm:text-xs text-[var(--text-muted)]">Facts to check before you approve FIXify</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {complianceGuarantees.map((item, i) => (
            <div key={i} className="flex items-start gap-2.5 sm:gap-3 p-3.5 sm:p-4 rounded-xl border" style={{ background: 'var(--background)', borderColor: 'var(--border)' }}>
              <CheckCircle2 className="h-4 w-4 text-[var(--primary)] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold font-mono text-[var(--foreground)]">{item.title}</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Contact Navigation Footer ── */}
      <div 
        className="flex flex-col sm:flex-row sm:items-center justify-between p-5 sm:p-6 rounded-xl border gap-4"
        style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)' }}
      >
        <div className="space-y-0.5 text-left">
          <p className="text-xs sm:text-sm font-bold text-[var(--primary)]">Questions about security?</p>
          <p className="text-xs sm:text-xs text-[var(--text-muted)]">Ask about running FIXify on your own server, or report a problem.</p>
        </div>
        <Link 
          href="/contact" 
          className="w-full sm:w-auto fx-btn-primary shrink-0"
        >
          Contact us <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

    </div>
  );
}