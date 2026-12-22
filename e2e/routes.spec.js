import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './helpers';

// Found from the file system, so a new page is covered without editing this file.
const findRoutes = (dir, url = '') =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === 'api' || e.name.startsWith('[') ? [] : findRoutes(path.join(dir, e.name), `${url}/${e.name}`);
    return e.name === 'page.js' ? [url || '/'] : [];
  });

for (const route of findRoutes(path.resolve('src/app'))) {
  test(`${route} loads without errors`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response.status()).toBe(200);
    await expect(page.locator('main')).toBeVisible();
    // Long enough for hydration and mount effects to throw.
    await page.waitForTimeout(1500);
  });
}
