import { readFileSync } from 'node:fs';
import { expect, test } from './helpers.js';

const SCENE = 'fixify-whiteboard-scene';
const PICTURE = 'fixify-whiteboard-data';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.items ?? [], SCENE);
const alpha = (page, x, y) => page.locator('canvas').evaluate((c, [px, py]) => c.getContext('2d').getImageData(px, py, 1, 1).data[3], [x, y]);
const open = async (page) => {
  await page.goto('/draw');
  await expect(page.locator('canvas')).toHaveAttribute('data-ready', 'true');
  const box = await page.locator('canvas').boundingBox();
  const at = (x, y) => [box.x + x, box.y + y];
  return {
    at,
    drag: async (from, to) => {
      await page.mouse.move(...at(...from));
      await page.mouse.down();
      await page.mouse.move(...at(...to), { steps: 6 });
      await page.mouse.up();
    },
    click: (x, y) => page.mouse.click(...at(x, y)),
  };
};
const pickKind = async (page, menu, kind) => {
  await button(page, menu).click();
  await page.getByRole('menuitemradio', { name: kind, exact: true }).click();
};

test('Whiteboard: a shape is drawn, moved, resized, recolored, copied, deleted and restored', async ({ page }) => {
  const board = await open(page);
  await expect(button(page, 'Clear the board')).toBeDisabled();
  await expect(button(page, 'Save as an image')).toBeDisabled();
  await pickKind(page, 'Shapes', 'Rectangle');
  await board.drag([50, 50], [200, 150]);
  await expect(button(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
  expect(await alpha(page, 120, 50)).toBeGreaterThan(0);
  expect(await alpha(page, 120, 100)).toBe(0); // only the outline

  await board.drag([120, 100], [220, 130]);
  await expect.poll(() => saved(page)).toMatchObject([{ kind: 'rect', x: 150, y: 80, w: 150, h: 100 }]);
  await board.drag([306, 186], [356, 236]); // the lower right corner of the frame
  await expect.poll(() => saved(page)).toMatchObject([{ x: 150, y: 80, w: 200, h: 150 }]);

  await button(page, 'Red').click();
  await expect(button(page, 'Red')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Dashed line').click();
  await expect.poll(() => saved(page)).toMatchObject([{ color: '#dc2626', dash: true }]);

  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect.poll(async () => (await saved(page)).length).toBe(2);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await saved(page)).length).toBe(2);
  await page.keyboard.press('Control+y');
  await expect.poll(async () => (await saved(page)).length).toBe(1);

  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Save as an image').click()]);
  expect(readFileSync(await file.path()).length).toBeGreaterThan(500);
  await page.reload();
  await expect(button(page, 'Clear the board')).toBeEnabled();
  await board.click(250, 150); // still an object after a reload
  await expect(page.getByRole('group', { name: 'Selection' })).toBeVisible();
  await button(page, 'Clear the board').click();
  await expect(button(page, 'Save as an image')).toBeDisabled();
});

test('Whiteboard: every shape and arrow, and the eraser', async ({ page }) => {
  const board = await open(page);
  const shapes = ['Rectangle', 'Rounded rectangle', 'Ellipse', 'Diamond', 'Cylinder'];
  for (const [i, kind] of shapes.entries()) {
    await pickKind(page, 'Shapes', kind);
    await board.drag([40 + i * 130, 40], [140 + i * 130, 120]);
  }
  for (const [i, kind] of ['Arrow', 'Elbow', 'Curved', 'Two-way', 'Dashed'].entries()) {
    await pickKind(page, 'Arrows', kind);
    await board.drag([40 + i * 130, 200], [140 + i * 130, 260]);
  }
  await expect.poll(async () => (await saved(page)).map((i) => i.kind)).toEqual(['rect', 'round', 'ellipse', 'diamond', 'cylinder', 'straight', 'elbow', 'curve', 'both', 'straight']);
  expect((await saved(page)).at(-1).dash).toBe(true);

  await page.keyboard.press('Escape');
  await page.keyboard.press('e');
  await board.drag([90, 180], [90, 280]); // across the first arrow
  await expect.poll(async () => (await saved(page)).length).toBe(9);
  expect(await alpha(page, 90, 230)).toBe(0);

  await page.keyboard.press('v');
  await board.drag([10, 20], [700, 140]); // a box around the shapes
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await saved(page)).map((i) => i.type)).toEqual(['arrow', 'arrow', 'arrow', 'arrow']);
});

test('Whiteboard: text is typed on the board and edited later, also inside a shape', async ({ page }) => {
  const board = await open(page);
  await page.keyboard.press('t');
  await board.click(100, 100);
  const text = page.getByRole('textbox', { name: 'Text on the board' });
  await expect(text).toBeFocused();
  await page.keyboard.type('New Order vs Ack'); // the letters are not taken as shortcuts
  await page.keyboard.press('Escape');
  await expect(text).toHaveCount(0);
  await expect.poll(() => saved(page)).toMatchObject([{ type: 'text', text: 'New Order vs Ack' }]);

  await page.mouse.dblclick(...board.at(130, 100));
  await expect(text).toHaveValue('New Order vs Ack');
  await text.fill('Reject');
  await board.click(500, 300);
  await expect.poll(() => saved(page)).toMatchObject([{ text: 'Reject' }]);

  await page.keyboard.press('Escape');
  await pickKind(page, 'Shapes', 'Ellipse');
  await board.drag([300, 60], [460, 160]);
  await page.keyboard.press('Enter');
  await text.fill('Broker');
  await page.keyboard.press('Control+Enter');
  await expect.poll(async () => (await saved(page)).at(-1)).toMatchObject({ kind: 'ellipse', text: 'Broker' });

  // Text without letters leaves nothing behind.
  await page.mouse.dblclick(...board.at(600, 60));
  await page.keyboard.press('Escape');
  await expect(text).toHaveCount(0);
  expect(await saved(page)).toHaveLength(2);
});

test('Whiteboard: pen, colors, size and dots', async ({ page }) => {
  const board = await open(page);
  await page.keyboard.press('p');
  await button(page, 'Red').click();
  await page.getByLabel('Size').fill('8');
  await expect(page.locator('output')).toHaveText('8px');
  await board.click(60, 60);
  const canvas = page.locator('canvas');
  await expect.poll(() => canvas.evaluate((c) => [...c.getContext('2d').getImageData(60, 60, 1, 1).data])).toEqual([220, 38, 38, 255]);
  await board.drag([100, 100], [200, 140]);
  await page.keyboard.press('v');
  await board.drag([150, 120], [250, 220]); // a pen line moves like everything else
  await expect.poll(async () => (await saved(page))[1]?.points[0]).toEqual([200, 200]);
  await expect(canvas).toHaveClass(/fx-dots/);
  await button(page, 'Dots').click();
  await page.reload();
  await expect(canvas).not.toHaveClass(/fx-dots/);
});

test('Whiteboard: an older drawing and one taken from a chat are kept as pictures', async ({ page }) => {
  await page.goto('/about');
  const put = (color) => page.evaluate(([key, fill]) => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    const ctx = c.getContext('2d');
    ctx.fillStyle = fill;
    ctx.fillRect(100, 80, 60, 40);
    localStorage.setItem(key, c.toDataURL());
  }, [PICTURE, color]);
  await put('#ff0000');
  const board = await open(page);
  expect(await alpha(page, 130, 100)).toBe(255);
  await board.drag([130, 100], [230, 100]);
  await expect.poll(() => saved(page)).toMatchObject([{ type: 'image', x: 200, y: 80, w: 60, h: 40 }]);
  await page.reload();
  await expect.poll(() => alpha(page, 230, 100)).toBe(255);

  await put('#0000ff'); // what Team Chat does with "Use these here"
  await page.reload();
  const pixel = () => page.locator('canvas').evaluate((c) => [...c.getContext('2d').getImageData(130, 100, 1, 1).data]);
  await expect.poll(pixel).toEqual([0, 0, 255, 255]);
  await button(page, 'Undo').click(); // the own drawing is one step back
  await expect.poll(() => alpha(page, 230, 100)).toBe(255);
});
