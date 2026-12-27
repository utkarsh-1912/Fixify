import { Download, Link2 } from 'lucide-react';
import Facts from '@/components/Facts';
import { traceReport } from '@/lib/hopTracer';

export const chainStatus = (chain) => (chain.hasBottleneck ? ['Slow', 'text-bad'] : chain.isComplete ? ['Complete', 'text-ok'] : ['Incomplete', 'text-warn']);
export const nameOf = (m) => (m ? `${m.msgTypeName} (${m.clOrdID || m.orderID || m.sender})` : 'a message that is not in this log');

/** One order, hop by hop: the wait before each hop and the messages seen there. */
export default function OrderTrace({ chain, links, messages, slowMs, onMessage }) {
  const [status, tone] = chainStatus(chain);
  const download = () => {
    const url = URL.createObjectURL(new Blob([traceReport(chain)], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `trace-${chain.clOrdID}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <section aria-label="Order" className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h3 className="min-w-0 break-all text-sm font-semibold">{chain.clOrdID}</h3><button type="button" title="Download this trace as text" aria-label="Download this trace" onClick={download} className="fx-icon-btn shrink-0"><Download aria-hidden="true" /></button></div>
        <Facts rows={[['Symbol', chain.symbol], ['Status', <span key="s" className={`font-medium ${tone}`}>{status}</span>], ['Round trip', chain.totalRtt === null ? 'Unknown' : `${chain.totalRtt} ms`], ['Messages', chain.messages.length]]} />
      </section>
      <section aria-label="Hops">
        <ol className="space-y-2.5">
          {chain.hopTrace.map(({ config, messages: seen }, i) => {
            const delay = i ? chain.latencies[i - 1]?.delay : null;
            return (
              <li key={config.key} className="space-y-2.5">
                {i > 0 && <p className={`pl-3 text-xs tabular-nums ${delay > slowMs ? 'font-semibold text-bad' : 'text-[var(--text-muted)]'}`}>↓ {delay === null ? 'Wait unknown' : `${delay} ms later`}</p>}
                <div className={`rounded-xl border border-[var(--border)] ${seen.length ? '' : 'border-dashed'}`}>
                  <div className="px-2.5 py-2"><p className="text-sm font-medium">{config.name}</p><p className="text-xs text-[var(--text-muted)]">{config.sender} and {config.target}</p></div>
                  {seen.length === 0 && <p className="px-2.5 pb-2.5 text-xs text-warn">No message of this order here. If you know which one belongs, use Link by hand.</p>}
                  {seen.map((m) => (
                    <div key={m.id} className="border-t border-[var(--border)]">
                      <button type="button" title="Show all fields" onClick={() => onMessage(m)} className="flex w-full cursor-pointer items-baseline justify-between gap-3 px-2.5 py-1.5 text-left text-sm hover:bg-[var(--card-hover)]">
                        <span className="min-w-0"><span className="block font-medium">{m.msgTypeName}</span><span className="block break-all text-xs text-[var(--text-muted)]">{m.sender} to {m.target}{m.clOrdID && `, ${m.clOrdID}`}</span></span>
                        <span className="shrink-0 text-xs tabular-nums text-[var(--text-muted)]">{m.parsed.tags['52']?.split('-')[1]}</span>
                      </button>
                      {links.filter((l) => l.idA === m.id || l.idB === m.id).map((l) => <p key={`${l.idA} ${l.idB}`} className="flex items-center gap-1.5 px-2.5 pb-1.5 text-xs text-[var(--text-muted)]"><Link2 className="h-3 w-3 shrink-0" aria-hidden="true" /> Linked by hand to {nameOf(messages.find((x) => x.id === (l.idA === m.id ? l.idB : l.idA)))}</p>)}
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
