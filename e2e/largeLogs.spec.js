import fs from 'node:fs';
import { test, expect } from './helpers';

// About 5 MB by default. E2E_LOG_LINES=300000 makes it about 50 MB.
const LINES = Number(process.env.E2E_LOG_LINES || 30_000);
const total = LINES.toLocaleString('en-US');
const slow = LINES > 50_000;

const pad = (n, w = 2) => String(n).padStart(w, '0');
const time = (ms) => `20260613-${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
function makeLog() {
  const rows = [];
  for (let i = 0; i < LINES / 2; i++) {
    const at = i * 20;
    const id = `ORDER-${pad(i, 7)}`;
    rows.push(`8=FIX.4.4|9=145|35=D|34=${i + 1}|49=BANKA|56=BROKER|52=${time(at)}|11=${id}|55=AAPL|54=1|38=100|44=10.50|60=${time(at)}|58=${'n'.repeat(30)}|10=000|`);
    rows.push(`8=FIX.4.4|9=145|35=8|34=${i + 1}|49=BROKER|56=BANKA|52=${time(at + 7)}|37=X${i}|17=E${i}|150=F|39=2|11=${id}|55=AAPL|54=1|38=100|32=100|31=10.50|60=${time(at + 7)}|10=000|`);
  }
  return rows.join('\n');
}

test('a large log loaded once is analysed in full by every tool', async ({ page }, testInfo) => {
  test.setTimeout(slow ? 900_000 : 180_000);
  const wait = { timeout: slow ? 240_000 : 60_000 };
  const file = testInfo.outputPath('big.log'); // Playwright cannot upload more than 50 MB from memory
  fs.writeFileSync(file, makeLog());
  const lastOrder = `ORDER-${pad(LINES / 2 - 1, 7)}`;
  const timed = async (name, work) => {
    const start = Date.now();
    await test.step(name, work);
    console.log(`${name}: ${((Date.now() - start) / 1000).toFixed(1)} s`);
  };
  page.on('dialog', (d) => d.accept()); // "this file is large"

  await timed('main page', async () => {
    await page.goto('/');
    await page.locator('input[type=file]').first().setInputFiles(file);
    await page.getByRole('button', { name: 'Check and sort' }).click({ timeout: wait.timeout });
    await expect(page.getByText(LINES.toLocaleString('en-US'), { exact: true }).first()).toBeVisible(wait);
    await expect(page.getByText(`1 to 100 of ${total} messages`)).toBeVisible(wait);
    // The full copy is stored in the background.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('fixify-logs-full-id')), wait).not.toBeNull();
  });

  await timed('latency', async () => {
    await page.goto('/latency');
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await expect(page.getByText(LINES.toLocaleString('en-US'), { exact: true }).first()).toBeVisible(wait); // messages
    await expect(page.getByText((LINES / 2).toLocaleString('en-US'), { exact: true }).first()).toBeVisible(wait); // round trips
    await expect(page.getByText('7.000 ms').first()).toBeVisible();
  });

  await timed('security auditor', async () => {
    await page.goto('/security-auditor');
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await page.getByRole('button', { name: /Inspector/ }).click(wait);
    await expect(page.getByText(`1 to 200 of ${total}`)).toBeVisible(wait);
  });

  await timed('correlation', async () => {
    await page.goto('/correlation');
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await expect(page.getByText(`1 to 200 of ${(LINES / 2).toLocaleString('en-US')}`)).toBeVisible(wait);
  });

  await timed('missing fills', async () => {
    await page.goto('/missing-fills');
    await page.getByRole('button', { name: 'Load sample' }).click(); // for its blotter
    await page.getByRole('region', { name: 'FIX log' }).getByRole('button', { name: 'Change' }).click();
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await page.getByRole('button', { name: 'Find missing fills' }).click(wait);
    await expect(page.getByText(`of ${(LINES / 2).toLocaleString("en-US")} results`)).toBeVisible(wait); // every execution report
    // Handing the log to another tool passes all of it on.
    await page.getByTitle('Open in Latency').first().click();
    await expect(page).toHaveURL(/latency/, wait);
    await expect(page.getByText(LINES.toLocaleString('en-US'), { exact: true }).first()).toBeVisible(wait);
  });

  await timed('sanitizer', async () => {
    await page.goto('/log-sanitizer');
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await page.getByRole('button', { name: 'Sanitize', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Sanitized log' })).toBeVisible(wait);
    await expect(page.getByText(LINES.toLocaleString('en-US'), { exact: true }).or(page.getByText(total, { exact: true })).first()).toBeVisible(wait);
  });

  await timed('main page after a reload', async () => {
    // Regression: Process ran on the shortened copy when storage was slow to return the full one.
    await page.addInitScript(() => {
      const { set } = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess');
      Object.defineProperty(IDBRequest.prototype, 'onsuccess', { set(fn) { set.call(this, (e) => setTimeout(() => fn.call(this, e), 1500)); } });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Check and sort' }).click();
    await expect(page.getByText(`1 to 100 of ${total} messages`)).toBeVisible(wait);
    await page.getByPlaceholder(/Filter messages/).fill(`11=${lastOrder}`);
    await expect(page.getByText(lastOrder).first()).toBeVisible(wait);
  });

  await expect(page.getByText('Saved log is incomplete.')).toHaveCount(0);
});
