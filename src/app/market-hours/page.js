'use client';

import { useEffect, useMemo, useState } from 'react';
import { Globe2, Rows3, Search, Star } from 'lucide-react';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import {
  EXCHANGE_KNOWLEDGEBASE, MARKETS, MICS, REGIONS, TIMEZONE_OPTIONS, formatCountdown, formatHourDecimal, getMarketStatus,
  getTimezoneOffset, getUTCDecimalHours, upcomingHolidays, upcomingShortDays,
} from '@/lib/marketHours';
import Globe from './Globe';

const VIEWS = [{ id: 'globe', label: 'Globe', icon: Globe2 }, { id: 'timeline', label: 'Timeline', icon: Rows3 }];
const SESSIONS = [
  { id: 'preMarket', status: 'pre', label: 'Pre-market', fill: 'var(--shade-4)' },
  { id: 'regular', status: 'regular', label: 'Regular', fill: 'var(--shade-1)' },
  { id: 'postMarket', status: 'post', label: 'Post-market', fill: 'var(--shade-3)' },
];
const SHUT = ['closed', 'weekend', 'holiday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KEYS = { view: 'fixify-mh-viewMode', region: 'fixify-mh-regionFilter', session: 'fixify-mh-sessionFilter', tier: 'fixify-mh-tierFilter', timezone: 'fixify-mh-displayTimezone' };
const DEFAULTS = { view: 'globe', region: 'All', session: 'all', tier: 'all', timezone: 'UTC' };

const MARKS = { regular: 'var(--primary)', pre: 'linear-gradient(90deg, var(--primary) 50%, transparent 50%)', post: 'linear-gradient(90deg, transparent 50%, var(--primary) 50%)' };
const LEGEND = [['regular', 'Open'], ['pre', 'Pre-market'], ['post', 'Post-market'], ['closed', 'Closed']];

const day = (hours) => ((hours % 24) + 24) % 24;
const clockIn = (date, timeZone, seconds = false) =>
  date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(seconds && { second: '2-digit' }), ...(timeZone && { timeZone }) });
const nextEvent = (m) => (Number.isFinite(m.nextEventMin) ? `${m.nextEventLabel} ${formatCountdown(m.nextEventMin)}` : m.holidayName || 'Opens next session');

function StatusMark({ status }) {
  return <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[var(--primary)]" style={{ background: MARKS[status] || 'transparent', opacity: MARKS[status] ? 1 : 0.45 }} />;
}

function PinButton({ market, pinned, onPin }) {
  return (
    <button type="button" aria-pressed={pinned} aria-label={`Pin ${market.name}`} title={pinned ? 'Unpin' : 'Pin to the top'} onClick={() => onPin(market.id)} className="fx-icon-btn relative z-10">
      <Star className={`h-4 w-4 ${pinned ? 'fill-[var(--primary)] text-[var(--primary)]' : ''}`} />
    </button>
  );
}

/** How far the regular session has run, from 0 to 1. */
function sessionProgress(m, time) {
  const { start, end } = m.sessions.regular;
  return Math.min(1, day(day(getUTCDecimalHours(time) + getTimezoneOffset(m.timezone)) - start) / day(end - start));
}

function MarketCard({ m, time, selected, onSelect, onPin }) {
  const open = m.status === 'regular';
  return (
    <li className={`relative rounded-2xl border bg-[var(--card)] p-3 shadow-[var(--shadow-card)] hover:bg-[var(--card-hover)] ${selected ? 'border-[var(--primary)]' : 'border-[var(--border)]'}`}>
      <button type="button" onClick={() => onSelect(m)} aria-label={`${m.fullName}, ${m.label}`} className="absolute inset-0 cursor-pointer rounded-2xl" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{m.name}</p>
          <p className="truncate text-xs text-[var(--text-muted)]" title={m.fullName}>{m.fullName}</p>
        </div>
        <PinButton market={m} pinned={m.isPinned} onPin={onPin} />
      </div>
      <p className="mt-2 text-2xl font-medium tabular-nums tracking-tight">{clockIn(time, m.timezone)}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--shade-5)]">
        {open && <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${sessionProgress(m, time) * 100}%` }} />}
      </div>
      <p className="mt-2 flex items-center gap-2 text-xs"><StatusMark status={m.status} /><span className="font-medium">{m.label}</span></p>
      <p className="mt-1 truncate text-xs text-[var(--text-muted)]">{nextEvent(m)}</p>
    </li>
  );
}

/** The sessions of every exchange over one day, in the chosen timezone. */
function Timeline({ groups, time, offset, zone, selected, onSelect }) {
  const now = day(getUTCDecimalHours(time) + offset);
  const barsOf = (m) => {
    if (m.status === 'weekend' || m.status === 'holiday') return [];
    const shift = offset - getTimezoneOffset(m.timezone);
    return SESSIONS.filter((s) => m.sessions[s.id]).flatMap((s) => {
      const from = day(m.sessions[s.id].start + shift);
      const to = day(m.sessions[s.id].end + shift);
      const bar = { ...s, title: `${s.label} ${formatHourDecimal(from)} to ${formatHourDecimal(to)} ${zone}` };
      return from <= to ? [{ ...bar, from, to }] : [{ ...bar, from, to: 24 }, { ...bar, from: 0, to }];
    });
  };
  const columns = 'grid grid-cols-[9rem_minmax(0,1fr)_9.5rem] items-center gap-4';
  return (
    <Panel
      title={`Sessions today (${zone})`}
      actions={<ul className="flex flex-wrap gap-4 text-xs text-[var(--text-muted)]">{SESSIONS.map((s) => <li key={s.id} className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-full" style={{ background: s.fill }} />{s.label}</li>)}</ul>}
    >
      <div className="overflow-x-auto">
        <div className="relative min-w-[46rem] pb-1">
          <div className={`${columns} pb-2 text-xs tabular-nums text-[var(--text-muted)]`}>
            <span>Exchange</span>
            <span className="relative h-5">{[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => <span key={h} className={`absolute top-0.5 ${h === 0 ? '' : h === 24 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</span>)}</span>
            <span className="text-right">Next</span>
          </div>
          {groups.map(([name, markets]) => (
            <div key={name} className="border-t border-[var(--border)] py-2">
              <p className="py-1 text-xs text-[var(--text-muted)]">{name}</p>
              {markets.map((m) => (
                <button key={m.id} type="button" onClick={() => onSelect(m)} className={`${columns} h-9 w-full cursor-pointer rounded-lg text-left text-sm hover:bg-[var(--card-hover)] ${selected?.id === m.id ? 'bg-[var(--primary-faint)]' : ''}`}>
                  <span className="flex min-w-0 items-center gap-2 pl-1"><StatusMark status={m.status} /><span className="truncate font-medium">{m.name}</span></span>
                  <span className="relative h-4 rounded-full bg-[var(--background)]">
                    {barsOf(m).map((b, i) => <span key={i} title={b.title} className="absolute inset-y-0 rounded-full" style={{ left: `${(b.from / 24) * 100}%`, width: `${Math.max(((b.to - b.from) / 24) * 100, 0.6)}%`, background: b.fill }} />)}
                    {(m.status === 'weekend' || m.status === 'holiday') && <span className="fx-hatch absolute inset-0 rounded-full text-[var(--shade-4)]" title={m.holidayName || 'Weekend'} />}
                  </span>
                  <span className="truncate pr-1 text-right text-xs text-[var(--text-muted)]">{nextEvent(m)}</span>
                </button>
              ))}
            </div>
          ))}
          <div className={`${columns} pointer-events-none absolute inset-y-0 left-0 right-0`}>
            <span />
            <span className="relative h-full">
              <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[var(--foreground)]" style={{ left: `${(now / 24) * 100}%` }} />
              <span className="absolute top-0 -translate-x-1/2 rounded-md bg-[var(--primary)] px-2 py-0.5 text-xs font-medium tabular-nums text-[var(--card)]" style={{ left: `clamp(1.5rem, ${(now / 24) * 100}%, calc(100% - 1.5rem))` }}>{formatHourDecimal(Math.floor(now * 60) / 60)}</span>
            </span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Facts({ items }) {
  return <dl className="space-y-2.5 text-sm">{items.map(([name, value]) => <div key={name} className="flex justify-between gap-4"><dt className="shrink-0 text-[var(--text-muted)]">{name}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>;
}

function MarketDetails({ m, time, onPin }) {
  const kb = EXCHANGE_KNOWLEDGEBASE[m.id];
  const coming = upcomingHolidays(m, time);
  const short = upcomingShortDays(m, time, 5);
  const dateText = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
  const shorter = (d) => `${d.end === undefined ? `Opens ${formatHourDecimal(d.start)}` : `Closes ${formatHourDecimal(d.end)}`}${d.expected ? ' (expected)' : ''}`;
  return (
    <>
      <section aria-label="Now" className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-[var(--text-muted)]">{m.fullName}{kb && <span className="block">{kb.city}</span>}</p>
          <PinButton market={m} pinned={m.isPinned} onPin={onPin} />
        </div>
        <p className="text-4xl font-medium tabular-nums tracking-tight">{clockIn(time, m.timezone, true)}</p>
        <p className="flex items-center gap-2 text-sm"><StatusMark status={m.status} /><span className="font-medium">{m.label}</span><span className="text-[var(--text-muted)]">{nextEvent(m)}</span></p>
      </section>
      <PaneSection collapsible title="Trading hours, local time">
        <Facts items={[
          ...SESSIONS.filter((s) => m.sessions[s.id]).map((s) => [s.label, `${formatHourDecimal(m.sessions[s.id].start)} to ${formatHourDecimal(m.sessions[s.id].end)}`]),
          ...(m.shortDay ? [['Shorter day today', m.shortDay.name]] : []),
          ['Trading days', m.tradingDays || (m.weekendDays?.includes(5) ? 'Sun - Thu' : 'Mon - Fri')],
          ['Timezone', m.timezone],
          ['Daylight saving', m.isDst ? 'In effect' : 'Not in effect'],
        ]} />
      </PaneSection>
        <PaneSection collapsible title="Connectivity">
          <Facts items={[['MIC', MICS[m.id]], ...(kb ? [['FIX version', kb.fixVersion], ['Protocols', kb.protocols], ['Typical latency', kb.latency], ['Settlement', kb.settlement], ['Currency', kb.currency], ['Main index', kb.index]] : [])]} />
          <p className="text-sm leading-relaxed text-[var(--text-muted)]">{kb ? kb.notes : 'FIX version and protocols are not listed here yet. The exchange publishes them in its connectivity guide.'}</p>
        </PaneSection>
      <PaneSection collapsible title="Next holidays">
        {coming.length > 0
          ? <Facts items={coming.map((h) => [dateText(h.date), h.name])} />
          : <p className="text-xs text-[var(--text-muted)]">No further dates listed yet.</p>}
      </PaneSection>
      {short.length > 0 && (
        <PaneSection collapsible title="Shorter days, local time">
          <Facts items={short.map((d) => [dateText(d.date), <span key={d.date} title={d.name}>{shorter(d)}</span>])} />
        </PaneSection>
      )}
    </>
  );
}

export default function MarketHoursPage() {
  const [time, setTime] = useState(() => new Date(Date.UTC(2026, 0, 1, 12))); // fixed until mounted, so server and client HTML match
  const [ready, setReady] = useState(false);
  const [options, setOptions] = useState(DEFAULTS);
  const [pinned, setPinned] = useState([]);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const set = (key) => (value) => setOptions((o) => ({ ...o, [key]: value }));

  useEffect(() => {
    setTime(new Date());
    const timer = setInterval(() => setTime(new Date()), 1000);
    try {
      setOptions(Object.fromEntries(Object.entries(KEYS).map(([key, name]) => [key, localStorage.getItem(name) || DEFAULTS[key]])));
      // A name browsers do not know, saved by an earlier version, would break every clock.
      setOptions((o) => (TIMEZONE_OPTIONS.some((tz) => tz.value === o.timezone) ? o : { ...o, timezone: o.timezone === 'Europe/Frankfurt' ? 'Europe/Berlin' : DEFAULTS.timezone }));
      const saved = JSON.parse(localStorage.getItem('fixify-mh-pinnedMarkets') || '[]');
      if (Array.isArray(saved)) setPinned(saved);
    } catch {
      // Unreadable settings: keep the defaults.
    }
    setReady(true);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!ready) return;
    Object.entries(KEYS).forEach(([key, name]) => localStorage.setItem(name, options[key]));
    localStorage.setItem('fixify-mh-pinnedMarkets', JSON.stringify(pinned));
  }, [ready, options, pinned]);

  const markets = useMemo(() => MARKETS.map((m) => ({ ...m, ...getMarketStatus(m, time), isPinned: pinned.includes(m.id) })), [time, pinned]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return markets.filter((m) =>
      (options.region === 'All' || m.region === options.region) &&
      (options.tier === 'all' || m.tier === options.tier) &&
      (options.session === 'all' || (options.session === 'closed' ? SHUT.includes(m.status) : m.status === options.session)) &&
      (!q || [m.name, m.fullName, m.region].some((text) => text.toLowerCase().includes(q))));
  }, [markets, options, query]);

  const groups = [['Pinned', shown.filter((m) => m.isPinned)], ...REGIONS.slice(1).map((region) => [region, shown.filter((m) => m.region === region && !m.isPinned)])].filter(([, list]) => list.length);
  const countOf = (...statuses) => markets.filter((m) => statuses.includes(m.status)).length;
  const upNext = [...shown].sort((a, b) => (a.nextEventMin === b.nextEventMin ? 0 : a.nextEventMin - b.nextEventMin)).slice(0, 6);
  const stat = (session, label, value, hint) => ({ label, value, hint, active: options.session === session, title: options.session === session ? 'Show all' : 'Show only these', onClick: () => set('session')(options.session === session ? 'all' : session) });
  const holidays = markets.filter((m) => m.status === 'holiday');
  const short = markets.filter((m) => m.shortDay && m.status !== 'weekend');
  const selected = markets.find((m) => m.id === selectedId);
  const focus = useMemo(() => MARKETS.find((m) => m.id === selectedId), [selectedId]);
  const select = (m) => setSelectedId(m.id);
  const togglePin = (id) => setPinned((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const reset = () => {
    setOptions((o) => ({ ...DEFAULTS, view: o.view, timezone: o.timezone }));
    setQuery('');
  };

  const { timezone, view } = options;
  const offset = timezone === 'UTC' ? 0 : timezone === 'local' ? (ready ? -time.getTimezoneOffset() / 60 : 0) : getTimezoneOffset(timezone);
  const zone = timezone === 'UTC' ? 'UTC' : timezone === 'local' ? 'local time' : timezone.split('/').pop().replace(/_/g, ' ');
  const today = ready && time.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...(timezone !== 'local' && { timeZone: timezone }) }).replace(',', '');
  const chip = (active) => `cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium ${active ? 'fx-pill-on border-transparent' : 'border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--card-hover)]'}`;

  return (
    <Workspace
      id="markets"
      icon={Globe2}
      title="Global Market Hours"
      description="What is open and what opens next. Select an exchange for its hours, holidays and FIX connection details."
      actions={
        <Tabs compact label="View" options={VIEWS} value={view} onChange={set('view')} />
      }
      left={<>
        <PaneSection title={`Time in ${zone}`}>
          <p className="text-4xl font-medium tabular-nums tracking-tight">{ready ? clockIn(time, timezone === 'local' ? undefined : timezone, true) : '--:--:--'}</p>
          <p className="min-h-5 text-sm">{today}</p>
          <select aria-label="Timezone" value={timezone} onChange={(e) => set('timezone')(e.target.value)} className="fx-input w-full">
            {TIMEZONE_OPTIONS.map((tz) => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
          </select>
          {ready && (holidays.length > 0 || short.length > 0) && (
            <dl className="space-y-1 text-xs [&_dt]:text-[var(--text-muted)]">
              {holidays.length > 0 && <div><dt>On holiday</dt><dd>{holidays.map((m) => <button key={m.id} type="button" title={m.holidayName} onClick={() => select(m)} className="mr-2 cursor-pointer font-medium underline decoration-[var(--border)] underline-offset-2 hover:decoration-current">{m.name}</button>)}</dd></div>}
              {short.length > 0 && <div><dt>Shorter day</dt><dd>{short.map((m) => <button key={m.id} type="button" title={m.shortDay.name} onClick={() => select(m)} className="mr-2 cursor-pointer font-medium underline decoration-[var(--border)] underline-offset-2 hover:decoration-current">{m.name}</button>)}</dd></div>}
            </dl>
          )}
        </PaneSection>
        <PaneSection title="Find an exchange">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
            <input type="search" aria-label="Find an exchange" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or region" className="fx-input w-full !pl-9" />
          </div>
        </PaneSection>
        <PaneSection collapsible title="Region">
          <div className="flex flex-wrap gap-1.5">{REGIONS.map((region) => <button key={region} type="button" aria-pressed={options.region === region} onClick={() => set('region')(region)} className={chip(options.region === region)}>{region}</button>)}</div>
        </PaneSection>
        <PaneSection collapsible title="Size">
          <div className="flex flex-wrap gap-1.5">{[['all', 'All'], ['major', 'Major'], ['minor', 'Minor']].map(([id, label]) => <button key={id} type="button" aria-pressed={options.tier === id} onClick={() => set('tier')(id)} className={chip(options.tier === id)}>{label}</button>)}</div>
        </PaneSection>
      </>}
      leftTitle="Filter"
      leftWidth={300}
      right={selected && <MarketDetails m={selected} time={time} onPin={togglePin} />}
      rightTitle={selected?.name}
      onCloseRight={() => setSelectedId(null)}
    >
      <Stats
        items={[
          stat('regular', 'Open now', countOf('regular'), `of ${MARKETS.length} exchanges`),
          stat('pre', 'Pre-market', countOf('pre')),
          stat('post', 'Post-market', countOf('post')),
          stat('closed', 'Closed', countOf(...SHUT), countOf('weekend', 'holiday') ? `${countOf('weekend', 'holiday')} for a weekend or holiday` : undefined),
        ]}
      />
      {shown.length === 0 && <EmptyState icon={Search} title="No exchange matches"><button type="button" onClick={reset} className="fx-btn-primary mt-3">Clear the filters</button></EmptyState>}
      {shown.length > 0 && view === 'timeline' && <Timeline groups={groups} time={time} offset={offset} zone={zone} selected={selected} onSelect={select} />}
      {shown.length > 0 && view !== 'timeline' && (
        <div className="@container space-y-3">
          <div className="grid gap-2.5 @2xl:grid-cols-[minmax(0,1fr)_17rem]">
            <section aria-label="Globe" className="flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 shadow-[var(--shadow-card)]">
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">{LEGEND.map(([status, label]) => <li key={status} className="flex items-center gap-1.5"><StatusMark status={status} />{label}</li>)}</ul>
              <Globe markets={shown} time={time} selected={focus} onSelect={select} />
            </section>
            <Panel title="Up next">
              <ol className="-mx-2">
                {upNext.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => select(m)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--card-hover)]">
                      <span className="flex min-w-0 items-center gap-3"><StatusMark status={m.status} /><span className="min-w-0"><span className="block truncate text-sm font-medium">{m.name}</span><span className="block truncate text-xs text-[var(--text-muted)]">{Number.isFinite(m.nextEventMin) ? m.nextEventLabel : m.holidayName || m.label}</span></span></span>
                      {Number.isFinite(m.nextEventMin) && <span className="shrink-0 text-base font-medium tabular-nums">{formatCountdown(m.nextEventMin)}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
          {groups.map(([name, list]) => (
            <section key={name} aria-label={name} className="space-y-2.5">
              <h2 className="flex items-baseline gap-2 px-1 pt-2 text-base font-semibold">{name} <span className="text-sm font-normal text-[var(--text-muted)]">{list.length}</span></h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3">
                {list.map((m) => <MarketCard key={m.id} m={m} time={time} selected={m.id === selectedId} onSelect={select} onPin={togglePin} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Workspace>
  );
}
