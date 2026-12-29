import fs from 'node:fs';
import { test, expect } from './helpers';

const ORDER = '8=FIX.4.4|9=5|35=D|11=ORD_9910|1=ACC77|55=AAPL|10=000|';
const add = async (page, name, body) => {
  await page.getByLabel('Files to share').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
  await expect(page.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
};
/** A second device: its own storage and its own identity. */
const device = async (browser, baseURL) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  return { page, problems };
};
const saved = async (page, name) => {
  const item = page.getByRole('region', { name: 'Received' }).getByRole('listitem').filter({ hasText: name });
  const [download] = await Promise.all([page.waitForEvent('download'), item.getByRole('button', { name: 'Save' }).click()]);
  return fs.readFileSync(await download.path());
};

test('two devices connect after approval and exchange files both ways', async ({ page, browser, baseURL }) => {
  test.slow(); // two browsers and a 9 MB file
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Start a room' }).last().click();
  const code = await page.getByTestId('room-code').textContent();

  const { page: other, problems } = await device(browser, baseURL);
  await other.goto(`/fixdrop#room=${code.replace('-', '')}`);
  const number = await other.getByRole('status').getByText(/^\d{4}$/).textContent();
  expect(other.url()).not.toContain('room=');
  await expect(page.getByText(number)).toBeVisible();
  await expect(other.getByText('Joined room')).toBeVisible();

  const big = Buffer.alloc(9 * 1024 * 1024 + 77, 'market data ');
  await add(page, 'capture.pcap', big);
  await add(page, 'session.log', ORDER);
  await expect(page.getByText('1 field masked')).toBeVisible();
  await expect(other.getByText('capture.pcap')).toHaveCount(0); // nothing reaches a device before it is let in
  await page.getByRole('button', { name: 'Let in' }).click();
  await page.getByRole('button', { name: 'Send 2 items' }).click({ timeout: 30_000 });

  const transfers = other.getByRole('region', { name: 'Transfers' });
  await transfers.getByRole('listitem', { name: 'capture.pcap' }).getByRole('button', { name: 'Accept' }).click();
  await transfers.getByRole('listitem', { name: 'session.log' }).getByRole('button', { name: 'Accept' }).click();
  await expect(transfers.getByText('Received and verified')).toHaveCount(2);
  await expect(page.getByText('Delivered and verified')).toHaveCount(2);
  expect(Buffer.compare(await saved(other, 'capture.pcap'), big)).toBe(0);
  const log = (await saved(other, 'session.log')).toString();
  expect(log).toContain('|11=ORD_9910|1=[MASKED]|55=AAPL|');

  await page.getByLabel('Accept files without asking').check();
  await other.getByRole('button', { name: 'Text', exact: true }).click();
  await other.getByLabel('Text to share').fill('thanks');
  await other.getByRole('button', { name: 'Send 1 item' }).click();
  await expect(page.getByRole('region', { name: 'Received' }).getByText('thanks')).toBeVisible();

  await page.getByRole('button', { name: 'Transfer history' }).click();
  await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'End room' }).click();
  await expect(other.getByText(/closed the room|room has ended/)).toBeVisible();
  expect(problems).toEqual([]);
});

test('a device that joins later is offered what was shared, and text needs no accepting', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000); // three devices, each let in by hand
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Start a room' }).last().click();
  const code = await page.getByTestId('room-code').textContent();
  await add(page, 'early.bin', 'shared before anyone came');
  await page.getByRole('button', { name: 'Send 1 item' }).click();
  await expect(page.getByRole('region', { name: 'Shared in this room' }).getByText('early.bin')).toBeVisible();

  const enter = async () => {
    const { page: other } = await device(browser, baseURL);
    await other.goto(`/fixdrop#room=${code}`);
    await page.getByRole('button', { name: 'Let in' }).click({ timeout: 30_000 });
    await other.getByRole('listitem', { name: 'early.bin' }).getByRole('button', { name: 'Accept' }).click({ timeout: 30_000 });
    return other;
  };
  const one = await enter();
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByLabel('Text to share').fill('hello room');
  await page.getByRole('button', { name: 'Send 1 item' }).click();
  await expect(one.getByRole('region', { name: 'Received' }).getByText('hello room')).toBeVisible();

  const two = await enter();
  await expect(two.getByRole('region', { name: 'Received' }).getByText('hello room')).toBeVisible();
  expect((await saved(two, 'early.bin')).toString()).toBe('shared before anyone came');

  // What one device sends to the room's owner can be passed on to the others.
  await one.getByRole('button', { name: 'Text', exact: true }).click();
  await one.getByLabel('Text to share').fill('from device one');
  await one.getByRole('button', { name: 'Send 1 item' }).click();
  const received = page.getByRole('region', { name: 'Received' });
  await expect(received.getByText('from device one')).toBeVisible();
  await received.getByRole('button', { name: /with the room/ }).click();
  await expect(two.getByText('from device one')).toBeVisible();
  await expect(one.getByRole('region', { name: 'Received' }).getByText('from device one')).toHaveCount(0);
});

test('a refused device gets nothing, and a wrong code says so', async ({ page, browser, baseURL }) => {
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Start a room' }).last().click();
  const code = await page.getByTestId('room-code').textContent();
  const { page: other } = await device(browser, baseURL);
  await other.goto('/fixdrop');
  await other.getByRole('button', { name: 'Join', exact: true }).click();
  await other.getByLabel('Code from the other device').fill('00000-00000');
  await other.getByRole('button', { name: 'Join room' }).click();
  await expect(other.getByText(/no open room with this code/)).toBeVisible();
  await other.getByLabel('Code from the other device').fill(code.toLowerCase());
  await other.getByRole('button', { name: 'Join room' }).click();
  await page.getByRole('button', { name: 'Refuse' }).click();
  await expect(other.getByText('The other device did not let you in.')).toBeVisible();
});

test('a link works again and again until it expires', async ({ page, browser, baseURL }) => {
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Secure link' }).click();
  await expect(page.getByText('Links are lost if the server restarts before then.')).toBeVisible();
  await add(page, 'plan.txt', 'the plan');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByRole('textbox', { name: 'Secure link' }).inputValue();
  for (let i = 0; i < 2; i++) {
    const { page: other } = await device(browser, baseURL);
    await other.goto(url);
    await other.getByRole('button', { name: 'Collect' }).click();
    expect((await saved(other, 'plan.txt')).toString()).toBe('the plan');
  }
  await page.getByRole('button', { name: 'Refresh links' }).click();
  await expect(page.getByText(/Collected 2 times/)).toBeVisible();
});

test('a secure link with a passcode is collected once and never shows the server its contents', async ({ page, browser, baseURL }) => {
  const bodies = [];
  page.on('request', (r) => r.method() === 'PUT' && bodies.push(r.url() + r.postDataBuffer()?.toString('latin1')));
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Secure link' }).click();
  await add(page, 'plan.txt', 'the secret plan');
  await page.getByLabel('Passcode (optional)').fill('desk 42');
  await page.getByLabel('Can be collected').selectOption('once');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByRole('textbox', { name: 'Secure link' }).inputValue();
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toMatch(/secret plan|plan\.txt|desk/);
  expect(bodies[0]).not.toContain(url.split('.').pop());

  const { page: other } = await device(browser, baseURL);
  await other.goto(url);
  await other.getByLabel('Passcode', { exact: true }).fill('wrong');
  await other.getByRole('button', { name: 'Collect' }).click();
  await expect(other.getByText(/9 tries left/)).toBeVisible();
  await other.getByLabel('Passcode', { exact: true }).fill('desk 42');
  await other.getByRole('button', { name: 'Collect' }).click();
  expect((await saved(other, 'plan.txt')).toString()).toBe('the secret plan');

  await page.getByRole('button', { name: 'Refresh links' }).click();
  await expect(page.getByText(/Collected 1 of 1/)).toBeVisible();
  const { page: late } = await device(browser, baseURL);
  await late.goto(url);
  await expect(late.getByText('This link has already been used.')).toBeVisible();
});

test('an encrypted file opens again only with its passphrase', async ({ page }) => {
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Encrypted file' }).click();
  await add(page, 'notes.md', '# notes');
  await page.getByLabel(/^Passphrase, at least/).fill('correct horse');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save encrypted file' }).click()]);
  const sealed = fs.readFileSync(await download.path());
  expect(sealed.toString('latin1')).not.toContain('notes');
  await page.getByLabel('Encrypted file', { exact: true }).setInputFiles({ name: 'x.fixdrop', mimeType: 'application/octet-stream', buffer: sealed });
  await page.getByLabel('Passphrase for x.fixdrop').fill('wrong one');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByText(/passphrase is wrong/)).toBeVisible();
  await page.getByLabel('Passphrase for x.fixdrop').fill('correct horse');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  expect((await saved(page, 'notes.md')).toString()).toBe('# notes');
});

test('on a phone, a room link opens at the number to show', async ({ page, browser, baseURL }) => {
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'Start a room' }).last().click();
  const code = await page.getByTestId('room-code').textContent();
  const { page: phone } = await device(browser, baseURL);
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`/fixdrop#room=${code}`);
  await expect(phone.getByText(/Ask the other device to let you in/)).toBeInViewport();
});

test('items added first go into the new room, and masking can be previewed', async ({ page, browser, baseURL }) => {
  test.slow();
  await page.goto('/fixdrop');
  await expect(page.getByText('Ready for direct transfer')).toBeVisible();
  await add(page, 'session.log', ORDER);
  await page.getByRole('button', { name: 'All identities' }).click();
  await page.getByRole('button', { name: 'About masking' }).click();
  await expect(page.getByRole('dialog').getByRole('row', { name: /1 Account ACC77 \[MASKED\]/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /11 ClOrdID ORD_9910 \[MASKED\]/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Start a room with 1 item' }).click();
  await expect(page.getByRole('region', { name: 'Shared in this room' }).getByText('session.log')).toBeVisible();
  const code = await page.getByTestId('room-code').textContent();
  const { page: other } = await device(browser, baseURL);
  await other.goto(`/fixdrop#room=${code}`);
  await expect(page.getByRole('button', { name: 'Let in' })).toBeVisible();
  await expect(other.getByText('session.log')).toHaveCount(0);
  await page.getByRole('button', { name: 'Let in' }).click();
  await expect(other.getByRole('region', { name: 'Transfers' }).getByText('session.log')).toBeVisible();
});

test('the old address and its PIN links lead here', async ({ page }) => {
  await page.goto('/airshare?pin=7492');
  await expect(page).toHaveURL(/\/fixdrop/);
  await expect(page.getByText(/old PIN link/)).toBeVisible();
});

test('FixDrop: sections fold away and stay folded, and the masking switch stays in view', async ({ page }) => {
  await page.goto('/fixdrop');
  const mask = page.getByRole('region', { name: 'Mask FIX fields' });
  const fold = (name) => page.getByRole('button', { name, exact: true });
  await fold('Mask FIX fields').click();
  await expect(mask.getByLabel('Prices')).toBeHidden();
  await expect(mask.getByRole('checkbox', { name: 'Mask FIX fields' })).toBeChecked();
  await fold('How it works').click();
  await expect(page.getByText('Let the other device in')).toBeHidden();
  await fold('Add').click();
  await expect(page.getByText('Drop files, or click to choose')).toBeHidden();
  await page.reload();
  for (const name of ['Add', 'Mask FIX fields', 'How it works']) await expect(fold(name)).toHaveAttribute('aria-expanded', 'false');
  await fold('Mask FIX fields').click();
  await expect(mask.getByLabel('Prices')).toBeVisible();
});
