'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, LineChart, RefreshCw } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Loader from '@/components/Loader';
import Option, { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { mergeExecutions } from '@/lib/portfolioEngine';
import { DEFAULTS, HORIZON, MIN_SAMPLE, analyzeTicker, backtest, hitRates, walkForward } from '@/lib/strategyEngine';
import { useStoredState } from '@/lib/useStoredState';
import { isWorkspaceSharingEnabled, setWorkspaceSession } from '@/lib/workspaceSession';
import Ledger from './Ledger';
import OrderDialog from './OrderDialog';
import PriceChart from './PriceChart';
import { PastTrades, UnseenDays } from './Reports';
import Watchlist from './Watchlist';

const SYMBOLS = ['AAPL', 'MSFT', 'TSLA', 'NVDA', 'BTC-USD'];
const CONFIG = { rsiPeriod: 14, rsiOverbought: 70, rsiOversold: 30, smaShortPeriod: 10, smaLongPeriod: 30, bBandsPeriod: 20, bBandsStdDev: 2, macdFast: 12, macdSlow: 26, macdSignal: 9, activeAlgos: { sma: true, rsi: true, macd: true, bb: true } };
const RANGES = [['1mo', '1 month'], ['3mo', '3 months'], ['6mo', '6 months'], ['1y', '1 year'], ['2y', '2 years'], ['5y', '5 years']];
const INDICATORS = [['sma', 'Moving averages', 'A short average crossing a long one'], ['rsi', 'RSI', 'How fast the price rose or fell'], ['macd', 'MACD', 'Whether the trend gains or loses strength'], ['bb', 'Bollinger Bands', 'Prices unusually far from their average']];
const SENTIMENT = { 'STRONG BUY': 'Strong buy', BUY: 'Buy', HOLD: 'Hold', SELL: 'Sell', 'STRONG SELL': 'Strong sell' };
const LIST = { parse: (t) => { const v = JSON.parse(t); return Array.isArray(v) ? v : []; }, format: JSON.stringify };
const SETTINGS = { parse: (t) => { const v = JSON.parse(t); return { ...CONFIG, ...v, activeAlgos: { ...CONFIG.activeAlgos, ...v.activeAlgos } }; }, format: JSON.stringify };

function money(n, signed = false, currency = 'USD') {
  const options = { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: signed ? 'exceptZero' : 'auto' };
  try { return new Intl.NumberFormat('en-US', currency ? { ...options, style: 'currency', currency } : options).format(n || 0); } catch { return `${new Intl.NumberFormat('en-US', options).format(n || 0)} ${currency}`; }
}

/** A number that is used only when it is within its limits, so half-typed values change nothing. */
function NumberField({ label, value, min, max, step = 1, onChange }) {
  const [draft, setDraft] = useState(null);
  const bad = draft !== null && !(draft !== '' && Number(draft) >= min && Number(draft) <= max);
  return <Field label={label} hint={bad ? `From ${min} to ${max}` : undefined}><input type="number" min={min} max={max} step={step} value={draft ?? value} onChange={(e) => { const n = Number(e.target.value); setDraft(e.target.value); if (e.target.value !== '' && n >= min && n <= max) onChange(n); }} onBlur={() => setDraft(null)} className="fx-input w-full" /></Field>;
}

function Slider({ label, value, min, max, onChange }) {
  return <Field label={`${label}: ${value}`}><input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full cursor-pointer accent-[var(--primary)]" /></Field>;
}

export default function StudioPage() {
  const [symbols, setSymbols] = useStoredState('fixify-algo-symbols', SYMBOLS, LIST);
  const [config, setConfig] = useStoredState('fixify-algo-config', CONFIG, SETTINGS);
  const [executions, setExecutions] = useStoredState('fixify-portfolio-executions', [], LIST);
  const [range, setRange] = useStoredState('fixify-algo-range', '1y'); // long enough for the slow averages and a fair number of signals
  const [selected, setSelected] = useStoredState('fixify-algo-selected', 'AAPL');
  const [market, setMarket] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0); // counts Refresh
  const [view, setView] = useState('price');
  const [order, setOrder] = useState(null);
  const [note, setNote] = useState('');
  const [help, setHelp] = useState(false);

  const wanted = symbols.join(',');
  const load = useCallback(async (signal) => {
    const list = wanted ? wanted.split(',') : [];
    setLoading(true);
    setError('');
    const merged = {};
    let failure = '';
    // The service takes 20 symbols at a time.
    for (let i = 0; i < list.length; i += 20) {
      try {
        const part = await (await fetch(`/api/market-data?symbols=${encodeURIComponent(list.slice(i, i + 20).join(','))}&range=${range}`, { signal })).json();
        if (part.success && part.data) Object.assign(merged, part.data);
        else failure = part.error || 'The prices could not be loaded.';
      } catch (e) {
        if (signal.aborted) return;
        failure = 'The price service could not be reached.';
      }
    }
    if (signal.aborted) return;
    // When nothing came back, the prices already on screen stay.
    setMarket((old) => (failure && !Object.keys(merged).length ? old : merged));
    setError(failure);
    setLoading(false);
  }, [wanted, range]);
  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(() => load(stop.signal), 50); // lets the saved symbols arrive first
    return () => { clearTimeout(timer); stop.abort(); };
  }, [load, round]);

  const analysed = useMemo(() => Object.fromEntries(Object.entries(market).filter(([, d]) => d?.history?.length).map(([s, d]) => [s, { ...d, signals: analyzeTicker(d.history, config), backtest: backtest(d.history, config) }])), [market, config]);
  // How often past signals were right, over every watched symbol with real prices.
  const past = useMemo(() => hitRates(Object.values(market).filter((d) => d?.history?.length && !d.isMock).map((d) => d.history), config), [market, config]);
  const current = symbols.includes(selected) ? selected : symbols[0];
  const details = analysed[current];
  const unseen = useMemo(() => (view === 'unseen' && details ? walkForward(details.history, config) : null), [view, details, config]);
  const invented = Object.values(market).filter((d) => d?.isMock).map((d) => d.symbol);
  const tally = (word) => symbols.filter((s) => analysed[s]?.signals.sentiment.includes(word)).length;
  const set = (patch) => setConfig((c) => ({ ...c, ...patch }));
  const sentimentOf = (s) => (analysed[s] ? (analysed[s].signals.tooShort ? 'Too few days' : SENTIMENT[analysed[s].signals.sentiment]) : '');

  const hitRate = ({ signals, isMock }) => {
    if (isMock || signals.sentiment === 'HOLD') return '';
    const p = past[signals.sentiment.includes('BUY') ? 'BUY' : 'SELL'];
    return p.rate === null ? <span title={`At least ${MIN_SAMPLE} past signals are needed`}>Only {p.count} signals</span> : <span title={`Right ${p.hits} of ${p.count} times. Likely range: ${p.low}% to ${p.high}%`}>{p.rate}% of {p.count}</span>;
  };
  // The other tools can read a copied or recorded order, when sharing between tools is on.
  const share = (built) => { if (isWorkspaceSharingEnabled()) setWorkspaceSession({ rawText: built.pipeMessage, source: 'multi-algo-assistant' }); };
  const record = (o, built) => {
    const id = `EXEC_${Date.now()}`;
    const side = o.side === 'BUY' ? '1' : '2';
    const fill = { id, execId: id, orderId: `ORD_${id.slice(-6)}`, clOrdId: o.clOrdId, symbol: o.symbol, side: o.side, lastPx: Number(o.price), lastQty: Number(o.qty), avgPx: Number(o.price), cumQty: Number(o.qty), execType: 'F', ordStatus: '2', timestamp: new Date().toISOString(), rawText: `8=FIX.4.4|35=8|49=${o.targetCompId}|56=${o.senderCompId}|11=${o.clOrdId}|17=${id}|150=F|39=2|55=${o.symbol}|54=${side}|32=${o.qty}|31=${o.price}|` };
    setExecutions((all) => mergeExecutions(all, [fill]).merged);
    share(built);
    setNote(`Recorded: ${o.side === 'BUY' ? 'bought' : 'sold'} ${o.qty} ${o.symbol} at ${money(o.price, false, analysed[o.symbol]?.currency)}.`);
    setOrder(null);
  };
  const cash = (n, signed) => money(n, signed, details?.currency);
  const plan = details && !details.signals.tooShort ? details.signals.recommendation : null;

  return (
    <Workspace
      id="algo" icon={LineChart} title="Multi-Algo Studio" description="Test simple trading signals on past prices before you trust them." onInfo={() => setHelp(true)}
      actions={<>
        <select aria-label="History" title="How far back the prices go" value={range} onChange={(e) => setRange(e.target.value)} className="fx-input">{RANGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <button type="button" title="Refresh prices" aria-label="Refresh prices" disabled={loading} onClick={() => setRound(round + 1)} className="fx-icon-btn">{loading ? <Loader className="h-4 w-4" /> : <RefreshCw aria-hidden="true" />}</button>
      </>}
      left={<>
        <PaneSection collapsible title="Watchlist">
          <Watchlist symbols={symbols} selected={current} sentiment={sentimentOf} onSelect={setSelected} onAdd={(s) => { if (!symbols.includes(s)) setSymbols([...symbols, s]); setSelected(s); }} onRemove={(s) => setSymbols(symbols.filter((x) => x !== s))} />
        </PaneSection>
        <PaneSection collapsible title="Indicators that vote">
          {INDICATORS.map(([id, name, hint]) => <Option key={id} label={name} hint={hint} checked={config.activeAlgos[id]} onChange={(on) => set({ activeAlgos: { ...config.activeAlgos, [id]: on } })} />)}
        </PaneSection>
        <PaneSection collapsible title="Settings">
          <Slider label="RSI is oversold below" min={15} max={45} value={config.rsiOversold} onChange={(rsiOversold) => set({ rsiOversold })} />
          <Slider label="RSI is overbought above" min={55} max={85} value={config.rsiOverbought} onChange={(rsiOverbought) => set({ rsiOverbought })} />
          <div className="grid grid-cols-2 gap-2.5">
            <NumberField label="Short average (days)" min={5} max={20} value={config.smaShortPeriod} onChange={(smaShortPeriod) => set({ smaShortPeriod })} />
            <NumberField label="Long average (days)" min={25} max={60} value={config.smaLongPeriod} onChange={(smaLongPeriod) => set({ smaLongPeriod })} />
            <NumberField label="RSI (days)" min={5} max={30} value={config.rsiPeriod} onChange={(rsiPeriod) => set({ rsiPeriod })} />
            <NumberField label="Band width" min={1.5} max={3} step={0.1} value={config.bBandsStdDev} onChange={(bBandsStdDev) => set({ bBandsStdDev })} />
          </div>
          <NumberField label="Cost of each trade (hundredths of 1%)" min={0} max={100} value={config.slippageBps ?? DEFAULTS.slippageBps} onChange={(slippageBps) => set({ slippageBps })} />
          <button type="button" onClick={() => setConfig(CONFIG)} className="fx-btn-secondary w-full">Use the standard settings</button>
        </PaneSection>
      </>}
      leftTitle="Symbols and settings" leftWidth={310}
    >
      {invented.length > 0 && <div role="alert" className="rounded-2xl border border-warn/40 bg-[var(--card)] px-2.5 py-2 text-sm"><strong className="text-warn">Simulated prices.</strong> Live prices are missing for {invented.join(', ')}, so these are made up. Do not trade on them.</div>}
      {error && <div role="status" className="rounded-2xl border border-bad/30 bg-[var(--card)] px-2.5 py-2 text-sm text-bad">{error}</div>}
      {note && <div role="status" className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-sm">{note}</div>}
      {symbols.length === 0 ? <EmptyState icon={LineChart} title="Your watchlist is empty">Add a symbol on the left to see its signals.</EmptyState> : <>
        <Stats items={[{ label: 'Buy signals', value: tally('BUY') }, { label: 'Sell signals', value: tally('SELL') }, { label: 'Hold', value: tally('HOLD') }]} />
        <Panel flush title="Signals">
          <div className="overflow-x-auto"><table className="fx-table">
            <thead><tr><th>Symbol</th><th className="!text-right">Price</th><th className="!text-right">Change today</th><th>Signal</th><th title={`How often past signals like this one were right ${HORIZON} trading days later, after costs`}>Past hit rate</th><th>Votes</th><th className="!text-right">Entry</th><th className="!text-right">Stop</th><th className="!text-right">Target</th></tr></thead>
            <tbody>
              {symbols.map((s) => {
                const d = analysed[s];
                const pick = { onClick: () => setSelected(s), 'aria-selected': s === current, className: `cursor-pointer ${s === current ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}` };
                if (!d) return <tr key={s} {...pick}><td className="font-semibold">{s}</td><td colSpan={8} className="text-[var(--text-muted)]">{loading ? <span className="flex items-center gap-2"><Loader className="h-4 w-4" /> Loading prices…</span> : 'No prices found'}</td></tr>;
                const { signals } = d;
                const rec = signals.tooShort ? null : signals.recommendation;
                const m = (n) => money(n, false, d.currency);
                return (
                  <tr key={s} {...pick}>
                    <td><button type="button" className="cursor-pointer text-left font-semibold hover:underline">{s}</button>{d.name !== s && <span className="block max-w-40 truncate text-xs text-[var(--text-muted)]">{d.name}</span>}</td>
                    <td className="text-right font-medium text-[var(--foreground)]">{m(d.price)}</td>
                    <td className={`text-right ${d.changePercent > 0 ? 'text-ok' : d.changePercent < 0 ? 'text-bad' : ''}`}>{d.changePercent > 0 ? '+' : ''}{(d.changePercent || 0).toFixed(2)}%</td>
                    <td className={`whitespace-nowrap font-semibold ${signals.sentiment.includes('BUY') ? 'text-ok' : signals.sentiment.includes('SELL') ? 'text-bad' : ''}`}>{sentimentOf(s)}</td>
                    <td className="whitespace-nowrap">{hitRate(d)}</td>
                    <td className="whitespace-nowrap">{INDICATORS.filter(([id]) => config.activeAlgos[id]).map(([id, name]) => { const v = signals.signals?.[id]; const act = v?.action || 'HOLD'; return <span key={id} role="img" aria-label={`${name}: ${SENTIMENT[act]}`} title={`${name}: ${SENTIMENT[act]}${v?.detail ? `. ${v.detail}` : ''}`} className={`mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md border text-xs ${act === 'BUY' ? 'border-ok/40 text-ok' : act === 'SELL' ? 'border-bad/40 text-bad' : 'border-[var(--border)] text-[var(--text-muted)]'}`}>{act === 'BUY' ? '↑' : act === 'SELL' ? '↓' : '–'}</span>; })}</td>
                    <td className="whitespace-nowrap text-right">{rec && `${m(rec.entryMin)} to ${m(rec.entryMax)}`}</td><td className="text-right">{rec && m(rec.sl)}</td><td className="text-right">{rec && m(rec.tp)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </Panel>
        {details && (
          <Panel title={details.name && details.name !== current ? `${current}, ${details.name}` : current} actions={<Tabs label="View" value={view} onChange={setView} options={[{ id: 'price', label: 'Price' }, { id: 'rsi', label: 'RSI' }, { id: 'macd', label: 'MACD' }, { id: 'backtest', label: 'Past trades' }, { id: 'unseen', label: 'Unseen days' }]} />}>
            {view === 'backtest' ? <PastTrades result={details.backtest} money={cash} start={DEFAULTS.initialCapital} /> : view === 'unseen' ? <UnseenDays result={unseen} /> : <PriceChart mode={view} details={details} config={config} money={cash} />}
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border)] pt-3 text-sm">
              {plan ? <><span><span className="text-[var(--text-muted)]">Entry</span> <strong>{cash(plan.entryMin)} to {cash(plan.entryMax)}</strong></span><span><span className="text-[var(--text-muted)]">Stop</span> <strong>{cash(plan.sl)}</strong></span><span><span className="text-[var(--text-muted)]">Target</span> <strong>{cash(plan.tp)}</strong></span></> : <span className="text-[var(--text-muted)]">There are too few days for a signal. Choose a longer history.</span>}
              <span className="ml-auto flex gap-2">
                <button type="button" onClick={() => setOrder('BUY')} className="fx-btn-secondary"><ArrowUp className="h-4 w-4" aria-hidden="true" /> Buy order</button>
                <button type="button" onClick={() => setOrder('SELL')} className="fx-btn-secondary"><ArrowDown className="h-4 w-4" aria-hidden="true" /> Sell order</button>
              </span>
            </div>
          </Panel>
        )}
      </>}
      <Ledger executions={executions} onChange={setExecutions} quotes={analysed} money={money} />
      {order && details && <OrderDialog symbol={current} side={order} price={Number((details.price || 0).toFixed(2))} onClose={() => setOrder(null)} onRecord={record} onCopy={share} />}
      {help && (
        <Dialog title="How the studio works" icon={LineChart} size="wide" onClose={() => setHelp(false)}>
          <div className="space-y-3 text-[var(--text-muted)]">
            <p>Prices come from Yahoo Finance through the FIXify server. When they are missing, made-up prices are used and marked.</p>
            <p><strong className="text-[var(--foreground)]">Signals.</strong> Each indicator you switch on votes to buy, sell or hold, and the signal is what most of them say. The hit rate shows how often such signals were right {HORIZON} trading days later, after costs.</p>
            <p><strong className="text-[var(--foreground)]">Entry, stop and target.</strong> They follow how much the price usually moves in a day.</p>
            <p><strong className="text-[var(--foreground)]">Past trades.</strong> What the settings would have done. A signal trades at the next day&apos;s open, so it never uses a price it could not know.</p>
            <p><strong className="text-[var(--foreground)]">Unseen days.</strong> Settings are chosen on earlier days and traded on later ones. It is the fairest test here.</p>
            <p>None of this is investment advice, and past results do not predict future ones.</p>
          </div>
        </Dialog>
      )}
    </Workspace>
  );
}
