import { test, expect } from './helpers';

const TOOLS = ['', 'compare', 'latency', 'twin', 'security-auditor', 'correlation', 'missing-fills', 'log-sanitizer', 'flowchart', 'interpreter', 'payload-generator', 'binary-decoder', 'atdl', 'custom-dialect', 'xml', 'fixtags', 'coderunner', 'airshare', 'tasks', 'draw', 'market-hours', 'live-streaming', 'multi-algo'];

test('every tool fills the window on a desktop and fits a phone', async ({ page }) => {
  test.setTimeout(120_000);
  for (const tool of TOOLS) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`/${tool}`);
    await expect(page.locator('.ws'), tool).toBeVisible();
    const over = () => page.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight }));
    expect.soft((await over()).y, `/${tool} scrolls as a page`).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 390, height: 800 });
    expect.soft((await over()).x, `/${tool} is wider than a phone`).toBeLessThanOrEqual(1);
  }
});

test('panes resize and hide, and stay that way', async ({ page }) => {
  await page.goto('/latency');
  const input = page.locator('.ws-left');
  const width = async () => (await input.boundingBox()).width;
  const before = await width();
  const edge = page.getByRole('separator', { name: 'Resize input' });
  const box = await edge.boundingBox();
  await page.mouse.move(box.x + 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 82, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(width).toBeGreaterThan(before + 60);
  await edge.press('ArrowLeft');
  const after = await width();
  await page.reload();
  await expect.poll(width).toBe(after);

  await page.getByTitle('Hide input').click();
  await expect(input).toBeHidden();
  await page.reload();
  await expect(input).toBeHidden();
  await page.getByTitle('Show input').click();
  await expect(input).toBeVisible();
});

test('a selected message opens beside the results', async ({ page }) => {
  await page.goto('/latency');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await page.locator('.ws-main tbody tr').first().click();
  const details = page.locator('.ws-right');
  await expect(details.getByRole('region', { name: 'Fields' })).toContainText('MsgType');
  await expect(page.locator('.ws-main table')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
});

test('a drawing survives resizing the window and the panes', async ({ page }) => {
  await page.goto('/draw');
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 400, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 200, { steps: 5 });
  await page.mouse.up();
  const inked = () => canvas.evaluate((c) => {
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  });
  const before = await inked();
  expect(before).toBeGreaterThan(0);
  await page.setViewportSize({ width: 900, height: 600 });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByTitle('Hide tools').click();
  await page.waitForTimeout(200);
  expect(await inked()).toBe(before);
});

test('the live feed shows the message that was clicked', async ({ page }) => {
  await page.goto('/live-streaming');
  await page.getByRole('button', { name: 'Start Feed' }).click();
  await page.getByTitle("Show this message's fields").first().click();
  await expect(page.locator('.ws-right').getByRole('region', { name: 'Fields' })).toContainText('SenderCompID');
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(page.locator('.ws-right')).toHaveCount(0);
});
