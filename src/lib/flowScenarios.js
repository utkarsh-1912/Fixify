import { SOH, buildFixMessage } from './fixWire';

/** Ready-made conversations. Lengths and checksums are worked out here, so every message is valid. */
const A = 'CLIENT_DESK', B = 'BROKER_GATEWAY', M = 'MARKET_FEED', I = 'INST_DESK';
const m = (type, from, to, seq, time, rest) => `35=${type}|49=${from}|56=${to}|34=${seq}|52=20260613-${time}|${rest}`;

const BODIES = {
  logon: ['Logon', [
    m('A', A, B, 1, '10:00:00.000', '98=0|108=30'),
    m('A', B, A, 1, '10:00:00.045', '98=0|108=30'),
  ]],
  orderExecution: ['Order and fill', [
    m('A', A, B, 1, '10:00:00.000', '98=0|108=30'),
    m('A', B, A, 1, '10:00:00.045', '98=0|108=30'),
    m('D', A, B, 2, '10:00:05.120', '11=CLORD_77312|21=1|55=MSFT|54=1|60=20260613-10:00:05|38=100|40=2|44=150.00'),
    m('8', B, A, 2, '10:00:05.160', '37=ORD_30922|11=CLORD_77312|17=EXEC_001A|20=0|150=0|39=0|55=MSFT|54=1|38=100|151=100|14=0|32=0|31=0|6=0'),
    m('8', B, A, 3, '10:00:05.280', '37=ORD_30922|11=CLORD_77312|17=EXEC_001B|20=0|150=2|39=2|55=MSFT|54=1|38=100|151=0|14=100|32=100|31=150.00|6=150.00'),
  ]],
  cancelReplace: ['Change and cancel', [
    m('D', A, B, 10, '10:15:00.000', '11=CL_ORIG_100|21=1|55=AAPL|54=1|60=20260613-10:15:00|38=200|40=2|44=180.00'),
    m('8', B, A, 10, '10:15:00.040', '37=ORD_5051|11=CL_ORIG_100|17=EX_100A|20=0|150=0|39=0|55=AAPL|54=1|38=200|151=200|14=0|32=0|31=0|6=0'),
    m('G', A, B, 11, '10:15:15.000', '41=CL_ORIG_100|11=CL_MOD_101|21=1|55=AAPL|54=1|60=20260613-10:15:15|38=300|40=2|44=181.50'),
    m('8', B, A, 11, '10:15:15.045', '37=ORD_5051|11=CL_MOD_101|41=CL_ORIG_100|17=EX_100B|20=0|150=5|39=5|55=AAPL|54=1|38=300|151=300|14=0|32=0|31=0|6=0'),
    m('F', A, B, 12, '10:15:30.000', '41=CL_MOD_101|11=CL_CNL_102|55=AAPL|54=1|60=20260613-10:15:30'),
    m('8', B, A, 12, '10:15:30.035', '37=ORD_5051|11=CL_CNL_102|41=CL_MOD_101|17=EX_100C|20=0|150=4|39=4|55=AAPL|54=1|38=300|151=0|14=0|32=0|31=0|6=0'),
  ]],
  allocations: ['Allocation', [
    m('8', B, I, 105, '11:00:00.000', '37=BLKORD_882|11=BLKCL_882|17=EXEC_882|20=0|150=2|39=2|55=GOOGL|54=1|38=5000|151=0|14=5000|32=5000|31=175.25|6=175.25'),
    m('J', I, B, 106, '11:05:00.000', '70=ALLOC_00122|71=0|62=20260613|78=2|79=ACC_FUND_ALPHA|80=3000|79=ACC_FUND_BETA|80=2000|55=GOOGL|54=1|38=5000'),
    m('P', B, I, 107, '11:05:00.850', '70=ALLOC_00122|87=0|88=0'),
  ]],
  marketData: ['Market data', [
    m('V', A, M, 200, '12:00:00.000', '262=MDREQ_001A|263=1|264=1|267=2|269=0|269=1|146=1|55=NVDA'),
    m('W', M, A, 201, '12:00:00.025', '262=MDREQ_001A|55=NVDA|268=2|269=0|270=120.50|271=500|269=1|270=120.60|271=400'),
    m('X', M, A, 202, '12:00:00.500', '262=MDREQ_001A|268=1|279=0|269=0|55=NVDA|270=120.55|271=600'),
  ]],
};

const build = (body) => {
  const fields = body.split('|').map((f) => ({ tag: f.slice(0, f.indexOf('=')), val: f.slice(f.indexOf('=') + 1) }));
  return buildFixMessage(fields, { beginString: 'FIX.4.2' }).message.replaceAll(SOH, '|');
};

/** [{ id, name, text }] The ids are also what older versions saved. */
export const FLOW_SCENARIOS = Object.entries(BODIES).map(([id, [name, bodies]]) => ({ id, name, text: bodies.map(build).join('\n') }));
