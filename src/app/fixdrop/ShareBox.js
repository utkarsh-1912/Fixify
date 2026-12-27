'use client';

import { copyText } from '@/lib/copyText';
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** A link with a copy button and its QR code. */
export default function ShareBox({ url, label }) {
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    import('qrcode').then((qr) => (qr.default || qr).toString(url, { type: 'svg', margin: 1 })).then((s) => live && setSvg(s)).catch(() => {});
    return () => { live = false; };
  }, [url]);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div role="img" aria-label={`QR code for ${label.toLowerCase()}`} className="h-36 w-36 shrink-0 rounded-xl border border-[var(--border)] bg-[#fff] p-1" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0 flex-1 basis-56 space-y-2">
        <label className="block space-y-1 text-sm font-medium">{label}
          <input readOnly value={url} onFocus={(e) => e.target.select()} className="fx-input w-full font-mono text-xs" />
        </label>
        <button type="button" className="fx-btn-secondary" onClick={async () => { await copyText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </div>
  );
}
