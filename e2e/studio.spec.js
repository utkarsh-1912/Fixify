import { test, expect } from './helpers';

/** A year and a half of made-up daily prices, served as if they were live. */
const prices = (n, shift) => {
  let close = 100;
  return Array.from({ length: n }, (_, i) => {
    const open = close;
    close = Math.max(20, close + Math.sin((i + shift) / 7) * 1.6 + Math.cos((i * 13 + shift) / 5));
    return { date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), open, close, high: Math.max(open, close) + 0.5, low: Math.min(open, close) - 0.5, volume: 1000 };
  });
};

test('the studio reports results on unseen data and a measured hit rate', async ({ page }) => {
  await page.route('**/api/market-data?symbols=*', (route) => {
    const symbols = new URL(route.request().url()).searchParams.get('symbols').split(',');
    const data = Object.fromEntries(symbols.map((symbol, i) => {
      const history = prices(550, i * 11);
      return [symbol, { symbol, name: symbol, price: history.at(-1).close, change: 0, changePercent: 0, currency: 'USD', history, isMock: false }];
    }));
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/multi-algo');
  await expect(page.getByRole('columnheader', { name: 'Past hit rate' })).toBeVisible();
  await page.getByRole('button', { name: 'Past trades' }).click();
  await expect(page.getByText(/for simply holding over the same \d+ days/)).toBeVisible();
  await page.getByRole('button', { name: 'Unseen days' }).click();
  await expect(page.getByText(/On days it had not seen, the strategy returned/)).toBeVisible();
  await expect(page.locator('tr', { hasText: ' to 20' })).toHaveCount(4);

  // An order is recorded at a lower price than now, so the open position shows a profit.
  await page.getByRole('button', { name: 'Buy order' }).click();
  await page.getByLabel('Price (44)').fill('1');
  await page.getByRole('button', { name: 'Record as filled' }).click();
  const ledger = page.getByRole('region', { name: 'Your ledger' });
  await expect(ledger.locator('tbody tr')).toContainText('Long 100');
  await expect(ledger.locator('tbody tr')).toContainText('+$');
  await page.reload();
  await expect(ledger.locator('tbody tr')).toContainText('Long 100');
  await ledger.getByRole('button', { name: 'Empty the ledger' }).click();
  await expect(ledger.locator('tbody tr')).toHaveCount(0);
  await ledger.getByRole('button', { name: 'Bring the ledger back' }).click();
  await expect(ledger.locator('tbody tr')).toHaveCount(1);
});
