import {
  Activity, ArrowRightLeft, BookOpen, Braces, Brain, Cpu, FileCog, Fingerprint, GitCompare, Globe2, Layers, LayoutGrid,
  LineChart, MessageSquare, Network, PenTool, Radio, ScanEyeIcon, ShieldAlert, Shredder, Terminal, UserCog, Waypoints,
} from 'lucide-react';

// Every tool, grouped by the task it belongs to. The menus, search and page
// titles all read this list, so a new tool needs one entry here.
export const TOOL_GROUPS = [
  {
    title: 'Sessions',
    tools: [
      { href: '/', label: 'Logs Processor', icon: FileCog, short: 'Logs', desc: 'Paste multi-message FIX session logs to find gaps, Logon order, and duplicates.' },
      { href: '/compare', label: 'Comparator', icon: GitCompare, short: 'Compare', desc: 'Compare FIX messages side-by-side to highlight field-level differences.' },
      { href: '/log-sanitizer', label: 'Log Sanitizer & Anonymizer', icon: ScanEyeIcon, short: 'Sanitizer', desc: 'Mask sensitive fields like credentials, CompIDs, prices, and sizes in raw logs.' },
    ],
  },
  {
    title: 'Investigate',
    tools: [
      { href: '/latency', label: 'Latency Dashboard', icon: Activity, short: 'Latency', desc: 'Audit hop latency offset timings and RTT trends.' },
      { href: '/correlation', label: 'Multi-Hop Tracker', icon: Waypoints, short: 'Correlation', desc: 'Correlate transaction flows across multiple system layers and trace transit delays.' },
      { href: '/missing-fills', label: 'Missing Fills', icon: ArrowRightLeft, short: 'Fills', desc: 'Compare raw FIX execution reports against blotter database sheets.' },
      { href: '/twin', label: 'Counterparty Twin', icon: Fingerprint, short: 'Twin', desc: 'Learn why a broker or venue rejects orders from past logs, and check an order before you send it.' },
      { href: '/security-auditor', label: 'FIX Security Auditor', icon: ShieldAlert, short: 'Security', desc: 'Scan logs for replay windows, plaintext credentials, SOH injection, and hijack vulnerabilities.' },
      { href: '/flowchart', label: 'Flowchart', icon: Network, short: 'Flow', desc: 'Auto-generate sequence flow diagrams and export to Mermaid.js.' },
      { href: '/interpreter', label: 'FIXi Interpreter', icon: Brain, short: 'FIXi AI', desc: 'Protocol AI assistant with custom tag lookup and checksum audits.' },
    ],
  },
  {
    title: 'Build & decode',
    tools: [
      { href: '/payload-generator', label: 'FIX Message Generator', icon: Layers, short: 'Generator', desc: 'Compose valid test FIX message payloads with real-time length and checksum validation.' },
      { href: '/binary-decoder', label: 'Binary FAST/SBE Decoder', icon: Cpu, short: 'Binary', desc: 'Decode CME/Nasdaq FAST streams and SBE binary messages into standard tag-value maps.' },
      { href: '/atdl', label: 'ATDL Renderer', icon: UserCog, short: 'ATDL', desc: 'Parse FIXatdl 1.1 strategy XML, render interactive parameter controls, and generate wire preview.' },
      { href: '/xml', label: 'XML Formatter', icon: Braces, short: 'XML', desc: 'Format, minify, and search XML schemas with developer shortcuts.' },
      { href: '/custom-dialect', label: 'Custom Dialect Manager', icon: BookOpen, short: 'Dialect', desc: 'Upload custom QuickFIX XML dictionaries to map proprietary tags (5000-9999).' },
      { href: '/fixtags', label: 'FIX Dictionary', icon: BookOpen, short: 'Dict', desc: 'Interactive FIX tag and enums specs dictionary explorer.' },
      { href: '/coderunner', label: 'Code Sandbox', icon: Terminal, short: 'Code', desc: 'Compile and run FIX parser templates in C++, Python, and Java.' },
    ],
  },
  {
    title: 'Desk',
    tools: [
      { href: '/tasks', label: 'Tasks', icon: LayoutGrid, short: 'Tasks', desc: 'Kanban tasks board with dependencies, checklists, and slide drawer.' },
      { href: '/chat', label: 'Team Chat', icon: MessageSquare, short: 'Chat', desc: 'Encrypted team rooms for sharing messages, logs, and workspace bundles.' },
      { href: '/airshare', label: 'FixDrop Transfer', icon: Shredder, short: 'FixDrop', desc: 'Instant cross-device text & file sharing with 4-digit PIN codes and mobile QR codes.' },
      { href: '/draw', label: 'Whiteboard', icon: PenTool, short: 'Whiteboard', desc: 'Sketch message flows and architecture, and share the drawing in Team Chat.' },
    ],
  },
  {
    title: 'Markets',
    tools: [
      { href: '/live-streaming', label: 'Live Stream Simulator', icon: Radio, short: 'Live Stream', desc: 'Simulate live FIX session socket streaming with dynamic timelines.' },
      { href: '/market-hours', label: 'Global Market Hours', icon: Globe2, short: 'Markets', desc: 'Live 24-hour timeline of trading sessions across 25+ global exchanges with rotating globe.' },
      { href: '/multi-algo', label: 'Multi-Algo Studio', icon: LineChart, short: 'Algos', desc: 'Scan markets with SMA, RSI, MACD, and Bollinger Bands, overlay interactive charts, and paper trade.' },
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
