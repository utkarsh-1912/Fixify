'use client';

import { fullLogStore } from '@/lib/fullLogStore';
import { useState, useEffect } from 'react';
import { Check, Download, Minus, Plus, Settings, Trash2, Upload } from 'lucide-react';
import { clearSharedLog } from '@/lib/sharedLog';

// Applies settings directly to document.body and documentElement
export function applyGlobalSettings(settings) {
  if (typeof window === 'undefined') return;
  const body = document.body;

  // Clear existing theme/font classes
  const toRemove = [];
  body.classList.forEach(cls => {
    if (cls.startsWith('theme-') || cls.startsWith('font-family-')) {
      toRemove.push(cls);
    }
  });
  toRemove.forEach(cls => body.classList.remove(cls));

  // Apply new settings
  body.classList.add(`theme-${settings.theme || 'light'}`);
  body.classList.add(`font-family-${settings.fontFamily || 'sans'}`);
  document.documentElement.style.setProperty(
    '--font-scale',
    (settings.fontScale !== undefined ? settings.fontScale : 1.0).toString()
  );
}

const themes = [
  {
    id: 'light',
    name: 'Light',
    desc: 'Black on white',
    preview: { bg: '#f1f1f3', card: '#ffffff', accent: '#18181b' }
  },
  {
    id: 'dark',
    name: 'Dark',
    desc: 'White on black',
    preview: { bg: '#0a0a0e', card: '#15151b', accent: '#fafafa' }
  },
  {
    id: 'matrix',
    name: 'Matrix',
    desc: 'Green CRT',
    preview: { bg: '#010a01', card: '#030f03', accent: '#22c55e' }
  },
  {
    id: 'midnight',
    name: 'Midnight',
    desc: 'Indigo accent',
    preview: { bg: '#020617', card: '#0a1120', accent: '#818cf8' }
  },
  {
    id: 'corporate',
    name: 'Corporate',
    desc: 'Amber accent',
    preview: { bg: '#f1f5f9', card: '#ffffff', accent: '#d97706' }
  },
];

import { isWorkspaceSharingEnabled, setWorkspaceSharingEnabled } from '@/lib/workspaceSession';
import Dialog from './Dialog';
import Option from './Option';

const choice = (on) => `cursor-pointer rounded-xl border p-2 ${on ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`;

function Group({ title, children }) {
  return <section aria-label={title} className="space-y-3 border-t border-[var(--border)] pt-3 first:border-t-0 first:pt-0"><h3 className="text-sm font-semibold">{title}</h3>{children}</section>;
}

export default function SettingsModal({ isOpen, onClose }) {
  const [theme, setTheme] = useState('light');
  const [fontScale, setFontScale] = useState(1.0);
  const [fontFamily, setFontFamily] = useState('sans');
  const [workspaceSharing, setWorkspaceSharing] = useState(false);
  const [notice, setNotice] = useState('');
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setTheme(localStorage.getItem('fixify-theme') || 'light');
    setFontScale(parseFloat(localStorage.getItem('fixify-font-scale') || '1.0'));
    setFontFamily(localStorage.getItem('fixify-font-family') || 'sans');
    setWorkspaceSharing(isWorkspaceSharingEnabled());
  }, [isOpen]);

  const handleSave = () => {
    localStorage.setItem('fixify-theme', theme);
    localStorage.setItem('fixify-font-scale', fontScale.toString());
    localStorage.setItem('fixify-font-family', fontFamily);
    setWorkspaceSharingEnabled(workspaceSharing);
    applyGlobalSettings({ theme, fontScale, fontFamily });
    onClose();
  };

  const handleExportProfile = () => {
    try {
      const backup = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('fixify')) {
          backup[key] = localStorage.getItem(key);
        }
      }
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backup, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `fixify_profile_${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (e) {
      setNotice(`The backup could not be made: ${e.message}`);
    }
  };

  const handleImportProfile = (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    setNotice('');
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        let count = 0;
        Object.entries(data).forEach(([key, val]) => {
          if (key.startsWith('fixify')) {
            localStorage.setItem(key, val);
            count++;
          }
        });
        if (count > 0) {
          window.location.reload(); // every page reads its settings when it opens
        } else {
          setNotice('This file is not a FIXify backup.');
        }
      } catch (err) {
        setNotice(`This backup could not be read: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  const handleClearCache = async () => {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    keys.filter((key) => key?.startsWith('fixify')).forEach((key) => localStorage.removeItem(key));
    await clearSharedLog();
    await fullLogStore.clear().catch(() => {}); // the logs other tools had open
    window.location.reload();
  };

  const adjustScale = (delta) =>
    setFontScale(prev => Math.min(1.6, Math.max(0.8, parseFloat((prev + delta).toFixed(1)))));

  const fontFamilies = [
    { value: 'sans',  label: 'Sans Serif', sub: 'Geist Sans' },
    { value: 'mono',  label: 'Monospace',  sub: 'Geist Mono' },
    { value: 'serif', label: 'Serif',      sub: 'Georgia' },
  ];

  return (
    <Dialog title="Settings" icon={Settings} onClose={onClose}
      footer={<>
        <button onClick={onClose} className="fx-btn-secondary">
          Cancel
        </button>
        <button onClick={handleSave} className="fx-btn-primary">
          <Check className="h-3.5 w-3.5" /> Apply
        </button>
      </>}
    >
      <Group title="Theme">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {themes.map((t) => (
            <button key={t.id} type="button" aria-pressed={theme === t.id} onClick={() => setTheme(t.id)} title={t.desc} className={choice(theme === t.id)}>
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)]" style={{ background: t.preview.bg }} aria-hidden="true">
                <span className="h-4 w-6 rounded" style={{ background: t.preview.card }} />
                <span className="h-3 w-3 rounded-full" style={{ background: t.preview.accent }} />
              </span>
              <span className="mt-1.5 block text-center text-xs font-medium">{t.name}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title="Text">
        <div className="grid grid-cols-3 gap-2">
          {fontFamilies.map((f) => (
            <button key={f.value} type="button" aria-pressed={fontFamily === f.value} onClick={() => setFontFamily(f.value)} className={`${choice(fontFamily === f.value)} text-left`}>
              <span className="block text-sm font-medium">{f.label}</span>
              <span className="block text-xs text-[var(--text-muted)]">{f.sub}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium">Text size</span>
          <span className="flex items-center gap-1">
            <button type="button" onClick={() => adjustScale(-0.2)} disabled={fontScale <= 0.8} className="fx-icon-btn" title="Smaller text" aria-label="Smaller text"><Minus aria-hidden="true" /></button>
            <output className="w-12 text-center text-sm font-semibold tabular-nums">{fontScale.toFixed(1)}×</output>
            <button type="button" onClick={() => adjustScale(0.2)} disabled={fontScale >= 1.6} className="fx-icon-btn" title="Larger text" aria-label="Larger text"><Plus aria-hidden="true" /></button>
          </span>
        </div>
      </Group>

      <Group title="Data">
        <Option label="Share the loaded log between tools" hint="The log you open in Logs Processor is offered in Latency, Multi-Hop Tracker, Missing Fills and Log Sanitizer." checked={workspaceSharing} onChange={setWorkspaceSharing} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0"><span className="block text-sm font-medium">Backup</span><span className="block text-xs text-[var(--text-muted)]">Settings, dictionaries, tasks and drawings in one file.</span></span>
          <span className="flex gap-2">
            <button type="button" onClick={handleExportProfile} className="fx-btn-secondary"><Download className="h-3.5 w-3.5" aria-hidden="true" /> Export</button>
            <label className="fx-btn-secondary"><Upload className="h-3.5 w-3.5" aria-hidden="true" /> Import<input type="file" accept=".json" aria-label="Import a backup" onChange={handleImportProfile} className="sr-only" /></label>
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0"><span className="block text-sm font-medium">{clearing ? 'Delete everything FIXify saved in this browser?' : 'Saved data'}</span><span className="block text-xs text-[var(--text-muted)]">{clearing ? 'Settings, dictionaries, logs, tasks and drawings. This cannot be undone.' : 'Everything is kept in this browser.'}</span></span>
          {clearing ? (
            <span className="flex gap-2">
              <button type="button" onClick={() => setClearing(false)} className="fx-btn-secondary">Keep it</button>
              <button type="button" onClick={handleClearCache} className="fx-btn-secondary text-bad"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete all</button>
            </span>
          ) : <button type="button" onClick={() => setClearing(true)} className="fx-btn-secondary text-bad"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear saved data</button>}
        </div>
        {notice && <p role="alert" className="text-sm text-bad">{notice}</p>}
      </Group>
    </Dialog>
  );
}
