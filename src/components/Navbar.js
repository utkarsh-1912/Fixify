'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { InfoIcon, Menu, Search, Settings as SettingsIcon, X } from 'lucide-react';
import CommandPalette from './CommandPalette';
import Overlay from './Overlay';
import SettingsModal, { applyGlobalSettings } from './SettingsModal';
import { BAR_TOOLS, TOOL_GROUPS, findTool } from '@/lib/tools';

const iconButton =
  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';
const activeLink = 'border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)]';
const idleLink = 'border-transparent text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';

function MobileMenu({ pathname, onClose, onSettings }) {
  const [query, setQuery] = useState('');
  const q = query.toLowerCase().trim();
  const groups = TOOL_GROUPS.map((g) => ({
    ...g,
    tools: g.tools.filter((t) => [t.label, t.short, t.desc].some((s) => s.toLowerCase().includes(q))),
  })).filter((g) => g.tools.length > 0);

  return (
    <Overlay label="Menu" onClose={onClose} className="flex flex-col bg-[var(--background)] xl:hidden">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--card)] px-4">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all FIXify tools..." aria-label="Search tools" className="fx-input w-full !pl-10" />
        </div>
        <button type="button" onClick={onClose} className={iconButton} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {groups.length === 0 && <p className="py-10 text-center text-xs text-[var(--text-muted)]">No tools matching “{query}”</p>}
        {groups.map((group) => (
          <section key={group.title} className="space-y-2">
            <h2 className="fx-section-label px-2">{group.title}</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {group.tools.map((t) => (
                <Link key={t.href} href={t.href} onClick={onClose} className={`flex items-start gap-3 rounded-xl border p-3 ${t === findTool(pathname) ? activeLink : 'border-[var(--border)] bg-[var(--card)]'}`}>
                  <t.icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[var(--foreground)]">{t.label}</span>
                    <span className="line-clamp-1 text-[10px] text-[var(--text-muted)]">{t.desc}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="flex shrink-0 justify-between border-t border-[var(--border)] bg-[var(--card)] p-3.5">
        <button type="button" onClick={onSettings} className="fx-btn-secondary"><SettingsIcon className="h-4 w-4" /> App Settings</button>
        <Link href="/about" onClick={onClose} className="fx-btn-secondary"><InfoIcon className="h-4 w-4" /> About</Link>
      </div>
    </Overlay>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const [layer, setLayer] = useState(null); // 'search' | 'settings' | 'mobile'
  const tool = findTool(pathname);

  // Apply saved settings, name the tab and count the visit (the search ranks by use).
  useEffect(() => {
    applyGlobalSettings({
      theme: localStorage.getItem('fixify-theme') || 'dark',
      fontScale: parseFloat(localStorage.getItem('fixify-font-scale') || '1.0'),
      fontFamily: localStorage.getItem('fixify-font-family') || 'sans',
    });
    const name = pathname.replace(/^\//, '');
    document.title = `FIXify - ${findTool(pathname)?.label ?? name.charAt(0).toUpperCase() + name.slice(1)}`;
    try {
      const visits = JSON.parse(localStorage.getItem('fixify-page-visits') || '{}');
      visits[pathname] = { count: (visits[pathname]?.count || 0) + 1, lastVisited: Date.now() };
      localStorage.setItem('fixify-page-visits', JSON.stringify(visits));
    } catch (e) {
      console.warn('Failed to update page visit history', e);
    }
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setLayer('search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 w-full select-none border-b border-[var(--border)] bg-[var(--card)]">
        <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-4 px-4 md:px-6">
          <Link href="/" className="logo-container shrink-0">
            <Image src="/logo-full.png" alt="FIXify" width={96} height={30} className="h-7 w-auto" priority />
          </Link>
          <div className="hidden h-5 w-px bg-[var(--border)] xl:block" />
          <nav aria-label="Tools" className="hidden flex-1 items-center gap-0.5 xl:flex">
            {BAR_TOOLS.map((t) => (
              <Link key={t.href} href={t.href} aria-current={t === tool ? 'page' : undefined} className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold ${t === tool ? activeLink : idleLink}`}>
                <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.short}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--background)] p-1">
            <button type="button" onClick={() => setLayer('search')} title="Search Pages (Ctrl+K)" aria-label="Search tools" className={iconButton}><Search className="h-4 w-4" /></button>
            <button type="button" onClick={() => setLayer('settings')} title="Settings" aria-label="Settings" className={iconButton}><SettingsIcon className="h-4 w-4" /></button>
            <button type="button" onClick={() => setLayer('mobile')} aria-label="Toggle menu" className={`${iconButton} xl:hidden`}><Menu className="h-4 w-4" /></button>
          </div>
        </div>
      </header>

      {layer === 'mobile' && <MobileMenu pathname={pathname} onClose={() => setLayer(null)} onSettings={() => setLayer('settings')} />}
      {layer === 'settings' && <SettingsModal isOpen onClose={() => setLayer(null)} />}
      {layer === 'search' && <CommandPalette onClose={() => setLayer(null)} />}
    </>
  );
}
