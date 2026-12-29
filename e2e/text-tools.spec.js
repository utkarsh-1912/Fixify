import { test, expect } from '@playwright/test';

test('xml: formats, checks, finds and stops at mistakes when asked', async ({ page }) => {
  await page.goto('/xml');
  await page.getByRole('button', { name: 'See an example' }).click();
  const check = page.getByRole('region', { name: 'Check' });
  await expect(check).toContainText('QuickFIX dictionary');
  await expect(check).toContainText('2 warnings');
  const said = check.getByRole('button', { name: /Tag 5002 is defined twice/ });
  await expect(said).toContainText('Line 8');
  await said.click();
  await expect(page.locator('[data-line="8"]')).toContainText('Trader &amp; Desk');
  await expect(page.locator('[data-line="8"]')).toBeInViewport();
  // The problems stay announced when their list is folded away.
  await check.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(said).toHaveCount(0);
  await expect(check).toContainText('1 mistake');
  await page.getByRole('button', { name: 'Fold line 4', exact: true }).click();
  await expect(page.locator('[data-line="5"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Unfold everything' }).click();
  await expect(page.locator('[data-line="5"]')).toHaveCount(1);
  await page.getByRole('group', { name: 'Indent with' }).getByRole('button', { name: '4 spaces' }).click();
  await expect(page.locator('[data-line="2"]')).toContainText('    <fields>');
  const result = page.getByRole('region', { name: /^Result/ });
  await result.getByRole('searchbox').fill('AlgoFamily');
  await expect(result.getByRole('status')).toHaveText('1 of 1');
  await expect(result.locator('mark')).toHaveText('AlgoFamily');

  await page.getByRole('textbox', { name: 'XML', exact: true }).fill('<a><b></a>');
  await page.getByRole('group', { name: 'If the XML has mistakes' }).getByRole('button', { name: 'Stop' }).click();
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

test('FIXi: a new chat can be undone, and a message is read field by field', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/interpreter');
  await page.getByRole('button', { name: /Read a message/ }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  const verdict = page.getByRole('region', { name: 'Integrity check' });
  await expect(verdict).toContainText('Failed');
  await expect(verdict.getByRole('listitem').first()).toBeVisible();
  await expect(page.getByText(/Checksum mismatch/)).toHaveCount(1); // said once
  await verdict.getByRole('button', { name: 'Copy the answer' }).click();
  await expect(verdict.getByTitle('Copied')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('49 SenderCompID = CLIENT');
  expect(copied).not.toContain('`');
  await page.getByRole('button', { name: 'SenderCompID' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('49');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(verdict).toHaveCount(0);
  await page.getByRole('button', { name: 'Bring the chat back' }).click();
  await expect(verdict).toBeVisible();
});

test('Code: the task is shown as text, and the code can be edited while the editor cannot load', async ({ page }) => {
  await page.route('**/cdn.jsdelivr.net/**', () => {}); // never answers, as on a strict network
  await page.goto('/coderunner');
  // While the page is still starting, a selection can be lost between selecting the old text and typing over it.
  await expect(async () => {
    await page.getByRole('textbox', { name: 'Code' }).fill('print(1)');
    await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('print(1)', { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole('heading', { name: 'Objective' })).toBeVisible();
  await expect(page.getByText('## Objective')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit the task' }).click();
  await expect(page.getByRole('textbox', { name: 'Task' })).toHaveValue(/## Objective/);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('print(1)');
});

test('Whiteboard: undo and redo are off until there is something to undo', async ({ page }) => {
  await page.goto('/draw');
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  const redo = page.getByRole('button', { name: 'Redo' });
  await expect(undo).toBeDisabled();
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 90);
  await page.mouse.up();
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect(redo).toBeDisabled();
});

test('Code: the left panel is as tall as the editor, and the task text does not run off sideways', async ({ page }) => {
  await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  await page.goto('/coderunner');
  const box = (locator) => locator.boundingBox();
  const pane = page.getByRole('complementary', { name: 'Task and input' });
  const [left, main, input] = await Promise.all([box(pane), box(page.locator('.ws-main')), box(page.getByRole('textbox', { name: 'Input' }))]);
  expect(Math.abs(left.y + left.height - main.y - main.height)).toBeLessThan(3);
  expect(left.y + left.height - input.y - input.height).toBeLessThan(20);
  const text = page.getByRole('heading', { name: 'Objective' }).locator('..');
  expect(await text.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  // With the task folded away, the input takes its place.
  await pane.getByRole('button', { name: 'Task', exact: true }).click();
  expect((await box(page.getByRole('textbox', { name: 'Input' }))).height).toBeGreaterThan(input.height + 100);
});

test('xml: the options fold away and stay folded', async ({ page }) => {
  await page.goto('/xml');
  const indent = page.getByRole('group', { name: 'Indent with' });
  await expect(indent).toBeVisible();
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(indent).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Options' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(indent).toBeVisible();
});
