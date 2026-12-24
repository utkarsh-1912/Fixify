import React, { useState } from 'react';
import { AlertTriangle, Copy, Check, Eye, X } from 'lucide-react';
import Overlay from '@/components/Overlay';
import RowPager from '@/components/RowPager';

export default function ErrorAnalyticsModal({ errorType, files, isOpen, onClose, onInspect }) {
  const [copiedId, setCopiedId] = useState(null);

  if (!isOpen || !errorType) return null;

  // Gather matching error lines
  const errors = [];
  files.forEach(fileObj => {
    fileObj.parsedLines.forEach((lineObj, idx) => {
      if (lineObj.validation && !lineObj.validation.isValid) {
        const isChecksumErr = lineObj.validation.errors.some(e => e.toLowerCase().includes("checksum"));
        const isLengthErr = lineObj.validation.errors.some(e => e.toLowerCase().includes("bodylength"));
        
        if (
          (errorType === 'checksum' && isChecksumErr) ||
          (errorType === 'length' && isLengthErr)
        ) {
          errors.push({
            fileName: fileObj.name,
            lineIndex: idx + 1,
            line: lineObj
          });
        }
      }
    });
  });

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const title = errorType === 'checksum' ? 'Checksum Errors Diagnostic Report' : 'Body Length Errors Diagnostic Report';
  const color = errorType === 'checksum' ? '#f87171' : '#fb923c';

  return (
    <Overlay onClose={onClose} className="bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="relative w-full max-w-4xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 flex justify-between items-center shrink-0"
          style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--foreground)' }}>
            <AlertTriangle className="h-4 w-4" style={{ color }} />
            <span>{title}</span>
            <span className="text-xs px-2 py-0.5 rounded-full font-mono font-semibold" style={{ background: `${color}15`, color }}>
              {errors.length} failed
            </span>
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
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {errors.length === 0 ? (
            <div className="text-center py-12 text-[var(--text-muted)] text-xs italic">
              No matching errors found in current session.
            </div>
          ) : (
            <div className="space-y-4">
              <RowPager items={errors} pageSize={100}>
              {({ fileName, lineIndex, line }) => {
                const seq = line.validation?.msgSeqNum || 'N/A';
                const isCopied = copiedId === line.id;
                
                return (
                  <div
                    key={line.id}
                    className="p-4 rounded-xl border space-y-3 transition-all"
                    style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold uppercase px-1.5 py-0.5 rounded" style={{ background: `${color}15`, color }}>
                          {line.validation?.msgTypeName || 'Unknown'} (35={line.msgType || '?'})
                        </span>
                        <span className="text-[var(--text-muted)]">
                          Source: {fileName} · Line {lineIndex} · Seq: {seq}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleCopy(line.id, line.content)}
                          className="px-2 py-1 rounded-lg border border-[var(--border)] hover:border-[var(--text-muted)] bg-[var(--card)] text-[var(--text-muted)] hover:text-[var(--foreground)] transition-all flex items-center gap-1 select-none"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3 text-ok" />
                              <span className="text-xs text-ok">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span className="text-xs">Copy Message</span>
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => onInspect(line)}
                          className="px-2 py-1 rounded-lg border border-[var(--border)] hover:border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)] hover:text-white transition-all flex items-center gap-1 select-none font-bold"
                          style={{ borderColor: 'var(--primary-border)' }}
                        >
                          <Eye className="h-3 w-3" />
                          <span className="text-xs">Inspect</span>
                        </button>
                      </div>
                    </div>

                    {/* Error Messages */}
                    <div className="bg-bad/10 border border-bad/30 rounded-lg p-3 space-y-1">
                      <p className="text-xs font-bold text-bad font-mono uppercase tracking-wider">Validation Errors</p>
                      <ul className="text-xs space-y-1 font-mono text-bad">
                        {line.validation.errors
                          .filter(err => {
                            if (errorType === 'checksum') {
                              return err.toLowerCase().includes("checksum");
                            } else {
                              return err.toLowerCase().includes("bodylength");
                            }
                          })
                          .map((err, eIdx) => (
                            <li key={eIdx}>· {err}</li>
                          ))
                        }
                      </ul>
                    </div>

                    {/* Raw FIX Message */}
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[var(--text-muted)] font-mono uppercase tracking-wider">Raw Payload</p>
                      <div className="p-3 rounded-lg text-xs break-all font-mono bg-[var(--background)] border border-[var(--border)] text-[var(--text-muted)] max-h-16 overflow-y-auto">
                        {line.content}
                      </div>
                    </div>
                  </div>
                );
              }}
              </RowPager>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 flex justify-end shrink-0"
          style={{ borderTop: '1px solid var(--border)', background: 'var(--background)' }}
        >
          <button
            onClick={onClose}
            className="fx-btn-secondary font-mono"
          >
            Close Report
          </button>
        </div>
      </div>
    </Overlay>
  );
}
