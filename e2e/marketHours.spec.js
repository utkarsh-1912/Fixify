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

test('Market Hours: date, filters, zoom, and a saved timezone that browsers do not know', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fixify-mh-displayTimezone', 'Europe/Frankfurt'));
  await page.clock.install({ time: new Date('2027-01-26T05:00:00Z') }); // Republic Day in India
  await page.goto('/market-hours');
  await expect(page.getByLabel('Timezone')).toHaveValue('Europe/Berlin');
  await expect(page.getByText('Tuesday 26 January 2027')).toBeVisible();
  await expect(page.getByRole('button', { name: 'BSE', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'BSE', exact: true }).click();
  await expect(page.getByText('XBOM')).toBeVisible();
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: /^Open now/ }).click();
  await expect(page.getByRole('button', { name: /^BSE \(Bombay/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Tokyo Stock Exchange/ })).toBeVisible();
  await page.getByRole('button', { name: /^Open now/ }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeEnabled();
  await page.getByRole('button', { name: 'Reset the view' }).click();
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
});
