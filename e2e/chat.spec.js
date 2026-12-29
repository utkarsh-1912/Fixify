import { expect, test } from './helpers.js';

test('Chat: a made-up room, the passphrase count, and moving to another room', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByRole('button', { name: 'Reset' })).toBeDisabled();
  await page.getByLabel('Your name').fill('Ana');
  await expect(page.getByRole('button', { name: 'Reset' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make up a new room name' }).click();
  await expect(page.getByLabel('Room', { exact: true })).toHaveValue(/^room-[a-z2-9]{8}$/);
  const count = page.getByTestId('passphrase-length');
  await page.getByLabel('Room passphrase').fill('short');
  await expect(count).toHaveText('5/8');
  await expect(page.getByRole('button', { name: 'Join room' })).toBeDisabled();
  await page.getByLabel('Room passphrase').fill('first passphrase');
  await expect(count).toHaveText('8/8');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page).toHaveURL(/\/chat\/room-/);
  await expect(page.getByRole('button', { name: 'Copy invite link' })).toBeVisible();

  const other = `e2e-c-${Date.now()}`;
  await page.getByRole('button', { name: 'Join or create a room' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Room', { exact: true }).fill(other);
  await dialog.getByLabel('Room passphrase').fill('second passphrase');
  await dialog.getByRole('button', { name: 'Join room' }).click();
  await expect(page).toHaveURL(new RegExp(`/chat/${other}$`));
  await page.getByRole('textbox', { name: 'Message' }).fill('hello there');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('log').getByText('hello there')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('fixify-chat-secretKey'))).toBe('second passphrase');
  await page.reload(); // still readable, so it was sent with the new passphrase
  await expect(page.getByRole('log').getByText('hello there')).toBeVisible();
});

test('Chat: FIX messages are masked and decoded', async ({ page }) => {
  const room = `e2e-fix-${Date.now()}`;
  await page.goto(`/chat/${room}`);
  await page.getByLabel('Your name').fill('Ana');
  await page.getByLabel('Room passphrase').fill('first passphrase');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page).toHaveTitle(`#${room} - FIXify Team Chat`);

  const box = page.getByRole('textbox', { name: 'Message' });
  await box.fill('8=FIX.4.4|9=5|35=D|1=ACC77|55=MSFT|54=1|10=000|');
  await expect(page.getByText('FIX message found')).toBeVisible();
  await page.getByRole('button', { name: 'Mask passwords and accounts' }).click();
  await expect(box).toHaveValue(/\|1=\[MASKED\]\|55=MSFT\|/);
  await box.press('Enter');
  const log = page.getByRole('log');
  const stored = page.waitForResponse((r) => r.url().includes('/chat/api/messages?') && r.ok());
  await log.getByText(/New Order Single, 7 fields/).click();
  await stored; // the server's copy takes the place of the one just written, and the table stays open
  await expect(log.getByRole('row', { name: /55 Symbol MSFT/ })).toBeVisible();
  await box.fill('see\n```\nresend 1-9\n```');
  await box.press('Enter');
  await expect(log.locator('pre')).toHaveText('resend 1-9');
});

test('Chat: two people meet with a made-up passphrase, and a wrong one can be put right', async ({ page, browser }) => {
  const room = `e2e-two-${Date.now()}`;
  await page.goto(`/chat/${room}`);
  await page.getByLabel('Your name').fill('Ana');
  await page.getByRole('button', { name: 'Make up a passphrase' }).click();
  const key = await page.getByLabel('Room passphrase').inputValue();
  expect(key).toMatch(/^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
  await page.getByRole('button', { name: 'Join room' }).click();
  await page.getByRole('textbox', { name: 'Message' }).fill('hello Ben');
  await page.keyboard.press('Enter');

  // Ben was in another room before. Its passphrase must not be used here without saying so.
  const context = await browser.newContext();
  const ben = await context.newPage();
  await ben.goto(`/chat/${room}-old`);
  await ben.getByLabel('Your name').fill('Ben');
  await ben.getByLabel('Room passphrase').fill('some other room');
  await ben.getByRole('button', { name: 'Join room' }).click();
  await expect(ben.getByRole('button', { name: 'Copy invite link' })).toBeVisible();
  await ben.goto(`/chat/${room}`);
  await expect(ben.getByLabel('Room passphrase')).toHaveValue('');

  await ben.getByLabel('Room passphrase').fill('not the right one');
  await ben.getByRole('button', { name: 'Join room' }).click();
  await expect(ben.getByText('1 message was written with another passphrase')).toBeVisible();
  await ben.getByRole('button', { name: 'Enter the passphrase' }).click();
  await ben.getByRole('dialog').getByLabel('Room passphrase').fill(key);
  await ben.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(ben.getByRole('log').getByText('hello Ben')).toBeVisible();
  await ben.getByRole('textbox', { name: 'Message' }).fill('hello Ana');
  await ben.keyboard.press('Enter');
  await expect(page.getByRole('log').getByText('hello Ana')).toBeVisible();

  // Going back to the first room uses that room's own passphrase again.
  await ben.getByRole('button', { name: `${room}-old`, exact: true }).click();
  await expect(ben).toHaveURL(new RegExp(`${room}-old$`));
  await ben.getByRole('button', { name: 'Room passphrase' }).click();
  await expect(ben.getByRole('dialog').getByLabel('Room passphrase')).toHaveValue('some other room');
  await context.close();
});
