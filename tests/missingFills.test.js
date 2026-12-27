import { describe, expect, it } from 'vitest';
import { detectColumns, findSessions, parseBlotterTimestamp, parseCSV, reconcile, resultsCsv } from '@/lib/missingFills';

const fill = (exec, symbol, qty, price, extra = '') => `8=FIX.4.4|35=8|49=BROKER|56=DESK|52=20260525-14:23:03.000|37=O${exec}|11=C${exec}|17=${exec}|150=F|39=2|55=${symbol}|32=${qty}|31=${price}|${extra}10=000|`;
const run = (csv, fixText, options = {}) => {
  const { headers, rows } = parseCSV(csv);
  return reconcile({
    fixText, rows, mappings: detectColumns(headers), sessions: findSessions(fixText), orderFilter: '', execTypes: { F: true, 1: true, 2: true }, ordStatuses: {},
    matchType: 'exact', fuzzy: true, tolerance: 5, ...options,
  });
};
const types = ({ results }) => results.map((r) => [r.type, r.fix?.execId ?? r.blotter.execId]);

describe('missingFills', () => {
  it('finds the columns, and does not take OrderID for the execution ID', () => {
    expect(detectColumns(['OrderID', 'ClientOrdID', 'ExecID', 'Symbol', 'OrderQty', 'Price'])).toMatchObject({ execId: 'ExecID', symbol: 'Symbol', qty: 'OrderQty', price: 'Price' });
    expect(detectColumns(['Execution Id', 'Last_Qty', 'Last Px', 'Ticker'])).toMatchObject({ execId: 'Execution Id', qty: 'Last_Qty', price: 'Last Px', symbol: 'Ticker' });
    expect(detectColumns(['TradeID'])).toMatchObject({ execId: 'TradeID' });
  });

  it('reads quoted cells, tabs and semicolons', () => {
    expect(parseCSV('A,B\n"1,000",x').rows).toEqual([{ A: '1,000', B: 'x' }]);
    expect(parseCSV('A\tB\n1\t2').delimiter).toBe('\t');
    expect(parseCSV('A;B\n1;2').rows).toEqual([{ A: '1', B: '2' }]);
  });

  it('separates matched, missing and unmapped', () => {
    const result = run('ExecID,Symbol,LastQty,LastPx\nE1,AAPL,100,10\nE9,IBM,5,1', [fill('E1', 'AAPL', 100, 10), fill('E2', 'MSFT', 50, 20)].join('\n'));
    expect(result.fills).toBe(2);
    expect(types(result)).toEqual([['matched', 'E1'], ['missing', 'E2'], ['unmapped', 'E9']]);
  });

  it('falls back to symbol, quantity, price and time only when asked', () => {
    const csv = 'ExecID,Symbol,LastQty,LastPx,Time\nX7,AAPL,100,10,Mon May 25 10:23:05 EDT 2026';
    const log = fill('E1', 'AAPL', 100, 10);
    expect(types(run(csv, log))).toEqual([['matched', 'E1']]);
    expect(types(run(csv, log, { tolerance: 1 }))).toEqual([['missing', 'E1'], ['unmapped', 'X7']]);
    expect(types(run(csv, log, { fuzzy: false }))).toEqual([['missing', 'E1'], ['unmapped', 'X7']]);
  });

  it('filters by session and by order', () => {
    const log = [fill('E1', 'AAPL', 1, 1), fill('E2', 'AAPL', 1, 1).replace('56=DESK', '56=OTHER')].join('\n');
    expect(findSessions(log)).toEqual(['BROKER ↔ DESK', 'BROKER ↔ OTHER']);
    expect(types(run('ExecID\nnone', log, { sessions: ['BROKER ↔ OTHER'], fuzzy: false }))[0]).toEqual(['missing', 'E2']);
    expect(run('ExecID\nnone', log, { orderFilter: 'oe1' }).fills).toBe(1);
  });

  it('reads the clocks of blotters', () => {
    expect(parseBlotterTimestamp('Mon May 25 10:23:03 EDT 2026').toISOString()).toBe('2026-05-25T14:23:03.000Z');
    expect(parseBlotterTimestamp('19:12:00 +0530 05/06/26', new Date('2026-06-05T00:00:00Z')).toISOString()).toBe('2026-06-05T13:42:00.000Z');
  });

  it('writes CSV that survives commas and quotes', () => {
    const { results } = run('ExecID,Symbol\nE9,"A ""B"", C"', fill('E1', 'AAPL', 1, 1), { fuzzy: false });
    expect(resultsCsv('missing', results.filter((r) => r.type === 'missing')).split('\n')[1]).toContain('E1,OE1,CE1,AAPL,1,1,,2026-05-25T14:23:03.000Z');
    expect(resultsCsv('all', results)).toContain('unmapped,E9,"');
  });
});
