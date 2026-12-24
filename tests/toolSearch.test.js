import { describe, expect, it } from 'vitest';
import { TOOLS, findGroup, findTool } from '@/lib/tools';
import { rankTools } from '@/lib/toolSearch';

const context = { visits: {}, pathname: '/about', now: 0 };

describe('tool catalogue', () => {
  it('has unique paths and resolves pages below a tool', () => {
    expect(new Set(TOOLS.map((t) => t.href)).size).toBe(TOOLS.length);
    expect(findTool('/chat/my-room').href).toBe('/chat');
    expect(findTool('/about')).toBeUndefined();
    expect(findGroup('/latency').title).toBe('Investigate');
  });
});

describe('rankTools', () => {
  const first = (query, extra) => rankTools(TOOLS, query, { ...context, ...extra })[0].href;
  it('puts the best text match first', () => {
    expect(first('compare')).toBe('/compare');
    expect(first('fills')).toBe('/missing-fills');
    expect(rankTools(TOOLS, '%%%', context)).toEqual([]);
  });
  it('puts the most used tool first without a query', () => {
    expect(first('', { visits: { '/tasks': { count: 9, lastVisited: 0 } } })).toBe('/tasks');
  });
});
