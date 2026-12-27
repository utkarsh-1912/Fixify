import RowPager from '@/components/RowPager';
import Stats from '@/components/Stats';

const pct = (n) => `${n > 0 ? '+' : ''}${n}%`;
const REASONS = { 'Stop Loss': 'Stop reached', 'Take Profit': 'Target reached' };

/** What the strategy would have done over the loaded history. */
export function PastTrades({ result, money, start }) {
  return (
    <div className="space-y-3">
      <Stats items={[
        { label: 'Result', value: money(result.netProfit, true), tone: result.netProfit >= 0 ? 'ok' : 'bad', hint: `Starting with ${money(start)}` },
        { label: 'Trades', value: result.totalTrades },
        { label: 'Trades that won', value: `${result.winRate}%` },
        { label: 'Won for each 1 lost', value: result.profitFactor === Infinity ? 'No losses' : result.profitFactor },
      ]} />
      <p className="text-sm text-[var(--text-muted)]">
        The strategy returned {pct(result.returnPct)}, against {pct(result.buyHoldPct)} for simply holding over the same {result.days} days. It held a position {result.exposurePct}% of the time.
        Largest fall from a high: {result.maxDrawdownPct}%. Each signal trades at the next day&apos;s open, with trading costs included.
      </p>
      {result.trades.length === 0 ? <p className="py-4 text-center text-sm text-[var(--text-muted)]">These settings made no trades.</p> : (
        <div className="max-h-80 overflow-auto rounded-xl border border-[var(--border)]"><table className="fx-table">
          <thead><tr><th>Side</th><th>Opened</th><th className="!text-right">At</th><th>Closed</th><th className="!text-right">At</th><th className="!text-right">Result</th><th>Why it closed</th></tr></thead>
          <tbody><RowPager items={result.trades} colSpan={7}>{(t, i) => (
            <tr key={i}>
              <td className="font-medium">{t.action === 'BUY' ? 'Long' : 'Short'}</td><td className="whitespace-nowrap">{t.entryTime}</td><td className="text-right">{money(t.entryPrice)}</td><td className="whitespace-nowrap">{t.exitTime}</td><td className="text-right">{money(t.exitPrice)}</td>
              <td className={`text-right font-semibold ${t.pnl >= 0 ? 'text-ok' : 'text-bad'}`}>{money(t.pnl, true)}</td><td>{REASONS[t.reason] || t.reason}</td>
            </tr>
          )}</RowPager></tbody>
        </table></div>
      )}
    </div>
  );
}

/** Settings picked on earlier days, traded on later days they never saw. */
export function UnseenDays({ result }) {
  if (!result) return <p className="py-10 text-center text-sm text-[var(--text-muted)]">This needs about a year of prices or more. Choose a longer history above.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm">On days it had not seen, the strategy returned <strong>{pct(result.testPct)}</strong>. Simply holding returned <strong>{pct(result.buyHoldPct)}</strong>.</p>
      <p className="text-sm text-[var(--text-muted)]">
        For each period, the settings that did best on all earlier days were traded on that period. Good earlier and poor afterwards means the settings only fitted the past.
        {result.trades < 20 && ` There were only ${result.trades} trades, too few to conclude much.`}
      </p>
      <div className="overflow-x-auto rounded-xl border border-[var(--border)]"><table className="fx-table">
        <thead><tr><th>Period</th><th>Averages</th><th>RSI limits</th><th className="!text-right">Earlier days</th><th className="!text-right">This period</th><th className="!text-right">Holding</th><th className="!text-right">Trades</th></tr></thead>
        <tbody>{result.rows.map((r) => (
          <tr key={r.from}>
            <td className="whitespace-nowrap">{r.from} to {r.to}</td><td>{r.settings.smaShortPeriod} and {r.settings.smaLongPeriod}</td><td>{r.settings.rsiOversold} and {r.settings.rsiOverbought}</td>
            <td className="text-right">{pct(r.trainPct)}</td><td className={`text-right font-semibold ${r.testPct >= 0 ? 'text-ok' : 'text-bad'}`}>{pct(r.testPct)}</td><td className="text-right">{pct(r.buyHoldPct)}</td><td className="text-right">{r.trades}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}
