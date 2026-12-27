import { test, expect } from '@playwright/test';

test('xml: formats, checks, finds and stops at mistakes when asked', async ({ page }) => {
  await page.goto('/xml');
  await page.getByRole('button', { name: 'See an example' }).click();
  const check = page.getByRole('region', { name: 'Check' });
  await expect(check).toContainText('QuickFIX dictionary');
  await expect(check).toContainText('Tag 5002 is defined twice.');
  const result = page.getByRole('region', { name: /^Result/ });
  await result.getByRole('searchbox').fill('AlgoFamily');
  await expect(result.getByRole('status')).toHaveText('1 of 1');
  await expect(result.locator('mark')).toHaveText('AlgoFamily');

  await page.getByRole('textbox', { name: 'XML', exact: true }).fill('<a><b></a>');
  await page.getByLabel('What to do').selectOption('dom');
  await page.getByRole('button', { name: 'Format', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert').first()).toContainText('could not be read');
});

test('code: each language keeps its own input, and clearing can be undone', async ({ page }) => {
  await page.route('**/coderunner/api', (route) => route.fulfill({ json: { stdout: 'Tag 8', status: { id: 3, description: 'Accepted' }, time: '0.01', memory: 3000 } }));
  await page.goto('/coderunner');
  await page.getByLabel('Input', { exact: true }).last().fill('35=D');
  await page.getByLabel('Language').selectOption('java');
  await expect(page.getByRole('textbox', { name: 'Input' })).toHaveValue('');
  await page.getByLabel('Language').selectOption('python');
  await expect(page.getByRole('textbox', { name: 'Input' })).toHaveValue('35=D');
  await page.getByRole('button', { name: 'Clear everything' }).click();
  await expect(page.getByRole('textbox', { name: 'Input' })).toHaveValue('');
  await page.getByRole('button', { name: 'Bring the previous code back' }).click();
  await expect(page.getByRole('textbox', { name: 'Input' })).toHaveValue('35=D');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Output' })).toContainText('Tag 8');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Input' })).toHaveValue('35=D');
});

test('FIXi: a new chat can be undone, and a message is read field by field', async ({ page }) => {
  await page.goto('/interpreter');
  await page.getByRole('button', { name: /Read a message/ }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Problems in this message')).toBeVisible();
  await page.getByRole('button', { name: 'SenderCompID' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('49');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.getByText('Problems in this message')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bring the chat back' }).click();
  await expect(page.getByText('Problems in this message')).toBeVisible();
});
