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
  await page.getByLabel('Files', { exact: true }).selectOption({ label: 'broker.log' });
  await expect(messages).toHaveCount(2);
  await page.getByRole('button', { name: 'Expand sequence flow' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sequence flow' });
  expect(await dialog.boundingBox()).toMatchObject({ x: 0, y: 0, height: page.viewportSize().height }); // it covers the whole window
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

test('a long log is paged, loads rows while scrolling, and shows a message chosen elsewhere', async ({ page }) => {
  const log = Array.from({ length: 1234 }, (_, i) => fix('D', i + 1, '0.000', 'DESK', 'BROKER', `11=ORD${String(i + 1).padStart(4, '0')}|55=AAPL`)).join('\n');
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'long.log', mimeType: '', buffer: Buffer.from(log) });
  await expect(page.getByTitle('Remove long.log')).toBeVisible();
  await page.getByRole('button', { name: 'Check and sort' }).click();
  const list = page.getByRole('region', { name: 'Messages' });
  const rows = list.locator('tbody tr');
  await expect(list.getByText('1 to 100 of 1,234 messages')).toBeInViewport();
  await expect(rows).toHaveCount(50); // the rest of the page follows while scrolling
  await list.locator('.ws-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(rows).toHaveCount(100);
  await list.getByRole('button', { name: 'Last Page' }).click();
  await expect(list.getByText('1,201 to 1,234 of 1,234 messages')).toBeVisible();
  await expect(rows.first()).toBeInViewport();
  await expect(list.getByRole('button', { name: 'Next Page' })).toBeDisabled();
  await list.getByRole('textbox', { name: 'Page' }).fill('3');
  await page.keyboard.press('Enter');
  await expect(rows.first()).toContainText('ORD0201');
  await list.getByRole('button', { name: 'Previous Page' }).click();
  await expect(rows.first()).toContainText('ORD0101');
  await list.getByLabel('Rows per page').selectOption('500');
  await expect(list.getByText('1 to 500 of 1,234 messages')).toBeVisible();
  await list.getByRole('button', { name: 'Next Page' }).click();
  await list.getByRole('searchbox').fill('11=ORD0777');
  await expect(rows).toHaveCount(1);
  await expect(list.getByText('1 to 1 of 1 messages')).toBeVisible();
  await list.getByRole('button', { name: 'Raw' }).click();
  await expect(rows.first()).toContainText('8=FIX.4.4|9=100');
});

test('files can be added and removed after sorting, and the totals follow', async ({ page }) => {
  const total = page.locator('dl > div', { has: page.getByText('Messages', { exact: true }) }).locator('dd').first();
  await load(page);
  await expect(total).toHaveText('4');
  // A second file with a name that is already taken keeps its own messages.
  await page.getByLabel('Add files').setInputFiles([
    { name: 'desk.log', mimeType: '', buffer: Buffer.from(ORDER.replace('C1', 'C7')) },
    { name: 'third.log', mimeType: '', buffer: Buffer.from([FILL, FILL].join('\n').replaceAll('C1', 'C8')) },
  ]);
  await expect(total).toHaveText('7');
  const files = page.getByRole('region', { name: 'Files (4)' });
  await expect(files.getByText('desk (2).log')).toBeVisible();
  await files.getByRole('button', { name: 'Remove third.log' }).click();
  await expect(total).toHaveText('5');
  await page.getByRole('button', { name: 'Merged' }).click();
  await expect(page.getByText('1 to 5 of 5 messages')).toBeVisible();
  await page.reload();
  await expect(total).toHaveText('5');
});

test('message details: find a field, what a tag means, and the list of errors', async ({ page }) => {
  await load(page);
  await page.locator('[id^="main-msg-"]').first().click();
  const pane = page.getByRole('complementary', { name: 'Message details' });
  await expect(pane.getByRole('region', { name: 'Checks' })).toContainText(/errors|correct/);
  await pane.getByLabel('Find a field').fill('symbol');
  await expect(pane.locator('tbody tr')).toHaveCount(1);
  await pane.locator('tbody tr').first().click();
  await expect(page.getByRole('dialog', { name: 'Tag 55' })).toContainText('Symbol');
  await page.keyboard.press('Escape');
  await pane.getByRole('button', { name: 'Timeline' }).click();
  await expect(pane.getByRole('region', { name: 'Timeline' })).toBeVisible();
  await page.getByRole('button', { name: /^Checksum errors: / }).click();
  await expect(page.getByRole('dialog', { name: 'Checksum errors' }).getByRole('listitem').first()).toBeVisible();
});

test('message types filter the list, the export follows the filter, and the button stays readable', async ({ page }) => {
  const log = [fix('D', 1, '0.000', 'DESK', 'BROKER', '11=A1|55=AAPL'), fix('8', 1, '1.000', 'BROKER', 'DESK', '11=A1|37=B1|39=2|55=AAPL'), fix('D', 2, '2.000', 'DESK', 'BROKER', '11=A2|55=MSFT')].join('\n');
  await page.goto('/');
  const sort = page.getByRole('button', { name: 'Check and sort' });
  // The label must not fade: the background behind it changes at once.
  expect(await sort.evaluate((el) => [el, ...el.querySelectorAll('*')].some((n) => /(^|, )(color|all)(,|$)/.test(getComputedStyle(n).transitionProperty)))).toBe(false);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'small.log', mimeType: '', buffer: Buffer.from(log) });
  await sort.click();
  const list = page.getByRole('region', { name: 'Messages' });
  const rows = list.locator('tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(list.locator('.fx-status-done')).toHaveText('Filled');
  // The page buttons stay at the bottom of the card, however short the list.
  const [card, pager] = await Promise.all([list.boundingBox(), list.getByLabel('Rows per page').boundingBox()]);
  expect(card.y + card.height - (pager.y + pager.height)).toBeLessThan(24);

  const orders = page.getByRole('group', { name: 'Show only' }).getByRole('button', { name: /^New Order Single/ });
  await orders.click();
  await expect(rows).toHaveCount(2);
  const [file] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: 'Export as CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('small.csv');
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(await file.path(), 'utf8').split('\r\n')).toHaveLength(3);
  await orders.click();
  await expect(rows).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await list.locator('table').evaluate((t) => t.scrollWidth - t.closest('section').clientWidth)).toBeLessThanOrEqual(0);
});

test('the list slides sideways under fixed page controls, fits small screens, and messages without an order show their own ID', async ({ page }) => {
  const long = (i) => `11=ORDER-WITH-A-LONG-NAME-${i}|37=B${i}|39=5|150=5`;
  const log = [...Array.from({ length: 60 }, (_, i) => fix('8', i + 1, `${i % 10}.000`, 'LOCAL_IN_UAT_GATEWAY', 'LOCAL_OUT_UAT_GATEWAY', long(i))), fix('6', 61, '0.500', 'A', 'B', '23=IOI-77|28=N|55=AAPL')].join('\n');
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'wide.log', mimeType: '', buffer: Buffer.from(log) });
  await page.getByRole('button', { name: 'Check and sort' }).click();
  const list = page.getByRole('region', { name: 'Messages' });
  const ioi = list.locator('tbody tr').filter({ hasText: 'IOI-77' });
  await expect(ioi.getByTitle('IOIID (23): IOI-77')).toBeVisible();
  await expect(ioi.getByRole('cell', { name: 'IOI-77', exact: true })).toBeVisible();
  await expect(list.getByRole('columnheader', { name: 'Order ID / IOI ID' })).toBeVisible();
  await ioi.click(); // the details take part of the width
  const scroller = list.locator('.ws-scroll');
  const pager = list.getByLabel('Per page').locator('xpath=ancestor::div[contains(@class,"sticky")]');
  for (const width of [1600, 1280, 1100]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await scroller.evaluate((el) => { el.scrollLeft = 1e6; return el.scrollLeft; }), `slides at ${width}`).toBeGreaterThan(100);
    await expect(list.getByRole('columnheader', { name: 'Raw message' })).toBeInViewport();
    const [card, bar] = [await scroller.boundingBox(), await pager.boundingBox()];
    expect(Math.abs(bar.x - card.x), `controls at ${width}`).toBeLessThanOrEqual(2);
    expect(Math.abs(bar.width - card.width), `controls at ${width}`).toBeLessThanOrEqual(20); // the scrollbar
  }
  await list.getByRole('button', { name: 'Raw', exact: true }).or(list.getByRole('button', { name: /raw/i })).first().click();
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); // raw lines wrap
  await list.getByRole('button', { name: /table/i }).first().click();
  for (const width of [800, 390]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await list.locator('.ws-scroll').evaluate((el) => el.scrollWidth - el.clientWidth), `at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('every file is a block of its own: heading and page controls stay, rows scroll and page separately', async ({ page }) => {
  const log = (tag, width) => Array.from({ length: 230 }, (_, i) => fix('8', i + 1, `${i % 10}.000`, 'LOCAL_IN_UAT_GATEWAY', 'LOCAL_OUT_UAT_GATEWAY', `11=${tag}${i}|58=${'x'.repeat(width)}`)).join('\n');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles([['one.log', 5], ['two.log', 300]].map(([name, width]) => ({ name, mimeType: '', buffer: Buffer.from(log(name[0], width)) })));
  await page.getByRole('button', { name: 'Check and sort' }).click();
  const list = page.getByRole('region', { name: 'Messages' });
  await list.getByRole('button', { name: 'By file' }).click();
  const [one, two] = ['one.log', 'two.log'].map((name) => list.getByRole('region', { name, exact: true }));
  await expect(one.getByRole('button', { name: /^one\.log/ })).toHaveAttribute('aria-expanded', 'true');
  await two.getByRole('button', { name: /^two\.log/ }).click();
  const parts = (file) => [file.getByRole('button', { name: /^(one|two)\.log/ }), file.getByLabel('Rows per page'), file.getByRole('columnheader', { name: 'No.' })];
  for (const file of [one, two]) for (const part of parts(file)) await expect(part).toBeInViewport();
  const boxes = () => Promise.all([...parts(one), ...parts(two)].map(async (p) => (await p.boundingBox()).y));
  const before = await boxes();
  // Scrolling one file moves nothing else, and loads more rows of that file only.
  await expect(one.locator('tbody tr')).toHaveCount(50);
  await expect(two.locator('tbody tr')).toHaveCount(50);
  await two.locator('.ws-scroll').evaluate((el) => el.scrollTo(300, el.scrollHeight));
  await expect(two.locator('tbody tr')).toHaveCount(100);
  await expect(one.locator('tbody tr')).toHaveCount(50);
  expect(await one.locator('.ws-scroll').evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([0, 0]);
  expect(await boxes()).toEqual(before);
  // Pages and page sizes are separate too, and folding a file keeps its page.
  await two.getByRole('button', { name: 'Next Page' }).click();
  await expect(two.getByText('101 to 200 of 230 messages')).toBeVisible();
  expect(await two.locator('.ws-scroll').evaluate((el) => el.scrollTop)).toBe(0);
  await one.getByLabel('Rows per page').selectOption('50');
  await expect(one.getByText('1 to 50 of 230 messages')).toBeVisible();
  await two.getByRole('button', { name: /^two\.log/ }).click();
  await expect(two.getByLabel('Rows per page')).toBeHidden();
  await two.getByRole('button', { name: /^two\.log/ }).click();
  await expect(two.getByText('101 to 200 of 230 messages')).toBeVisible();
});

test('a short file is only as tall as its rows, and long files share the rest', async ({ page }) => {
  const log = (tag, n) => Array.from({ length: n }, (_, i) => fix('D', i + 1, `${i % 10}.000`, 'DESK', 'BROKER', `11=${tag}${i}`)).join('\n');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles([['one.log', 2], ['two.log', 200], ['three.log', 200]].map(([name, n]) => ({ name, mimeType: '', buffer: Buffer.from(log(name, n)) })));
  await page.getByRole('button', { name: 'Check and sort' }).click();
  const list = page.getByRole('region', { name: 'Messages' });
  await list.getByRole('button', { name: 'By file' }).click();
  for (const name of ['two.log', 'three.log']) await list.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const height = async (name) => (await list.getByRole('region', { name, exact: true }).boundingBox()).height;
  await expect(list.getByLabel('Rows per page')).toHaveCount(3);
  const one = list.getByRole('region', { name: 'one.log', exact: true });
  const gap = (await one.getByLabel('Rows per page').boundingBox()).y - (await one.locator('tbody tr').last().boundingBox().then((b) => b.y + b.height));
  expect(gap).toBeLessThan(16); // the page controls follow the last row
  expect(await one.locator('.ws-scroll').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  expect(Math.abs((await height('two.log')) - (await height('three.log')))).toBeLessThanOrEqual(2);
  expect(await height('two.log')).toBeGreaterThan(await height('one.log'));
  for (const pager of await list.getByLabel('Rows per page').all()) await expect(pager).toBeInViewport();
});

test('Logs: the reading options fold away and stay folded', async ({ page }) => {
  await page.goto('/');
  const separator = page.getByLabel('Separator');
  await expect(separator).toBeVisible();
  await page.getByRole('button', { name: 'Reading' }).click();
  await expect(separator).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reading' })).toHaveAttribute('aria-expanded', 'false');
  await expect(separator).toBeHidden();
  await page.getByRole('button', { name: 'Reading' }).click();
  await expect(separator).toBeVisible();
});

test('Logs: a folded file list stays folded when a file is added', async ({ page }) => {
  const file = (n) => ({ name: `f${n}.log`, mimeType: 'text/plain', buffer: Buffer.from(`8=FIX.4.4|9=5|35=0|49=A${n}|56=B|34=1|52=20260105-10:00:0${n}|10=000|`) });
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles([file(1), file(2)]);
  await page.getByRole('button', { name: 'Check and sort' }).click();
  await page.getByRole('button', { name: 'Files (2)' }).click();
  await page.locator('input[type=file]').first().setInputFiles([file(3)]);
  await expect(page.getByRole('button', { name: 'Files (3)' })).toHaveAttribute('aria-expanded', 'false');
});
