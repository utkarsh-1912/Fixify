'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, InfoIcon, Menu, Search, Settings as SettingsIcon, X } from 'lucide-react';
import CommandPalette from './CommandPalette';
import Overlay from './Overlay';
import SearchBox from './SearchBox';
import SettingsModal, { applyGlobalSettings } from './SettingsModal';
import { TOOLS, TOOL_GROUPS, findGroup, findTool } from '@/lib/tools';
import { rankTools } from '@/lib/toolSearch';
import Logo from './Logo';

const iconButton =
  'flex h-7 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';
const activeLink = 'border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)]';
const idleLink = 'border-transparent text-[var(--text-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--foreground)]';

function GroupMenu({ group, current, tool, open, onToggle, onClose }) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-4 py-[0.1875rem] text-[0.8125rem] font-medium ${current ? 'fx-pill-on border-transparent' : idleLink}`}
      >
        {group.title}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className={`fx-menu absolute left-1/2 top-full z-50 mt-3 grid max-h-[calc(100dvh-5.5rem)] max-w-[calc(100vw-2rem)] -translate-x-1/2 gap-0.5 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-2xl ${group.tools.length > 4 ? 'w-[40rem] grid-cols-2' : 'w-88'}`}>
          {group.tools.map((t) => (
            <li key={t.href}>
              <Link href={t.href} onClick={onClose} aria-current={t === tool ? 'page' : undefined} className={`flex gap-3 rounded-xl border p-2.5 ${t === tool ? activeLink : idleLink}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--background)] text-[var(--primary)]"><t.icon className="h-4 w-4" aria-hidden="true" /></span>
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

/** The menu on phones and tablets: every tool in rows as wide as the screen, with a button to jump to each group. */
function MobileMenu({ pathname, onClose, onSettings }) {
  const [query, setQuery] = useState('');
  const current = findTool(pathname);
  const found = query.trim() ? rankTools(TOOLS, query, { visits: {}, pathname, now: 0 }) : null;
  const look = (t) => (t === current ? 'fx-pill-on' : 'text-[var(--foreground)] active:bg-[var(--card-hover)] hover:bg-[var(--card-hover)]');
  const list = useRef(null);
  const row = (t) => (
    <li key={t.href}>
      <Link href={t.href} onClick={onClose} aria-current={t === current ? 'page' : undefined} className={`flex items-center gap-3 px-4 py-2 ${look(t)}`}>
        <t.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium leading-snug">{t.label}</span><span className="block truncate text-xs opacity-70">{t.desc}</span></span>
      </Link>
    </li>
  );

  return (
    <Overlay label="Menu" onClose={onClose} className="xl:hidden">
      <div className="flex h-full flex-col bg-[var(--background)]">
        {/* The logo and the button stay where they are on the page behind, so the menu closes where it opened. */}
        <div className="flex h-14 shrink-0 items-center justify-between px-3">
          <Link href="/" onClick={onClose} className="flex h-[2.625rem] items-center rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 shadow-[var(--shadow-card)]"><Logo /></Link>
          <div className="flex items-center gap-0.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-[var(--shadow-card)]">
            <Link href="/about" onClick={onClose} title="About" aria-label="About" className={iconButton}><InfoIcon className="h-4 w-4" aria-hidden="true" /></Link>
            <button type="button" onClick={onSettings} title="Settings" aria-label="Settings" className={iconButton}><SettingsIcon className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" onClick={onClose} title="Close menu" aria-label="Close menu" className={iconButton}><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </div>
        <div className="shrink-0 px-3 pb-2 [&_input]:!border-[var(--border)] [&_input]:!bg-[var(--card)]"><SearchBox label="Search tools" placeholder="Find a tool" value={query} onChange={setQuery} className="w-full" /></div>
        {!found && (
          <nav aria-label="Jump to a group" className="fx-tabs-scroll flex shrink-0 gap-1.5 px-3 pb-2">
            {TOOL_GROUPS.map((g, i) => <button key={g.title} type="button" onClick={() => list.current.children[i].scrollIntoView({ block: 'start' })} className="fx-btn-secondary fx-btn-sm shrink-0">{g.title}</button>)}
          </nav>
        )}
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[var(--border)] bg-[var(--card)] pb-4">
          {found ? <ul>{found.length === 0 ? <li className="p-6 text-center text-sm text-[var(--text-muted)]">No tool matches.</li> : found.map(row)}</ul> : TOOL_GROUPS.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h2 className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--background)] px-4 py-1 text-xs font-medium text-[var(--text-muted)]">{group.title}</h2>
              <ul>{group.tools.map(row)}</ul>
            </section>
          ))}
        </div>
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
      <header className="fx-topbar sticky top-0 z-50 w-full select-none">
        <div className="flex h-12 items-center gap-4 px-3 md:px-3.5">
          <Link href="/" className="logo-container flex shrink-0 items-center h-9 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 shadow-[var(--shadow-card)] xl:px-3.5">
            <Logo />
          </Link>
          <nav ref={navRef} aria-label="Tools" className="absolute left-1/2 hidden -translate-x-1/2 h-9 items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-[0.1875rem] shadow-[var(--shadow-card)] xl:flex">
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
          <div className="ml-auto flex h-9 items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-[0.1875rem] shadow-[var(--shadow-card)]">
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
