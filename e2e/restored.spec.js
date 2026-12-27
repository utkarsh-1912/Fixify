import { test as plain } from '@playwright/test';
import { test, expect } from './helpers';

const history = Array.from({ length: 300 }, (_, i) => ({ date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), open: 100, close: 100 + Math.sin(i / 7) * 5, high: 107, low: 93, volume: 10 }));

// Not the strict page: the refused request is an error in the console, on purpose.
plain('Studio: a failed refresh keeps the prices, and a copied order can be read by other tools', async ({ page }) => {
  let broken = false;
  await page.route('**/api/market-data?symbols=*', (route) => {
    if (broken) return route.fulfill({ status: 500, json: { success: false, error: 'Try later' } });
    const data = Object.fromEntries(new URL(route.request().url()).searchParams.get('symbols').split(',').map((symbol) => [symbol, { symbol, name: symbol, price: 100, changePercent: 0, currency: 'USD', history }]));
    return route.fulfill({ json: { success: true, data } });
  });
  await page.addInitScript(() => localStorage.setItem('fixify_workspace_sharing_enabled', 'true'));
  await page.goto('/multi-algo');
  await expect(page.getByRole('button', { name: 'Buy order' })).toBeVisible();
  broken = true;
  await page.getByRole('button', { name: 'Refresh prices' }).click();
  await expect(page.getByText('Try later')).toBeVisible();
  await page.getByRole('button', { name: 'Buy order' }).click();
  await page.getByRole('button', { name: /Copy message|Copied/ }).click();
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain('multi-algo-assistant');
});

test('Chat: Reset clears the saved name and passphrase', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.seeded) { sessionStorage.seeded = '1'; localStorage.setItem('fixify-chat-username', 'Ana'); localStorage.setItem('fixify-chat-secretKey', 'long enough key'); } });
  await page.goto('/chat');
  await expect(page.getByLabel('Your name')).toHaveValue('Ana');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByLabel('Your name')).toHaveValue('');
  expect(await page.evaluate(() => [localStorage.getItem('fixify-chat-username'), localStorage.getItem('fixify-chat-secretKey')])).toEqual([null, null]);
});

test('Missing Fills: the chosen sessions are still chosen after a reload', async ({ page }) => {
  const line = (sender, id) => `8=FIX.4.4|9=100|35=8|49=${sender}|56=DESK|34=1|52=20260613-12:00:00|17=${id}|150=F|39=2|55=AAPL|54=1|32=100|31=10|10=000|`;
  await page.goto('/missing-fills');
  const log = page.getByRole('region', { name: 'FIX log' });
  await log.getByRole('button', { name: 'Paste' }).click();
  await log.getByRole('textbox').fill(`${line('BROKER_A', 'E1')}\n${line('BROKER_B', 'E2')}`);
  await log.getByRole('button', { name: 'Use this log' }).click();
  const session = page.getByRole('checkbox', { name: /BROKER_B/ });
  await expect(session).toBeChecked();
  await session.uncheck();
  await page.reload();
  await expect(session).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /BROKER_A/ })).toBeChecked();
});

test('Logs: the input fills its pane, and the main button says what is missing', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Check and sort' });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('title', 'Drop or paste a FIX log first');
  const pane = page.getByRole('complementary', { name: 'Input' });
  const gap = await pane.evaluate((el) => { const body = el.querySelector('.ws-side-body').getBoundingClientRect(); return body.bottom - el.querySelector('.ws-side-body > :last-child').getBoundingClientRect().bottom; });
  expect(gap).toBeLessThan(4);
  await page.getByRole('button', { name: 'Load sample' }).click();
  await button.click();
  await expect(page.getByText('Valid', { exact: true })).toBeVisible();
});
