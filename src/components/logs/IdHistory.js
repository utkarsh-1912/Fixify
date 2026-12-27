import Dialog from '@/components/Dialog';
import Facts from '@/components/Facts';

const IOI_TYPES = { N: 'New (N)', R: 'Replace (R)', C: 'Cancel (C)' };

const idsOf = (step) => {
  if (step.msgType === '6') return [['IOIRefID (26)', step.ioiRefID], ['IOIid (23)', step.ioiID], ['IOITransType (28)', IOI_TYPES[step.ioiTransType] ?? step.ioiTransType]];
  if (step.msgType === 'J' || step.msgType === 'AS' || step.allocID || step.refAllocID) return [['RefAllocID (72)', step.refAllocID], ['AllocID (70)', step.allocID]];
  return [['OrigClOrdID (41)', step.origClOrd], ['ClOrdID (11)', step.clOrd]];
};
const timeOf = (step) => {
  const time = step.timestamp instanceof Date ? step.timestamp : new Date(step.timestamp);
  return Number.isNaN(time.getTime()) ? '' : time.toISOString().slice(11, 23);
};
const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** How an order's IDs changed from message to message, one session after the other. */
export default function IdHistory({ sessions, onClose }) {
  return (
    <Dialog title="How the IDs changed" subtitle="Grouped by trading session" onClose={onClose}>
      {sessions.length === 0 && <p className="text-[var(--text-muted)]">This order has no trading session to show.</p>}
      {sessions.map((session) => (
        <section key={session.sessionKey} aria-label={session.sessionKey} className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="min-w-0 break-all font-semibold">{session.sessionKey}</h3>
            <p className="text-xs text-[var(--text-muted)]">{plural(session.transitionsCount, 'change')} in {plural(session.totalMessages, 'message')}</p>
          </div>
          <ol className="ml-1 space-y-3 border-l border-[var(--border)] pl-4">
            {session.chain.map((step, i) => step.type === 'summary' ? (
              <li key={i} className="text-xs text-[var(--text-muted)]">{plural(step.totalCount, 'message')} in between, {plural(step.execCount, 'execution')}</li>
            ) : (
              <li key={step.id} className="relative space-y-1 before:absolute before:-left-[1.28rem] before:top-1.5 before:h-2 before:w-2 before:rounded-full before:bg-[var(--primary)]">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-medium">{step.msgTypeName} ({step.msgType})</span><span className="font-mono text-xs text-[var(--text-muted)]">{timeOf(step)}, no. {step.seq}</span></p>
                <Facts rows={idsOf(step)} />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </Dialog>
  );
}
