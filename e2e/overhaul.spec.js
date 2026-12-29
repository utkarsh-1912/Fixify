import { test, expect } from './helpers';

test('the security audit groups findings, filters them and shows the message', async ({ page }) => {
  await page.goto('/security-auditor');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByRole('img', { name: 'Grade F, 12 out of 100' })).toBeVisible();
  const issues = page.locator('.ws-main ul > li');
  const before = await issues.count();
  await page.getByRole('region', { name: 'Result' }).getByRole('button', { name: /Critical/ }).click();
  await expect(issues).toHaveCount(2);
  await issues.first().getByRole('button', { name: 'Line 1' }).click();
  await expect(page.locator('.ws-right').getByRole('region', { name: 'Fields' })).toContainText('MsgType');
  await page.getByRole('region', { name: 'Result' }).getByRole('button', { name: /Critical/ }).click();
  await expect(issues).toHaveCount(before);
  await page.getByLabel(/Plaintext Credential Scan/).uncheck();
  await expect(page.getByText('Plaintext Password Transmission')).toHaveCount(0);
});

test('market hours filters, opens an exchange and remembers pins and the view', async ({ page }) => {
  await page.goto('/market-hours');
  await page.getByRole('searchbox', { name: 'Find an exchange' }).fill('tokyo');
  const cards = page.locator('.ws-main li:has([aria-label^="Pin "])');
  await expect(cards).toHaveCount(1);
  await cards.getByRole('button', { name: 'Pin TSE' }).click();
  await cards.getByRole('button', { name: /Tokyo Stock Exchange/ }).click();
  await expect(page.locator('.ws-right')).toContainText('XJPX');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Timeline' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Pinned', { exact: true })).toBeVisible();
});
