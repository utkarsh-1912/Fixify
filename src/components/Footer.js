'use client';
import { useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, BookOpen, Mail, X } from 'lucide-react';

const LINKS = [
  { href: '/about', icon: BookOpen, label: 'About' },
  { href: '/privacy', icon: ShieldAlert, label: 'Privacy' },
  { href: '/contact', icon: Mail, label: 'Contact' },
];

const never = () => () => {};

const Footer = () => {
  // Pages are built ahead of time, so the year may only be read in the browser.
  const currentYear = useSyncExternalStore(never, () => new Date().getFullYear(), () => null);
  const direct = usePathname() === '/fixdrop'; // there it matters whether this browser can connect to another one
  const canConnect = useSyncExternalStore(never, () => window.isSecureContext && 'RTCPeerConnection' in window, () => true);
  const [isOnline, setIsOnline] = useState(true);
  const [dismissedOffline, setDismissedOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      setDismissedOffline(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setDismissedOffline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <>
      {!isOnline && !dismissedOffline && (
        <div role="status" className="fixed inset-x-0 top-0 z-[9999] flex items-center justify-between gap-2 bg-[var(--bad)] px-4 py-1.5 text-sm font-medium text-[var(--card)]">
          <span className="flex-1 text-center">You are offline. Tools that work in your browser still run.</span>
          <button type="button" onClick={() => setDismissedOffline(true)} className="cursor-pointer rounded-md p-1 hover:opacity-70" title="Hide this" aria-label="Hide this"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pb-5 pt-3 text-xs text-[var(--text-muted)] lg:px-3.5 lg:pb-1 lg:pt-0">
        <div className="flex items-center gap-2">
          <span>© {currentYear}</span>
          <Link href="/" className="font-semibold text-[var(--foreground)] hover:underline">FIXify™</Link>
          <span className={`ml-2 h-2 w-2 rounded-full ${isOnline ? 'bg-ok' : 'bg-bad'}`} aria-hidden="true" />
          <span className={isOnline ? '' : 'text-bad'}>{!isOnline ? 'Offline' : !direct ? 'Online' : canConnect ? 'Ready for direct transfer' : 'Online, direct transfer not available'}</span>
        </div>
        <ul className="flex items-center gap-5">
          {LINKS.map(({ href, icon: Icon, label }) => (
            <li key={href}><Link href={href} className="flex items-center gap-1 hover:text-[var(--foreground)]"><Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}</Link></li>
          ))}
        </ul>
      </footer>
    </>
  );
};

export default Footer;
