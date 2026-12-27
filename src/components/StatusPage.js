import { SOH, buildFixMessage } from '@/lib/fixWire';

/** The page for when there is nothing to show: what happened, what to do next, and the same news as a FIX message. */
export default function StatusPage({ code, title, children, actions, fields, footer }) {
  const parts = buildFixMessage(fields).message.split(SOH).filter(Boolean);
  return (
    <div className="mx-auto grid w-full max-w-5xl flex-auto content-center gap-4 py-6 lg:min-h-[calc(100vh-14rem)] lg:grid-cols-[5fr_4fr]">
      <section className="flex flex-col justify-center rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)] md:p-12">
        <p className="text-8xl font-medium tracking-tighter tabular-nums md:text-9xl" aria-hidden="true">{code}</p>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">{children}</div>
        <div className="mt-8 flex flex-wrap gap-2">{actions}</div>
      </section>
      <section aria-label="As a FIX message" className="flex min-w-0 flex-col rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-semibold">The same news, in FIX</h2>
        <dl className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
          {parts.map((part) => {
            const at = part.indexOf('=');
            return <div key={part} className="flex gap-4 py-2"><dt className="w-10 shrink-0 font-mono text-[var(--text-muted)]">{part.slice(0, at)}</dt><dd className="min-w-0 break-words font-mono">{part.slice(at + 1)}</dd></div>;
          })}
        </dl>
      </section>
      {footer && <div className="lg:col-span-2">{footer}</div>}
    </div>
  );
}
