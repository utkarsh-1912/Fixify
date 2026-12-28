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
