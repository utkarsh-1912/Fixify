import { test, expect } from './helpers';

test('orders and sessions show the state of each order and the faults on the line', async ({ page }) => {
  await page.goto('/orders');
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(4);
  await page.getByRole('button', { name: /^With problems/ }).click();
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await page.getByRole('button', { name: 'ORD-3' }).click();
  await expect(page.getByRole('complementary', { name: 'Order' }).getByText(/fills in this log add up to 300/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Export/ }).click()]);
  expect(file.suggestedFilename()).toBe('orders.csv');

  await page.getByRole('button', { name: 'Sessions', exact: true }).last().click();
  await page.getByRole('button', { name: /Message 7 from BROKER is missing/ }).click();
  await expect(page.getByRole('complementary', { name: 'Event' }).getByText('MsgSeqNum')).toBeVisible();
});

test('a folded section stays folded after a reload', async ({ page }) => {
  await page.goto('/security-auditor');
  const checks = page.getByRole('region', { name: 'Checks' });
  await checks.getByRole('button', { name: 'Checks' }).click();
  await expect(checks.getByRole('checkbox')).toHaveCount(0);
  await page.reload();
  await expect(checks.getByRole('button', { name: 'Checks' })).toHaveAttribute('aria-expanded', 'false');
  await checks.getByRole('button', { name: 'Checks' }).click();
  await expect(checks.getByRole('checkbox').first()).toBeVisible();
});

for (const [route, shows] of [['/orders', 'ORD-1'], ['/twin', 'What BROKER-X rejects'], ['/latency', 'Latency timeline'], ['/security-auditor', 'Sample log'], ['/correlation', 'Sample log']]) {
  test(`${route} still has its log after a reload, until it is reset`, async ({ page }) => {
    await page.goto(route);
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(page.getByText(shows).first()).toBeVisible();
    await page.waitForTimeout(500); // the copy is written in the background
    await page.reload();
    await expect(page.getByText(shows).first()).toBeVisible();
    await expect(page.getByText('Sample log').first()).toBeVisible();
    await page.getByRole('button', { name: /^(Reset|Clear)/ }).first().click();
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Load sample' })).toBeVisible();
  });
}
