import { AlertTriangle } from 'lucide-react';
import Facts from '@/components/Facts';
import MessageDetails from '@/components/MessageDetails';
import { formatUTC } from '@/lib/missingFills';

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** One result: both sides next to each other when it is matched, otherwise the side that exists. */
export default function FillDetails({ item: { type, fix, blotter, matchReason } }) {
  return (
    <>
      <section aria-label="Result">
        <p className={`flex items-start gap-2 text-sm font-medium ${type === 'missing' ? 'text-bad' : type === 'unmapped' ? 'text-warn' : ''}`}>
          {type !== 'matched' && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          {type === 'missing' ? 'This fill is not in the blotter.' : type === 'unmapped' ? 'This blotter row is not in the FIX log.' : `Matched. ${matchReason}.`}
        </p>
      </section>
      {type === 'matched' && (
        <section aria-label="Both sides" className="overflow-x-auto !p-0">
          <table className="fx-table fx-table-compact">
            <thead><tr><th>Field</th><th>FIX log</th><th>Blotter</th></tr></thead>
            <tbody>
              {[
                ['Execution ID', fix.execId, blotter.execId], ['Symbol', fix.symbol, blotter.symbol], ['Quantity', fix.qty, blotter.qty], ['Price', fix.price, blotter.price],
                ['Market', fix.lastMkt, blotter.lastMkt], ['Time (UTC)', formatUTC(fix.timestamp), formatUTC(blotter.timestampObj)], ['Time as written', fix.timeStr, blotter.timestamp, true],
                ['Logic node', '', blotter.logicNode], ['Node time (UTC)', '', formatUTC(blotter.logicNodeTimeObj)], ['Node time as written', '', blotter.logicNodeTime],
              ].filter(([, a, b]) => a || b).map(([label, a, b, plain]) => {
                const differs = !plain && a !== '' && b !== '' && !same(a, b);
                return <tr key={label}><td>{label}</td><td className="break-all">{a}</td><td className={`break-all ${differs ? 'font-semibold text-warn' : ''}`} title={differs ? 'Not the same as in the FIX log' : undefined}>{b}</td></tr>;
              })}
            </tbody>
          </table>
        </section>
      )}
      {type === 'missing' && <section aria-label="Fill"><Facts rows={[['Execution ID', fix.execId], ['Symbol', fix.symbol], ['Quantity', fix.qty], ['Price', fix.price], ['Broker order', fix.orderId], ['Client order', fix.clOrdId], ['Market', fix.lastMkt], ['Time', fix.timeStr], ['Line', fix.lineIndex]]} /></section>}
      {type === 'unmapped' && <section aria-label="Blotter row"><Facts rows={Object.entries(blotter.row)} /></section>}
      {fix && <MessageDetails text={fix.rawMessage} />}
    </>
  );
}
