// A record of what this browser sent and received. It never leaves the browser and holds no file contents.

export const HISTORY_KEY = 'fixify-fixdrop-history';
const MAX = 500;

export const readHistory = () => {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/** Adds { action, way, name, size, peer, result, fingerprint } and returns the new list, newest first. */
export const record = (entry) => {
  const list = [{ at: new Date().toISOString(), ...entry }, ...readHistory()].slice(0, MAX);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  return list;
};

const COLUMNS = ['at', 'action', 'way', 'name', 'size', 'peer', 'result', 'fingerprint'];
/** A leading = + - or @ would run as a formula in a spreadsheet, and names come from other people. */
const cell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
export const historyCsv = (list) =>
  ['Time (UTC),Action,Method,Name,Bytes,Other device,Result,Fingerprint', ...list.map((e) => COLUMNS.map((c) => cell(e[c])).join(','))].join('\r\n');
