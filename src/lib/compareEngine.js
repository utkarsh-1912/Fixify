// Comparing FIX messages field by field.

import { validateFIXMessage } from './fixParser';
import { tagNameIn, valueMeaningIn } from './fixVersions';

const HEADER_TAGS = new Set(['49', '56', '34', '52', '115', '128', '50', '57']);
const TRAILER_TAGS = new Set(['10', '89', '93', '90', '91']);
export const ADMIN_TAGS = new Set(['8', '9', '10', '34', '35', '49', '56', '52', '115', '128', '43', '97', '122']);

const splitLines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const wireRank = (tag) => ['8', '9', '35'].indexOf(tag) + 1 || (HEADER_TAGS.has(tag) ? 4 : TRAILER_TAGS.has(tag) ? 9 : 5);

// Spaces around a value and characters nobody can see do not make it another value.
const clean = (v) => v.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ').trim();
export const sameValue = (a, b) => a === b || (a != null && b != null && clean(a) === clean(b));

/** Which entries of two lists are the same ones in the same order: [[i, j], …]. */
function inOrder(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let [endA, endB] = [a.length, b.length];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const pairs = Array.from({ length: start }, (_, i) => [i, i]);
  const [n, m] = [endA - start, endB - start];
  if (n * m <= 4_000_000) {
    const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = a[start + i] === b[start + j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
      else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
    }
  } else for (let i = start; i < Math.min(endA, endB); i++) if (a[i] === b[i]) pairs.push([i, i]);
  for (let i = 0; i < a.length - endA; i++) pairs.push([endA + i, endB + i]);
  return pairs;
}

/**
 * Lines up the values one tag has in two messages, so an added or moved repeating group does not make all others differ.
 * Gives [{ pos1, pos2, status }]: 'match', 'moved' (the same value elsewhere), 'mismatch', 'missingIn1' or 'missingIn2'.
 */
export function alignValues(values1, values2) {
  const [a, b] = [values1.map(clean), values2.map(clean)];
  const found = inOrder(a, b);
  const [used1, used2] = [new Set(found.map(([i]) => i)), new Set(found.map(([, j]) => j))];
  const out = found.map(([pos1, pos2]) => ({ pos1, pos2, status: 'match' }));
  const elsewhere = new Map();
  b.forEach((v, j) => { if (!used2.has(j)) elsewhere.set(v, [...(elsewhere.get(v) ?? []), j]); });
  a.forEach((v, i) => {
    const j = used1.has(i) ? undefined : elsewhere.get(v)?.shift();
    if (j === undefined) return;
    used1.add(i);
    used2.add(j);
    out.push({ pos1: i, pos2: j, status: 'moved' });
  });
  // What is left has no equal. Values between the same two neighbours belong together, the rest is only in one message.
  const [left1, left2] = [a.map((_, i) => i).filter((i) => !used1.has(i)), b.map((_, j) => j).filter((j) => !used2.has(j))];
  const gap = (side, pos) => found.reduce((n, pair) => n + (pair[side] < pos), 0);
  const waiting = new Map();
  for (const j of left2) { const g = gap(1, j); waiting.set(g, [...(waiting.get(g) ?? []), j]); }
  for (const i of left1) {
    const j = waiting.get(gap(0, i))?.shift();
    out.push(j === undefined ? { pos1: i, pos2: null, status: 'missingIn2' } : { pos1: i, pos2: j, status: 'mismatch' });
  }
  for (const list of waiting.values()) for (const j of list) out.push({ pos1: null, pos2: j, status: 'missingIn1' });
  return out.sort((x, y) => (x.pos1 ?? x.pos2) - (y.pos1 ?? y.pos2) || (y.pos1 === null) - (x.pos1 === null));
}

function byTag(tagList) {
  const tags = new Map();
  for (const { tag, val } of tagList) { if (!tags.has(tag)) tags.set(tag, []); tags.get(tag).push(val); }
  return tags;
}

function describe(line, delimiter) {
  // The two messages may come from different places: one without the chosen delimiter has its own detected.
  const parsed = line ? validateFIXMessage(line, delimiter && line.includes(delimiter) ? delimiter : '') : null;
  const tagList = parsed?.tagList ?? [];
  return {
    fields: byTag(tagList),
    version: tagList.find(({ tag }) => tag === '8')?.val || 'FIX.4.4',
    msgType: parsed?.msgTypeName || (line ? 'Unknown' : 'Empty'),
    isValid: parsed?.isValid ?? false,
    tagCount: tagList.length,
    errors: parsed?.errors ?? [],
  };
}

/** Compares line n of one text with line n of the other. `type` "tags" ignores differing values. */
export function compareMessages(text1, text2, { delimiter = '|', type = 'values' } = {}) {
  const lines1 = splitLines(text1);
  const lines2 = splitLines(text2);
  return Array.from({ length: Math.max(lines1.length, lines2.length) }, (_, i) => {
    const line1 = lines1[i] || '';
    const line2 = lines2[i] || '';
    const a = describe(line1, delimiter);
    const b = describe(line2, delimiter);

    const full = [...new Set([...a.fields.keys(), ...b.fields.keys()])]
      .sort((x, y) => wireRank(x) - wireRank(y) || Number(x) - Number(y))
      .flatMap((tag) => alignValues(a.fields.get(tag) ?? [], b.fields.get(tag) ?? []).map((found, occurrence) => ({ tag, occurrence, ...found })))
      .map(({ tag, occurrence, pos1, pos2, status: found }) => {
        const key = `${tag}#${occurrence}`;
        const v1 = a.fields.get(tag)?.[pos1];
        const v2 = b.fields.get(tag)?.[pos2];
        const name = tagNameIn(tag, v1 !== undefined ? a.version : b.version);
        const status = type === 'tags' && (found === 'mismatch' || found === 'moved') ? 'match' : found;
        return {
          tag,
          key,
          occurrence,
          pos1,
          pos2,
          tagName: occurrence > 0 ? `${name} (Group #${occurrence + 1})` : name,
          val1: v1 ?? null,
          val2: v2 ?? null,
          mappedVal1: valueMeaningIn(tag, v1, a.version) ?? null,
          mappedVal2: valueMeaningIn(tag, v2, b.version) ?? null,
          status,
        };
      });

    return {
      lineIndex: i + 1,
      line1,
      line2,
      msgType1: a.msgType,
      msgType2: b.msgType,
      isValid1: a.isValid,
      isValid2: b.isValid,
      tagCount1: a.tagCount,
      tagCount2: b.tagCount,
      version1: a.version,
      version2: b.version,
      errors1: a.errors,
      errors2: b.errors,
      tagDiff: {
        missingIn1: full.filter((d) => d.status === 'missingIn1').map((d) => d.tag),
        missingIn2: full.filter((d) => d.status === 'missingIn2').map((d) => d.tag),
        mismatch: full.filter((d) => d.status === 'mismatch'),
        moved: full.filter((d) => d.status === 'moved'),
        full,
      },
    };
  });
}

export const isIdentical = ({ tagDiff }) => tagDiff.mismatch.length + tagDiff.moved.length + tagDiff.missingIn1.length + tagDiff.missingIn2.length === 0;

const joined = (values) => (values.length === 0 ? '—' : values.join(', '));

const RANK = ['match', 'moved', 'missingIn2', 'missingIn1', 'mismatch'];

/** One row per tag, with the values of a repeating group joined in message order, and in `values` side by side. */
export function groupByTag(rows = []) {
  const grouped = new Map();
  for (const { tag, tagName, status, ...value } of rows) {
    if (!grouped.has(tag)) grouped.set(tag, { tag, tagName: tagName.replace(/\s+\(Group #\d+\)$/, ''), values: [], status: 'match' });
    const row = grouped.get(tag);
    row.values.push({ ...value, status });
    if (RANK.indexOf(status) > RANK.indexOf(row.status)) row.status = status;
  }
  return [...grouped.values()]
    .map((row) => {
      const of = (n) => row.values.filter((v) => v[`pos${n}`] !== null).sort((x, y) => x[`pos${n}`] - y[`pos${n}`]);
      const [in1, in2] = [of(1), of(2)];
      const [values1, values2] = [in1.map((v) => v.val1), in2.map((v) => v.val2)];
      const [mappedValues1, mappedValues2] = [in1.map((v) => v.mappedVal1), in2.map((v) => v.mappedVal2)];
      return {
        ...row, values1, values2, mappedValues1, mappedValues2, occurrences: row.values.length,
        differs1: in1.map((v) => v.status !== 'match'), differs2: in2.map((v) => v.status !== 'match'),
        val1: joined(values1), val2: joined(values2), mappedVal1: joined(mappedValues1), mappedVal2: joined(mappedValues2),
      };
    })
    .sort((a, b) => Number(a.tag) - Number(b.tag));
}
