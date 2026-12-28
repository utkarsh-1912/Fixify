import { test, expect } from '@playwright/test';

test('live feed: messages arrive, a search that finds nothing is fine, and settings stay', async ({ page }) => {
  test.slow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/live-streaming');
  await page.getByLabel('Messages slower than (ms)').fill('1');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const list = page.getByRole('region', { name: 'Messages' });
  await expect(list.locator('tbody tr')).toHaveCount(3, { timeout: 20000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  const names = list.locator('tbody td:nth-child(3)');
  expect(await names.evaluateAll((cells) => cells.every((c) => c.getBoundingClientRect().height < 42))).toBe(true); // one line each
  await expect(page.getByText('1 ms limit')).toBeVisible();
  await list.getByRole('button', { name: /^Alerts only/ }).click();
  await expect(list.getByRole('button', { name: /^Alerts only/ })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: /^Alerts only/ }).click();
  await list.getByRole('searchbox').fill('zzz');
  await expect(list).toContainText('No message matches.');
  await list.getByRole('searchbox').fill('');
  await list.locator('tbody tr').first().click();
  await expect(page.getByRole('region', { name: 'Raw message' })).toContainText('8=FIX');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status').first()).toHaveText('Not connected');
  await page.reload();
  await expect(page.getByLabel('Messages slower than (ms)')).toHaveValue('1');
  expect(errors).toEqual([]);
});

test('live feed: a server that is not there is explained', async ({ page }) => {
  await page.goto('/live-streaming');
  await page.getByRole('button', { name: 'WebSocket' }).click();
  await page.getByLabel('Address').fill('ws://localhost:9');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Source' }).getByRole('alert')).toContainText('No connection to');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
});

test('a custom dictionary names tags in the FIX Dictionary, and can be removed', async ({ page }) => {
  await page.goto('/custom-dialect');
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByLabel('Dictionary XML').fill('<fix><fields></fields></fix>');
  await page.getByRole('button', { name: 'Use this dictionary' }).click();
  await expect(page.getByRole('alert').first()).toContainText('No <field> entries');
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.getByRole('region', { name: /^Fields/ })).toContainText('AlgoFamily');
  await page.getByRole('link', { name: 'Open the FIX Dictionary' }).click();
  await page.getByLabel('FIX version').selectOption({ label: 'Your dictionary (FIX.4.4-custom)' });
  await expect(page.getByRole('region', { name: /fields/ })).toContainText('DeskCode');
  await page.goto('/custom-dialect');
  await page.getByRole('button', { name: 'Remove this dictionary' }).click();
  await expect(page.getByText('No dictionary loaded')).toBeVisible();
});

test('the dictionary finds fields by the words of their values', async ({ page }) => {
  await page.goto('/fixtags');
  await page.keyboard.press('Control+f');
  await expect(page.getByLabel('Find a field')).toBeFocused();
  await page.getByLabel('Find a field').fill('partially filled');
  const fields = page.getByRole('region', { name: /fields/ });
  await fields.getByRole('button', { name: 'OrdStatus', exact: true }).click();
  await expect(page.getByText(/current status of/i).first()).toBeVisible();
  await page.keyboard.press('Escape');
});
