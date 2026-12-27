'use client';

import { useState } from 'react';
import { ArrowUpRight, HardDrive, Lock, Search, Shield, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { TOOLS, TOOL_GROUPS } from '@/lib/tools';

const stats = [
  { label: 'Tools', value: String(TOOLS.length) },
  { label: 'FIX versions', value: '4.0 to 5.0, FIXT 1.1' },
  { label: 'Log analysis', value: 'In your browser' },
  { label: 'Trackers', value: 'None' },
];
const categories = [{ id: 'all', label: 'All tools' }, ...TOOL_GROUPS.map((g) => ({ id: g.title, label: g.title }))];
// The same list as the menus and search, so this page always shows what the app has.
const features = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => ({ category: g.title, badge: g.title, icon: t.icon, title: t.label, desc: t.desc, href: t.href })));

export default function AboutPage() {
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFeatures = features.filter(f => {
    const matchesCategory = activeCategory === 'all' || f.category === activeCategory;
    const matchesSearch = !searchQuery || 
      f.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      f.desc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.badge.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="max-w-6xl mx-auto space-y-8 sm:space-y-10 px-2 sm:px-6 py-4 sm:py-10">

      {/* ── Hero Banner ── */}
      <div 
        className="relative rounded-xl sm:rounded-3xl p-5 sm:p-8 md:p-10 overflow-hidden border shadow-2xl transition-all"
        style={{ 
          background: 'linear-gradient(135deg, var(--card) 0%, var(--primary-faint) 100%)',
          borderColor: 'var(--primary-border)' 
        }}
      >
        <div className="absolute top-0 right-0 h-64 w-64 bg-[var(--primary)] opacity-[0.07] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 h-48 w-48 bg-[var(--primary-faint)] rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 space-y-5 sm:space-y-6">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs sm:text-xs font-mono font-semibold border"
               style={{ background: 'var(--card)', borderColor: 'var(--primary-border)', color: 'var(--primary)' }}>
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">FIX protocol workbench</span>
          </div>

          <div className="space-y-2 sm:space-y-3 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight" style={{ color: 'var(--foreground)' }}>
              About <span style={{ color: 'var(--primary)' }}>FIXify™</span>
            </h1>
            <p className="text-xs sm:text-sm md:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              FIXify brings the everyday work of FIX integration into one place: reading session logs, finding what went wrong, building test messages and working with your team. It is made for integration engineers, support analysts and algorithmic traders.
            </p>
          </div>

          {/* Key Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 pt-3 sm:pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
            {stats.map((s, idx) => (
              <div key={idx} className="p-3 sm:p-3.5 rounded-xl border" style={{ background: 'var(--background)', borderColor: 'var(--border)' }}>
                <span className="block text-lg sm:text-xl font-bold font-mono" style={{ color: 'var(--primary)' }}>{s.value}</span>
                <span className="block text-xs font-semibold mt-0.5" style={{ color: 'var(--text-muted)' }}>{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Feature Catalog Filter & Search ── */}
      <div className="space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              What you can do
            </h2>
            <p className="text-xs sm:text-xs text-[var(--text-muted)] mt-0.5">
              Every tool in FIXify. Choose one to open it.
            </p>
          </div>

          {/* Search bar */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search tools"
              aria-label="Filter tools"
              className="fx-input w-full !pl-8 font-mono"
             
            />
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none max-w-full">
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border shrink-0 cursor-pointer"
              style={{
                background: activeCategory === cat.id ? 'var(--primary)' : 'var(--card)',
                color: activeCategory === cat.id ? 'var(--background)' : 'var(--text-muted)',
                borderColor: activeCategory === cat.id ? 'var(--primary)' : 'var(--border)',
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Feature Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredFeatures.map((f) => (
            <Link
              key={f.href}
              href={f.href}
              className="p-5 sm:p-6 rounded-xl border flex flex-col justify-between transition-all hover:scale-[1.01] hover:shadow-xl group"
              style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
            >
              <div className="space-y-3.5 sm:space-y-4">
                <div className="flex items-center justify-between">
                  <div
                    className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center border transition-colors group-hover:border-[var(--primary-border)]"
                    style={{ background: 'var(--primary-faint)', borderColor: 'var(--border)' }}
                  >
                    <f.icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" style={{ color: 'var(--primary)' }} />
                  </div>
                  <span 
                    className="px-2 py-0.5 rounded-full text-xs font-bold "
                    style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}
                  >
                    {f.badge}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors">
                    {f.title}
                  </h3>
                  <p className="text-xs sm:text-xs leading-relaxed text-[var(--text-muted)]">
                    {f.desc}
                  </p>
                </div>
              </div>
            </Link>
          ))}
          {!filteredFeatures.length && <p role="status" className="text-sm text-[var(--text-muted)]">No tool matches “{searchQuery}”.</p>}
        </div>
      </div>

      {/* ── Architectural Guarantees & Security Blueprint ── */}
      <div className="space-y-4 sm:space-y-6">
        <div>
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            How it works
          </h2>
          <p className="text-xs sm:text-xs text-[var(--text-muted)] mt-0.5">
            What happens to your data, in short. The privacy page has the details.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
          <div className="p-5 sm:p-6 rounded-xl border space-y-2.5 sm:space-y-3" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: 'var(--primary-faint)' }}>
              <Lock className="h-4 w-4 text-[var(--primary)]" />
            </div>
            <h4 className="text-xs font-bold text-[var(--foreground)] ">Logs stay in your browser</h4>
            <p className="text-xs sm:text-xs text-[var(--text-muted)] leading-relaxed">
              Logs and trade blotters are read and analysed on your device. The last log you load is kept in this browser so every tool can use it, until you clear or replace it.
            </p>
          </div>

          <div className="p-5 sm:p-6 rounded-xl border space-y-2.5 sm:space-y-3" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: 'var(--primary-faint)' }}>
              <HardDrive className="h-4 w-4 text-[var(--primary)]" />
            </div>
            <h4 className="text-xs font-bold text-[var(--foreground)] ">Built for large logs</h4>
            <p className="text-xs sm:text-xs text-[var(--text-muted)] leading-relaxed">
              The log tools read files up to 100 MB in full, not a cut-off copy. The largest take a little while, and tell you if they had to leave anything out.
            </p>
          </div>

          <div className="p-5 sm:p-6 rounded-xl border space-y-2.5 sm:space-y-3" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: 'var(--primary-faint)' }}>
              <Shield className="h-4 w-4 text-[var(--primary)]" />
            </div>
            <h4 className="text-xs font-bold text-[var(--foreground)] ">Encrypted when you share</h4>
            <p className="text-xs sm:text-xs text-[var(--text-muted)] leading-relaxed">
              Team Chat messages and FixDrop room and link transfers are encrypted in your browser before they are sent. There are no tracking cookies or analytics scripts.
            </p>
          </div>
        </div>
      </div>

      {/* ── Quick Cross-Navigation Banner ── */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between p-5 sm:p-6 rounded-xl gap-4 border shadow-lg"
        style={{ background: 'var(--card)', borderColor: 'var(--primary-border)' }}
      >
        <div className="space-y-0.5 text-left">
          <p className="text-xs sm:text-sm font-bold text-[var(--foreground)]">Ready to look at a log?</p>
          <p className="text-xs sm:text-xs text-[var(--text-muted)]">Load a FIX session log, or start with the sample.</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <Link 
            href="/privacy" 
            className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-mono font-semibold border transition-all flex items-center justify-center gap-1.5"
            style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          >
            <Shield className="h-3.5 w-3.5 text-[var(--primary)]" /> Privacy
          </Link>
          <Link 
            href="/contact" 
            className="w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-mono font-semibold border transition-all flex items-center justify-center gap-1.5"
            style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          >
            Contact
          </Link>
          <Link 
            href="/" 
            className="w-full sm:w-auto fx-btn-primary"
          >
            Open FIXify <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

    </div>
  );
}