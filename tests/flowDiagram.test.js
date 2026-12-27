import { describe, expect, it } from 'vitest';
import { chartSteps, chartToMermaid, filterSequence, gapText, historyReducer, layoutChart, newHistory, readChart, readSequence, sequenceToChart, sequenceToMermaid } from '@/lib/flowDiagram';
import { FLOW_SCENARIOS } from '@/lib/flowScenarios';

const scenario = (id) => FLOW_SCENARIOS.find((s) => s.id === id).text;

describe('reading a log as a sequence', () => {
  it('finds both sides, the details and one order across a change and a cancel', () => {
    const s = readSequence(scenario('cancelReplace'));
    expect(s.parties).toEqual(['CLIENT_DESK', 'BROKER_GATEWAY']);
    expect(s.messages.map((m) => m.type)).toEqual(['D', '8', 'G', '8', 'F', '8']);
    expect(s.messages[0].detail).toBe('Buy 200 AAPL @ 180');
    expect(s.orders).toHaveLength(1);
    expect(s.orders[0]).toMatchObject({ count: 6, symbol: 'AAPL' });
  });

  it('has only valid messages in every scenario', () => {
    for (const { id, text } of FLOW_SCENARIOS) expect(readSequence(text).messages.flatMap((m) => m.errors), id).toEqual([]);
  });

  it('reads SOH, log prefixes and other lines, and stops at the limit but counts on', () => {
    const line = scenario('logon').split('\n')[0];
    const s = readSequence(['started', `10:00 IN ${line}`, line.replaceAll('|', '\x01'), line].join('\r\n'), 2);
    expect(s.messages.map((m) => m.line)).toEqual([2, 3]);
    expect(s.total).toBe(3);
    expect(readSequence('').messages).toEqual([]);
  });

  it('filters by order, heartbeats and problems', () => {
    const m = (body) => `8=FIX.4.4|9=1|${body}|10=000|`;
    const { messages } = readSequence([m('35=0|49=A|56=B'), m('35=D|49=A|56=B|11=X'), m('35=8|49=B|56=A|11=X|39=8|58=No stock')].join('\n'));
    expect(filterSequence(messages, { heartbeats: false })).toHaveLength(2);
    expect(filterSequence(messages, { order: messages[1].order })).toHaveLength(2);
    expect(messages[2].detail).toBe('Rejected: No stock');
    expect(filterSequence(messages.map((x) => ({ ...x, errors: [] })), { problems: true })).toHaveLength(1);
  });

  it('writes waiting times', () => {
    expect([gapText(0, 45), gapText(0, 15000), gapText(0, 90000), gapText(5, 1), gapText(null, 1)]).toEqual(['+45 ms', '+15 s', '+1.5 min', '', '']);
  });

  it('exports Mermaid that special characters cannot break', () => {
    const code = sequenceToMermaid([{ from: 'A;B', to: 'C', name: 'Reject', detail: 'bad "x" # 1' }]);
    expect(code).toBe('sequenceDiagram\n  participant P1 as A#59;B\n  participant P2 as C\n  P1->>P2: Reject, bad #quot;x#quot; #35; 1\n');
  });
});

describe('the editable chart', () => {
  // What the page saved before this version.
  const old = {
    nodes: [
      { id: 'fix-seq-node-0-1', type: 'start', position: { x: 0, y: 150 }, width: 150, selected: true, data: { label: 'Seq 1: Logon', meta: { msgType: 'A', clOrdID: '', errors: [], tagList: [{ tag: '8', val: 'FIX.4.2' }, { tag: '35', val: 'A' }] } } },
      { id: '1712', type: 'end', position: { x: 220, y: 150 }, data: { label: 'End', meta: {} } },
    ],
    edges: [{ id: 'edge-1', source: 'fix-seq-node-0-1', target: '1712', label: 'Msg: A', animated: true, style: { stroke: 'red' } }],
  };

  it('reads charts and templates saved by the old version', () => {
    const chart = readChart(JSON.parse(JSON.stringify(old)));
    expect(chart.nodes[0]).toEqual({ id: 'fix-seq-node-0-1', type: 'start', position: { x: 0, y: 150 }, data: { label: 'Seq 1: Logon', raw: '8=FIX.4.2|35=A|' } });
    expect(chart.edges).toEqual([{ id: 'edge-1', source: 'fix-seq-node-0-1', target: '1712', label: 'Msg: A' }]);
    expect(readChart(chart)).toEqual(chart);
  });

  it('refuses what is not a chart and drops broken parts', () => {
    for (const bad of [null, [], { nodes: [] }, { nodes: 'x', edges: [] }]) expect(readChart(bad)).toBeNull();
    const chart = readChart({ nodes: [null, { id: 'a', type: 'evil', position: { x: 'q' } }, { id: 'a' }], edges: [{ source: 'a', target: 'gone' }, { source: 'a', target: 'a', label: {} }, null] });
    expect(chart.nodes).toEqual([{ id: 'a', type: 'process', position: { x: 0, y: 0 }, data: { label: 'Untitled' } }]);
    expect(chart.edges).toHaveLength(1);
  });

  it('turns a sequence into a chart, laid out without overlaps', () => {
    const chart = sequenceToChart(readSequence(scenario('orderExecution')).messages);
    expect(chart.nodes.map((n) => n.type)).toEqual(['start', 'process', 'process', 'process', 'end']);
    expect(chart.edges[0].label).toBe('+45 ms');
    const apart = (list, axis, size) => list.every((n, i) => !i || n.position[axis] > list[i - 1].position[axis] + size);
    expect(apart(chart.nodes, 'y', 60)).toBe(true); // long flows run down the page
    expect(apart(layoutChart(chart, 'LR').nodes, 'x', 190)).toBe(true);
    expect(chartToMermaid(chart)).toMatch(/^flowchart TB/);
    expect(readChart(chart)).toMatchObject({ nodes: { length: 5 }, edges: { length: 4 } });
  });

  it('plays along the arrows, also through a loop', () => {
    const node = (id) => ({ id });
    expect(chartSteps({ nodes: [node('c'), node('a'), node('b')], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] })).toEqual(['a', 'b', 'c']);
    expect(chartSteps({ nodes: [node('a'), node('b')], edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }] })).toEqual(['a', 'b']);
  });

  it('exports Mermaid with safe ids', () => {
    expect(chartToMermaid(readChart(old))).toBe('flowchart LR\n  n1(["Seq 1: Logon"])\n  n2(["End"])\n  n1 -->|"Msg: A"| n2\n');
  });

  it('undoes and redoes, and a new change drops the redo steps', () => {
    let h = newHistory(1);
    const go = (type, change) => { h = historyReducer(h, { type, change }); return h.present; };
    go('commit', 2); go('commit', (n) => n + 1);
    expect([go('undo'), go('undo'), go('undo'), go('redo')]).toEqual([2, 1, 1, 2]);
    go('commit', 9);
    expect(go('redo')).toBe(9);
    go('mark'); go('set', 10); go('set', 11);
    expect(go('undo')).toBe(9);
  });
});
