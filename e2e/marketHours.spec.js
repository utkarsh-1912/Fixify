import { expect, test } from './helpers.js';

test('Market Hours: a shorter day in a later year than the build', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2027-12-24T03:30:00Z') });
  await page.goto('/market-hours');
  await page.getByRole('button', { name: /^Hong Kong.*In Session/ }).click();
  const details = page.locator('aside, section, div').filter({ hasText: 'Shorter days, local time' }).last();
  await expect(details).toBeVisible();
  await expect(page.getByText('09:30 to 12:00').first()).toBeVisible();
  await expect(page.getByText('Shorter day today').first()).toBeVisible();
  await expect(page.getByText('Closes 12:00').first()).toBeVisible();
  await expect(page.getByText('27 December 2027').first()).toBeVisible();
  await expect(page.getByText('© 2027')).toBeVisible();
  expect(errors).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});
