'use client';

import React, { useState, useEffect } from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import { getCustomDialect } from '@/lib/dialect';
import { FIX_DICTS } from '@/lib/fixVersions';
import fixDescriptions from '@/data/fix-description.json';
import Dialog from '@/components/Dialog';
import { sameValue } from '@/lib/compareEngine';
import SearchBox from '@/components/SearchBox';
import { PaneSection } from '@/components/Workspace';


// Helper to parse simple markdown formatting: **bold**, *italic*, `code`, and newlines
function formatRichText(text) {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const tokenRegex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/;
    const splitParts = line.split(tokenRegex);
    const formattedLine = splitParts.map((part, partIdx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={partIdx} className="font-semibold text-[var(--foreground)]">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*')) return <em key={partIdx}>{part.slice(1, -1)}</em>;
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={partIdx} className="rounded border border-[var(--border)] px-1 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>;
      }
      return part;
    });

    return (
      <React.Fragment key={lineIdx}>
        {formattedLine}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

const TAG_RELATIONS = {
  // Order identifiers
  "11": ["41", "37", "17", "66"],      // ClOrdID -> OrigClOrdID, OrderID, ExecID, ListID
  "41": ["11", "37"],                  // OrigClOrdID -> ClOrdID, OrderID
  "37": ["11", "41", "17"],            // OrderID -> ClOrdID, OrigClOrdID, ExecID
  "17": ["37", "11"],                  // ExecID -> OrderID, ClOrdID
  // Quantities
  "38": ["14", "151", "150", "39"],    // OrderQty -> CumQty, LeavesQty, ExecType, OrdStatus
  "14": ["38", "151"],                 // CumQty -> OrderQty, LeavesQty
  "151": ["38", "14"],                 // LeavesQty -> OrderQty, CumQty
  // Prices
  "44": ["40", "99", "38"],            // Price -> OrdType, StopPx, OrderQty
  "99": ["44", "40"],                  // StopPx -> Price, OrdType
  "40": ["44", "99"],                  // OrdType -> Price, StopPx
  // Party identifiers
  "49": ["56", "115", "128", "50", "57"], // SenderCompID -> TargetCompID, OnBehalfOfCompID, DeliverToCompID, SenderSubID, TargetSubID
  "56": ["49", "115", "128", "50", "57"], // TargetCompID -> SenderCompID, OnBehalfOfCompID, DeliverToCompID, SenderSubID, TargetSubID
  "115": ["49", "56", "128"],          // OnBehalfOfCompID -> Sender, Target, DeliverTo
  "128": ["49", "56", "115"],          // DeliverToCompID -> Sender, Target, OnBehalfOf
};

const FIRST = 8;
const differs = (v) => v.status === 'moved' || !sameValue(v.val1, v.val2);
const position = ({ pos1, pos2 }) => (pos1 === null || pos2 === null || pos1 === pos2 ? (pos1 ?? pos2) + 1 : `${pos1 + 1} → ${pos2 + 1}`);

/** A repeating field in two messages, side by side. What differs comes first; a click shows the rest. */
function Occurrences({ values }) {
  const [open, setOpen] = useState(false);
  const shown = open ? values : [...values.filter(differs), ...values.filter((v) => !differs(v))].slice(0, FIRST);
  const cell = (value, meaning) => (
    <td className="break-all">
      {value === null ? 'Not sent' : <span className="font-mono font-semibold text-[var(--foreground)]">{value || '(empty)'}</span>}
      {value !== null && meaning && meaning !== value && <span className="block text-xs">{meaning}</span>}
    </td>
  );
  return (<>
    <table className="fx-table fx-table-compact">
      <thead><tr><th>No.</th><th>Message 1</th><th>Message 2</th></tr></thead>
      <tbody>{shown.map((v) => <tr key={v.occurrence} className={differs(v) ? 'bg-warn/8' : ''}><td className="whitespace-nowrap" title={v.status === 'moved' ? 'The same value in another place' : undefined}>{position(v)}</td>{cell(v.val1, v.mappedVal1)}{cell(v.val2, v.mappedVal2)}</tr>)}</tbody>
    </table>
    {values.length > FIRST && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="fx-btn-secondary fx-btn-sm mt-2 w-full">{open ? 'Show less' : `+${values.length - FIRST} more`}</button>}
  </>);
}

/** What a tag means. `present` (a Map or Set of tags) marks the related fields that are in the messages at hand. */
export default function TagDetailsModal({ present, tag, version = "FIX.4.4", isOpen, docked, onClose, onTagSelect, val1, val2, mappedVal1, mappedVal2, values }) {
  const [enumSearch, setEnumSearch] = useState("");

  useEffect(() => {
    setEnumSearch("");
  }, [tag, version]);

  if (!isOpen || !tag) return null;

  const tagStr = String(tag).trim();
  
  // Find standard description
  const descInfo = fixDescriptions.FIX_Tags_Description.find(
    (d) => String(d.tag) === tagStr
  ) || {};

  // Find version-specific field info
  const dictData = FIX_DICTS[version] || FIX_DICTS["FIX.4.4"];
  const fieldInfo = dictData?.fields?.find((f) => String(f.tag) === tagStr) || {};

  // Check custom dialect
  const customDialect = getCustomDialect();
  const customFieldInfo = customDialect?.fields?.find((f) => String(f.tag) === tagStr);

  // Final metadata
  const isCustomDialectField = !!customFieldInfo;
  const tagName = customFieldInfo?.name || fieldInfo.name || descInfo.name || `CustomTag_${tagStr}`;
  const tagType = customFieldInfo?.type || fieldInfo.type || "UNKNOWN";
  const description = isCustomDialectField 
    ? `Custom field defined in your uploaded XML dialect schema (${customDialect.version}).`
    : (descInfo.description || "No description available for this tag.");
  const note = descInfo.note || null;
  const enums = customFieldInfo?.values || fieldInfo.values || [];

  const relatedTags = TAG_RELATIONS[tagStr] || [];
  const normalize = (str) => String(str).toLowerCase().replace(/_/g, ' ');
  const filteredEnums = enums.filter((val) => 
    normalize(val.enum).includes(normalize(enumSearch)) ||
    normalize(val.description).includes(normalize(enumSearch))
  );

  const compared = val1 !== undefined && val2 !== undefined;
  const same = values ? !values.some(differs) : val1 === val2;
  const verdict = same ? 'Match' : values?.every((v) => !differs(v) || v.status === 'moved') ? 'Other order' : 'Different';
  const hasMeaning = [[val1, mappedVal1], [val2, mappedVal2]].some(([value, meaning]) => meaning && meaning !== '—' && meaning !== value);
  const heading = `Tag ${tagStr}`;
  const body = (
    <>
      <section aria-label="Field" className="space-y-2">
        <h3 className="break-words text-lg font-semibold leading-snug tracking-tight">{tagName}</h3>
        <p className="flex flex-wrap gap-1.5 text-xs text-[var(--text-muted)]">
          {[tagType, version, isCustomDialectField && 'Custom dictionary'].filter(Boolean).map((t) => <span key={t} className="rounded-md bg-[var(--primary-faint)] px-2 py-0.5">{t}</span>)}
        </p>
      </section>
      {compared && (
        <PaneSection title="In the two messages" actions={<span className={same ? 'badge-success' : 'badge-danger'}>{verdict}</span>}>
          {values?.length > 1 ? <Occurrences key={tagStr} values={values} /> : <table className="fx-table fx-table-compact">
            <thead><tr><th>Message</th><th>Value</th>{hasMeaning && <th>Meaning</th>}</tr></thead>
            <tbody>
              {[['1', val1, mappedVal1], ['2', val2, mappedVal2]].map(([n, value, meaning]) => {
                const sent = value != null && value !== '—';
                return <tr key={n}><td>{n}</td><td className={sent ? 'break-all font-mono font-semibold text-[var(--foreground)]' : ''}>{sent ? value : 'Not sent'}</td>{hasMeaning && <td>{sent && meaning !== value ? meaning : ''}</td>}</tr>;
              })}
            </tbody>
          </table>}
        </PaneSection>
      )}
      <section aria-label="Description" className="space-y-2">
        <p className="text-sm leading-relaxed">{formatRichText(description)}</p>
        {note && <p className="text-sm leading-relaxed text-[var(--text-muted)]">{formatRichText(note)}</p>}
      </section>

      {relatedTags.length > 0 && (
        <PaneSection collapsible title="Related fields">
          <div className="flex flex-wrap gap-1.5">
            {relatedTags.map((t) => (
              <button key={t} type="button" onClick={() => onTagSelect?.(t)} disabled={!onTagSelect} title={present?.has(t) ? 'In these messages' : undefined} className={`fx-btn-secondary fx-btn-sm ${present?.has(t) ? '!border-[var(--text-faint)]' : ''}`}>
                {present?.has(t) && <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />}
                <span className="font-mono">{t}</span> <span className="text-[var(--text-muted)]">{dictData?.fields?.find((f) => String(f.tag) === String(t))?.name}</span>
                {onTagSelect && <ChevronRight className="-mr-1 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </PaneSection>
      )}

      {!compared && val1 !== undefined && (
        <PaneSection collapsible title="In this message">
          <p className="break-all text-sm"><span className="font-semibold">{val1}</span>{mappedVal1 && mappedVal1 !== val1 && <span className="text-[var(--text-muted)]"> {mappedVal1}</span>}</p>
        </PaneSection>
      )}
      {!compared && enums.length > 0 && (
        <PaneSection
          title={`Allowed values (${enumSearch.trim() ? `${filteredEnums.length} of ${enums.length}` : enums.length})`}
          actions={enums.length > 5 && <SearchBox label="Find a value" placeholder="Value or meaning" value={enumSearch} onChange={setEnumSearch} className="w-44" />}
        >
          <table className="fx-table fx-table-compact">
            <thead><tr><th>Value</th><th>Meaning</th></tr></thead>
            <tbody>
              {filteredEnums.map((v) => {
                const current = String(v.enum) === String(val1);
                return <tr key={v.enum} aria-current={current || undefined} className={current ? 'bg-[var(--primary-faint)] font-semibold' : ''}><td className="text-[var(--foreground)]">{v.enum}</td><td>{v.description}</td></tr>;
              })}
              {filteredEnums.length === 0 && <tr><td colSpan={2} className="py-4 text-center text-[var(--text-muted)]">No value matches.</td></tr>}
            </tbody>
          </table>
        </PaneSection>
      )}
    </>
  );

  // Beside the results it is part of the pane; elsewhere it is a pop-up.
  if (!docked) return <Dialog title={heading} icon={BookOpen} onClose={onClose}>{body}</Dialog>;
  return body;
}
