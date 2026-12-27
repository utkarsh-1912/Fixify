import { describe, expect, it } from 'vitest';
import { suggestTools } from '@/lib/tools';

describe('suggestTools', () => {
  it.each([['/latancy', '/latency'], ['/kanban', '/tasks'], ['/market-hour', '/market-hours'], ['/comparison', '/compare']])('%s suggests %s first', (path, href) => {
    expect(suggestTools(path)[0].href).toBe(href);
  });
  it('always offers four different tools', () => {
    for (const path of ['', '/', '/zzqx', '/latancy']) expect(new Set(suggestTools(path).map((t) => t.href)).size).toBe(4);
  });
});
