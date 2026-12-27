import { Fredoka } from 'next/font/google';
import { LOGO_CENTER, LOGO_PETALS, LOGO_VIEWBOX } from '@/lib/logo';

const lettering = Fredoka({ subsets: ['latin'], weight: '600' });

export function LogoMark({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} className={`shrink-0 ${className}`} aria-hidden="true">
      {LOGO_PETALS.map((d, i) => <path key={d} d={d} style={{ fill: `color-mix(in oklab, var(--logo-to) ${i * 20}%, var(--logo-from))` }} />)}
      <circle {...LOGO_CENTER} fill="var(--logo-to)" />
    </svg>
  );
}

export default function Logo() {
  return (
    <span role="img" aria-label="FIXify" className="flex items-center gap-2.5">
      <LogoMark />
      <span className={`${lettering.className} text-[1.625rem] leading-none tracking-[-0.01em] text-[var(--logo-text)]`} aria-hidden="true">
        FIX<span className="text-[var(--logo-i)]">i</span>fy
      </span>
    </span>
  );
}
