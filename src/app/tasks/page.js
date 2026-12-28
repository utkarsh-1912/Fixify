'use client';

import { useEffect, useMemo, useState } from 'react';
import { DndContext, DragOverlay, MouseSensor, pointerWithin, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { CheckCircle2, Circle, CircleDot, Columns3, LayoutGrid, Link2, List, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  DEFAULT_COLUMNS, DEFAULT_ROWS, activeBlockers, assignees, boardStats, createTask, deleteTask, doneColumnId,
  filterTasks, moveTask, normalizeBoard, placeTask, updateTask,
} from '@/lib/kanbanBoard';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace from '@/components/Workspace';
import BoardCard, { Avatar, Card, PRIORITY, PriorityMark } from './BoardCard';
import BoardSettings from './BoardSettings';
import TaskEditor from './TaskEditor';

const KEYS = { tasks: 'fixify-kanban-tasks', columns: 'fixify-kanban-columns', rows: 'fixify-kanban-rows' };
const VIEWS = [{ id: 'board', label: 'Board', icon: Columns3 }, { id: 'list', label: 'List', icon: List }];
const NO_FILTER = { query: '', priority: 'all', assignee: '', blocked: false };

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? undefined;
  } catch {
    return undefined;
  }
};

// A card under the pointer wins over the column behind it, so a drop can pick the exact place.
const collide = (args) => {
  const hits = pointerWithin(args).filter((h) => h.id !== `card::${args.active.id}`);
  const card = hits.find((h) => String(h.id).startsWith('card::'));
  return card ? [card] : hits;
};

function QuickAdd({ label, onAdd }) {
  const [text, setText] = useState(null);
  if (text === null) {
    return <button type="button" aria-label={`Add a task to ${label}`} onClick={() => setText('')} className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--card)_55%,transparent)] px-2.5 py-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--card)] hover:text-[var(--foreground)]"><Plus className="h-4 w-4" aria-hidden="true" /> Add task</button>;
  }
  return (
    <input
      autoFocus aria-label={`New task in ${label}`} placeholder="Title, then Enter" value={text}
      onChange={(e) => setText(e.target.value)} onBlur={() => !text.trim() && setText(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setText(null);
        if (e.key === 'Enter' && text.trim()) { onAdd(text.trim()); setText(''); }
      }}
      className="fx-input w-full !border-[var(--border)] !bg-[var(--card)] !py-2"
    />
  );
}

function Lane({ id, name, header, children, empty, onAdd }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} aria-label={name} className={`flex min-w-0 flex-1 flex-col gap-3 rounded-3xl p-2.5 lg:min-w-64 ${isOver ? 'bg-[var(--shade-5)]' : 'bg-[var(--lane)]'}`}>
      {header}
      {children}
      {empty && <p className="rounded-xl border border-dashed border-[var(--text-faint)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">{empty}</p>}
      <QuickAdd label={name} onAdd={onAdd} />
    </section>
  );
}

export default function KanbanPage() {
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [rows, setRows] = useState(DEFAULT_ROWS);
  const [tasks, setTasks] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState('board');
  const [filter, setFilter] = useState(NO_FILTER);
  const [editing, setEditing] = useState(null); // a task, or {} for a new one
  const [settings, setSettings] = useState(false);
  const [dragged, setDragged] = useState(null);
  const [removed, setRemoved] = useState(null); // the list before the last delete

  useEffect(() => {
    const board = normalizeBoard({ tasks: read(KEYS.tasks), columns: read(KEYS.columns), rows: read(KEYS.rows) });
    setColumns(board.columns);
    setRows(board.rows);
    setTasks(board.tasks);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEYS.tasks, JSON.stringify(tasks));
      localStorage.setItem(KEYS.columns, JSON.stringify(columns));
      localStorage.setItem(KEYS.rows, JSON.stringify(rows));
    } catch { /* storage is full or off: the board still works until the page closes */ }
  }, [tasks, columns, rows, loaded]);

  useEffect(() => {
    if (!removed) return undefined;
    const timer = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(timer);
  }, [removed]);

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const columnIds = Object.keys(columns);
  const doneId = doneColumnId(columns);
  const stats = boardStats(tasks, columns);
  const people = useMemo(() => assignees(tasks), [tasks]);
  const waiting = useMemo(() => new Map(tasks.map((t) => [t.id, t.status === doneId ? [] : activeBlockers(t, tasks, columns)])), [tasks, columns, doneId]);
  const urgent = tasks.filter((t) => t.status !== doneId && (t.priority === 'high' || t.priority === 'critical')).length;
  const shown = filterTasks(tasks, filter).filter((t) => (!filter.assignee || (t.assignee || '').trim() === filter.assignee) && (!filter.blocked || waiting.get(t.id).length > 0));
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const set = (patch) => setFilter((f) => ({ ...f, ...patch }));

  // Columns are shades of the theme, dark at the finish, unless a colour was picked for one.
  const shadeOf = (id) => {
    if (columns[id].custom) return columns[id].color;
    const left = columnIds.length - 1 - columnIds.indexOf(id);
    return `var(--shade-${Math.min(4, left + 1)})`;
  };
  const neighbour = (id, step) => {
    const to = columnIds[columnIds.indexOf(id) + step];
    return to && { id: to, label: columns[to].label };
  };
  const add = (status, row, title) => setTasks((list) => createTask(list, { title, status, row }));
  const remove = (id) => { setRemoved(tasks); setTasks(deleteTask(tasks, id)); };
  const drop = ({ active, over }) => {
    setDragged(null);
    if (!over) return;
    const [kind, ...rest] = String(over.id).split('::');
    if (kind === 'card') {
      const target = tasks.find((t) => t.id === rest.join('::'));
      if (target) setTasks((list) => placeTask(list, active.id, target.row, target.status, target.id));
    } else {
      setTasks((list) => placeTask(list, active.id, rest[0], rest[1]));
    }
  };
  const cardProps = (task) => ({
    task, blockers: waiting.get(task.id), onOpen: () => setEditing(task),
    prev: neighbour(task.status, -1), next: neighbour(task.status, 1), onStep: (to) => setTasks((list) => moveTask(list, task.id, task.row, to)),
  });

  const nothing = filtered && tasks.length > 0 ? 'No task here matches the filters.' : <>No tasks yet.<span className="max-lg:hidden"> Drag a card here or add one.</span></>;
  const heading = (id) => {
    const Status = id === doneId ? CheckCircle2 : id === columnIds[0] ? Circle : CircleDot;
    const count = stats.byColumn[id] || 0;
    const { label, limit } = columns[id];
    const over = limit > 0 && count > limit;
    return (
      <header className="flex items-center gap-2.5 px-2 pt-1">
        <Status className="h-4 w-4 shrink-0" strokeWidth={2.25} style={{ color: shadeOf(id) }} aria-hidden="true" />
        <h2 className="min-w-0 truncate text-sm font-semibold">{label}</h2>
        <span className={`ml-auto rounded-full bg-[var(--card)] px-2.5 py-0.5 text-xs tabular-nums ${over ? 'font-medium text-bad' : count ? 'font-medium text-[var(--foreground)]' : 'text-[var(--text-muted)] opacity-80'}`} title={over ? `Over the limit of ${limit}` : undefined}>{count}{limit > 0 && ` / ${limit}`}</span>
      </header>
    );
  };

  return (
    <Workspace
      id="tasks" icon={LayoutGrid} title="Kanban Tasks" description="Plan the work, see what is stuck and move it along."
      actions={<>
        <Tabs label="View" options={VIEWS} value={view} onChange={setView} />
        <button title="Board settings" type="button" onClick={() => setSettings(true)} className="fx-btn-secondary"><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Board settings</button>
        <button title="New task" type="button" onClick={() => setEditing({})} className="fx-btn-primary"><Plus className="h-4 w-4" aria-hidden="true" /> New task</button>
      </>}
    >
      {tasks.length > 0 && (
        <>
          <Stats items={[
            { label: 'Open', value: stats.total - (stats.byColumn[doneId] || 0), hint: `${stats.total} in total` },
            { label: 'Urgent', value: urgent, hint: 'High or critical, not finished' },
            { label: 'Waiting', value: stats.blocked, hint: 'Held up by another task', onClick: () => set({ blocked: !filter.blocked }), active: filter.blocked },
            { label: 'Finished', value: `${stats.completionPct}%`, hint: `${stats.byColumn[doneId] || 0} of ${stats.total}` },
          ]} />
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5" role="search">
            <label className="relative min-w-48 flex-1 basis-full sm:basis-0">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
              <input aria-label="Search tasks" placeholder="Search tasks" value={filter.query} onChange={(e) => set({ query: e.target.value })} className="fx-input w-full !pl-10" />
            </label>
            <select aria-label="Priority" value={filter.priority} onChange={(e) => set({ priority: e.target.value })} className="fx-input flex-1 sm:flex-none">
              <option value="all">Any priority</option>
              {Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
            </select>
            {people.length > 0 && (
              <select aria-label="Assignee" value={filter.assignee} onChange={(e) => set({ assignee: e.target.value })} className="fx-input flex-1 sm:max-w-44 sm:flex-none">
                <option value="">Anyone</option>
                {people.map((p) => <option key={p}>{p}</option>)}
              </select>
            )}
            {filtered && <button type="button" onClick={() => setFilter(NO_FILTER)} className="fx-btn-secondary"><X className="h-4 w-4" aria-hidden="true" /> Clear ({shown.length} shown)</button>}
          </div>
        </>
      )}

      {view === 'board' ? (
        <DndContext id="kanban" sensors={sensors} collisionDetection={collide} onDragStart={(e) => setDragged(tasks.find((t) => t.id === e.active.id))} onDragCancel={() => setDragged(null)} onDragEnd={drop}>
          <div className="flex !flex-[1_0_auto] flex-col gap-5 overflow-x-auto">
            {rows.map((row) => (
              <div key={row.id} className="flex flex-auto flex-col gap-2">
                {rows.length > 1 && <h2 className="px-2 text-sm font-semibold">{row.label} <span className="font-normal text-[var(--text-muted)]">{tasks.filter((t) => t.row === row.id).length}</span></h2>}
                <div className="flex flex-auto flex-col gap-3 lg:flex-row">
                  {columnIds.map((id) => (
                    <Lane key={id} id={`cell::${row.id}::${id}`} name={rows.length > 1 ? `${columns[id].label}, ${row.label}` : columns[id].label} header={heading(id)} empty={!shown.some((t) => t.row === row.id && t.status === id) && nothing} onAdd={(title) => add(id, row.id, title)}>
                      {shown.filter((t) => t.row === row.id && t.status === id).map((t) => <BoardCard key={t.id} {...cardProps(t)} />)}
                    </Lane>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DragOverlay>{dragged && <div aria-hidden="true"><Card task={dragged} blockers={waiting.get(dragged.id)} lifted /></div>}</DragOverlay>
        </DndContext>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--card)]">
          <table className="fx-table">
            <thead><tr><th>Task</th><th>Column</th><th>Priority</th><th>Assignee</th><th>Checklist</th><th>Waiting for</th></tr></thead>
            <tbody>
              {columnIds.flatMap((id) => shown.filter((t) => t.status === id)).map((t) => (
                <tr key={t.id}>
                  <td className="min-w-56 text-[var(--foreground)]"><button type="button" onClick={() => setEditing(t)} className="cursor-pointer text-left font-medium hover:underline">{t.title}</button><span className="ml-2 font-mono text-xs text-[var(--text-muted)]">{t.id}</span></td>
                  <td><select aria-label={`Column of ${t.id}`} value={t.status} onChange={(e) => setTasks((list) => moveTask(list, t.id, t.row, e.target.value))} className="fx-input">{columnIds.map((c) => <option key={c} value={c}>{columns[c].label}</option>)}</select></td>
                  <td><PriorityMark priority={t.priority} /></td>
                  <td>{t.assignee ? <span className="flex items-center gap-2"><Avatar name={t.assignee} /><span aria-hidden="true">{t.assignee}</span></span> : '–'}</td>
                  <td>{t.subtasks.length ? `${t.subtasks.filter((s) => s.completed).length} of ${t.subtasks.length}` : '–'}</td>
                  <td>{waiting.get(t.id).length ? <span className="flex items-center gap-1.5 text-bad"><Link2 className="h-3.5 w-3.5" aria-hidden="true" />{waiting.get(t.id).join(', ')}</span> : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="p-4 text-center text-sm text-[var(--text-muted)]">{filtered ? 'No task matches these filters.' : 'No tasks yet. Press New task to add one.'}</p>}
        </div>
      )}

      {removed && (
        <div role="status" className="fixed bottom-14 left-1/2 z-50 flex !flex-none -translate-x-1/2 items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] py-2 pl-5 pr-2 text-sm shadow-xl">
          Task deleted <button type="button" className="fx-btn-primary" onClick={() => { setTasks(removed); setRemoved(null); }}>Undo</button>
        </div>
      )}
      {editing && (
        <TaskEditor
          task={editing.id ? editing : null} {...{ tasks, columns, rows, people }} onDelete={remove} onClose={() => setEditing(null)}
          onSave={(t) => setTasks((list) => (t.id ? updateTask(list, t) : createTask(list, t)))}
        />
      )}
      {settings && <BoardSettings {...{ columns, setColumns, rows, setRows, tasks, setTasks, shadeOf }} onClose={() => setSettings(false)} />}
    </Workspace>
  );
}
