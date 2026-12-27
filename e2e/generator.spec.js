import { readFile } from 'node:fs/promises';
import { test, expect } from './helpers';

test('any message type can be built, checked and broken on purpose', async ({ page }) => {
  await page.goto('/payload-generator');
  const output = page.getByTestId('output');
  await page.getByRole('button', { name: 'Pipe (|)' }).click();
  await expect(output).toContainText('|35=D|49=CLIENT|56=SERVER|');
  await expect(output).toContainText('|55=AAPL|');
  await expect(page.getByText('Required fields, values and formats are all correct.')).toBeVisible();

  await page.getByRole('textbox', { name: 'OrderQty (38)' }).fill('ten');
  await expect(page.getByText('OrderQty (38) must be a number.')).toBeVisible();
  await page.getByRole('textbox', { name: 'OrderQty (38)' }).fill('250');
  await page.getByLabel('Add an optional field').selectOption('1');
  await expect(output).toContainText('|38=250|');
  await expect(output).toContainText('|1=ACC-1|');

  await page.getByLabel('Kind of error').selectOption('missing');
  await expect(page.getByText(/Reject with reason 1/)).toBeVisible();
  await page.getByLabel('Kind of error').selectOption('');

  await page.getByLabel('FIX version').selectOption('FIX.4.2');
  await expect(output).toContainText('8=FIX.4.2|');
  await expect(output).toContainText('|38=250|');

  await page.getByLabel(/^Message type/).selectOption('V');
  await page.getByRole('button', { name: 'Add entry' }).last().click();
  await expect(output).toContainText('|146=2|55=AAPL|55=AAPL|');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByLabel('FIX version')).toHaveValue('FIX.4.4');
});

test('a scenario lists both sides and downloads as a log', async ({ page }) => {
  await page.goto('/payload-generator');
  await page.getByRole('button', { name: 'Scenario' }).click();
  await expect(page.getByText('All 4 messages pass the checks.')).toBeVisible();
  await page.getByRole('button', { name: 'Partly filled' }).click();
  await expect(page.getByRole('region', { name: 'Raw message' })).toContainText('|39=1|');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download log' }).click();
  const log = await readFile(await (await waiting).path(), 'utf8');
  expect(log.trim().split('\n')).toHaveLength(4);
  await page.getByLabel('Quantity').fill('1');
  await expect(page.getByText('The quantity must be a whole number of at least 2.').first()).toBeVisible();
});
