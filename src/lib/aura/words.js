// Turning a question into comparable words.

const SAME = {
  canceled: 'cancel', cancelled: 'cancel', cancellation: 'cancel', cxl: 'cancel', modify: 'replace', modified: 'replace', modification: 'replace', amend: 'replace', amended: 'replace', change: 'replace', changed: 'replace', edit: 'replace',
  quantity: 'qty', quantities: 'qty', size: 'qty', shares: 'qty', px: 'price', msg: 'message', msgs: 'message', seq: 'sequence', seqnum: 'sequence', num: 'number', numbers: 'number', avg: 'average', mandatory: 'require',
  required: 'require', requires: 'require', needed: 'require', rejected: 'reject', rejection: 'reject', rejects: 'reject', refused: 'reject', declined: 'reject', filled: 'fill', fills: 'fill', executed: 'fill', fully: 'full', completely: 'full',
  partially: 'partial', missed: 'miss', missing: 'miss', lost: 'miss', replayed: 'replay', repeating: 'repeat', settles: 'settle', settled: 'settle', settlement: 'settlement', calculated: 'calculate', calculation: 'calculate', computed: 'calculate', compute: 'calculate',
  subscription: 'subscribe', subscribing: 'subscribe', starting: 'start', login: 'logon', signon: 'logon', signoff: 'logout', logoff: 'logout', difference: 'different', differences: 'different', differ: 'different', busted: 'bust', broken: 'break',
  sequences: 'sequence', sync: 'sync', synchronised: 'sync', synchronized: 'sync', allocations: 'allocation', allocated: 'allocate', selling: 'sell', sold: 'sell', buying: 'buy', bought: 'buy', closing: 'close', closes: 'close', closed: 'close', opening: 'open', opens: 'open', opened: 'open',
  dropped: 'drop', drops: 'drop', disconnected: 'disconnect', disconnects: 'disconnect', encrypted: 'encrypt', refuse: 'reject',
  hidden: 'hidden', sliced: 'slice', slices: 'slice', replaced: 'replace', triggered: 'trigger', expired: 'expire', expires: 'expire', killed: 'kill', done: 'done',
};
const KEEP_S = /(ss|us|is|as|os)$/;

export function stem(word) {
  const w = word.toLowerCase();
  if (SAME[w]) return SAME[w];
  if (w.length > 3 && w.endsWith('s') && !KEEP_S.test(w)) {
    const one = w.slice(0, -1);
    return SAME[one] ?? one;
  }
  return w;
}

/** Words that carry no topic of their own. */
export const FILLER = new Set(('a an the is are was were be been do does did can could should would will shall may might must i me my we our you your he she it its this that these those they them their of to in on at by for from with without '
  + 'and or not no if so as than then there here what which who whom whose how why when where have has had having get got gets give gives show tell explain describe define definition mean means meaning about please help need want know use used using '
  + 'say says vs versus between different compare into out up any some all only just also too very more most much many one two work works working happen happens happened make makes send sends sent let us new thing stuff like am im ive whats hows does').split(' '));
/** Words so common in FIX that alone they prove nothing. */
export const COMMON = new Set(['fix', 'order', 'message', 'tag', 'field', 'value', 'number', 'trade', 'type', 'time', 'protocol', 'code', 'session', 'id', 'request', 'list', 'enum', 'allow', 'allowed', 'possible', 'reason', 'full']);

const CAMEL = /([a-z])([A-Z])|([A-Z]+)([A-Z][a-z])/g;
/** "ClOrdID" -> "cl ord id" */
export const splitName = (name) => name.replace(CAMEL, '$1$3 $2$4').toLowerCase();
export const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** { raw: words as typed, stems, content: stems that carry a topic } */
export function readQuestion(text) {
  const raw = text.replace(/[’']/g, '').match(/[A-Za-z0-9]+(?:\.[0-9]+)*/g) ?? [];
  const stems = raw.map(stem);
  return { raw, stems, content: stems.filter((s, i) => !FILLER.has(s) && !FILLER.has(raw[i].toLowerCase())) };
}
