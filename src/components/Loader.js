import { LOGO_CENTER, LOGO_PETALS, LOGO_VIEWBOX } from '@/lib/logo';

/** The logo's petals lighting up in turn. It takes the text colour, so it works on buttons too; put words next to it. */
export default function Loader({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} fill="currentColor" className={`fx-loader shrink-0 ${className}`} aria-hidden="true">
      {LOGO_PETALS.map((d, i) => <path key={d} d={d} style={{ animationDelay: `${(i - LOGO_PETALS.length) * 0.15}s` }} />)}
      <circle {...LOGO_CENTER} />
    </svg>
  );
}
