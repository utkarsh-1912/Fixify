'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, InfoIcon, Menu, Search, Settings as SettingsIcon, X } from 'lucide-react';
import CommandPalette from './CommandPalette';
import Overlay from './Overlay';
import SettingsModal, { applyGlobalSettings } from './SettingsModal';
import { TOOL_GROUPS, findGroup, findTool } from '@/lib/tools';
import Logo from './Logo';

const iconButton =
  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';
const activeLink = 'border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)]';
const idleLink = 'border-transparent text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';

function GroupMenu({ group, current, tool, open, onToggle, onClose }) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-[0.8125rem] font-medium ${current ? 'fx-pill-on border-transparent' : idleLink}`}
      >
        {group.title}
        <ChevronDown className={`h-3.5 w-3.5 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className={`absolute left-1/2 top-full z-50 mt-3 grid max-h-[calc(100dvh-5.5rem)] max-w-[calc(100vw-2rem)] -translate-x-1/2 gap-0.5 overflow-y-auto overscroll-contain rounded-[1.5rem] border border-[var(--border)] bg-[var(--card)] p-2 shadow-2xl ${group.tools.length > 4 ? 'w-[40rem] grid-cols-2' : 'w-88'}`}>
          {group.tools.map((t) => (
            <li key={t.href}>
              <Link href={t.href} onClick={onClose} aria-current={t === tool ? 'page' : undefined} className={`flex gap-3 rounded-[1.125rem] border p-2.5 ${t === tool ? activeLink : idleLink}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.75rem] bg-[var(--background)] text-[var(--primary)]"><t.icon className="h-4 w-4" aria-hidden="true" /></span>
                <span>
                  <span className="block text-[0.8125rem] font-medium text-[var(--foreground)]">{t.label}</span>
                  <span className="block text-xs leading-snug text-[var(--text-muted)]">{t.desc}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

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
                    <span className="line-clamp-1 text-xs text-[var(--text-muted)]">{t.desc}</span>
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
  const [openMenu, setOpenMenu] = useState(null);
  const [layer, setLayer] = useState(null); // 'search' | 'settings' | 'mobile'
  const navRef = useRef(null);
  const tool = findTool(pathname);
  const group = findGroup(pathname);

  // Apply saved settings, name the tab and count the visit (the search ranks by use).
  useEffect(() => {
    applyGlobalSettings({
      theme: localStorage.getItem('fixify-theme') || 'light',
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
      } else if (e.key === 'Escape') setOpenMenu(null);
    };
    const onPointerDown = (e) => !navRef.current?.contains(e.target) && setOpenMenu(null);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 w-full select-none">
        <div className="flex h-14 items-center gap-4 px-3 md:px-3.5">
          <Link href="/" className="logo-container flex shrink-0 items-center h-[2.625rem] rounded-full border border-[var(--border)] bg-[var(--card)] px-3 shadow-[var(--shadow-card)] xl:px-3.5">
            <Logo />
          </Link>
          <nav ref={navRef} aria-label="Tools" className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--card)] p-1 shadow-[var(--shadow-card)] xl:flex">
            {TOOL_GROUPS.map((g) => (
              <GroupMenu
                key={g.title}
                group={g}
                tool={tool}
                current={g === group}
                open={openMenu === g.title}
                onToggle={() => setOpenMenu(openMenu === g.title ? null : g.title)}
                onClose={() => setOpenMenu(null)}
              />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--card)] p-1 shadow-[var(--shadow-card)]">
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
