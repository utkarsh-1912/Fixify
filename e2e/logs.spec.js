import { test, expect } from './helpers';

const fix = (type, seq, time, from, to, rest) => `8=FIX.4.4|9=100|35=${type}|34=${seq}|49=${from}|56=${to}|52=20260613-12:00:0${time}|${rest}|10=000|`;
const ORDER = fix('D', 1, '0.000', 'DESK', 'BROKER', '11=C1|55=AAPL|54=1|38=100');
const ACK = fix('8', 2, '1.000', 'BROKER', 'DESK', '11=C1|37=B1|17=E1|150=0|39=0|55=AAPL');
const FILL = fix('8', 3, '2.000', 'BROKER', 'DESK', '11=C1|37=B1|17=E2|150=F|39=2|55=AAPL|32=100|31=10');

/** The order is only in the desk's log, the fill only in the broker's, and both recorded the acknowledgement. */
const load = async (page) => {
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles([
    { name: 'desk.log', mimeType: '', buffer: Buffer.from([ORDER, ACK].join('\n')) },
    { name: 'broker.log', mimeType: '', buffer: Buffer.from([ACK, FILL].join('\n')) },
  ]);
  await expect(page.getByTitle('Remove broker.log')).toBeVisible();
  await page.getByRole('button', { name: 'Check and sort' }).click();
  await expect(page.getByText('Checksum errors').first()).toBeVisible();
};
const openOrder = async (page, view) => {
  await page.getByText(/^8=FIX.*35=D/).first().click();
  await page.getByRole('button', { name: view }).click();
};

test('an order recorded in two files is one timeline, and can be split by file', async ({ page }) => {
  await load(page);
  await openOrder(page, 'Sequence flow');
  const messages = page.getByRole('group', { name: 'Sequence of messages' }).getByRole('button');
  await expect(messages).toHaveCount(3); // the acknowledgement both files hold is shown once
  await page.getByLabel('Files', { exact: true }).selectOption({ label: 'B: broker.log' });
  await expect(messages).toHaveCount(2);
  await page.getByRole('button', { name: 'Expand sequence flow' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sequence flow' });
  await expect(dialog.getByRole('group', { name: 'Sequence of messages' }).getByRole('button')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

for (const sharing of ['false', 'true']) {
  test(`file names survive a reload with workspace sharing ${sharing === 'true' ? 'on' : 'off'}`, async ({ page }) => {
    await page.addInitScript((on) => localStorage.setItem('fixify_workspace_sharing_enabled', on), sharing);
    await load(page);
    await page.waitForTimeout(800); // the save is delayed a little
    await page.reload();
    const names = page.getByRole('complementary', { name: 'Input' });
    await expect(names.getByText('desk.log')).toBeVisible();
    await expect(names.getByText('broker.log')).toBeVisible();
  });
}

test('pop-ups fill a phone, with the close button top right', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/latency');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await page.getByRole('button', { name: /expand/i }).first().click();
  const dialog = await page.locator('.fx-dialog').boundingBox();
  const close = await page.getByRole('dialog').getByRole('button', { name: 'Close' }).boundingBox();
  expect(dialog.width).toBe(390);
  expect(close.x + close.width).toBeGreaterThan(360);
  expect(close.y - dialog.y).toBeLessThan(24);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
