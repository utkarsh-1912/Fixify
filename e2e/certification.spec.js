import fs from 'node:fs';
import { test, expect } from './helpers';

test('certification: results, own tests, the plan and the report', async ({ page }) => {
  await page.goto('/certification');
  await page.getByRole('button', { name: 'Load sample' }).click();
  const row = (id) => page.locator(`tr[data-test="${id}"]`);
  await expect(row('fill')).toContainText('Passed');
  await expect(row('replaced')).toContainText('Never answered');
  await row('cancelled').getByRole('button').click();
  const pane = page.getByRole('complementary', { name: 'Test' });
  await expect(pane.getByRole('region', { name: /^Message sent, line/ })).toContainText('OrigClOrdID');
  await expect(pane.getByRole('region', { name: /^Answer, line/ })).toContainText('ExecType');

  // A test that is no longer required leaves the failed count.
  const failed = page.getByRole('button', { name: /^Failed: / });
  await expect(failed).toHaveAccessibleName('Failed: 1');
  await row('replaced').getByRole('checkbox').uncheck();
  await expect(failed).toHaveAccessibleName('Failed: 0');

  await page.getByRole('button', { name: 'Add a test' }).click();
  const form = page.getByRole('dialog', { name: 'Add a test' });
  await form.getByLabel('Name').fill('IBM order is accepted');
  await form.getByLabel('Message sent').fill('IBM');
  await form.getByRole('button', { name: 'Add test' }).click();
  await expect(form.getByRole('alert')).toContainText('"IBM"');
  await form.getByLabel('Message sent').fill('35=D 55=IBM');
  await form.getByLabel('Expected answer').fill('35=8 39=0');
  await form.getByRole('button', { name: 'Add test' }).click();
  await expect(page.getByRole('row', { name: /IBM order is accepted/ })).toContainText('Passed');

  const [report] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Export$/ }).click()]);
  expect(fs.readFileSync(await report.path(), 'utf8')).toContain('IBM order is accepted');
  const [plan] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export this plan' }).click()]);
  const saved = fs.readFileSync(await plan.path());

  // Log and plan survive a reload; a plan can be loaded again, and a wrong file is refused.
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.getByRole('row', { name: /IBM order is accepted/ })).toContainText('Passed');
  await page.getByRole('row', { name: /IBM order is accepted/ }).getByRole('button').click();
  await page.getByRole('button', { name: 'Delete test' }).click();
  await expect(page.getByRole('row', { name: /IBM order is accepted/ })).toHaveCount(0);
  await page.getByLabel('Import a plan').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from('[1]') });
  await expect(page.getByText('not a certification plan')).toBeVisible();
  await page.getByLabel('Import a plan').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: saved });
  await expect(page.getByRole('row', { name: /IBM order is accepted/ })).toContainText('Passed');
  await expect(failed).toHaveAccessibleName('Failed: 0');
});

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
