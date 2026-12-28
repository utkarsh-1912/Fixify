import { test, expect } from './helpers';

const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('fixify-kanban-tasks')).map((t) => [t.title, t.status]));
const add = async (page, column, title) => {
  const opener = page.getByRole('button', { name: `Add a task to ${column}` });
  if (await opener.isVisible()) await opener.click();
  await page.getByRole('textbox', { name: `New task in ${column}` }).fill(title);
  await page.keyboard.press('Enter');
};

test('tasks are added, dragged into place, edited, deleted and restored', async ({ page }) => {
  await page.goto('/tasks');
  await add(page, 'To Do', 'First');
  await add(page, 'To Do', 'Second');
  const card = (title) => page.getByRole('article').filter({ hasText: title });
  const drag = async (from, to) => {
    const [a, b] = [await from.boundingBox(), await to.boundingBox()];
    await page.mouse.move(a.x + 40, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + 30, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300); // the drop settles before the next card can be picked up
  };
  await drag(card('Second'), card('First'));
  await expect.poll(() => saved(page)).toEqual([['Second', 'todo'], ['First', 'todo']]);
  await drag(card('Second'), page.getByRole('region', { name: 'Completed' }));
  await expect.poll(() => saved(page)).toEqual([['First', 'todo'], ['Second', 'done']]);

  await page.getByRole('button', { name: 'First', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit T-001' });
  await editor.getByLabel('Assignee').fill('Sam Lee');
  page.once('dialog', (d) => d.dismiss());
  await page.keyboard.press('Escape');
  await expect(editor.getByLabel('Assignee')).toHaveValue('Sam Lee');
  await editor.getByRole('button', { name: 'Save' }).click();
  await page.reload();
  await expect(card('First')).toContainText('Sam Lee');

  await page.getByRole('button', { name: 'First', exact: true }).click();
  await editor.getByRole('button', { name: 'Delete' }).click();
  await expect(card('First')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card('First')).toBeVisible();
});

test('a board saved by the old version opens unchanged and can be listed', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fixify-kanban-tasks', JSON.stringify([
      { id: 'T-001', title: 'Certify logon', status: 'doing', row: 'default', priority: 'high', assignee: 'Ana', subtasks: [{ id: 's', text: 'x', completed: true }], comments: [], blockedBy: [], history: [] },
      { id: 'T-002', title: 'Go live', status: 'todo', row: 'default', priority: 'medium', blockedBy: ['T-001'] },
    ]));
  });
  await page.goto('/tasks');
  await expect(page.getByRole('region', { name: 'In Progress' })).toContainText('Certify logon');
  await expect(page.getByText('Waiting for T-001')).toBeVisible();
  await page.getByRole('button', { name: 'List' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await page.getByRole('button', { name: 'Waiting: 1' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
});

test('an empty column says what to do, until it holds a task', async ({ page }) => {
  await page.goto('/tasks');
  const lane = page.getByRole('region', { name: 'To Do' });
  await expect(lane).toContainText('No tasks yet. Drag a card here or add one.');
  await add(page, 'To Do', 'First');
  await expect(lane).not.toContainText('No tasks yet');
  await page.getByRole('textbox', { name: 'Search tasks' }).fill('zzz');
  await expect(lane).toContainText('No task here matches the filters.');
});
