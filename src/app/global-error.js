'use client';

import { useEffect } from 'react';
import './globals.css';

/** Shown when the frame around every page fails, so it uses nothing but the styles. */
export default function GlobalError({ error, retry }) {
  useEffect(() => {
    console.error('The app crashed:', error);
    try { document.body.classList.add(`theme-${localStorage.getItem('fixify-theme') || 'light'}`); } catch { /* the light theme is the default */ }
  }, [error]);
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[var(--background)] p-4 text-[var(--foreground)]">
        <title>FIXify stopped working</title>
        <main className="w-full max-w-lg rounded-3xl border border-[var(--border)] bg-[var(--card)] p-10">
          <span role="img" aria-label="FIXify" className="fx-logo" />
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">FIXify stopped working</h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">Your saved logs, tasks and settings are kept in this browser.</p>
          <div className="mt-8 flex gap-2">
            <button type="button" onClick={() => retry()} className="fx-btn-primary">Try again</button>
            {/* A full reload, because the app itself failed */}
            <button type="button" onClick={() => window.location.assign('/')} className="fx-btn-secondary">Reload the app</button>
          </div>
        </main>
      </body>
    </html>
  );
}
