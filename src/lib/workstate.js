// Workspace-state sharing (chat "[WORKSTATE]" bundles): parsing, validation and a reversible apply.
//
// Wire format (unchanged, so old bundles keep working):
//   "[WORKSTATE]:" + JSON.stringify({ dialect?: string|null, tasks?: string|null, whiteboard?: string|null })
// where every value is the sender's raw localStorage string for that key.
//
// Everything received from a peer is untrusted: it is re-built from known fields with size caps, and the
// receiver's current values are backed up first so an import can be undone.

import { normalizeBoard } from './kanbanBoard';

export const WORKSTATE_PREFIX = '[WORKSTATE]:';

export const KEYS = {
  dialect: 'fixify-custom-dialect',
  tasks: 'fixify-kanban-tasks',
  whiteboard: 'fixify-whiteboard-data',
};
export const BACKUP_KEY = 'fixify-backup-workstate';

export const LIMITS = {
  bundleChars: 8_000_000,
  dialectChars: 3_000_000,
  dialectFields: 20_000,
  dialectValuesPerField: 2_000,
  dialectMessages: 5_000,
  tasks: 5_000,
  tasksChars: 3_000_000,
  whiteboardChars: 4_000_000,
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.slice(0, max) : fallback);
const NAME = /^[\w.\-:/ ]*$/;

/** Splits a decrypted chat message into its (still unvalidated) parts. */
export function parseWorkstate(text) {
  if (typeof text !== 'string' || !text.startsWith(WORKSTATE_PREFIX)) return { ok: false, error: 'Not a workspace bundle.' };
  const body = text.slice(WORKSTATE_PREFIX.length);
  if (body.length > LIMITS.bundleChars) return { ok: false, error: 'Bundle is too large.' };
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return { ok: false, error: 'Bundle is not valid JSON.' };
  }
  if (!isPlainObject(data)) return { ok: false, error: 'Bundle has an unexpected shape.' };
  const parts = {};
  for (const k of Object.keys(KEYS)) {
    const v = data[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'string') return { ok: false, error: `"${k}" must be a string.` };
    parts[k] = v;
  }
  return { ok: true, parts };
}

export function validateDialect(raw) {
  if (raw.length > LIMITS.dialectChars) return { ok: false, error: 'Dialect is too large.' };
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Dialect is not valid JSON.' };
  }
  if (!isPlainObject(d) || !Array.isArray(d.fields)) return { ok: false, error: 'Dialect must contain a "fields" list.' };
  if (d.fields.length > LIMITS.dialectFields) return { ok: false, error: 'Dialect has too many fields.' };

  const fields = [];
  for (const f of d.fields) {
    if (!isPlainObject(f)) continue;
    const tag = Number(f.tag);
    if (!Number.isInteger(tag) || tag < 1 || tag > 999999) continue;
    const name = str(f.name, 100);
    if (!NAME.test(name)) continue;
    const field = { tag, name, type: str(f.type, 50, 'STRING') };
    if (Array.isArray(f.values)) {
      const values = f.values
        .slice(0, LIMITS.dialectValuesPerField)
        .filter((v) => isPlainObject(v) && typeof v.enum === 'string' && typeof v.description === 'string')
        .map((v) => ({ enum: v.enum.slice(0, 100), description: v.description.slice(0, 200) }));
      if (values.length) field.values = values;
    }
    fields.push(field);
  }

  const messages = (Array.isArray(d.messages) ? d.messages.slice(0, LIMITS.dialectMessages) : [])
    .filter(isPlainObject)
    .map((m) => ({
      name: str(m.name, 100),
      msgType: str(m.msgType, 10),
      msgCat: str(m.msgCat, 20, 'app'),
      fields: (Array.isArray(m.fields) ? m.fields.slice(0, 1000) : [])
        .filter(isPlainObject)
        .map((x) => ({ name: str(x.name, 100), required: x.required === true })),
    }));

  const version = str(d.version, 100, 'custom');
  if (!NAME.test(version)) return { ok: false, error: 'Dialect version contains unsupported characters.' };
  return {
    ok: true,
    value: JSON.stringify({ version, fields, messages }),
    summary: `${fields.length} custom tag${fields.length === 1 ? '' : 's'} (${version})`,
  };
}

const TASK_KEYS = ['id', 'title', 'description', 'assignee', 'status', 'row', 'priority', 'subtasks', 'comments', 'history', 'blockedBy'];

export function validateTasks(raw) {
  if (raw.length > LIMITS.tasksChars) return { ok: false, error: 'Task board is too large.' };
  let t;
  try {
    t = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Task board is not valid JSON.' };
  }
  if (!Array.isArray(t) && !isPlainObject(t)) return { ok: false, error: 'Task board has an unexpected shape.' };

  // Statuses / swimlanes are kept exactly as sent (they refer to the SENDER's columns); the Kanban page
  // already maps unknown ones to your first column when it loads. normalizeBoard repairs ids and dependencies.
  const approx = Array.isArray(t) ? t : Object.entries(t).flatMap(([c, arr]) => (Array.isArray(arr) ? arr.map((x) => ({ ...x, status: c })) : []));
  if (approx.length > LIMITS.tasks) return { ok: false, error: `Task board has more than ${LIMITS.tasks} tasks.` };
  const statuses = [...new Set(approx.map((x) => x && x.status).filter((s) => typeof s === 'string' && s))];
  const rowIds = [...new Set(approx.map((x) => x && x.row).filter((s) => typeof s === 'string' && s))];
  const columns = Object.fromEntries((statuses.length ? statuses : ['todo']).map((s) => [s, { label: s }]));
  const rows = [{ id: 'default', label: 'General' }, ...rowIds.filter((r) => r !== 'default').map((r) => ({ id: r, label: r }))];
  const board = normalizeBoard({ tasks: approx, columns, rows });

  const tasks = board.tasks.map((task) => {
    const out = {};
    for (const k of TASK_KEYS) if (task[k] !== undefined) out[k] = task[k];
    out.id = str(out.id, 64);
    out.title = str(out.title, 300, 'Untitled');
    out.description = str(out.description, 5000);
    out.assignee = str(out.assignee, 100);
    out.status = str(out.status, 100);
    out.row = str(out.row, 100, 'default');
    out.subtasks = out.subtasks.slice(0, 200).filter(isPlainObject).map((s) => ({ id: str(s.id, 64), text: str(s.text, 500), completed: s.completed === true }));
    out.comments = out.comments.slice(0, 500).filter(isPlainObject).map((c) => ({ id: str(c.id, 64), author: str(c.author, 100), text: str(c.text, 5000), timestamp: str(c.timestamp, 40) }));
    out.history = out.history.slice(0, 500).filter(isPlainObject).map((h) => ({ text: str(h.text, 500), timestamp: str(h.timestamp, 40) }));
    out.blockedBy = out.blockedBy.slice(0, 200).filter((b) => typeof b === 'string');
    return out;
  });
  return { ok: true, value: JSON.stringify(tasks), summary: `${tasks.length} task${tasks.length === 1 ? '' : 's'}` };
}

const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function validateWhiteboard(raw) {
  if (raw.length > LIMITS.whiteboardChars) return { ok: false, error: 'Whiteboard image is too large.' };
  if (!IMAGE_DATA_URL.test(raw)) return { ok: false, error: 'Whiteboard must be an embedded PNG, JPEG or WebP image.' };
  return { ok: true, value: raw, summary: `drawing (${Math.round(raw.length / 1024)} KB)` };
}

const VALIDATORS = { dialect: validateDialect, tasks: validateTasks, whiteboard: validateWhiteboard };

/**
 * Validates a received bundle. Returns { ok, accepted: {key: {value, summary}}, rejected: {key: error} }.
 * Nothing is written; use applyWorkstate for that.
 */
export function inspectWorkstate(text) {
  const parsed = parseWorkstate(text);
  if (!parsed.ok) return { ok: false, accepted: {}, rejected: {}, error: parsed.error };
  const accepted = {};
  const rejected = {};
  for (const [k, raw] of Object.entries(parsed.parts)) {
    const r = VALIDATORS[k](raw);
    if (r.ok) accepted[k] = { value: r.value, summary: r.summary };
    else rejected[k] = r.error;
  }
  return { ok: Object.keys(accepted).length > 0, accepted, rejected, error: Object.keys(accepted).length ? null : 'Nothing in this bundle could be imported.' };
}

/**
 * Writes accepted parts to `storage` after backing up the current values (single slot).
 * If the backup cannot be stored, nothing is changed.
 */
export function applyWorkstate(storage, accepted, now = Date.now()) {
  const keys = Object.keys(accepted);
  if (!keys.length) return { ok: false, error: 'Nothing to apply.' };
  const backup = { at: now, values: {} };
  for (const k of keys) backup.values[KEYS[k]] = storage.getItem(KEYS[k]);
  const serialized = JSON.stringify(backup);
  storage.setItem(BACKUP_KEY, serialized);
  if (storage.getItem(BACKUP_KEY) !== serialized) {
    return { ok: false, error: 'Not enough browser storage to keep a backup of your current data, so nothing was imported.' };
  }
  for (const k of keys) storage.setItem(KEYS[k], accepted[k].value);
  return { ok: true, applied: keys };
}

export function hasBackup(storage) {
  try {
    return !!JSON.parse(storage.getItem(BACKUP_KEY) || 'null')?.values;
  } catch {
    return false;
  }
}

/** Restores what applyWorkstate backed up. */
export function undoWorkstate(storage) {
  let backup;
  try {
    backup = JSON.parse(storage.getItem(BACKUP_KEY) || 'null');
  } catch {
    backup = null;
  }
  if (!backup || !isPlainObject(backup.values)) return { ok: false, error: 'There is no import to undo.' };
  const allowed = new Set(Object.values(KEYS));
  for (const [key, value] of Object.entries(backup.values)) {
    if (!allowed.has(key)) continue;
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  }
  storage.removeItem(BACKUP_KEY);
  return { ok: true };
}
