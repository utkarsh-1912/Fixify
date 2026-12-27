import fs from 'node:fs';
import { expect, it } from 'vitest';
import { TOOLS } from '@/lib/tools';

it('every tool has the same name in the menu and on its page', () => {
  const different = TOOLS.filter(({ href }) => href !== '/chat').filter(({ href, label }) => {
    const source = fs.readFileSync(`src/app${href === '/' ? '' : href}/page.js`, 'utf8');
    return !source.includes(`title="${label}"`);
  });
  expect(different.map((t) => t.label)).toEqual([]);
});
