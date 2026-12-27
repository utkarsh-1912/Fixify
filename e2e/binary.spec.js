import { test, expect } from './helpers';
import { PRESETS } from '../src/lib/binaryPresets';

const row = (page, name) => page.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) });
const details = (page) => page.locator('.ws-right');

test('a field is found from its bytes, and changed by value, by bytes and in the table', async ({ page }) => {
  await page.goto('/binary-decoder');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await page.locator('[data-byte="44"]').first().click(); // OrderQty starts at byte 44
  await expect(details(page).getByRole('heading', { name: 'OrderQty' })).toBeVisible();
  await expect(details(page)).toContainText('Byte 44 to 47');

  await details(page).getByLabel('Value').fill('250');
  await details(page).getByRole('button', { name: 'Set value' }).click();
  await expect(row(page, 'OrderQty')).toContainText('FA 00 00 00');
  await details(page).getByLabel('Bytes (hex)').fill('01 00');
  await details(page).getByRole('button', { name: 'Set bytes' }).click();
  await expect(details(page).getByRole('alert')).toContainText('takes 4 bytes');
  await details(page).getByLabel('Bytes (hex)').fill('07 00 00 00');
  await details(page).getByRole('button', { name: 'Set bytes' }).click();
  await expect(row(page, 'OrderQty')).toContainText('7');
  await page.getByRole('button', { name: 'Close details' }).click();

  await page.locator('[data-byte="48"]').first().dblclick();
  await page.getByLabel('Byte 48').fill('02');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Side')).toContainText('Sell (2)');

  await page.getByRole('button', { name: 'Edit values' }).click();
  await page.getByLabel('Price value').fill('lots');
  await page.getByRole('button', { name: 'Encode', exact: true }).click();
  await expect(page.getByLabel('Price value')).toHaveValue('lots'); // refused, and what was typed is still there
  await page.getByLabel('Price value').fill('999');
  await page.getByRole('button', { name: 'Encode', exact: true }).click();
  await expect(row(page, 'Price')).toContainText('999');

  await page.waitForTimeout(500);
  await page.reload();
  await expect(row(page, 'Price')).toContainText('999');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByText('Decode a binary message')).toBeVisible();
});

test('FAST shows its presence map; files, broken bytes and a wrong schema are explained', async ({ page }) => {
  await page.goto('/binary-decoder');
  await page.getByRole('button', { name: PRESETS.fast_opra.name }).click();
  const map = page.getByRole('region', { name: 'Presence map' });
  await expect(map.getByRole('listitem')).not.toHaveCount(0);
  // The same message with its number left out: it is counted up from the one before.
  await page.getByLabel('Message bytes (hex)').fill(PRESETS.fast_opra.payload.replace('F001CA87', 'D001CA'));
  await expect(row(page, 'MsgSeqNum').getByRole('cell').nth(2)).toHaveText('2');
  await map.getByRole('button', { name: 'One higher' }).click();
  await expect(row(page, 'MsgSeqNum').getByRole('cell').nth(2)).toHaveText('3');

  await page.getByRole('button', { name: PRESETS.fix_nos.name }).click();
  await expect(page.getByRole('region', { name: 'The same message as FIX' })).toContainText('ORD_1001');
  await page.getByLabel('Encoding').selectOption('sbe');
  await expect(page.getByRole('alert').first()).toContainText('does not contain a message');

  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByLabel('Binary file').setInputFiles({ name: 'dump.hex', mimeType: 'text/plain', buffer: Buffer.from(PRESETS.sbe_b3.payload.match(/../g).join(' ')) });
  await expect(page.getByLabel('Message bytes (hex)')).toHaveValue(PRESETS.sbe_b3.payload);
  await page.getByRole('button', { name: PRESETS.sbe_b3.name }).click();
  await expect(row(page, 'Symbol')).toContainText('WTRADE1');
  await page.getByLabel('Message bytes (hex)').fill('29 0');
  await expect(page.getByRole('alert').first()).toContainText('odd number of digits');
});
