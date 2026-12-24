// Line and word differences between two texts. Pure, and quick on files of several hundred thousand lines.

const MAX_EDITS = 400; // beyond this, a stretch without any common unique line counts as rewritten
const MAX_ALIGN = 2500; // removed x added lines that are matched up by similarity
const MAX_WORDS = 3000; // longer lines are marked as a whole

/** Longest increasing run of `pairs` ([i, j], sorted by i) by j. */
function increasing(pairs) {
  const tails = [];
  const previous = new Array(pairs.length);
  pairs.forEach(([, j], k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]][1] < j) lo = mid + 1;
      else hi = mid;
    }
    previous[k] = lo ? tails[lo - 1] : -1;
    tails[lo] = k;
  });
  const run = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = previous[k]) run.push(pairs[k]);
  return run.reverse();
}

/** Myers' shortest edit script for one stretch; writes the matches it finds into `match`. */
function shortestEdit(a, b, a0, a1, b0, b1, match) {
  const n = a1 - a0;
  const m = b1 - b0;
  const limit = Math.min(n + m, MAX_EDITS);
  const v = new Int32Array(2 * limit + 3);
  const at = limit + 1;
  const trace = [];
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice(at - d - 1, at + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[at + k - 1] < v[at + k + 1]) ? v[at + k + 1] : v[at + k - 1] + 1;
      while (x < n && x - k < m && a[a0 + x] === b[b0 + x - k]) x++;
      v[at + k] = x;
      if (x < n || x - k < m) continue;
      // Walk back through the saved states.
      let y = m;
      for (let e = d; e > 0; e--) {
        const saved = trace[e];
        const get = (diagonal) => saved[diagonal + e + 1];
        const diagonal = x - y;
        const from = diagonal === -e || (diagonal !== e && get(diagonal - 1) < get(diagonal + 1)) ? diagonal + 1 : diagonal - 1;
        const px = get(from);
        const py = px - from;
        while (x > px && y > py) match[a0 + --x] = b0 + --y;
        [x, y] = [px, py];
      }
      while (x > 0 && y > 0) match[a0 + --x] = b0 + --y;
      return;
    }
  }
}

/** For each item of `a`, the index of its counterpart in `b`, or -1. Counterparts never cross. */
export function matchSequences(a, b) {
  const match = new Int32Array(a.length).fill(-1);
  const todo = [[0, a.length, 0, b.length]];
  while (todo.length) {
    let [a0, a1, b0, b1] = todo.pop();
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) match[a0++] = b0++;
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) match[--a1] = --b1;
    if (a0 === a1 || b0 === b1) continue;

    // Items that occur once on both sides are safe anchors; the stretches between them are solved alone.
    const seen = new Map();
    for (let i = a0; i < a1; i++) seen.set(a[i], seen.has(a[i]) ? null : { i, j: -1 });
    for (let j = b0; j < b1; j++) {
      const s = seen.get(b[j]);
      if (s) s.j = s.j === -1 ? j : -2;
    }
    const anchors = increasing([...seen.values()].filter((s) => s && s.j >= 0).map((s) => [s.i, s.j]));
    if (!anchors.length) {
      shortestEdit(a, b, a0, a1, b0, b1, match);
      continue;
    }
    let [i0, j0] = [a0, b0];
    for (const [i, j] of anchors) {
      match[i] = j;
      todo.push([i0, i, j0, j]);
      [i0, j0] = [i + 1, j + 1];
    }
    todo.push([i0, a1, j0, b1]);
  }
  return match;
}

const words = (line) => line.match(/[\p{L}\p{N}_]+/gu) ?? [];

/** Share of words two lines have in common, 0 to 1. */
function similarity(w1, w2) {
  if (!w1.length || !w2.length) return 0;
  const left = new Map();
  for (const w of w1) left.set(w, (left.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of w2) {
    const n = left.get(w);
    if (n) {
      common++;
      left.set(w, n - 1);
    }
  }
  return (2 * common) / (w1.length + w2.length);
}

/** Turns removed lines a0..a1 and added lines b0..b1 into rows, putting edited lines next to each other. */
function changeRows(lines1, lines2, a0, a1, b0, b1) {
  const n = a1 - a0;
  const m = b1 - b0;
  const w1 = lines1.slice(a0, a1).map(words);
  const w2 = lines2.slice(b0, b1).map(words);
  const like = (i, j) => {
    const s = similarity(w1[i], w2[j]);
    return s >= 0.5 ? s : 0;
  };
  const pairs = [];
  if (n * m <= MAX_ALIGN) {
    const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const s = like(i, j);
        best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s ? s + best[i + 1][j + 1] : 0);
      }
    }
    for (let i = 0, j = 0; i < n && j < m; ) {
      const s = like(i, j);
      if (s && best[i][j] === s + best[i + 1][j + 1]) pairs.push([i++, j++]);
      else if (best[i][j] === best[i + 1][j]) i++;
      else j++;
    }
  } else {
    for (let k = 0; k < Math.min(n, m); k++) if (like(k, k)) pairs.push([k, k]);
  }
  const rows = [];
  let [i, j] = [0, 0];
  for (const [pi, pj] of [...pairs, [n, m]]) {
    while (i < pi) rows.push({ type: 'removed', a: a0 + i++, b: null });
    while (j < pj) rows.push({ type: 'added', a: null, b: b0 + j++ });
    if (i < n && j < m) rows.push({ type: 'changed', a: a0 + i++, b: b0 + j++ });
  }
  return rows;
}

export const splitLines = (text) => {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/**
 * Compares two texts line by line. `blocks` alternate between { same: true, a, b, count } and
 * { same: false, rows: [{ type: 'changed' | 'removed' | 'added', a, b }] }; a and b are line indexes.
 */
export function diffLines(text1, text2, { ignoreSpace = false, ignoreCase = false } = {}) {
  const lines1 = splitLines(text1);
  const lines2 = splitLines(text2);
  const ids = new Map();
  const id = (line) => {
    let key = ignoreSpace ? line.replace(/\s+/g, '') : line;
    if (ignoreCase) key = key.toLowerCase();
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  };
  const match = matchSequences(lines1.map(id), lines2.map(id));

  const blocks = [];
  const counts = { changed: 0, removed: 0, added: 0 };
  let [i, j] = [0, 0];
  while (i < lines1.length || j < lines2.length) {
    let count = 0;
    while (i + count < lines1.length && match[i + count] === j + count) count++;
    if (count) {
      blocks.push({ same: true, a: i, b: j, count });
      i += count;
      j += count;
      continue;
    }
    let endA = i;
    while (endA < lines1.length && match[endA] === -1) endA++;
    const endB = endA < lines1.length ? match[endA] : lines2.length;
    const rows = changeRows(lines1, lines2, i, endA, j, endB);
    rows.forEach((r) => counts[r.type]++);
    blocks.push({ same: false, rows });
    [i, j] = [endA, endB];
  }
  return { lines1, lines2, blocks, counts, lineEndingsDiffer: /\r\n/.test(text1) !== /\r\n/.test(text2) };
}

/** Splits two versions of a line into [{ text, changed }] for each side. */
export function diffWords(line1, line2, { ignoreCase = false, ignoreSpace = false } = {}) {
  const tokens = [line1, line2].map((l) => l.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? []);
  if (tokens.some((t) => t.length > MAX_WORDS)) return [[{ text: line1, changed: true }], [{ text: line2, changed: true }]];
  const [k1, k2] = tokens.map((t) => (ignoreCase ? t.map((w) => w.toLowerCase()) : t));
  const match = matchSequences(k1, k2);
  const matched2 = new Set(match);
  const join = (list, isMatched) => {
    const parts = [];
    list.forEach((text, i) => {
      const changed = !isMatched(i) && !(ignoreSpace && !text.trim());
      const last = parts[parts.length - 1];
      if (last?.changed === changed) last.text += text;
      else parts.push({ text, changed });
    });
    return parts;
  };
  return [join(tokens[0], (i) => match[i] >= 0), join(tokens[1], (j) => matched2.has(j))];
}
