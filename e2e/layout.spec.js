import { test, expect } from '@playwright/test';

// Labels 0.375rem, controls 0.625rem, boxes 0.875rem. Anything else is square, or really round.
const PAGES = ['/', '/compare', '/orders', '/latency', '/security-auditor', '/correlation', '/missing-fills', '/log-sanitizer', '/flowchart', '/interpreter', '/twin', '/payload-generator', '/binary-decoder',
  '/atdl', '/custom-dialect', '/xml', '/fixtags', '/coderunner', '/tasks', '/draw', '/chat', '/fixdrop', '/market-hours', '/live-streaming', '/multi-algo', '/about', '/contact'];

for (let part = 0; part < 3; part++) {
  test(`every corner has one of three sizes, part ${part + 1}`, async ({ page }) => {
    test.setTimeout(90_000);
    const wrong = [];
    for (const path of PAGES.filter((_, i) => i % 3 === part)) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const sample = page.getByRole('button', { name: /^(Sample|See an example)/ }).first();
      if (await sample.isVisible()) { await sample.click(); await page.waitForTimeout(500); }
      wrong.push(...await page.evaluate((where) => {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const out = new Set();
        for (const el of document.querySelectorAll('header *, main *, footer *')) {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (box.width < 20 || box.height < 18 || el.closest('.monaco-editor, svg')) continue;
          const radii = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map((c) => parseFloat(style[`border${c}Radius`]) / rem);
          const radius = Math.max(...radii);
          const name = `${where} ${el.tagName.toLowerCase()} ${radius.toFixed(3)}rem ${String(el.className).slice(0, 80)}`;
          const round = el.matches('input[type=checkbox], .rounded-full, .rounded-full *');
          if (!round && ![0, 0.375, 0.625, 0.875].some((r) => Math.abs(r - radius) < 0.01)) out.add(name);
          // A button or a field never has the corners of a box.
          if (el.matches('button, a, input, select') && box.height < 2.6 * rem && radius > 0.63 && !round) out.add(`${name} (control)`);
          if (el.matches('.rounded-full') && el.textContent.trim().length > 2) out.add(`${name} (pill)`);
        }
        return [...out];
      }, path));
    }
    expect(wrong).toEqual([]);
  });
}

test('on a phone the comparator fits the screen and goes to its results', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/compare');
  const controls = page.getByRole('region', { name: 'Comparison' });
  await expect(page.getByRole('button', { name: 'Reset comparison' })).toBeDisabled();
  const edge = await controls.evaluate((el) => { const box = el.closest('aside').getBoundingClientRect(); return { left: box.left, right: box.right }; });
  for (const item of await controls.locator('button, select, input').all()) {
    const box = await item.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(edge.left + 4);
    expect(box.x + box.width).toBeLessThanOrEqual(edge.right - 4);
  }
  const second = await page.getByRole('textbox', { name: 'FIX Message 2' }).boundingBox();
  expect(second.y + second.height).toBeLessThanOrEqual(740);
  await controls.getByRole('button', { name: 'Sample' }).click();
  await expect.poll(() => page.locator('.ws-main').evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(200);
  await expect(page.getByRole('button', { name: 'Reset comparison' })).toBeEnabled();
  // Both values are on the screen, without scrolling sideways.
  const table = page.locator('.fx-diff-table');
  const value = await table.getByRole('columnheader', { name: 'Message 2' }).boundingBox();
  expect(value.x + value.width).toBeLessThanOrEqual(360);
  const order = table.getByRole('row').filter({ hasText: 'ClOrdID' });
  for (const id of ['ORDER_001', 'ORDER_002']) expect(await order.getByText(id).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByRole('group', { name: 'Show fields' }).getByRole('button', { name: 'Missing in 1, 1', exact: true })).toBeVisible();
  // The first field is on the screen together with the controls above it.
  expect((await table.getByRole('row').nth(1).boundingBox()).y).toBeLessThan(600);
  expect(await table.evaluate((t) => t.scrollWidth - t.parentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('tag details: own values first, a related field opens with its own values', async ({ page }) => {
  await page.goto('/compare');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await page.getByRole('button', { name: 'Details of tag 49', exact: true }).click();
  const pane = page.getByRole('complementary', { name: 'Tag 49' });
  const values = pane.getByRole('region', { name: 'In the two messages' });
  await expect(values).toContainText('Match');
  await expect(values.getByRole('columnheader', { name: 'Meaning' })).toHaveCount(0);
  await expect(values.locator('tbody')).toContainText('DESK');
  await pane.getByRole('button', { name: /^56/ }).click();
  await expect(page.getByRole('complementary', { name: 'Tag 56' }).getByRole('region', { name: 'In the two messages' }).locator('tbody')).toContainText('BROKER');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('complementary', { name: 'Tag 56' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Details of tag 54', exact: true }).click();
  await expect(page.getByRole('region', { name: 'In the two messages' }).getByRole('columnheader', { name: 'Meaning' })).toBeVisible();
});

test('Comparator: "+N more" opens on a click, in the table and in the details', async ({ page }) => {
  const long = (last) => `8=FIX.4.4|35=8|${Array.from({ length: 52 }, (_, i) => `448=${i === 50 ? last : i === 1 ? '' : `PTY${i}`}|`).join('')}10=000|`;
  await page.goto('/compare');
  await page.getByRole('textbox', { name: 'FIX Message 1' }).fill(long('LEFT'));
  await page.getByRole('textbox', { name: 'FIX Message 2' }).fill(long('RIGHT'));
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const row = page.locator('.fx-diff-table').getByRole('row').filter({ hasText: 'PartyID' });
  await expect(row.getByText('PTY0, (empty), LEFT')).toBeVisible(); // the few that show include what differs
  await row.getByRole('button', { name: /^\+\d+ more$/ }).first().click();
  await expect(row.locator('mark')).toHaveText('LEFT');
  await expect(page.getByRole('complementary', { name: 'Tag 448' })).toHaveCount(0); // it opens in place

  await row.getByRole('button', { name: 'Details of tag 448' }).click();
  const values = page.getByRole('complementary', { name: 'Tag 448' }).getByRole('region', { name: 'In the two messages' });
  await expect(values).toContainText('Different');
  await expect(values.getByRole('row', { name: '51 LEFT RIGHT' })).toBeVisible(); // what differs comes first
  await expect(values.locator('tbody tr')).toHaveCount(8);
  await values.getByRole('button', { name: '+44 more' }).click();
  await expect(values.locator('tbody tr')).toHaveCount(52);
  await expect(values.getByRole('row', { name: '52 PTY51 PTY51' })).toBeVisible();
});
