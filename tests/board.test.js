import { describe, expect, it } from 'vitest';
import { arrowPoints, bounds, boundsOf, copies, markOf, move, pick, readScene, resize, touches, trimEnd, writeScene } from '@/lib/board';

const base = { color: 'ink', size: 2, dash: false };
const rect = { ...base, id: 'r', type: 'shape', kind: 'rect', x: 0, y: 0, w: 200, h: 100, text: '' };
const inner = { ...rect, id: 'i', x: 50, y: 30, w: 40, h: 40 };
const pen = { ...base, id: 'p', type: 'pen', points: [[10, 10], [30, 50]] };
const arrow = { ...base, id: 'a', type: 'arrow', kind: 'elbow', x1: 0, y1: 0, x2: 100, y2: 40 };
const text = { ...base, id: 't', type: 'text', x: 10, y: 10, w: 80, h: 20, text: 'Hi', font: 16 };

describe('board geometry', () => {
  it('bends an elbow in the middle and ends a curve where it should', () => {
    expect(arrowPoints(arrow)).toEqual([[0, 0], [50, 0], [50, 40], [100, 40]]);
    const curve = arrowPoints({ ...arrow, kind: 'curve' });
    expect(curve[0]).toEqual([0, 0]);
    expect(curve.at(-1)).toEqual([100, 40]);
  });
  it('trims a line across its corners', () => {
    expect(trimEnd([[0, 0], [10, 0], [10, 5]], 7)).toEqual([[0, 0], [8, 0]]);
    expect(trimEnd([[0, 0], [3, 0]], 9)).toEqual([[0, 0]]);
  });
  it('finds a shape by its line only, and picks the smallest shape around a point', () => {
    expect(touches(rect, { x: 100, y: 1 })).toBe(true);
    expect(touches(rect, { x: 150, y: 50 })).toBe(false);
    expect(pick([inner, rect], { x: 70, y: 50 }, 4).id).toBe('i');
    expect(pick([inner, rect], { x: 150, y: 50 }).id).toBe('r');
    expect(pick([rect], { x: 400, y: 50 })).toBeNull();
  });
  it('finds a single dot', () => {
    expect(touches({ ...pen, points: [[5, 5]] }, { x: 8, y: 5 })).toBe(true);
  });
  it('moves and resizes every kind', () => {
    expect(bounds(move(pen, 5, -5))).toEqual({ x: 15, y: 5, w: 20, h: 40 });
    const [from, to] = [{ x: 0, y: 0, w: 200, h: 100 }, { x: 0, y: 0, w: 100, h: 200 }];
    expect(bounds(resize(rect, from, to))).toEqual(to);
    expect(resize(arrow, from, to)).toMatchObject({ x2: 50, y2: 80 });
    expect(resize(text, from, to)).toMatchObject({ x: 5, y: 20, w: 160, h: 40, font: 32 });
    expect(resize(pen, { x: 10, y: 0, w: 0, h: 10 }, { x: 10, y: 0, w: 50, h: 20 }).points[0]).toEqual([10, 20]); // a straight line has no width
  });
  it('gives copies their own ids', () => {
    const [copy] = copies([rect]);
    expect(copy.id).not.toBe('r');
    expect(boundsOf([rect, copy])).toEqual({ x: 0, y: 0, w: 216, h: 116 });
  });
});

describe('a saved drawing', () => {
  it('comes back as it was', () => {
    const items = [rect, pen, arrow, text];
    const scene = readScene(writeScene(items, 'picture'));
    expect(scene.picture).toBe(markOf('picture'));
    expect(scene.items.map(({ id, ...rest }) => rest)).toEqual(items.map(({ id, ...rest }) => rest));
  });
  it('leaves out what it does not know, and is null when it is not a drawing', () => {
    expect(readScene('nope')).toBeNull();
    expect(readScene('{"version":2,"items":[]}')).toBeNull();
    const bad = [null, { type: 'x' }, { ...rect, w: 'a' }, { ...rect, kind: 'star' }, { ...text, text: '' }, { ...base, type: 'image', x: 0, y: 0, w: 1, h: 1, src: 'https://x/y.png' }, { ...rect, color: 'url(x)' }];
    const { items } = readScene(JSON.stringify({ version: 1, items: bad }));
    expect(items).toHaveLength(1);
    expect(items[0].color).toBe('ink');
  });
  it('notices another picture', () => {
    expect(markOf('data:a')).not.toBe(markOf('data:b'));
    expect(markOf(null)).toBe('');
  });
});
