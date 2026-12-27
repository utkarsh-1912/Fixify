import {
  Activity, ArrowRightLeft, BadgeCheck, BookOpen, Braces, Brain, ClipboardList, Cpu, FileCog, Fingerprint, GitCompare, Globe2, Layers, LayoutGrid,
  LineChart, MessageSquare, Network, PenTool, Radio, ScanEyeIcon, ShieldAlert, Shredder, Terminal, UserCog, Waypoints,
} from 'lucide-react';

// Every tool, grouped by the task it belongs to. The menus, search and page
// titles all read this list, so a new tool needs one entry here.
export const TOOL_GROUPS = [
  {
    title: 'Sessions',
    tools: [
      { href: '/', label: 'Logs Processor', icon: FileCog, short: 'Logs', desc: 'Open FIX session logs, find gaps, duplicates and errors, and inspect any message tag by tag.' },
      { href: '/compare', label: 'Message Comparator', icon: GitCompare, short: 'Compare', desc: 'Compare two messages field by field, or two files as text or order by order.' },
      { href: '/log-sanitizer', label: 'Log Sanitizer', icon: ScanEyeIcon, short: 'Sanitizer', desc: 'Anonymise a log: mask credentials, IDs, accounts, prices and sizes, and keep the messages valid.' },
    ],
  },
  {
    title: 'Investigate',
    tools: [
      { href: '/orders', label: 'Orders and Sessions', icon: ClipboardList, short: 'Orders', desc: 'See where every order in a log ended up, and find gaps, resends and silent periods on the connection.' },
      { href: '/latency', label: 'Latency Dashboard', icon: Activity, short: 'Latency', desc: 'Measure order-to-report times and see averages, percentiles and the slowest messages.' },
      { href: '/correlation', label: 'Multi-Hop Tracker', icon: Waypoints, short: 'Correlation', desc: 'Follow each order across several systems and see where time was spent.' },
      { href: '/missing-fills', label: 'Missing Fills', icon: ArrowRightLeft, short: 'Fills', desc: 'Reconcile execution reports in a FIX log against your trade blotter.' },
      { href: '/twin', label: 'Counterparty Twin', icon: Fingerprint, short: 'Twin', desc: 'Learn why a broker or venue rejects orders from past logs, and check an order before you send it.' },
      { href: '/certification', label: 'Certification Checklist', icon: BadgeCheck, short: 'Certify', desc: 'Check a log against a broker\'s certification or conformance tests, and see what failed or is still to do.' },
      { href: '/security-auditor', label: 'FIX Security Auditor', icon: ShieldAlert, short: 'Security', desc: 'Scan logs for exposed credentials, replays, sequence problems and injection, with fixes.' },
      { href: '/flowchart', label: 'Flowchart Maker', icon: Network, short: 'Flow', desc: 'Draw a log as a sequence of messages, or build and export your own flowchart.' },
      { href: '/interpreter', label: 'FIXi Interpreter', icon: Brain, short: 'FIXi AI', desc: 'Ask about FIX fields, messages and your loaded log. Works without an AI key.' },
    ],
  },
  {
    title: 'Build & decode',
    tools: [
      { href: '/payload-generator', label: 'FIX Message Generator', icon: Layers, short: 'Generator', desc: 'Build any message type from FIX 4.0 to 5.0, whole order scenarios, or deliberately broken tests.' },
      { href: '/binary-decoder', label: 'Binary Decoder', icon: Cpu, short: 'Binary', desc: 'Decode and encode SBE, FAST and FIX ASCII messages.' },
      { href: '/atdl', label: 'FIXatdl Order Forms', icon: UserCog, short: 'ATDL', desc: 'Open a broker\'s ATDL strategy file as an order form, and get the FIX fields it sends.' },
      { href: '/xml', label: 'XML Formatter', icon: Braces, short: 'XML', desc: 'Format, minify, and search XML schemas with developer shortcuts.' },
      { href: '/custom-dialect', label: 'Custom FIX Dictionary', icon: BookOpen, short: 'Dialect', desc: 'Load a counterparty\'s dialect (QuickFIX XML), and its own tags get names in every tool.' },
      { href: '/fixtags', label: 'FIX Dictionary', icon: BookOpen, short: 'Dict', desc: 'Interactive FIX tag and enums specs dictionary explorer.' },
      { href: '/coderunner', label: 'Code Sandbox', icon: Terminal, short: 'Code', desc: 'Run FIX parser templates in C++, Python and Java on a code execution service.' },
    ],
  },
  {
    title: 'Desk',
    tools: [
      { href: '/tasks', label: 'Kanban Tasks', icon: LayoutGrid, short: 'Tasks', desc: 'Plan work on a Kanban board or list with dependencies, checklists and filters.' },
      { href: '/chat', label: 'Team Chat', icon: MessageSquare, short: 'Chat', desc: 'Encrypted team rooms for sharing messages, logs, and workspace bundles.' },
      { href: '/fixdrop', label: 'FixDrop Secure Transfer', icon: Shredder, short: 'FixDrop', desc: 'Send files and FIX messages between devices: direct, by secure link, nearby, or as an encrypted file.' },
      { href: '/draw', label: 'Whiteboard', icon: PenTool, short: 'Whiteboard', desc: 'Sketch message flows and architecture, and share the drawing in Team Chat.' },
    ],
  },
  {
    title: 'Markets',
    tools: [
      { href: '/live-streaming', label: 'Live FIX Feed', icon: Radio, short: 'Live Stream', desc: 'Watch a simulator run a FIX session, or connect to your own WebSocket feed, with gap and latency alerts.' },
      { href: '/market-hours', label: 'Global Market Hours', icon: Globe2, short: 'Markets', desc: 'See which of 28 exchanges are open now, with local times, holidays and a day and night globe.' },
      { href: '/multi-algo', label: 'Multi-Algo Studio', icon: LineChart, short: 'Algos', desc: 'Test indicator strategies on market data with trading costs, and keep a paper trading ledger.' },
    ],
  },
];

export const TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);

/** The tool a path belongs to, including pages below it such as /chat/my-room. */
export const findTool = (pathname) =>
  TOOLS.find((t) => t.href === pathname) || TOOLS.find((t) => t.href !== '/' && pathname.startsWith(`${t.href}/`));

export const findGroup = (pathname) => {
  const tool = findTool(pathname);
  return tool && TOOL_GROUPS.find((g) => g.tools.includes(tool));
};

// Tools that analyse the log saved by the main page. (Flowchart only ever draws its first messages.)
export const LOG_TOOLS = ['/latency', '/security-auditor', '/correlation', '/missing-fills', '/log-sanitizer'];

const POPULAR = ['/', '/compare', '/fixtags', '/latency'];

/** The tools whose address or name is nearest to a mistyped path, filled up with the most used ones. */
export function suggestTools(path, count = 4) {
  const pairs = (text) => {
    const t = text.toLowerCase().replace(/[^a-z0-9]/g, '');
    return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
  };
  const typed = pairs(path);
  const likeness = (text) => {
    const other = pairs(text);
    const shared = [...typed].filter((p) => other.has(p)).length;
    return shared ? (2 * shared) / (typed.size + other.size) : 0;
  };
  const near = TOOLS.map((tool) => ({ tool, score: Math.max(likeness(tool.href), likeness(tool.label), likeness(tool.short || ''), ...tool.desc.split(/\s+/).map((w) => likeness(w) * 0.7)) }))
    .filter((t) => t.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .map((t) => t.tool);
  return [...new Set([...near, ...POPULAR.map(findTool)])].slice(0, count);
}
