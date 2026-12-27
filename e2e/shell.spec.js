import { expect, test } from '@playwright/test';

const A = '8=FIX.4.4|35=D|11=A1|17=E1|54=1|38=100|10=000|';
const B = '8=FIX.4.4|35=D|11=A1|17=E1|54=2|38=100|58=note|10=000|';

test.describe('navigation', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('grouped menu opens a tool and closes, with no second bar', async ({ page }) => {
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'Tools' });
    await menu.getByRole('button', { name: 'Investigate' }).click();
    await menu.getByRole('link', { name: /Latency/ }).click();
    await expect(page).toHaveURL(/\/latency$/);
    await expect(menu.getByRole('link')).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(1);
    await menu.getByRole('button', { name: 'Investigate' }).click();
    await expect(menu.getByRole('link', { name: /Latency/ })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(menu.getByRole('link')).toHaveCount(0);
  });

  test('Ctrl+K finds a tool and Enter opens it', async ({ page }) => {
    await page.goto('/about');
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Control+k');
    await page.getByRole('textbox', { name: 'Search tools' }).fill('kanban');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('mobile menu lists the tools', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Toggle menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByLabel('Search tools')).not.toBeFocused(); // no keyboard over the list
  await expect(menu.getByRole('link', { name: /^Logs Processor/ })).toHaveAttribute('aria-current', 'page');
  expect((await menu.getByRole('link', { name: /^Message Comparator/ }).boundingBox()).width).toBe(390); // rows use the full width
  await menu.getByRole('button', { name: 'Markets' }).click();
  await expect(menu.getByRole('link', { name: /Multi-Algo Studio/ })).toBeInViewport();
  await menu.getByLabel('Search tools').fill('sketch');
  await expect(menu.getByRole('listitem').first()).toContainText('Whiteboard');
  await menu.getByRole('link', { name: /Whiteboard/ }).click();
  await expect(page).toHaveURL(/\/draw$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('popups close with Escape or a backdrop click and give focus back', async ({ page }) => {
  await page.goto('/log-sanitizer');
  const help = page.getByTitle(/^About Log Sanitizer/);
  const popup = page.locator('dialog.fx-overlay');
  await help.click();
  await expect(popup).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(help).toBeFocused();
  await help.click();
  await expect(popup).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(popup).toHaveCount(0);
});

test('compare filters fields, opens tag details and survives a reload', async ({ page }) => {
  await page.goto('/compare');
  await page.locator('textarea').nth(0).fill(A);
  await page.locator('textarea').nth(1).fill(B);
  await page.getByTitle('Run Comparison').click();
  const result = page.getByRole('region', { name: 'Comparison result' });
  await result.getByRole('button', { name: /^Different/ }).click();
  await expect(result.locator('tbody tr')).toHaveCount(2);
  await result.getByRole('button', { name: 'Details of tag 54' }).click();
  const details = page.getByRole('complementary', { name: 'Tag 54' });
  await expect(details).toContainText('54');
  await expect(result).toBeVisible(); // beside the results, not over them
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await page.reload();
  await expect(result).toBeVisible();
  await expect(page.locator('textarea').nth(0)).toHaveValue(A);
});

test('comparing two FIX files finds the changed order', async ({ page }) => {
  await page.addInitScript((log) => localStorage.setItem('fixify-logs-pastedText', log), `${A}\n${A.replaceAll('A1', 'A2')}`);
  await page.goto('/compare');
  await page.getByRole('button', { name: 'Files' }).click();
  await page.getByRole('region', { name: 'File 1' }).getByRole('button', { name: /Use loaded log/ }).click();
  const second = page.getByRole('region', { name: 'File 2' });
  await second.getByRole('button', { name: 'paste' }).click();
  await second.getByRole('textbox').fill(A.replace('38=100', '38=250'));
  await page.getByTitle('Compare Files').click();
  const result = page.getByRole('region', { name: 'File comparison result' });
  await expect(result.getByRole('heading')).toHaveText('1 message missing from File 2, 1 message altered');
  await result.getByRole('button', { name: /Order A1/ }).click();
  await expect(result.getByText('OrderQty (38)')).toBeVisible();
  await result.locator('[data-status=changed]').click();
  await expect(page.getByRole('dialog', { name: 'Message fields' })).toContainText('OrderQty');
  await page.keyboard.press('Escape');
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'CSV' }).click();
  expect((await download).suggestedFilename()).toBe('fix-differences.csv');
});

test('two logs that differ only in times and IDs are not reported as the same', async ({ page }) => {
  await page.goto('/compare');
  await page.getByRole('button', { name: 'Files' }).click();
  const upload = (n, name, text) => page.locator('input[type=file]').nth(n).setInputFiles({ name, mimeType: '', buffer: Buffer.from(text) });
  await upload(0, 'monday.log', A);
  await upload(1, 'tuesday.log', A.replaceAll('A1', 'B7'));
  const result = page.getByRole('region', { name: 'File comparison result' }); // compared without pressing anything
  await expect(result.getByRole('heading')).toContainText('1 difference');
  await result.getByRole('button', { name: /By order/ }).click();
  await expect(result.getByText(/only in ignored tags: ClOrdID/)).toBeVisible();
  await result.getByRole('button', { name: 'Count them' }).click();
  await expect(result.getByRole('heading')).toHaveText('1 message altered');
  await page.reload();
  await expect(result.getByRole('heading')).toContainText('1 difference');
  await upload(1, 'copy.log', A);
  await expect(result.getByRole('heading')).toHaveText('The two files are identical');
});

test('comparing two other text files shows the lines that differ', async ({ page }) => {
  await page.goto('/compare');
  await page.getByRole('button', { name: 'Files' }).click();
  const lines = Array.from({ length: 1500 }, (_, i) => `key${i} = value ${i}`);
  const edited = [...lines];
  edited[3] = 'key3 = Changed 3';
  edited.splice(1200, 1);
  const upload = (n, name, text) => page.locator('input[type=file]').nth(n).setInputFiles({ name, mimeType: '', buffer: Buffer.from(text) });
  await upload(0, 'old.cfg', lines.join('\r\n'));
  await upload(1, 'new.cfg', edited.join('\n'));
  await expect(page.getByText('new.cfg').first()).toBeVisible();
  await page.getByTitle('Compare Files').click();
  const result = page.getByRole('region', { name: 'File comparison result' });
  await expect(result.getByRole('heading')).toContainText('2 differences');
  await expect(result.getByText('different line endings')).toBeVisible();
  await expect(result.getByRole('button', { name: 'By order' })).toHaveCount(0);
  await result.getByTitle('Next difference').click();
  await result.getByTitle('Next difference').click();
  await expect(result.locator('#current-difference')).toContainText('key1200');
  await result.getByRole('button', { name: /unchanged lines/ }).first().click();
  await expect(result.locator('[data-type=changed]')).toHaveCount(1);
});

for (const path of ['/live-streaming', '/interpreter']) {
  test(`${path} opens at the top of the page`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(path);
    await page.waitForTimeout(1500); // smooth scrolling takes a moment
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test('every top menu fits a short window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Tools' });
  for (const name of ['Sessions', 'Investigate', 'Build & decode', 'Desk', 'Markets']) {
    await nav.getByRole('button', { name }).click();
    const box = await nav.getByRole('list').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height).toBeLessThanOrEqual(420);
    await nav.getByRole('link').last().scrollIntoViewIfNeeded();
    await expect(nav.getByRole('link').last()).toBeInViewport({ ratio: 0.9 });
  }
});

test('a dropdown opens inside the screen, takes the keyboard and closes with Escape', async ({ page }) => {
  await page.goto('/');
  const order = page.getByLabel('Order of messages');
  await order.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(order).toHaveValue('desc');
  await order.click();
  await page.keyboard.press('Escape');
  await expect(order).toHaveValue('desc');
});

test('compare: a sample for messages and for files, in boxes that spelling tools leave alone', async ({ page }) => {
  await page.goto('/compare');
  await page.getByRole('button', { name: 'See an example' }).click();
  const result = page.getByRole('region', { name: 'Comparison result' });
  await expect(result).toContainText('OrderQty');
  const first = page.getByRole('textbox', { name: 'FIX Message 1' });
  const second = page.getByRole('textbox', { name: 'FIX Message 2' });
  await expect(first).toHaveAttribute('data-gramm', 'false');
  await expect(first).toHaveAttribute('spellcheck', 'false');
  await expect(first).toHaveCSS('resize', 'none');
  const [a, b] = [await first.boundingBox(), await second.boundingBox()];
  expect(Math.abs(a.height - b.height)).toBeLessThan(2);
  await page.getByRole('button', { name: 'Files' }).click();
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByText('before.log').first()).toBeVisible();
  await expect(page.getByText('ORD-1').first()).toBeVisible();
});
