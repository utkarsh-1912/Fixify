// Questions offered next to the chat, by subject.

export const SUBJECTS = [['history', 'For you'], ['flow', 'Session rules'], ['markets', 'Markets'], ['dialect', 'Your dictionary']];

const MARKETS = ['When does NYSE open?', 'Which markets are open now?', 'Trading hours in Japan', 'Settlement cycle on the LSE'];
const FLOW = [
  ['How a gap after logon is filled', 'explain logon gap recovery flow'],
  ['When to send a Sequence Reset (35=4)', 'when should sequence reset (35=4) be sent?'],
  ['How cancel and replace work', 'explain cancel and replace message flow 35=G'],
  ['What PossDupFlag (43) is for', 'explain duplicate message delivery rules for Tag 43'],
  ['Heartbeat timing', 'explain heartbeat timing rules (tag 108)'],
];
const NO_DIALECT = [
  ['How custom fields work', 'how do custom fields work in FIX?'],
  ['How to load your own dictionary', 'how do I upload a QuickFIX XML data dictionary?'],
  ['Where custom tags are defined', 'where are custom tags defined?'],
  ['Standard and custom values', 'difference between standard and custom dialect enums'],
];
const BASICS = [
  ['How a logon works', 'logon flow'],
  ['How the checksum is calculated', 'checksum calculation'],
  ['What OrdStatus (39) means', '39'],
  ['Read a New Order Single', '8=FIX.4.2|9=68|35=D|49=CLIENT|56=BROKER|34=1|11=ORD1|55=AAPL|54=1|38=100|44=175.00|10=251|'],
];
const pairs = (list) => list.map((q) => (Array.isArray(q) ? { label: q[0], query: q[1] } : { label: q, query: q }));

/** `asked` are the user's own questions so far, `dialect` the loaded custom dictionary, if any. */
export function suggestQuestions(subject, asked = [], dialect = null) {
  if (subject === 'markets') return pairs(MARKETS);
  if (subject === 'flow') return pairs(FLOW);
  if (subject === 'dialect') {
    const tags = (Array.isArray(dialect?.fields) ? dialect.fields : []).filter((f) => Number.isInteger(f.tag)).slice(0, 5);
    if (!tags.length) return pairs(NO_DIALECT);
    return pairs([...tags.map((f) => [`What ${f.name || 'it'} (${f.tag}) is`, `what is tag ${f.tag} in my custom dialect?`]), ['All your own tags', 'list all custom dialect tags'], ['What your own values mean', 'how do I view custom enum meanings?']]);
  }
  const recent = asked.slice(-3).join(' ');
  const found = [...new Set(recent.match(/\b\d+\b/g) || [])].slice(0, 3).flatMap((tag) => [[`Allowed values of tag ${tag}`, `what are the allowed enum values for tag ${tag}?`], [`When tag ${tag} is required`, `when is tag ${tag} required in a message?`]]);
  if (/logon|session|heartbeat/i.test(recent)) found.push(['How a session is reset', 'session sequence reset logon rules'], ['Heartbeats and test requests', 'heartbeat intervals and test requests']);
  if (/order|buy|sell|qty|price/i.test(recent)) found.push(['Required fields of a new order', 'what tags are mandatory in a New Order Single 35=D?'], ['ExecType (150) or OrdStatus (39)?', 'exectype 150 vs ordstatus 39 difference']);
  if (/reject|error|fail|invalid/i.test(recent)) found.push(['Session reject reasons (373)', 'session reject reason codes mapping'], ['Order reject reasons (103)', 'execution reject reason codes 103 lookup']);
  return pairs(found.length < 3 ? BASICS : found.slice(0, 6));
}
