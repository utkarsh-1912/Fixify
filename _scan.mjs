// Clicks every visible button of every page once, on desktop and phone, with sample data, and lists every error.
import fs from 'node:fs'; import { chromium } from '@playwright/test';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const B = 'http://localhost:3210';
const pages = fs.readdirSync('src/app', { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(`src/app/${e.name}/page.js`)).map((e) => e.name).concat('');
const jobs = pages.flatMap((r) => [[r, 1440, 900], [r, 390, 800]]); const seen = new Map();
const run = async () => { for (let j; (j = jobs.shift());) { const [r, w, h] = j; const tag = `${r || 'home'} ${w}`; const c = await b.newContext({ viewport: { width: w, height: h } });
  const p = await c.newPage(); p.setDefaultTimeout(900); p.setDefaultNavigationTimeout(20000); let last = 'load';
  const note = (t) => { const k = `${tag} | after "${last}" | ${t.slice(0, 220).replace(/\s+/g, ' ')}`; seen.set(k, 1); };
  p.on('pageerror', (e) => note('EXCEPTION ' + e.message)); p.on('console', (m) => m.type() === 'error' && note(m.text())); p.on('dialog', (d) => { note(`DIALOG ${d.message()}`); d.dismiss().catch(() => {}); });
  await p.route('**/api/market-data**', (x) => x.fulfill({ json: {} })); await p.route(/coderunner\/api|interpreter\/api/, (x) => x.fulfill({ json: {} }));
  try { await p.goto(`${B}/${r}`); await p.waitForTimeout(600);
    const s = p.getByRole('button', { name: 'Load sample' }).first(); if (await s.count()) { last = 'Load sample'; await s.click().catch(() => {}); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${w < 500 ? 'p' : 'd'}-${r || 'home'}.png` }); }
    const done = new Set(); const end = Date.now() + 9000;
    while (Date.now() < end) {
      const all = await p.locator('main button:visible:enabled, [role=dialog] button:visible:enabled').all(); let hit = false;
      for (const x of all) { const name = await x.evaluate((e) => (e.getAttribute('aria-label') || e.title || e.innerText || '').trim().slice(0, 50)).catch(() => null);
        if (name === null) break; if (!name) { const html = await x.evaluate((e) => e.outerHTML.slice(0, 110)).catch(() => ''); if (!done.has(html)) { done.add(html); note(`NO NAME ${html}`); } }
        if (done.has(name)) continue; done.add(name); last = name; hit = true; await x.click({ timeout: 700 }).catch(() => {}); await p.waitForTimeout(60); break; }
      if (!hit) { if (await p.getByRole('dialog').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(80); if (await p.getByRole('dialog').count()) break; } else break; }
      if (!p.url().startsWith(B)) break;
      if (new URL(p.url()).pathname !== `/${r}`) { await p.goto(`${B}/${r}`).catch(() => {}); await p.waitForTimeout(300); }
    }
    const sw = await p.evaluate(() => document.documentElement.scrollWidth); if (sw > w) note(`OVERFLOW ${sw}`);
  } catch (e) { note('SCAN ' + e.message.split('\n')[0]); }
  await c.close(); } };
await Promise.all([run(), run(), run(), run()]); await b.close(); console.log([...seen.keys()].sort().join('\n') || 'nothing found');
