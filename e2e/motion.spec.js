import { expect, test } from './helpers.js';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

test('pop-ups fade out without leaving anything behind, and switches slide', async ({ page }) => {
  await page.goto('/fixdrop');
  await page.getByRole('button', { name: 'About masking' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('table').first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.copies = 0; new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains('fx-leaving')) window.copies += 1; }))).observe(document.body, { childList: true }); });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.copies)).toBe(1);
  await expect(page.locator('.fx-leaving')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'About masking' })).toBeFocused();
  await page.getByRole('button', { name: 'Secure link' }).click();
  await expect(page.getByRole('button', { name: 'Create link' })).toBeVisible();
});

test('nothing stays moved after a page has arrived', async ({ page }) => {
  await page.goto('/latency');
  await page.waitForTimeout(700);
  expect(await page.locator('main .ws-bar, main .ws-body > *').evaluateAll((els) => els.filter((el) => getComputedStyle(el).transform !== 'none' || getComputedStyle(el).opacity !== '1').length)).toBe(0);
});
