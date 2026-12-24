// Ranking for the tool search (Ctrl+K): best text match first, then what this person uses most.

const RELATED = [
  ['/', '/compare', '/missing-fills', '/security-auditor'],
  ['/interpreter', '/fixtags'],
  ['/latency', '/live-streaming', '/xml', '/coderunner', '/tasks', '/chat'],
];

function usageScore(tool, { visits, pathname, now }) {
  let score = 0;
  const visit = visits[tool.href];
  if (visit) {
    const minutes = (now - visit.lastVisited) / 60000;
    score += visit.count * 10 + (minutes < 5 ? 50 : minutes < 60 ? 25 : minutes < 1440 ? 10 : 0);
  }
  if (RELATED.some((set) => set.includes(pathname) && set.includes(tool.href))) score += 35;
  if (['/', '/compare', '/interpreter'].includes(tool.href)) score += 5;
  return score;
}

function textScore(tool, query) {
  const names = [tool.label.toLowerCase(), tool.short.toLowerCase()];
  if (names.includes(query)) return 1000;
  if (names.some((n) => n.startsWith(query))) return 800;
  if (names.some((n) => n.includes(query))) return 500;
  if (tool.desc.toLowerCase().includes(query)) return 250;
  // Typos: share of the typed letters that occur in the name.
  const letters = [...new Set(query)];
  const overlap = letters.filter((c) => names.some((n) => n.includes(c))).length / letters.length;
  return overlap > 0.5 ? Math.round(overlap * 100) : 0;
}

export function rankTools(tools, query, context) {
  const q = query.toLowerCase().trim();
  return tools
    .map((tool) => {
      const usage = usageScore(tool, context);
      const text = q ? textScore(tool, q) : 1;
      return { tool, text, score: q ? text + usage * 0.1 : usage };
    })
    .filter((r) => r.text > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.tool);
}
