/** Where a dragged shape ends. With `straight` an arrow snaps to 45° steps and a box becomes a square. */
export function endPoint(tool, from, to, straight) {
  if (!straight) return to;
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (tool === 'box') {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: from.x + side * (dx < 0 ? -1 : 1), y: from.y + side * (dy < 0 ? -1 : 1) };
  }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(dx, dy);
  return { x: from.x + length * Math.cos(angle), y: from.y + length * Math.sin(angle) };
}

export function drawArrow(ctx, from, to, width) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const head = Math.min(length, 10 + width * 2.5);
  const base = { x: to.x - head * Math.cos(angle), y: to.y - head * Math.sin(angle) };
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(base.x, base.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  for (const side of [-1, 1]) ctx.lineTo(base.x + side * head * 0.5 * Math.sin(angle), base.y - side * head * 0.5 * Math.cos(angle));
  ctx.fill();
}

/** True when nothing is drawn: every pixel is fully transparent. */
export function isBlank(image) {
  const { data } = image;
  for (let i = 3; i < data.length; i += 4) if (data[i]) return false;
  return true;
}
