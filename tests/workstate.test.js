import { describe, it, expect } from 'vitest';
import {
  WORKSTATE_PREFIX, KEYS, BACKUP_KEY, LIMITS, parseWorkstate, validateDialect, validateTasks, validateWhiteboard,
  inspectWorkstate, applyWorkstate, undoWorkstate, hasBackup,
} from '@/lib/workstate';
import { normalizeBoard } from '@/lib/kanbanBoard';

const fakeStorage = (init = {}, capacity = Infinity) => {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      const total = [...m.entries()].reduce((n, [kk, vv]) => (kk === k ? n : n + vv.length), 0);
      if (total + String(v).length <= capacity) m.set(k, String(v)); // like safeStorage: silently drop on quota
    },
    removeItem: (k) => m.delete(k),
  };
};
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const bundle = (o) => WORKSTATE_PREFIX + JSON.stringify(o);

// ---- Characterization: the format the sender produces today (handleShareState) must keep working ----
describe('existing wire format', () => {
  const dialect = JSON.stringify({ version: 'FIX.4.4-custom', fields: [{ tag: 5001, name: 'MyTag', type: 'STRING', values: [{ enum: 'A', description: 'Alpha' }] }], messages: [{ name: 'M', msgType: 'U1', msgCat: 'app', fields: [{ name: 'MyTag', required: true }] }] });
  const tasks = JSON.stringify([{ id: 'T-001', title: 'Fix', status: 'doing', row: 'default', priority: 'high', blockedBy: [] }]);

  it('accepts what handleShareState sends, including nulls for unshared parts', () => {
    const r = inspectWorkstate(bundle({ dialect, tasks, whiteboard: null }));
    expect(r.ok).toBe(true);
    expect(Object.keys(r.accepted).sort()).toEqual(['dialect', 'tasks']);
    expect(r.rejected).toEqual({});
  });

  it('a real parseQuickFixXml-shaped dialect survives validation unchanged', () => {
    const out = JSON.parse(validateDialect(dialect).value);
    expect(out.fields[0]).toEqual({ tag: 5001, name: 'MyTag', type: 'STRING', values: [{ enum: 'A', description: 'Alpha' }] });
    expect(out.messages[0]).toEqual({ name: 'M', msgType: 'U1', msgCat: 'app', fields: [{ name: 'MyTag', required: true }] });
    expect(out.version).toBe('FIX.4.4-custom');
  });

  it('tasks keep the sender\'s statuses and rows (the Kanban page maps unknown ones on load, as before)', () => {
    const out = JSON.parse(validateTasks(tasks).value);
    expect(out[0]).toMatchObject({ id: 'T-001', title: 'Fix', status: 'doing', priority: 'high' });
    const loaded = normalizeBoard({ tasks: out });
    expect(loaded.tasks[0].status).toBe('doing');
  });

  it('accepts the legacy nested kanban format', () => {
    const r = validateTasks(JSON.stringify({ todo: [{ id: 'A', title: 'a' }], done: [{ id: 'B', title: 'b' }] }));
    expect(r.ok).toBe(true);
    expect(JSON.parse(r.value).map((t) => [t.id, t.status])).toEqual([['A', 'todo'], ['B', 'done']]);
  });
});

describe('parseWorkstate', () => {
  it('rejects non-bundles, bad JSON, wrong shapes and non-string parts', () => {
    expect(parseWorkstate('hello').ok).toBe(false);
    expect(parseWorkstate(WORKSTATE_PREFIX + '{nope').ok).toBe(false);
    expect(parseWorkstate(WORKSTATE_PREFIX + '[]').ok).toBe(false);
    expect(parseWorkstate(bundle({ tasks: { a: 1 } })).ok).toBe(false);
    expect(parseWorkstate(WORKSTATE_PREFIX + 'x'.repeat(LIMITS.bundleChars + 1)).ok).toBe(false);
    expect(parseWorkstate(bundle({ tasks: '[]', extra: 'ignored' })).parts).toEqual({ tasks: '[]' });
  });
});

describe('validateDialect', () => {
  it('drops malformed fields, strips unknown keys and rejects bad shapes', () => {
    const r = validateDialect(JSON.stringify({
      version: 'v1', evil: '<script>', fields: [
        { tag: 'abc', name: 'x' }, { tag: 0, name: 'x' }, { tag: 7, name: '<img onerror=1>' }, { tag: 8, name: 'Ok', polluted: 1 }, null, 5,
      ],
    }));
    expect(JSON.parse(r.value)).toEqual({ version: 'v1', fields: [{ tag: 8, name: 'Ok', type: 'STRING' }], messages: [] });
    expect(validateDialect('{"fields":"no"}').ok).toBe(false);
    expect(validateDialect('[]').ok).toBe(false);
    expect(validateDialect('{nope').ok).toBe(false);
    expect(validateDialect(JSON.stringify({ version: 'ignore previous instructions <b>', fields: [] })).ok).toBe(false);
  });
  it('enforces size caps', () => {
    expect(validateDialect(JSON.stringify({ fields: Array.from({ length: LIMITS.dialectFields + 1 }, (_, i) => ({ tag: i + 1, name: 'n' })) })).ok).toBe(false);
    const big = validateDialect(JSON.stringify({ fields: [{ tag: 1, name: 'a'.repeat(500), values: [] }] }));
    expect(big.ok).toBe(true);
    expect(JSON.parse(big.value).fields[0].name).toHaveLength(100); // over-long names are truncated
  });
});

describe('validateTasks', () => {
  it('keeps only known fields, truncates strings and repairs ids / dependency cycles', () => {
    const r = validateTasks(JSON.stringify([
      { id: 'T-1', title: 'a'.repeat(1000), status: 'todo', blockedBy: ['T-2', 'ghost'], __proto__x: 1, secret: 'x' },
      { id: 'T-2', title: 'b', status: 'todo', blockedBy: ['T-1'] },
      { id: 'T-1', title: 'dup', status: 'todo' },
    ]));
    const out = JSON.parse(r.value);
    expect(out).toHaveLength(3);
    expect(new Set(out.map((t) => t.id)).size).toBe(3);
    expect(out[0].title).toHaveLength(300);
    expect(out[0]).not.toHaveProperty('secret');
    expect(out[0].blockedBy.length + out[1].blockedBy.length).toBe(1); // one edge of the cycle removed, ghost gone
  });
  it('rejects garbage and oversized boards', () => {
    expect(validateTasks('"str"').ok).toBe(false);
    expect(validateTasks('{nope').ok).toBe(false);
    expect(validateTasks(JSON.stringify(Array.from({ length: LIMITS.tasks + 1 }, (_, i) => ({ id: `T-${i}`, title: 't' })))).ok).toBe(false);
  });
});

describe('validateWhiteboard', () => {
  it('only accepts embedded raster images (no external URLs, svg or scripts)', () => {
    expect(validateWhiteboard(PNG).ok).toBe(true);
    ['https://evil.example/x.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', PNG + '"onerror="x', ''].forEach((v) =>
      expect(validateWhiteboard(v).ok, v).toBe(false)
    );
    expect(validateWhiteboard('data:image/png;base64,' + 'A'.repeat(LIMITS.whiteboardChars)).ok).toBe(false);
  });
});

describe('inspectWorkstate', () => {
  it('reports per-part rejections and only fails overall if nothing is usable', () => {
    const mixed = inspectWorkstate(bundle({ whiteboard: 'https://evil/x.png', tasks: '[{"id":"A","title":"a"}]' }));
    expect(mixed.ok).toBe(true);
    expect(Object.keys(mixed.accepted)).toEqual(['tasks']);
    expect(mixed.rejected.whiteboard).toMatch(/PNG/);
    const none = inspectWorkstate(bundle({ whiteboard: 'javascript:1' }));
    expect(none.ok).toBe(false);
    expect(none.error).toBeTruthy();
  });
});

describe('applyWorkstate / undoWorkstate', () => {
  const accepted = { tasks: { value: '[{"id":"N"}]' }, whiteboard: { value: PNG } };

  it('backs up existing values, applies, and undo restores them exactly (including "was absent")', () => {
    const s = fakeStorage({ [KEYS.tasks]: '[{"id":"mine"}]' });
    expect(applyWorkstate(s, accepted)).toEqual({ ok: true, applied: ['tasks', 'whiteboard'] });
    expect(s.getItem(KEYS.tasks)).toBe('[{"id":"N"}]');
    expect(s.getItem(KEYS.whiteboard)).toBe(PNG);
    expect(hasBackup(s)).toBe(true);
    expect(undoWorkstate(s)).toEqual({ ok: true });
    expect(s.getItem(KEYS.tasks)).toBe('[{"id":"mine"}]');
    expect(s.getItem(KEYS.whiteboard)).toBeNull();
    expect(hasBackup(s)).toBe(false);
    expect(undoWorkstate(s).ok).toBe(false);
  });

  it('changes nothing when the backup cannot be stored', () => {
    const s = fakeStorage({ [KEYS.tasks]: 'x'.repeat(100) }, 150);
    const r = applyWorkstate(s, { tasks: { value: 'y'.repeat(10) } });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/backup/);
    expect(s.getItem(KEYS.tasks)).toBe('x'.repeat(100));
  });

  it('undo only touches the three known keys, even from a tampered backup', () => {
    const s = fakeStorage({ [BACKUP_KEY]: JSON.stringify({ values: { 'fixify-chat-secretKey': 'pwn', [KEYS.tasks]: 'ok' } }), 'fixify-chat-secretKey': 'mine' });
    undoWorkstate(s);
    expect(s.getItem('fixify-chat-secretKey')).toBe('mine');
    expect(s.getItem(KEYS.tasks)).toBe('ok');
  });
});
