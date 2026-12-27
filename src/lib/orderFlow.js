// The messages that belong to one order, allocation or indication, gathered from every loaded file.
// Files stay recognisable: each result names the file or files it was found in.

const tagOf = (line, tag) => line.validation?.tags?.[tag] || '';
const lower = (value) => (value ? value.toLowerCase() : null);

const idsOf = (line) => ({
  clOrd: lower(line.clOrdID),
  origClOrd: lower(tagOf(line, '41')),
  order: lower(tagOf(line, '37')),
  alloc: lower(tagOf(line, '70')),
  refAlloc: lower(tagOf(line, '72')),
  ioi: lower(tagOf(line, '23')),
  refIoi: lower(tagOf(line, '26')),
});

export const hasLinks = (line) => Boolean(line) && Object.values(idsOf(line)).some(Boolean);

/** Every line linked to `seed`, following replaces and broker IDs, in time order: { ...line, files: [name] }. */
export function linkedMessages(files, seed) {
  if (!hasLinks(seed)) return [];
  const first = idsOf(seed);
  const clOrds = new Set([first.clOrd, first.origClOrd].filter((id) => id && id !== first.order));
  const orders = new Set([first.order].filter(Boolean));
  const allocs = new Set([first.alloc, first.refAlloc].filter(Boolean));
  const iois = new Set([first.ioi, first.refIoi].filter(Boolean));

  const lines = files.flatMap((file) => file.parsedLines.map((line) => ({ line, file: file.name, ids: idsOf(line) })));
  // A new order cannot carry the broker's ID yet, so tag 37 on one is not trusted.
  const matches = ({ line, ids }) =>
    clOrds.has(ids.clOrd) || clOrds.has(ids.origClOrd) || (line.msgType !== 'D' && orders.has(ids.order))
    || allocs.has(ids.alloc) || allocs.has(ids.refAlloc) || iois.has(ids.ioi) || iois.has(ids.refIoi);

  const size = () => clOrds.size + orders.size + allocs.size + iois.size;
  for (let before = -1, round = 0; before !== size() && round < 10; round++) {
    before = size();
    for (const entry of lines) {
      if (!matches(entry)) continue;
      const { ids } = entry;
      if (ids.order) orders.add(ids.order);
      for (const id of [ids.clOrd, ids.origClOrd]) if (id && id !== ids.order && !orders.has(id)) clOrds.add(id);
      for (const id of [ids.alloc, ids.refAlloc]) if (id) allocs.add(id);
      for (const id of [ids.ioi, ids.refIoi]) if (id) iois.add(id);
    }
  }
  return lines
    .filter(matches)
    .map(({ line, file }) => ({ ...line, files: [file] }))
    .sort((a, b) => a.timestampObj.getTime() - b.timestampObj.getTime());
}

/** One message recorded by both sides appears in both logs. It becomes one entry that names both files. */
export function mergeCopies(messages) {
  const seen = new Map();
  const merged = [];
  for (const m of messages) {
    const key = ['49', '56', '34', '35', '52', '10'].map((tag) => tagOf(m, tag));
    const id = key[2] && key[4] ? key.join('\x01') : null;
    // A repeat inside one file is a real repeat, so only copies from another file are joined.
    const twin = id && seen.get(id)?.find((e) => !e.files.includes(m.files[0]));
    if (twin) {
      twin.files.push(m.files[0]);
      twin.ids.push(m.id);
      continue;
    }
    const entry = { ...m, files: [...m.files], ids: [m.id] };
    merged.push(entry);
    if (id) seen.set(id, [...(seen.get(id) || []), entry]);
  }
  return merged;
}

/** The messages of one broker order ID, with the requests that led to it. */
export function forOrderId(messages, orderId) {
  const wanted = orderId.toLowerCase();
  const ids = new Set(messages.filter((m) => lower(tagOf(m, '37')) === wanted).flatMap((m) => [lower(m.clOrdID), lower(tagOf(m, '41'))]).filter(Boolean));
  return messages.filter((m) => lower(tagOf(m, '37')) === wanted || ids.has(lower(m.clOrdID)) || ids.has(lower(tagOf(m, '41'))));
}

const unique = (values) => [...new Set(values.filter((v) => v && v.trim()))];

/** The identifiers found in the messages, for headings and filters. */
export function idSummary(messages) {
  const orderIds = unique(messages.map((m) => tagOf(m, '37')));
  const known = new Set(orderIds.map(lower));
  return {
    orderIds,
    clOrdIds: unique(messages.map((m) => m.clOrdID)).filter((id) => !known.has(id.toLowerCase())),
    allocIds: unique(messages.flatMap((m) => [tagOf(m, '70'), tagOf(m, '72')])),
    ioiIds: unique(messages.flatMap((m) => [tagOf(m, '23'), tagOf(m, '26')])),
  };
}

/** All lines of all files in one list by time; `files` names where each came from. */
export function mergeByTime(files, order = 'asc') {
  const sign = order === 'desc' ? -1 : 1;
  return files
    .flatMap((file) => file.parsedLines.map((line) => ({ ...line, files: [file.name] })))
    .sort((a, b) => sign * ((a.timestampObj?.getTime() || 0) - (b.timestampObj?.getTime() || 0)));
}

/** A name no loaded file has yet, so two files called session.log stay apart. */
export function freeName(name, taken) {
  let result = name;
  for (let n = 2; taken.has(result); n++) result = name.replace(/(\.[^.]*)?$/, ` (${n})$1`);
  taken.add(result);
  return result;
}
