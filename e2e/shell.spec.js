import { expect, test } from '@playwright/test';

const A = '8=FIX.4.4|35=D|11=A1|17=E1|54=1|38=100|10=000|';
const B = '8=FIX.4.4|35=D|11=A1|17=E1|54=2|38=100|58=note|10=000|';

test.describe('navigation', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('grouped menu opens a tool and closes', async ({ page }) => {
    await page.goto('/');
    const menu = page.getByRole('navigation', { name: 'Tools' });
    const group = menu.getByRole('button', { name: 'Investigate' });
    await group.click();
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(group).toHaveAttribute('aria-expanded', 'false');
    await group.click();
    await menu.getByRole('link', { name: /Latency Dashboard/ }).click();
    await expect(page).toHaveURL(/\/latency$/);
    await expect(group).toHaveAttribute('aria-expanded', 'false');
  });

  test('related tools are one click away and show the loaded log', async ({ page }) => {
    await page.addInitScript((log) => localStorage.setItem('fixify-logs-pastedText', log), `${A}\n${B}`);
    await page.goto('/latency');
    await expect(page.getByText('Loaded log: 2 lines')).toBeVisible();
    await page.getByRole('navigation', { name: 'Investigate' }).getByRole('link', { name: 'Security' }).click();
    await expect(page).toHaveURL(/\/security-auditor$/);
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
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: /Whiteboard/ }).click();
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
  await expect(page.locator('dialog.fx-overlay')).toContainText('54');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(result).toBeVisible();
  await expect(page.locator('textarea').nth(0)).toHaveValue(A);
});

test('compare matches the loaded log against a pasted one', async ({ page }) => {
  await page.addInitScript((log) => localStorage.setItem('fixify-logs-pastedText', log), `${A}\n${A.replace('A1', 'A2')}`);
  await page.goto('/compare');
  await page.getByRole('button', { name: 'Log Files' }).click();
  await page.getByRole('region', { name: 'Log File 1' }).getByRole('button', { name: /Use loaded log/ }).click();
  const second = page.getByRole('region', { name: 'Log File 2' });
  await second.getByRole('button', { name: 'paste' }).click();
  await second.getByRole('textbox').fill(B);
  await page.getByTitle('Correlate Files').click();
  const result = page.getByRole('region', { name: 'Log comparison result' });
  await expect(result.getByRole('button', { name: /Matched transactions/ })).toContainText('1');
  await expect(result.getByRole('button', { name: /Only in log 1/ })).toContainText('1');
});

for (const path of ['/live-streaming', '/interpreter']) {
  test(`${path} opens at the top of the page`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(path);
    await page.waitForTimeout(1500); // smooth scrolling takes a moment
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}
