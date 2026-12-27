import { expect, test } from '@playwright/test';

test('AURA answers, offers follow-ups, and keeps the loaded log in the browser', async ({ page }) => {
  const sent = [];
  page.on('request', (r) => { if (r.url().includes('/interpreter/api/query')) sent.push(r.postData() ?? ''); });
  await page.addInitScript(() => localStorage.setItem('fixify-logs-pastedText', '8=FIX.4.4|9=1|35=8|49=BRK|56=ME|34=1|37=X|11=SECRET1|39=8|150=8|103=6|10=000|'));
  await page.goto('/interpreter');
  const box = page.locator('textarea');
  const ask = async (text) => { await box.fill(text); await box.press('Enter'); };

  await ask('fok vs ioc');
  await expect(page.getByText(/fill the whole order now or none of it/)).toBeVisible();
  await page.getByRole('button', { name: 'What is a partial fill?' }).click();
  await expect(page.getByText(/some of the order has traded/)).toBeVisible();

  const before = sent.length;
  await ask('Any rejects in my log?');
  await expect(page.getByText('1 reject', { exact: false })).toBeVisible();
  await ask('what happened to order SECRET1');
  await expect(page.getByText(/in the loaded log/).last()).toBeVisible();
  expect(sent.length).toBe(before);

  await ask('what is tag 35');
  await expect(page.getByText(/MsgType/).last()).toBeVisible();
  expect(sent.join()).not.toContain('SECRET1');
});
