'use client';

import { useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import Tabs from '@/components/Tabs';
import { evaluateControlState, isIntegerParameter, isNumericParameter } from '@/lib/atdl';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const given = (v) => v !== undefined && v !== null && v !== '';

function Input({ control, param, value, onChange, disabled, id, label, invalid }) {
  const common = { id, disabled, 'aria-invalid': invalid || undefined, className: `fx-input w-full ${invalid ? '!border-[var(--bad)]' : ''}` };
  const text = value ?? '';
  const percent = param?.type?.toLowerCase().includes('percent');
  const choices = (control.listItems?.length ? control.listItems.map((item) => ({ id: item.enumID, label: item.uiRep || param?.enumPairs?.find((e) => e.enumID === item.enumID)?.uiRep || item.enumID })) : (param?.enumPairs || []).map((e) => ({ id: e.enumID, label: e.uiRep || e.enumID }))).filter((c) => c.id);

  switch (control.type) {
    case 'checkbox': {
      const on = control.checkedValue || param?.trueWireValue || 'Y';
      const off = control.uncheckedValue || param?.falseWireValue || 'N';
      const checked = value === on || value === 'Y' || value === true || value === 'true';
      return <input id={id} type="checkbox" disabled={disabled} checked={checked} onChange={() => onChange(checked ? off : on)} />;
    }
    case 'radio':
      return <Tabs label={label} options={choices} value={value} onChange={onChange} disabled={disabled} />;
    case 'select':
      return <select {...common} value={text} onChange={(e) => onChange(e.target.value)}><option value="">Not set</option>{choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>;
    case 'multiselect': {
      const picked = String(text).split(' ').filter(Boolean);
      if (!choices.length) return <input {...common} value={text} placeholder="Values separated by spaces" onChange={(e) => onChange(e.target.value)} />;
      return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1.5">
          {choices.map((c) => <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" disabled={disabled} checked={picked.includes(c.id)} onChange={(e) => onChange((e.target.checked ? [...picked, c.id] : picked.filter((p) => p !== c.id)).join(' '))} />{c.label}</label>)}
        </div>
      );
    }
    case 'slider': {
      const min = parseFloat(param?.minValue) || 0;
      const max = Number.isNaN(parseFloat(param?.maxValue)) ? (percent ? 1 : 100) : parseFloat(param.maxValue);
      const now = given(value) ? parseFloat(value) : min;
      return (
        <div className="flex items-center gap-3">
          <input id={id} type="range" disabled={disabled} min={min} max={max} step={max - min <= 1 ? 0.01 : 1} value={now} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 cursor-pointer accent-[var(--primary)]" />
          <output htmlFor={id} className="w-14 text-right text-sm font-medium tabular-nums">{percent ? `${Math.round(now * 1000) / 10}%` : now}</output>
        </div>
      );
    }
    case 'time':
      return <input {...common} type="time" step="1" value={text} onChange={(e) => onChange(e.target.value)} />;
    case 'date':
      return <input {...common} type="date" value={text} onChange={(e) => onChange(e.target.value)} />;
    case 'spinner':
      return <input {...common} type="number" min={param?.minValue || undefined} max={param?.maxValue || undefined} step={isIntegerParameter(param) ? '1' : percent ? '0.01' : 'any'} placeholder={param?.defaultValue} value={text} onChange={(e) => onChange(e.target.value)} />;
    case 'monthyear': {
      const year = String(text).slice(0, 4);
      const month = String(text).slice(4, 6);
      return (
        <div className="flex gap-2">
          <select {...common} aria-label={`${label}, month`} value={month} onChange={(e) => onChange((year || String(new Date().getFullYear())) + e.target.value)}><option value="">Month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
          <input type="number" aria-label={`${label}, year`} disabled={disabled} min="2000" max="2099" placeholder="Year" value={year} onChange={(e) => onChange(e.target.value.slice(0, 4) + month)} className="fx-input w-24" />
        </div>
      );
    }
    default:
      return <input {...common} inputMode={isNumericParameter(param) ? 'decimal' : undefined} placeholder={param?.defaultValue} value={text} onChange={(e) => onChange(e.target.value)} />;
  }
}

function FormField({ control, value, error, enabled, onChange }) {
  const { param, paramRef, type } = control;
  const id = `atdl-${control.id || paramRef}`;
  const label = control.label || paramRef || control.id;
  const utc = /utc/i.test(param?.type || '') && type === 'time';
  const limits = isNumericParameter(param) ? [['Default', param.defaultValue], ['Min', param.minValue], ['Max', param.maxValue]].filter(([, v]) => given(v)) : [];
  const help = control.tooltip && control.tooltip !== label ? control.tooltip : '';
  const grouped = type === 'radio' || type === 'multiselect' || type === 'monthyear';
  const Label = grouped ? 'span' : 'label';
  return (
    <div className={enabled ? '' : 'opacity-50'}>
      <div className={type === 'checkbox' ? 'flex items-center justify-between gap-4' : 'space-y-1.5'}>
        <Label {...(grouped ? {} : { htmlFor: id })} className="block text-sm font-medium">
          {label}{utc && ' (UTC)'}{param?.required && <span className="text-bad" title="Required"> *</span>}
          {param?.fixTag && <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">{param.fixTag}</span>}
        </Label>
        <Input control={control} param={param} value={value} onChange={onChange} disabled={!enabled} id={id} label={label} invalid={!!error} />
      </div>
      {error && <p className="mt-1 flex items-center gap-1.5 text-xs text-bad"><AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{error}</p>}
      {help && <p className="mt-1 text-xs text-[var(--text-muted)]">{help}</p>}
      {limits.length > 0 && enabled && <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-[var(--text-muted)]">{limits.map(([name, v]) => <button key={name} type="button" title={`Use ${v}`} onClick={() => onChange(v)} className="cursor-pointer hover:text-[var(--foreground)] hover:underline">{name} {v}</button>)}</p>}
    </div>
  );
}

/** One panel of the strategy's own layout, with the panels inside it. */
export default function StrategyPanel({ group, values, errors, onChange, inner = false }) {
  const [closed, setClosed] = useState(!!group.startCollapsed);
  const fields = group.controls.map((control) => ({ control, ...evaluateControlState(control, values) })).filter(({ control, visible }) => visible && control.type !== 'hidden');
  if (!fields.length && !group.subGroups.length) return null;
  const across = group.orientation === 'horizontal';
  return (
    <section aria-label={group.label || undefined} className={inner ? 'space-y-3 border-t border-[var(--border)] pt-3' : 'space-y-3'}>
      {group.label && (
        <h3 className="text-sm font-semibold">
          {group.collapsible === false ? group.label : <button type="button" aria-expanded={!closed} onClick={() => setClosed(!closed)} className="flex cursor-pointer items-center gap-1.5"><ChevronDown className={`h-4 w-4 text-[var(--text-muted)] ${closed ? '-rotate-90' : ''}`} aria-hidden="true" />{group.label}</button>}
        </h3>
      )}
      {!closed && (
        <>
          <div className={across ? 'grid gap-4 sm:grid-cols-2' : 'max-w-xl space-y-4'}>
            {fields.map(({ control, enabled }, i) => <FormField key={control.id || i} control={control} enabled={enabled} value={values[control.paramRef] ?? ''} error={errors[control.paramRef]} onChange={(v) => onChange(control.paramRef, v)} />)}
          </div>
          {group.subGroups.map((sub, i) => <StrategyPanel key={i} inner group={sub} values={values} errors={errors} onChange={onChange} />)}
        </>
      )}
    </section>
  );
}
