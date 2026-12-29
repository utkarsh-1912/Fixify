import { test as plain } from '@playwright/test';
import { test, expect, tradeLog } from './helpers';
import { PRESETS } from '../src/lib/binaryPresets.js';

test('main page processes a pasted log', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByPlaceholder(/Paste raw FIX logs/).fill(tradeLog());
  await page.getByRole('button', { name: 'Check and sort' }).click();
  await expect(page.getByText('Checksum errors').first()).toBeVisible();
  await expect(page.getByText('AAPL').first()).toBeVisible();
});

for (const [name, delimiter] of [['pipe', '|'], ['SOH', '\x01']]) {
  test(`latency measures a ${name} log in its worker`, async ({ page }) => {
    test.setTimeout(90_000);
    // Seeded the way the main page saves it. A crashed worker logs an error, which fails the test.
    await page.addInitScript((log) => localStorage.setItem('fixify-logs-pastedText', log), tradeLog(delimiter));
    await page.goto('/latency');
    await page.getByRole('button', { name: 'Use loaded log' }).click();
    await expect(page.getByText('2.220 ms').first()).toBeVisible({ timeout: 45_000 }); // hop: tag 60 - tag 52. The worker's file can load slowly on a busy machine
    await expect(page.getByText('6.430 ms').first()).toBeVisible(); // round trip
  });
}

for (const route of ['/latency', '/security-auditor', '/correlation', '/missing-fills', '/log-sanitizer']) {
  test(`${route} warns when the saved log is incomplete, and only then`, async ({ page }) => {
    const save = (contentTruncated) =>
      page.evaluate((cut) => localStorage.setItem('fixify-logs-files', JSON.stringify([{ name: 'big.log', content: '8=FIX', contentTruncated: cut }])), contentTruncated);
    await page.goto('/about');
    await save(true);
    await page.goto(route);
    await expect(page.getByText('Saved log is incomplete.')).toBeVisible();
    await save(false);
    await page.reload();
    await page.waitForTimeout(500);
    await expect(page.getByText('Saved log is incomplete.')).toHaveCount(0);
  });
}

test('flowchart opens cleanly with a saved log and offers to load it', async ({ page }) => {
  // Regression: storage was read while rendering, so the server and client HTML differed.
  await page.addInitScript((log) => localStorage.setItem('fixify-logs-pastedText', log), tradeLog());
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.goto('/flowchart');
  await page.getByRole('button', { name: 'Use loaded log' }).click();
  await expect(page.getByRole('list', { name: 'Messages' }).getByRole('listitem')).toHaveCount(2); // regression: every import threw
});

test('compare shows the fields that differ', async ({ page }) => {
  const [first, second] = tradeLog().split('\n');
  await page.goto('/compare');
  await page.locator('textarea').nth(0).fill(first);
  await page.locator('textarea').nth(1).fill(second);
  await page.getByTitle('Run Comparison').click();
  await expect(page.getByText('20260613-12:00:00.106550').last()).toBeVisible();
});

test('sanitizer removes party names from its output', async ({ page }) => {
  await page.goto('/log-sanitizer');
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByPlaceholder('Paste FIX messages, one per line…').fill(tradeLog());
  await page.getByRole('button', { name: 'Use this log' }).click();
  const maskParties = page.getByRole('checkbox', { name: /^Firms and users/ });
  await maskParties.check();
  await page.getByRole('button', { name: 'Sanitize', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Sanitized log' })).toBeVisible();
  const output = page.locator('pre, textarea[readonly]').filter({ hasText: '8=FIX.4.4' }).first();
  await expect(output).toContainText('55=AAPL');
  await expect(output).not.toContainText('BANKA');
});

test('binary decoder decodes an SBE message', async ({ page }) => {
  await page.goto('/binary-decoder');
  await page.getByLabel('Message bytes (hex)').fill(PRESETS.sbe_cme.payload);
  await page.getByLabel('Schema (XML)').fill(PRESETS.sbe_cme.schema);
  await page.getByRole('button', { name: 'Decode', exact: true }).first().click();
  await expect(page.getByText('No problems')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'ClOrdID' })).toBeVisible();
});

test('chat stores only ciphertext on the server', async ({ page }) => {
  const room = `e2e-${Date.now()}`;
  await page.goto('/chat');
  await page.getByPlaceholder('e.g. Jamie').fill('tester');
  await page.getByPlaceholder('e.g. general').fill(room);
  await page.getByPlaceholder(/Secret key/).fill('correct horse battery');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page).toHaveURL(new RegExp(`/chat/${room}`));
  const input = page.getByPlaceholder(/message/i).last();
  await input.fill('hello from e2e');
  await input.press('Enter');
  await expect(page.getByText('hello from e2e')).toBeVisible();
  const stored = async () => (await page.request.get(`/chat/api/messages?roomId=${room}`)).text();
  await expect.poll(stored).toContain('v2.'); // the message has arrived, so the next line means something
  expect(await stored()).not.toContain('hello from e2e');
});

// Plain Playwright: the refused message is a console error on purpose.
plain('chat keeps a message that could not be sent, and asks before replacing your data', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fixify-custom-dialect', JSON.stringify({ version: 'FIX.4.4-custom', fields: [{ tag: 5001, name: 'DeskCode', type: 'STRING' }], messages: [] }));
  });
  const room = `e2e-b-${Date.now()}`;
  await page.goto(`/chat/${room}`);
  await page.getByLabel('Your name').fill('tester');
  await page.getByLabel('Room passphrase').fill('correct horse battery');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByRole('status').first()).toHaveText('Connected');

  let refuse = true;
  await page.route('**/chat/api/messages', (route) => (refuse && route.request().method() === 'POST' ? route.fulfill({ status: 503, json: { error: 'Too many active rooms' } }) : route.continue()));
  const log = page.getByRole('log');
  await page.getByRole('textbox', { name: 'Message' }).fill('8=FIX.4.4|35=0|34=1|10=000|');
  await page.keyboard.press('Enter');
  await expect(log.getByRole('alert')).toContainText('Not sent. Too many active rooms');
  refuse = false;
  await log.getByRole('button', { name: 'Try again' }).click();
  await expect(log.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Share parts of your workspace' }).click();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await log.getByRole('button', { name: 'Use these here' }).click();
  await page.getByRole('button', { name: 'Replace mine' }).click();
  await log.getByRole('button', { name: 'Bring my own data back' }).click();
  await expect(log.getByRole('button', { name: 'Use these here' })).toBeVisible();
});

test('the shared loading box takes a file, a sample and pasted text, and explains bad input', async ({ page }) => {
  await page.goto('/latency');
  const box = page.getByRole('region', { name: 'Log', exact: true });
  await expect(box.getByRole('button', { name: 'Use loaded log' })).toHaveCount(0); // nothing is loaded yet
  await box.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(box.getByRole('alert')).toContainText('"photo.png" is not supported');
  await box.locator('input[type=file]').setInputFiles({ name: 'desk.log', mimeType: 'text/plain', buffer: Buffer.from(tradeLog()) });
  await expect(box).toContainText('desk.log');
  await expect(box).toContainText('2 messages');
  await expect(page.getByText('6.430 ms').first()).toBeVisible();

  await box.getByRole('button', { name: 'Change' }).click();
  await box.getByRole('button', { name: 'Load sample' }).click();
  await expect(box).toContainText('12 messages');

  await box.getByRole('button', { name: 'Change' }).click();
  await box.getByRole('button', { name: 'Paste' }).click();
  await box.getByRole('textbox').fill('not a fix log');
  await box.getByRole('button', { name: 'Analyze' }).click();
  await expect(page.getByText('No FIX messages were found')).toBeVisible();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(box.getByRole('button', { name: 'Load sample' })).toBeVisible();
});
