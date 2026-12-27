import { describe, expect, it } from 'vitest';
import { discoverConnections, searchChains, traceOrders, traceReport } from '@/lib/hopTracer';

const msg = (type, from, to, time, rest) => `8=FIX.4.4|35=${type}|34=1|49=${from}|56=${to}|52=${time}|${rest}|10=000|`;
const LOG = [
  msg('D', 'CLIENT', 'GW', '20260623-10:00:00.120', '11=A1|55=MSFT'),
  msg('D', 'GW', 'OMS', '20260623-10:00:00.124', '11=B1|41=A1|55=MSFT'),
  msg('8', 'OMS', 'GW', '20260623-10:00:00.155', '11=B1|37=O1|17=E1|150=0|58=hello desk'),
  msg('8', 'GW', 'CLIENT', '20260623-10:00:00.160', '11=A1|37=O1|17=E1|150=0'),
].join('\n');
const trace = (log, ...rest) => traceOrders(log, discoverConnections(log, []), ...rest);

describe('hopTracer', () => {
  it('follows one order across both hops', () => {
    const connections = discoverConnections(LOG, []);
    expect(connections.map((c) => [c.key, c.name])).toEqual([['CLIENT ⟷ GW', 'Hop 1: Client Gateway'], ['GW ⟷ OMS', 'Hop 2: OMS Router']]);
    expect(discoverConnections(LOG, connections)).toBe(connections);
    const { correlationChains: [chain, ...others] } = trace(LOG);
    expect(others).toEqual([]);
    expect(chain).toMatchObject({ clOrdID: 'A1', symbol: 'MSFT', totalRtt: 40, isComplete: true, hasBottleneck: false });
    expect(chain.latencies[0].delay).toBe(4);
  });

  it('reads microseconds as microseconds, and counts across midnight', () => {
    const fine = [msg('D', 'CLIENT', 'GW', '20260623-10:00:00.120550', '11=A1'), msg('D', 'GW', 'OMS', '20260623-10:00:00.121075', '11=A1')].join('\n');
    expect(trace(fine).correlationChains[0].latencies[0].delay).toBe(0.525);
    const night = [msg('D', 'CLIENT', 'GW', '20260623-23:59:59.999', '11=A1'), msg('D', 'GW', 'OMS', '20260624-00:00:00.002', '11=A1')].join('\n');
    expect(trace(night).correlationChains[0].latencies[0].delay).toBe(3);
  });

  it('calls a hop slow above the limit that was chosen', () => {
    expect(trace(LOG, [], 3).correlationChains[0].hasBottleneck).toBe(true);
  });

  it('joins orders linked by hand', () => {
    const two = [msg('D', 'CLIENT', 'GW', '20260623-10:00:00.120', '11=A1'), msg('D', 'GW', 'OMS', '20260623-10:00:00.124', '11=Z9')].join('\n');
    expect(trace(two).correlationChains).toHaveLength(2);
    expect(trace(two, [{ idA: 'msg-0', idB: 'msg-1', field: 'Manual' }]).correlationChains).toHaveLength(1);
  });

  it('searches inside the messages, and reports them whole', () => {
    const { correlationChains: chains } = trace(LOG);
    expect(searchChains(chains, 'HELLO')).toHaveLength(1);
    expect(searchChains(chains, 'nothing')).toHaveLength(0);
    const report = traceReport(chains[0]);
    expect(report).toContain('58=hello desk');
    expect(report).not.toContain('undefined');
  });
});
