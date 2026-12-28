import { readFileSync } from 'node:fs';
import { expect, test } from './helpers.js';

const drag = async (page, box, from, to) => {
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 6 });
  await page.mouse.up();
};
const alpha = (page, x, y) => page.locator('canvas').evaluate((c, [px, py]) => c.getContext('2d').getImageData(px, py, 1, 1).data[3], [x, y]);

test('Whiteboard: arrow, box and eraser, with undo from the keyboard', async ({ page }) => {
  await page.goto('/draw');
  const clear = page.getByRole('button', { name: 'Clear the board' });
  const save = page.getByRole('button', { name: 'Save as an image' });
  await expect(clear).toBeDisabled();
  await expect(save).toBeDisabled();
  const box = await page.locator('canvas').boundingBox();

  await page.getByRole('button', { name: 'Box' }).click();
  await drag(page, box, [50, 50], [200, 150]);
  await expect(clear).toBeEnabled();
  expect(await alpha(page, 120, 50)).toBeGreaterThan(0);
  expect(await alpha(page, 120, 100)).toBe(0); // only the outline

  await page.getByRole('button', { name: 'Arrow' }).click();
  await drag(page, box, [200, 100], [320, 100]);
  expect(await alpha(page, 260, 100)).toBeGreaterThan(0);

  await page.keyboard.press('Control+z');
  expect(await alpha(page, 260, 100)).toBe(0);
  expect(await alpha(page, 120, 50)).toBeGreaterThan(0);
  await page.keyboard.press('Control+y');
  expect(await alpha(page, 260, 100)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Eraser' }).click();
  await drag(page, box, [260, 80], [260, 120]);
  expect(await alpha(page, 260, 100)).toBe(0);

  // The picture has a solid background and the drawing is still there after a reload.
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(readFileSync(await file.path()).length).toBeGreaterThan(500);
  await page.reload();
  await expect(clear).toBeEnabled();
  expect(await alpha(page, 120, 50)).toBeGreaterThan(0);
  await clear.click();
  await expect(save).toBeDisabled();
});

test('Whiteboard: colors, size and dots', async ({ page }) => {
  await page.goto('/draw');
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await page.getByLabel('Size').fill('8');
  await expect(page.locator('output')).toHaveText('8px');
  const board = page.locator('canvas');
  const box = await board.boundingBox();
  await page.mouse.click(box.x + 60, box.y + 60);
  expect(await board.evaluate((c) => [...c.getContext('2d').getImageData(60, 60, 1, 1).data])).toEqual([220, 38, 38, 255]);
  await expect(board).toHaveClass(/fx-dots/);
  await page.getByRole('button', { name: 'Dots' }).click();
  await expect(board).not.toHaveClass(/fx-dots/);
  await page.reload();
  await expect(board).not.toHaveClass(/fx-dots/);
  await expect(page.getByRole('button', { name: 'Red', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
