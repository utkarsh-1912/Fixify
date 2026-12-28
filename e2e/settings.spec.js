import { test, expect } from './helpers';

test('settings: theme, text size and clearing need no browser pop-ups', async ({ page }) => {
  await page.goto('/about');
  await page.evaluate(() => localStorage.setItem('fixify-kanban-tasks', '[]'));
  const open = () => page.getByRole('button', { name: /settings/i }).first().click();
  await open();
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await page.getByRole('button', { name: 'Larger text' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('body')).toHaveClass(/theme-dark/);
  expect(await page.evaluate(() => localStorage.getItem('fixify-font-scale'))).toBe('1.2');
  await open();
  await page.getByLabel('Import a backup').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":"b"}') });
  await expect(page.getByText('not a FIXify backup')).toBeVisible();
  await page.getByRole('button', { name: 'Clear saved data' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  expect(await page.evaluate(() => localStorage.getItem('fixify-kanban-tasks'))).toBe('[]');
  await page.getByRole('button', { name: 'Clear saved data' }).click();
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Delete all' }).click()]);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fixify-kanban-tasks'))).not.toBe('[]');
});
