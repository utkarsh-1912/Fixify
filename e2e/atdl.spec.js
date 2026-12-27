import { test, expect } from '@playwright/test';

test('a strategy file becomes a form that sends valid FIX, and nothing typed is lost', async ({ page }) => {
  await page.goto('/atdl');
  await page.getByRole('button', { name: 'See an example' }).click();
  const form = page.getByRole('region', { name: 'VWAP', exact: true });
  await expect(form.getByRole('status').first()).toHaveText('2 to fix');
  await form.getByRole('button', { name: 'Show what is missing' }).click();
  await expect(form.getByText('Required', { exact: true })).toHaveCount(2);
  await form.getByLabel(/^Start Time/).fill('09:30:00');
  await form.getByLabel(/^End Time/).fill('16:00:00');
  await expect(form.getByRole('status').first()).toHaveText('Ready to send');
  await expect(page.getByLabel('The fields as text')).toContainText(/7602=\d{8}-09:30:00\|7603=\d{8}-16:00:00\|7610=0.25\|7620=Y/);

  await page.getByRole('textbox', { name: 'FIX message', exact: true }).fill('59=6|7610=0.35|9999=x');
  await page.getByRole('button', { name: 'Fill the form', exact: true }).click();
  await expect(form.getByLabel(/^Time In Force/)).toHaveValue('GTD');
  await expect(page.getByRole('region', { name: 'Fill the form from a message' })).toContainText('Not part of this strategy');

  // Another strategy, another file and a reload all leave the first form as it was.
  await page.getByLabel('Name', { exact: true }).selectOption({ label: 'TWAP' });
  await page.getByRole('button', { name: 'Open another file' }).click();
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByLabel('Strategy XML').fill('<Strategies><Strategy name="Mine"><Parameter name="P" fixTag="7001" type="Int_t"/></Strategy></Strategies>');
  await page.getByRole('button', { name: 'Show the form' }).click();
  await expect(page.getByRole('region', { name: 'Mine', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Sample strategies', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).selectOption({ label: 'VWAP' });
  await expect(form.getByLabel(/^Start Time/)).toHaveValue(/^09:30/);
  await expect(form.getByLabel(/^Time In Force/)).toHaveValue('GTD');
});

test('a broken strategy file is refused with a reason', async ({ page }) => {
  await page.goto('/atdl');
  await page.getByRole('button', { name: /paste/i }).first().click();
  await page.getByLabel('Strategy XML').fill('<Strategies></Strategies>');
  await page.getByRole('button', { name: 'Show the form' }).click();
  await expect(page.getByRole('alert').first()).toContainText('No strategy found');
});
