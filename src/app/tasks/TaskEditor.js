'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { wouldCreateCycle } from '@/lib/kanbanBoard';
import Dialog from '@/components/Dialog';
import { PRIORITY } from './BoardCard';

function Field({ label, children }) {
  return <label className="block space-y-1.5"><span className="fx-section-label">{label}</span>{children}</label>;
}

const when = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** Creates or edits one task. Nothing is saved until Save; closing with changes asks first. */
export default function TaskEditor({ task, tasks, columns, rows, people, onSave, onDelete, onClose }) {
  const [start] = useState(() => ({
    title: '', description: '', assignee: '', status: Object.keys(columns)[0], row: rows[0].id,
    priority: 'medium', blockedBy: [], subtasks: [], comments: [], ...task,
  }));
  const [draft, setDraft] = useState(start);
  const [step, setStep] = useState('');
  const [comment, setComment] = useState('');
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const bind = (key) => ({ value: draft[key], onChange: (e) => set({ [key]: e.target.value }) });
  const isNew = !start.id;
  const others = tasks.filter((t) => t.id !== start.id);
  const done = draft.subtasks.filter((s) => s.completed).length;

  const addStep = () => {
    if (!step.trim()) return;
    set({ subtasks: [...draft.subtasks, { id: `s-${Date.now()}`, text: step.trim(), completed: false }] });
    setStep('');
  };
  const addComment = () => {
    if (!comment.trim()) return;
    set({ comments: [{ id: `c-${Date.now()}`, author: 'You', text: comment.trim(), timestamp: new Date().toISOString() }, ...draft.comments] });
    setComment('');
  };
  const close = () => {
    const dirty = JSON.stringify(draft) !== JSON.stringify(start) || step.trim() || comment.trim();
    if (!dirty || window.confirm('Close without saving your changes?')) onClose();
  };
  const save = () => {
    if (!draft.title.trim()) return;
    onSave({ ...draft, title: draft.title.trim(), description: draft.description.trim(), assignee: draft.assignee.trim() });
    onClose();
  };

  return (
    <Dialog
      side dismissable={false} onClose={close} title={isNew ? 'New task' : `Edit ${start.id}`}
      footer={<>
        {!isNew && <button type="button" onClick={() => { onDelete(start.id); onClose(); }} className="fx-btn-secondary mr-auto text-bad"><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete</button>}
        <button type="button" onClick={close} className="fx-btn-secondary">Cancel</button>
        <button type="button" onClick={save} disabled={!draft.title.trim()} className="fx-btn-primary">{isNew ? 'Create task' : 'Save'}</button>
      </>}
    >
      <Field label="Title"><input autoFocus className="fx-input w-full" placeholder="What needs doing?" {...bind('title')} onKeyDown={(e) => e.key === 'Enter' && save()} /></Field>
      <Field label="Description"><textarea rows={4} className="fx-input w-full resize-y !font-sans !text-[0.8125rem]" placeholder="Message flow, tags to check, links…" {...bind('description')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Column"><select className="fx-input w-full" {...bind('status')}>{Object.entries(columns).map(([id, c]) => <option key={id} value={id}>{c.label}</option>)}</select></Field>
        <Field label="Priority"><select className="fx-input w-full" {...bind('priority')}>{Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select></Field>
        <Field label="Assignee"><input list="kanban-people" className="fx-input w-full" placeholder="Nobody yet" {...bind('assignee')} /></Field>
        <datalist id="kanban-people">{people.map((p) => <option key={p} value={p} />)}</datalist>
        {rows.length > 1 && <Field label="Swimlane"><select className="fx-input w-full" {...bind('row')}>{rows.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>}
      </div>

      <section aria-label="Checklist" className="space-y-2 border-t border-[var(--border)] pt-4">
        <h3 className="flex justify-between fx-section-label">Checklist {draft.subtasks.length > 0 && <span className="font-normal text-[var(--text-muted)]">{done} of {draft.subtasks.length} done</span>}</h3>
        {draft.subtasks.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" checked={s.completed} onChange={() => set({ subtasks: draft.subtasks.map((x) => (x.id === s.id ? { ...x, completed: !x.completed } : x)) })} />
              <span className={`min-w-0 break-words ${s.completed ? 'text-[var(--text-muted)] line-through' : ''}`}>{s.text}</span>
            </label>
            <button type="button" className="fx-icon-btn hover:text-bad" title="Remove" aria-label={`Remove ${s.text}`} onClick={() => set({ subtasks: draft.subtasks.filter((x) => x.id !== s.id) })}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        ))}
        <div className="flex gap-2">
          <input aria-label="New checklist item" placeholder="Add a step" value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }} className="fx-input min-w-0 flex-1" />
          <button type="button" onClick={addStep} disabled={!step.trim()} className="fx-btn-secondary"><Plus className="h-4 w-4" aria-hidden="true" /> Add</button>
        </div>
      </section>

      {others.length > 0 && (
        <section aria-label="Waiting for" className="space-y-2 border-t border-[var(--border)] pt-4">
          <h3 className="fx-section-label">Waiting for</h3>
          <div className="max-h-44 space-y-1 overflow-y-auto">
            {others.map((t) => {
              const on = draft.blockedBy.includes(t.id);
              const loop = !on && !isNew && wouldCreateCycle(tasks, start.id, t.id);
              return (
                <label key={t.id} title={loop ? `${t.id} is already waiting for this task` : undefined} className={`flex items-center gap-2.5 rounded-lg px-1 py-1 text-sm ${loop ? 'text-[var(--text-muted)]' : 'cursor-pointer hover:bg-[var(--card-hover)]'}`}>
                  <input type="checkbox" checked={on} disabled={loop} onChange={() => set({ blockedBy: on ? draft.blockedBy.filter((b) => b !== t.id) : [...draft.blockedBy, t.id] })} />
                  <span className="font-mono text-xs text-[var(--text-muted)]">{t.id}</span><span className="truncate">{t.title}</span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      <section aria-label="Comments" className="space-y-3 border-t border-[var(--border)] pt-4">
        <h3 className="fx-section-label">Comments</h3>
        <div className="flex gap-2">
          <input aria-label="New comment" placeholder="Write a comment" value={comment} onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addComment(); } }} className="fx-input min-w-0 flex-1" />
          <button type="button" onClick={addComment} disabled={!comment.trim()} className="fx-btn-secondary">Post</button>
        </div>
        {draft.comments.map((c) => (
          <div key={c.id} className="rounded-2xl bg-[var(--background)] px-4 py-3 text-sm">
            <p className="flex justify-between gap-3 text-xs text-[var(--text-muted)]"><span className="font-semibold text-[var(--foreground)]">{c.author}</span>{when(c.timestamp)}</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{c.text}</p>
          </div>
        ))}
      </section>

      {start.history?.length > 0 && (
        <details className="border-t border-[var(--border)] pt-4 text-sm">
          <summary className="cursor-pointer fx-section-label">Activity ({start.history.length})</summary>
          <ol className="mt-3 space-y-2">
            {[...start.history].reverse().map((h, i) => <li key={i} className="flex justify-between gap-4 text-xs"><span>{h.text || String(h)}</span><span className="shrink-0 text-[var(--text-muted)]">{when(h.timestamp)}</span></li>)}
          </ol>
        </details>
      )}
    </Dialog>
  );
}
