// The browser logs the 404 itself as an error, so this uses the plain test without the console check.
import { test, expect } from '@playwright/test';

test('an unknown address says so and suggests the nearest tool', async ({ page }) => {
  await page.goto('/latancy');
  await expect(page.getByRole('heading', { name: 'There is no page here' })).toBeVisible();
  await expect(page.getByText('/latancy', { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Suggested tools' }).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/latency$/);
});

test('a crash shows the error page, and trying again brings the tool back', async ({ page }) => {
  await page.addInitScript(() => {
    const task = (id, assignee) => ({ id, title: id, status: 'todo', row: 'default', priority: 'low', assignee });
    localStorage.setItem('fixify-kanban-tasks', JSON.stringify([task('T-001', 'Ana'), task('T-002', 'Sam')]));
    const original = String.prototype.localeCompare;
    window.repair = () => { String.prototype.localeCompare = original; };
    String.prototype.localeCompare = () => { throw new Error('Broken on purpose'); };
  });
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'This page stopped working' })).toBeVisible();
  await page.getByText('Technical details').click();
  await expect(page.locator('pre')).toContainText('Broken on purpose');
  await page.evaluate(() => window.repair());
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('region', { name: 'To Do' })).toContainText('T-002');
});
