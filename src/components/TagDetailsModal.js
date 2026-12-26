'use client';

import React, { useState, useEffect } from 'react';
import { X, BookOpen, Layers, Info, Hash, ArrowRight } from 'lucide-react';
import { getCustomDialect } from '@/lib/dialect';
import { FIX_DICTS } from '@/lib/fixVersions';
import fixDescriptions from '@/data/fix-description.json';
import Overlay from '@/components/Overlay';


// Helper to parse simple markdown formatting: **bold**, *italic*, `code`, and newlines
function formatRichText(text) {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const tokenRegex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/;
    const splitParts = line.split(tokenRegex);
    const formattedLine = splitParts.map((part, partIdx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={partIdx} className="font-extrabold" style={{ color: 'var(--foreground)' }}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return <em key={partIdx} className="italic opacity-90" style={{ color: 'var(--foreground)' }}>{part.slice(1, -1)}</em>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={partIdx} className="px-1.5 py-0.5 rounded border font-mono text-xs" style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)', color: 'var(--primary)' }}>
            {part.slice(1, -1)}
          </code>
        );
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

export default function TagDetailsModal({ tag, version = "FIX.4.4", isOpen, docked, onClose, onTagSelect, val1, val2, mappedVal1, mappedVal2 }) {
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

  return (
    <Overlay docked={docked} onClose={onClose} className="bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="relative w-full max-w-xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 flex justify-between items-center shrink-0"
          style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--foreground)' }}>
            <BookOpen className="h-4 w-4" style={{ color: 'var(--primary)' }} />
            <span>Tag Specification</span>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-sm transition-all hover:bg-[var(--card-hover)] "
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {/* Main Info Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold tracking-tight flex items-baseline gap-2" style={{ color: 'var(--foreground)' }}>
                <span className="text-[var(--primary)] font-mono">Tag {tagStr}</span>
                <span className="text-lg font-bold">{tagName}</span>
              </h2>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs uppercase font-mono font-bold bg-[var(--card)]  text-[var(--text-muted)]  px-2 py-0.5 rounded border border-[var(--border)] ">
                  {tagType}
                </span>
                <span className="text-xs uppercase font-mono font-bold bg-[var(--primary-faint)] text-[var(--primary)] px-2 py-0.5 rounded border border-[var(--primary-border)]">
                  {version}
                </span>
                {isCustomDialectField && (
                  <span className="text-xs uppercase font-mono font-bold bg-warn/10 text-warn px-2 py-0.5 rounded border border-warn/30">
                    Custom Dialect
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <p className="fx-section-label flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-xs">
              <Info className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
              Definition
            </p>
            <p className="text-sm leading-relaxed text-[var(--text-muted)] ">
              {formatRichText(description)}
            </p>
          </div>

          {/* Note if any */}
          {note && (
            <div 
              className="p-4 rounded-xl border space-y-1 text-xs"
              style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)' }}
            >
              <p className="font-bold text-[var(--primary)] font-mono uppercase tracking-wide text-xs">Note &amp; Usage</p>
              <p className="leading-relaxed" style={{ color: 'var(--foreground)' }}>{formatRichText(note)}</p>
            </div>
          )}

          
          {/* Tag Relations (Jump Map) */}
          {relatedTags.length > 0 && (
            <div className="space-y-2">
              <p className="fx-section-label flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-xs">
                <Layers className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
                Related Workflow Tags
              </p>
              <div className="flex flex-wrap gap-1.5">
                {relatedTags.map((t) => {
                  const relField = dictData?.fields?.find((f) => String(f.tag) === String(t)) || {};
                  const relLabel = relField.name || `Tag ${t}`;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onTagSelect && onTagSelect(t)}
                      disabled={!onTagSelect}
                      className="px-2 py-0.5 text-xs rounded-lg border flex items-center gap-1 transition-all text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--text-muted)] bg-[var(--card)] hover:text-[var(--foreground)] select-none font-mono hover:scale-105"
                    >
                      <Hash className="h-2.5 w-2.5 text-[var(--primary)]" />
                      <span>{t}</span>
                      <span className="opacity-60 text-xs">({relLabel})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Render Compared Values if available, otherwise fallback to standard Allowed Values */}
          {/* Render Compared Values if both are available */}
          {(val1 !== undefined && val2 !== undefined) ? (
            <div className="space-y-2.5">
              <p className="fx-section-label flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-xs">
                <Layers className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
                Compared Message Values
              </p>
              <div className="overflow-x-auto rounded-xl border border-[var(--border)] ">
                <table className="w-full text-xs font-mono text-left">
                  <thead>
                    <tr className="bg-[var(--card)]  border-b border-[var(--border)] " style={{ color: 'var(--text-muted)' }}>
                      <th className="py-2 px-3.5 font-semibold">Source</th>
                      <th className="py-2 px-3.5 font-semibold w-20">Raw Value</th>
                      <th className="py-2 px-3.5 font-semibold">Value Meaning</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[var(--border)]  hover:bg-[var(--card-hover)] ">
                      <td className="py-2 px-3.5 font-bold" style={{ color: 'var(--foreground)' }}>Message 1</td>
                      <td className="py-2 px-3.5 font-bold" style={{ color: 'var(--primary)' }}>{val1 ?? '—'}</td>
                      <td className="py-2 px-3.5" style={{ color: 'var(--foreground)' }}>{mappedVal1 ?? '—'}</td>
                    </tr>
                    <tr className="hover:bg-[var(--card-hover)] ">
                      <td className="py-2 px-3.5 font-bold" style={{ color: 'var(--foreground)' }}>Message 2</td>
                      <td className="py-2 px-3.5 font-bold" style={{ color: 'var(--primary)' }}>{val2 ?? '—'}</td>
                      <td className="py-2 px-3.5" style={{ color: 'var(--foreground)' }}>{mappedVal2 ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
              {val1 !== undefined && (
                <div className="space-y-2">
                  <p className="fx-section-label flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-xs">
                    <Layers className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
                    Active Message Value
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-[var(--border)]  p-3 flex items-center justify-between font-mono text-xs" style={{ background: 'var(--background)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Current Value:</span>
                    <span className="font-bold flex items-center gap-2">
                      <span className="text-[var(--primary)] font-extrabold">{val1}</span>
                      {mappedVal1 && mappedVal1 !== val1 && (
                        <span style={{ color: 'var(--foreground)' }}>({mappedVal1})</span>
                      )}
                    </span>
                  </div>
                </div>
              )}
              {enums.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="fx-section-label flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-xs">
                      <Layers className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} />
                      Allowed Values {enumSearch.trim() ? `(${filteredEnums.length} of ${enums.length})` : `(${enums.length})`}
                    </p>
                    {enums.length > 5 && (
                      <input
                        type="text"
                        placeholder="Filter allowed values..."
                        value={enumSearch}
                        onChange={(e) => setEnumSearch(e.target.value)}
                        className="px-2 py-1 bg-[var(--background)] border border-[var(--border)] focus:border-[var(--primary)] outline-none rounded-lg text-xs font-mono text-[var(--foreground)] w-full sm:w-44 transition-all"
                      />
                    )}
                  </div>

                  {filteredEnums.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-[var(--border)] ">
                      <table className="w-full text-xs font-mono text-left">
                        <thead>
                          <tr className="bg-[var(--card)]  border-b border-[var(--border)] " style={{ color: 'var(--text-muted)' }}>
                            <th className="py-2 px-3.5 font-semibold w-16">Value</th>
                            <th className="py-2 px-3.5 font-semibold">Description / Meaning</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredEnums.map((val) => {
                            const isCurrent = String(val.enum) === String(val1);
                            return (
                              <tr 
                                key={val.enum} 
                                className="border-b border-[var(--border)]  hover:bg-[var(--card-hover)] "
                                style={{
                                  background: isCurrent ? 'var(--primary-faint)' : 'transparent',
                                }}
                              >
                                <td className="py-2 px-3.5 font-bold flex items-center gap-1.5" style={{ color: isCurrent ? 'var(--primary)' : 'var(--foreground)' }}>
                                  {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)] shrink-0 animate-pulse" />}
                                  <span style={{ color: 'var(--primary)' }}>{val.enum}</span>
                                </td>
                                <td className="py-2 px-3.5 font-semibold" style={{ color: isCurrent ? 'var(--primary)' : 'var(--foreground)' }}>
                                  {val.description}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs italic text-[var(--text-muted)] font-mono py-1">No allowed values match your search.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}
