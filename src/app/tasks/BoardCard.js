'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import { ChevronLeft, ChevronRight, Link2, ListTodo, MessageSquare } from 'lucide-react';

export const PRIORITY = {
  critical: { label: 'Critical', level: 4 },
  high: { label: 'High', level: 3 },
  medium: { label: 'Medium', level: 2 },
  low: { label: 'Low', level: 1 },
};

/** Priority as rising bars, so it reads without colour. */
export function PriorityMark({ priority, label = true }) {
  const { label: text, level } = PRIORITY[priority] || PRIORITY.medium;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]" title={`${text} priority`}>
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className="w-[3px] rounded-full" style={{ height: `${3 + n * 2}px`, background: n > level ? 'var(--shade-4)' : level === 4 ? 'var(--bad)' : 'var(--primary)' }} />
        ))}
      </span>
      <span className={label ? '' : 'sr-only'}>{text}</span>
    </span>
  );
}

export function Avatar({ name }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return <span title={name} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[0.625rem] font-semibold text-[var(--card)]"><span aria-hidden="true">{initials}</span><span className="sr-only">{name}</span></span>;
}

export function Card({ task, blockers = [], onOpen, onStep, prev, next, lifted }) {
  const done = task.subtasks.filter((s) => s.completed).length;
  return (
    <article className={`group relative rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] hover:border-[var(--primary-border)] ${lifted ? 'rotate-2 shadow-[var(--shadow-raised)]' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <PriorityMark priority={task.priority} />
        <span className="font-mono text-xs text-[var(--text-muted)]">{task.id}</span>
      </div>
      <h3 className="mt-2.5 text-sm font-semibold leading-snug">
        <button type="button" onClick={onOpen} className="cursor-pointer break-words text-left after:absolute after:inset-0 after:rounded-2xl">{task.title}</button>
      </h3>
      {task.description && <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-[var(--text-muted)]">{task.description}</p>}
      {blockers.length > 0 && <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-bad"><Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">Waiting for {blockers.join(', ')}</span></p>}
      {task.subtasks.length > 0 && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--shade-5)]" aria-hidden="true"><div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${(done / task.subtasks.length) * 100}%` }} /></div>}
      <div className="mt-3 flex min-h-7 items-center gap-3 text-xs text-[var(--text-muted)]">
        {task.assignee ? <Avatar name={task.assignee} /> : <span>Unassigned</span>}
        {task.subtasks.length > 0 && <span className="flex items-center gap-1" title="Checklist"><ListTodo className="h-3.5 w-3.5" aria-hidden="true" />{done}/{task.subtasks.length}</span>}
        {task.comments.length > 0 && <span className="flex items-center gap-1" title="Comments"><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />{task.comments.length}</span>}
        {onStep && (
          <span className="relative z-10 ml-auto flex gap-1 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
            {prev && <button type="button" className="fx-icon-btn" title={`Move to ${prev.label}`} aria-label={`Move ${task.id} to ${prev.label}`} onClick={() => onStep(prev.id)}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>}
            {next && <button type="button" className="fx-icon-btn" title={`Move to ${next.label}`} aria-label={`Move ${task.id} to ${next.label}`} onClick={() => onStep(next.id)}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>}
          </span>
        )}
      </div>
    </article>
  );
}

/** A card that can be dragged, and dropped on to place another card in front of it. */
export default function BoardCard(props) {
  const { id } = props.task;
  const drag = useDraggable({ id });
  const drop = useDroppable({ id: `card::${id}` });
  return (
    <div ref={drop.setNodeRef} className="relative">
      {drop.isOver && !drag.isDragging && <span className="absolute -top-[7px] left-1 right-1 h-0.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />}
      <div ref={drag.setNodeRef} {...drag.listeners} className={`lg:cursor-grab ${drag.isDragging ? 'opacity-35' : ''}`}><Card {...props} /></div>
    </div>
  );
}
