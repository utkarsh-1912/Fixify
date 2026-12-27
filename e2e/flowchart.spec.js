import { expect, test } from '@playwright/test';

const rows = (page) => page.getByRole('list', { name: 'Messages' }).getByRole('listitem');
const boxes = (page) => page.locator('.react-flow__node');

test('a scenario becomes a sequence with details, playback and a flowchart copy', async ({ page }) => {
  await page.goto('/flowchart');
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(rows(page)).toHaveCount(5);
  await page.getByRole('button', { name: /^New Order Single from CLIENT_DESK/ }).click();
  await expect(page.getByRole('region', { name: 'Fields' })).toContainText('MSFT');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.getByText('1 of 5')).toBeVisible();
  await page.getByRole('button', { name: /Edit as flowchart/ }).click();
  await expect(boxes(page)).toHaveCount(5);
  await page.reload();
  await expect(boxes(page)).toHaveCount(5);

  // Leaving for another tool straight after a change keeps it too.
  await page.getByTitle('Click or drag to add: End').click();
  await page.evaluate(() => document.querySelector('footer a[href="/about"]').click());
  await expect(page).toHaveURL(/about/);
  await page.goBack();
  await expect(boxes(page)).toHaveCount(6);
});

test('build a chart: add, connect, rename, undo, save as a template', async ({ page }) => {
  await page.goto('/flowchart');
  await page.getByRole('button', { name: 'Flowchart', exact: true }).click();
  await page.getByTitle('Click or drag to add: Start').click();
  await page.getByTitle('Click or drag to add: Decision').click();
  await expect(boxes(page)).toHaveCount(2);
  await page.waitForTimeout(400); // the view settles
  const from = await boxes(page).nth(0).locator('.react-flow__handle.source').boundingBox();
  const to = await boxes(page).nth(1).locator('.react-flow__handle.target').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);

  await boxes(page).nth(0).dblclick();
  await page.getByLabel('Box text').fill('Market opens');
  await page.keyboard.press('Enter');
  await expect(boxes(page).nth(0)).toContainText('Market opens');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(boxes(page).nth(0)).toContainText('Start');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(boxes(page).nth(0)).toContainText('Market opens');

  await page.getByRole('button', { name: 'Save this chart as a template' }).click();
  await page.getByLabel('Name').fill('Opening');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Clear the chart' }).click();
  await expect(boxes(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Opening', exact: true }).click();
  await expect(boxes(page)).toHaveCount(2);

  await boxes(page).nth(1).click();
  await page.keyboard.press('Delete');
  await expect(boxes(page)).toHaveCount(1);
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
});

test('a chart saved by the old version opens', async ({ page }) => {
  await page.addInitScript(() => {
    const node = (id, x) => ({ id, type: 'process', position: { x, y: 0 }, data: { label: `Seq ${id}`, meta: { tagList: [{ tag: '35', val: 'D' }] } } });
    localStorage.setItem('fixify-flowchart-nodes', JSON.stringify([node('1', 0), node('2', 220)]));
    localStorage.setItem('fixify-flowchart-edges', JSON.stringify([{ id: 'e', source: '1', target: '2', animated: true }]));
  });
  await page.goto('/flowchart');
  await expect(boxes(page)).toHaveCount(2);
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
});
