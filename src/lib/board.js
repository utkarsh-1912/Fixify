// The Whiteboard's drawing: a list of objects, bottom first, that never change in place.
//   pen    { points: [[x, y], …] }
//   shape  { kind, x, y, w, h, text }     arrow { kind, x1, y1, x2, y2 }
//   text   { x, y, w, h, text, font }     image { x, y, w, h, src }
// Each also has id, color ('ink' is the theme's own text colour), size (line width) and dash.

export const SHAPES = ['rect', 'round', 'ellipse', 'diamond', 'cylinder'];
export const ARROWS = ['straight', 'elbow', 'curve', 'both'];
export const INK = 'ink';
export const LINE = 1.25; // line height of text
export const LABEL_FONT = 16; // text inside a shape

const MAX_ITEMS = 5000;
const MAX_POINTS = 20_000;
const MAX_TEXT = 5000;
const FAR = 100_000;

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= FAR;
const round = (v) => Math.round(v * 10) / 10;

let last = 0;
export const newId = () => `${Date.now().toString(36)}-${(++last).toString(36)}`;

const box = (points) => {
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
};

/** The corners an arrow passes, from start to end. A curve is many short lines. */
export function arrowPoints({ kind, x1, y1, x2, y2 }) {
  const wide = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const bend = wide ? [[mx, y1], [mx, y2]] : [[x1, my], [x2, my]];
  if (kind === 'elbow') return [[x1, y1], ...bend, [x2, y2]];
  if (kind !== 'curve') return [[x1, y1], [x2, y2]];
  const [a, b] = bend;
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const u = 1 - t;
    const at = (p, q, r, s) => u ** 3 * p + 3 * u * u * t * q + 3 * u * t * t * r + t ** 3 * s;
    return [at(x1, a[0], b[0], x2), at(y1, a[1], b[1], y2)];
  });
}

/** Leaves out the last `length` of a line, so that it does not show behind an arrow head. */
export function trimEnd(points, length) {
  const out = points.slice();
  let left = length;
  while (out.length > 1) {
    const [a, b] = [out.at(-2), out.at(-1)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > left) { out[out.length - 1] = [b[0] - ((b[0] - a[0]) * left) / d, b[1] - ((b[1] - a[1]) * left) / d]; return out; }
    left -= d;
    out.pop();
  }
  return out;
}

export const capHeight = ({ h }) => Math.min(h * 0.18, 18); // half the height of a cylinder's lid

/** The visible lines of an object, for finding what is under the pointer. */
function outline(item) {
  if (item.type === 'pen') return item.points;
  if (item.type === 'arrow') return arrowPoints(item);
  const { x, y, w, h } = item;
  if (item.kind === 'diamond') return [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2], [x + w / 2, y]];
  if (item.kind === 'ellipse') return Array.from({ length: 41 }, (_, i) => [x + w / 2 + (w / 2) * Math.cos((i * Math.PI) / 20), y + h / 2 + (h / 2) * Math.sin((i * Math.PI) / 20)]);
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
}

export function bounds(item) {
  if (item.type === 'pen' || item.type === 'arrow') return box(outline(item));
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

/** The box around several objects, or null. */
export function boundsOf(items) {
  if (!items.length) return null;
  return box(items.flatMap((item) => { const b = bounds(item); return [[b.x, b.y], [b.x + b.w, b.y + b.h]]; }));
}

export const boxesMeet = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

function distance([x, y], [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** Whether a point is on an object: on its line, or anywhere on text and pictures. */
export function touches(item, { x, y }, reach = 6) {
  const b = bounds(item);
  const near = reach + (item.size || 1) / 2;
  if (x < b.x - near || x > b.x + b.w + near || y < b.y - near || y > b.y + b.h + near) return false;
  if (item.type === 'text' || item.type === 'image') return true;
  const points = outline(item);
  if (points.length === 1) return distance([x, y], points[0], points[0]) <= near;
  for (let i = 1; i < points.length; i++) if (distance([x, y], points[i - 1], points[i]) <= near) return true;
  return false;
}

/** What a click picks: the top object whose line or text is there, else the smallest shape around the point. */
export function pick(items, at, reach = 6) {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].type !== 'image' && touches(items[i], at, reach)) return items[i];
  const around = items.filter((item) => item.type === 'shape' && at.x >= item.x && at.x <= item.x + item.w && at.y >= item.y && at.y <= item.y + item.h);
  if (around.length) return around.reduce((best, item) => (item.w * item.h <= best.w * best.h ? item : best));
  return items.findLast((item) => item.type === 'image' && touches(item, at, 0)) || null;
}

export function move(item, dx, dy) {
  if (item.type === 'pen') return { ...item, points: item.points.map(([x, y]) => [round(x + dx), round(y + dy)]) };
  if (item.type === 'arrow') return { ...item, x1: item.x1 + dx, y1: item.y1 + dy, x2: item.x2 + dx, y2: item.y2 + dy };
  return { ...item, x: item.x + dx, y: item.y + dy };
}

/** Moves and scales an object the way the box `from` becomes the box `to`. Text keeps its proportions. */
export function resize(item, from, to) {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  const px = (x) => to.x + (x - from.x) * sx;
  const py = (y) => to.y + (y - from.y) * sy;
  if (item.type === 'pen') return { ...item, points: item.points.map(([x, y]) => [round(px(x)), round(py(y))]) };
  if (item.type === 'arrow') return { ...item, x1: px(item.x1), y1: py(item.y1), x2: px(item.x2), y2: py(item.y2) };
  if (item.type === 'text') return { ...item, x: px(item.x), y: py(item.y), w: item.w * sy, h: item.h * sy, font: Math.max(4, item.font * sy) };
  return { ...item, x: px(item.x), y: py(item.y), w: item.w * sx, h: item.h * sy };
}

/** Copies with their own ids, a little further down and to the right. */
export const copies = (items, by = 16) => items.map((item) => ({ ...move(item, by, by), id: newId() }));

const IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const COLOR = /^(?:ink|#[0-9a-f]{6})$/i;

function readItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = {
    id: newId(), type: raw.type,
    color: COLOR.test(raw.color) ? raw.color : INK,
    size: isNumber(raw.size) ? Math.min(24, Math.max(1, raw.size)) : 3,
    dash: raw.dash === true,
  };
  const numbers = (...names) => (names.every((n) => isNumber(raw[n])) ? Object.fromEntries(names.map((n) => [n, raw[n]])) : null);
  const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_TEXT) : '';
  if (raw.type === 'pen') {
    const points = Array.isArray(raw.points) ? raw.points.slice(0, MAX_POINTS).filter((p) => Array.isArray(p) && isNumber(p[0]) && isNumber(p[1])).map(([x, y]) => [x, y]) : [];
    return points.length ? { ...base, points } : null;
  }
  if (raw.type === 'arrow') {
    const at = numbers('x1', 'y1', 'x2', 'y2');
    return at && ARROWS.includes(raw.kind) ? { ...base, kind: raw.kind, ...at } : null;
  }
  const at = numbers('x', 'y', 'w', 'h');
  if (!at || at.w < 0 || at.h < 0) return null;
  if (raw.type === 'shape') return SHAPES.includes(raw.kind) ? { ...base, kind: raw.kind, ...at, text } : null;
  if (raw.type === 'text') return text && isNumber(raw.font) ? { ...base, ...at, text, font: Math.max(4, raw.font) } : null;
  if (raw.type === 'image') return IMAGE.test(raw.src) ? { ...base, ...at, src: raw.src } : null;
  return null;
}

/** A short mark of a saved picture, to notice that it was replaced from somewhere else. */
export function markOf(picture) {
  if (!picture) return '';
  let hash = 5381;
  for (let i = 0; i < picture.length; i++) hash = ((hash * 33) ^ picture.charCodeAt(i)) >>> 0;
  return `${picture.length}-${hash.toString(36)}`;
}

export const writeScene = (items, picture) => JSON.stringify({ version: 1, picture: markOf(picture), items });

/** Reads a saved drawing: { items, picture }, or null. Anything unexpected in it is left out. */
export function readScene(text) {
  try {
    const raw = JSON.parse(text);
    if (raw?.version !== 1 || !Array.isArray(raw.items)) return null;
    return { items: raw.items.slice(0, MAX_ITEMS).map(readItem).filter(Boolean), picture: typeof raw.picture === 'string' ? raw.picture : '' };
  } catch {
    return null;
  }
}

/** Where a dragged shape or arrow ends. With `straight` an arrow snaps to 45° steps and a shape is as wide as high. */
export function endPoint(type, from, to, straight) {
  if (!straight) return to;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (type === 'shape') {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + side * (dx < 0 ? -1 : 1), y: from.y + side * (dy < 0 ? -1 : 1) };
  }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(dx, dy);
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
}
