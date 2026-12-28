import { INK, LABEL_FONT, LINE, arrowPoints, boundsOf, capHeight, trimEnd } from '@/lib/board';

const css = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();
/** The colours and font of the theme in use. */
export const readLook = () => ({ ink: css('--foreground') || '#18181b', family: getComputedStyle(document.body).fontFamily });

const setFont = (ctx, size, look) => { ctx.font = `${size}px ${look.family}`; ctx.textBaseline = 'middle'; };

let ruler;
/** How much room text takes. */
export function measure(text, font, look) {
  ruler ??= document.createElement('canvas').getContext('2d');
  setFont(ruler, font, look);
  const lines = text.split('\n');
  return { w: Math.max(font / 2, ...lines.map((line) => ruler.measureText(line).width)), h: lines.length * font * LINE };
}

// Pictures load once. `onLoad` is called when one is ready to be drawn.
const pictures = new Map();
export function picture(src, onLoad) {
  let img = pictures.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    pictures.set(src, img);
  }
  if (img.complete) return img.naturalWidth ? img : null;
  if (onLoad) img.addEventListener('load', onLoad, { once: true });
  return null;
}

function trace(ctx, points) {
  ctx.moveTo(...points[0]);
  points.slice(1).forEach((p) => ctx.lineTo(...p));
}

function head(ctx, tip, before, size) {
  const angle = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
  const length = 10 + size * 2.5;
  ctx.beginPath();
  ctx.moveTo(...tip);
  for (const side of [-0.45, 0.45]) ctx.lineTo(tip[0] - length * Math.cos(angle + side), tip[1] - length * Math.sin(angle + side));
  ctx.closePath();
  ctx.fill();
}

function wrap(ctx, text, width) {
  return text.split('\n').flatMap((line) => {
    const out = [];
    let now = '';
    for (const word of line.split(' ')) {
      const next = now ? `${now} ${word}` : word;
      if (now && ctx.measureText(next).width > width) { out.push(now); now = word; } else now = next;
    }
    return [...out, now];
  });
}

function drawShape(ctx, { kind, x, y, w, h, text }, look, hideText) {
  ctx.beginPath();
  if (kind === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (kind === 'diamond') { trace(ctx, [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]]); ctx.closePath(); } else if (kind === 'cylinder') {
    const cap = capHeight({ h });
    ctx.ellipse(x + w / 2, y + cap, w / 2, cap, 0, 0, Math.PI * 2);
    ctx.moveTo(x, y + cap);
    ctx.lineTo(x, y + h - cap);
    ctx.ellipse(x + w / 2, y + h - cap, w / 2, cap, 0, Math.PI, 0, true);
    ctx.lineTo(x + w, y + cap);
  } else ctx.roundRect(x, y, w, h, kind === 'round' ? Math.min(16, w / 2, h / 2) : 0);
  ctx.stroke();
  if (!text || hideText) return;
  setFont(ctx, LABEL_FONT, look);
  ctx.textAlign = 'center';
  const step = LABEL_FONT * LINE;
  const lines = wrap(ctx, text, Math.max(24, w * (kind === 'diamond' ? 0.6 : 1) - 16));
  const middle = y + h / 2 + (kind === 'cylinder' ? capHeight({ h }) / 2 : 0);
  lines.forEach((line, i) => ctx.fillText(line, x + w / 2, middle + (i - (lines.length - 1) / 2) * step));
}

/** Draws one object. `editing` is the id whose text is being typed, so it is not shown twice. */
export function drawItem(ctx, item, look, { editing, onLoad } = {}) {
  const color = item.color === INK ? look.ink : item.color;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = item.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (item.dash) ctx.setLineDash([item.size * 2 + 5, item.size * 2 + 5]);
  if (item.type === 'pen') {
    const { points } = item;
    ctx.beginPath();
    if (points.length === 1) { ctx.arc(...points[0], item.size / 2, 0, Math.PI * 2); ctx.fill(); } else {
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length - 1; i++) ctx.quadraticCurveTo(...points[i], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2);
      ctx.lineTo(...points.at(-1));
      ctx.stroke();
    }
  } else if (item.type === 'arrow') {
    const points = arrowPoints(item);
    const back = 6 + item.size * 2;
    let line = trimEnd(points, back);
    const start = trimEnd(points.toReversed(), back).at(-1);
    if (item.kind === 'both') line = trimEnd(line.toReversed(), back).toReversed();
    ctx.beginPath();
    trace(ctx, line);
    ctx.stroke();
    ctx.setLineDash([]);
    head(ctx, points.at(-1), trimEnd(points, back).at(-1), item.size);
    if (item.kind === 'both') head(ctx, points[0], start, item.size);
  } else if (item.type === 'shape') drawShape(ctx, item, look, editing === item.id);
  else if (item.type === 'text' && editing !== item.id) {
    setFont(ctx, item.font, look);
    item.text.split('\n').forEach((line, i) => ctx.fillText(line, item.x, item.y + (i + 0.5) * item.font * LINE));
  } else if (item.type === 'image') {
    const img = picture(item.src, onLoad);
    if (img) ctx.drawImage(img, item.x, item.y, item.w, item.h);
  }
  ctx.restore();
}

/** The drawing as a PNG, cut to its content; null while a picture in it is still loading. */
export function toPicture(items, look, { scale = 1, background } = {}) {
  if (items.some((item) => item.type === 'image' && !picture(item.src))) return null;
  const box = boundsOf(items);
  const margin = 24;
  const [w, h] = [box.w + margin * 2, box.h + margin * 2];
  const zoom = Math.min(scale, 4000 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * zoom);
  canvas.height = Math.ceil(h * zoom);
  const ctx = canvas.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(zoom, zoom);
  ctx.translate(margin - box.x, margin - box.y);
  items.forEach((item) => drawItem(ctx, item, look));
  return canvas.toDataURL();
}

/** A picture from before drawings were objects, or from a chat, without its empty edges: { x, y, w, h, src } or null. */
export function cutPicture(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const [w, h] = [canvas.width, canvas.height] = [img.width, img.height];
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, w, h);
      let [x1, y1, x2, y2] = [w, h, -1, -1];
      for (let i = 3, n = 0; i < data.length; i += 4, n++) {
        if (!data[i]) continue;
        const x = n % w;
        const y = (n - x) / w;
        if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
      }
      if (x2 < 0) { resolve(null); return; }
      const cut = document.createElement('canvas');
      cut.width = x2 - x1 + 1;
      cut.height = y2 - y1 + 1;
      cut.getContext('2d').drawImage(canvas, -x1, -y1);
      resolve({ x: x1, y: y1, w: cut.width, h: cut.height, src: cut.toDataURL() });
    };
    img.src = src;
  });
}
