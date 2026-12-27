import { test, expect } from '@playwright/test';

test('missing fills: the sample shows what was not booked, and both sides of a match', async ({ page }) => {
  await page.goto('/missing-fills');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByLabel('Execution ID', { exact: true })).toHaveValue('ExecID');
  await page.getByRole('button', { name: 'Find missing fills' }).click();
  const results = page.getByRole('region', { name: 'Results' });
  await results.getByRole('button', { name: /^Matched/ }).click();
  await results.getByRole('button', { name: 'EXEC_1001' }).click();
  await expect(page.getByRole('region', { name: 'Both sides' })).toContainText('AAPL');
  await results.getByRole('searchbox').fill('nothing like this');
  await expect(results).toContainText('Nothing matches this search.');

  // The log, the blotter, its columns and the settings are still there after a reload.
  await page.getByLabel(/^Times may differ by/).selectOption('60');
  await page.getByLabel('Market', { exact: true }).selectOption('Side');
  await page.reload();
  await expect(page.getByRole('region', { name: 'FIX log' })).toContainText('Sample log');
  await expect(page.getByRole('region', { name: 'Blotter', exact: true })).toContainText('4 rows');
  await expect(page.getByLabel(/^Times may differ by/)).toHaveValue('60');
  await expect(page.getByLabel('Market', { exact: true })).toHaveValue('Side');
});

test('multi-hop: an order is traced, a hop can be renamed and called slow', async ({ page }) => {
  await page.goto('/correlation');
  await page.getByRole('button', { name: 'See an example' }).click();
  const orders = page.getByRole('region', { name: 'Orders' });
  await orders.getByRole('button', { name: 'CLORD_9912A' }).click();
  await expect(page.getByRole('region', { name: 'Hops' }).last()).toContainText('4 ms later');
  await page.getByTitle('Show all fields').first().click();
  await expect(page.getByRole('dialog')).toContainText('CLIENT_ABC');
  await page.keyboard.press('Escape');
  await expect(orders).toContainText('Complete');
  await page.getByLabel('A hop is slow after (ms)').fill('3');
  await expect(orders.getByRole('row', { name: /CLORD_9912A/ })).toContainText('Slow');
  await page.getByLabel(/^Name for/).first().fill('Front door');
  await page.reload();
  await expect(page.getByLabel(/^Name for/).first()).toHaveValue('Front door');
  await expect(page.getByLabel('A hop is slow after (ms)')).toHaveValue('3');
});

test('multi-hop: messages without a shared ID can be linked and unlinked', async ({ page }) => {
  const line = (from, to, id, ms) => `8=FIX.4.4|35=D|34=1|49=${from}|56=${to}|52=20260623-10:00:00.${ms}|11=${id}|55=MSFT|10=000|`;
  await page.goto('/correlation');
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByPlaceholder(/Paste one log/).fill([line('CLIENT', 'GW', 'A1', 120), line('GW', 'OMS', 'Z9', 124)].join('\n'));
  await page.getByRole('button', { name: 'Trace orders' }).click();
  await expect(page.getByRole('button', { name: 'Incomplete: 2' })).toBeVisible();
  await page.getByTitle('Link two messages by hand').click();
  await page.getByRole('region', { name: 'First message' }).getByRole('button', { name: /A1/ }).click();
  await page.getByRole('region', { name: 'Second message' }).getByRole('button', { name: /Z9/ }).click();
  await page.getByRole('button', { name: 'Link these messages' }).click();
  await expect(page.getByRole('region', { name: 'Links made by hand' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Orders: 1', includeHidden: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove this link' }).click();
  await expect(page.getByRole('button', { name: 'Orders: 2', includeHidden: true })).toHaveCount(1);
});

test('sanitizer: stand-ins need a secret and stay the same for the same value', async ({ page }) => {
  await page.goto('/log-sanitizer');
  await page.getByRole('button', { name: 'See an example' }).click();
  const go = page.getByRole('button', { name: 'Sanitize', exact: true });
  await expect(go).toBeInViewport();
  await page.getByRole('button', { name: 'Stand-ins' }).click();
  await expect(go).toBeDisabled();
  await page.getByLabel(/^Secret/).fill('test only');
  await go.click();
  const text = await page.getByRole('region', { name: 'Sanitized log' }).locator('pre').innerText();
  expect(text).not.toContain('SENDER_A');
  const senders = [...text.matchAll(/49=(\w+)/g)].map((m) => m[1]);
  expect(senders).toHaveLength(2);
  expect(senders[0]).toBe(senders[1]);
});

for (const route of ['/missing-fills', '/correlation']) {
  test(`${route}: a sample loaded before the saved log was read is kept`, async ({ page }) => {
    // Reading the saved log is held back, as on a slow computer.
    await page.addInitScript(() => {
      const open = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        const request = open(...args);
        let handler = null;
        Object.defineProperty(request, 'onsuccess', { set: (f) => { handler = f; }, get: () => handler });
        request.addEventListener('success', (e) => setTimeout(() => handler?.call(request, e), 1500));
        return request;
      };
    });
    await page.goto(route);
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(page.getByText('Sample log').first()).toBeVisible();
    await page.waitForTimeout(2500);
    await expect(page.getByText('Sample log').first()).toBeVisible();
  });
}
