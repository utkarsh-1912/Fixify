// Comparing FIX messages field by field, and two logs transaction by transaction.

import { validateFIXMessage } from './fixParser';
import { tagNameIn, valueMeaningIn } from './fixVersions';

const HEADER_TAGS = new Set(['49', '56', '34', '52', '115', '128', '50', '57']);
const TRAILER_TAGS = new Set(['10', '89', '93', '90', '91']);
export const ADMIN_TAGS = new Set(['8', '9', '10', '34', '35', '49', '56', '52', '115', '128', '43', '97', '122']);

const splitLines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const wireRank = (tag) => ['8', '9', '35'].indexOf(tag) + 1 || (HEADER_TAGS.has(tag) ? 4 : TRAILER_TAGS.has(tag) ? 9 : 5);

/** tag#occurrence -> value, so repeating-group members line up with their counterpart. */
function byOccurrence(tagList) {
  const seen = {};
  return new Map(tagList.map(({ tag, val }) => [`${tag}#${(seen[tag] = (seen[tag] ?? -1) + 1)}`, val]));
}

function describe(line, delimiter) {
  const parsed = line ? validateFIXMessage(line, delimiter) : null;
  const tagList = parsed?.tagList ?? [];
  return {
    fields: byOccurrence(tagList),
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
      .map((key) => ({ key, tag: key.split('#')[0], occurrence: Number(key.split('#')[1]) }))
      .sort((x, y) => wireRank(x.tag) - wireRank(y.tag) || Number(x.tag) - Number(y.tag) || x.occurrence - y.occurrence)
      .map(({ key, tag, occurrence }) => {
        const v1 = a.fields.get(key);
        const v2 = b.fields.get(key);
        const name = tagNameIn(tag, v1 !== undefined ? a.version : b.version);
        let status = 'match';
        if (v1 === undefined) status = 'missingIn1';
        else if (v2 === undefined) status = 'missingIn2';
        else if (v1 !== v2 && type !== 'tags') status = 'mismatch';
        return {
          tag,
          key,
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
        full,
      },
    };
  });
}

export const isIdentical = ({ tagDiff }) => tagDiff.mismatch.length + tagDiff.missingIn1.length + tagDiff.missingIn2.length === 0;

const summarise = (values, max = 8) =>
  values.length === 0 ? '—' : values.slice(0, max).join(', ') + (values.length > max ? `, +${values.length - max} more` : '');

/** One row per tag, with the values of a repeating group joined. */
export function groupByTag(rows = []) {
  const grouped = new Map();
  for (const { tag, tagName, val1, val2, mappedVal1, mappedVal2, status } of rows) {
    if (!grouped.has(tag)) {
      grouped.set(tag, { tag, tagName: tagName.replace(/\s+\(Group #\d+\)$/, ''), values1: [], values2: [], mappedValues1: [], mappedValues2: [], status: 'match', occurrences: 0 });
    }
    const row = grouped.get(tag);
    row.occurrences++;
    if (val1 !== null) row.values1.push(val1);
    if (val2 !== null) row.values2.push(val2);
    if (mappedVal1 !== null) row.mappedValues1.push(mappedVal1);
    if (mappedVal2 !== null) row.mappedValues2.push(mappedVal2);
    if (status === 'mismatch' || (status !== 'match' && row.status === 'match')) row.status = status;
  }
  return [...grouped.values()]
    .map((row) => ({
      ...row,
      val1: summarise(row.values1),
      val2: summarise(row.values2),
      mappedVal1: summarise(row.mappedValues1),
      mappedVal2: summarise(row.mappedValues2),
    }))
    .sort((a, b) => Number(a.tag) - Number(b.tag));
}

/** Pairs messages of two logs that carry the same ClOrdID, ExecID and OrderID, in order of appearance. */
export function correlateLogs(text1, text2, delimiter = '|') {
  const parse = (text) => splitLines(text).map((line, i) => ({ line, lineNumber: i + 1, tags: validateFIXMessage(line, delimiter, { light: true })?.tags ?? {} }));
  const keyOf = ({ tags }) => [tags[11], tags[17], tags[37]].filter(Boolean).join('|');

  const log2 = parse(text2);
  const waiting = new Map();
  for (const m of log2) {
    const key = keyOf(m);
    if (!key) continue;
    if (!waiting.has(key)) waiting.set(key, { next: 0, messages: [] });
    waiting.get(key).messages.push(m);
  }
  const used = new Set();
  const matches = [];
  const unmatched1 = [];
  for (const msg1 of parse(text1)) {
    const queue = waiting.get(keyOf(msg1));
    const msg2 = queue?.messages[queue.next];
    if (msg2) {
      queue.next++;
      used.add(msg2);
      matches.push({ msg1, msg2 });
    } else unmatched1.push(msg1);
  }
  return { matches, unmatched1, unmatched2: log2.filter((m) => !used.has(m)) };
}
