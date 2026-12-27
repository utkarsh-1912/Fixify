import React, { useState } from 'react';
import { AlertTriangle, Copy, Check, Eye } from 'lucide-react';
import Dialog from './Dialog';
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
  const color = errorType === 'checksum' ? 'var(--bad)' : 'var(--shade-2)';

  return (
    <Dialog title={title} subtitle={`${errors.length} failed`} icon={AlertTriangle} size="lg" onClose={onClose}
      footer={<>
        <button
          onClick={onClose}
          className="fx-btn-secondary "
        >
          Close Report
        </button>
      </>}
    >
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
                    <span className="font-extrabold px-1.5 py-0.5 rounded" style={{ background: `${color}15`, color }}>
                      {line.validation?.msgTypeName || 'Unknown'} (35={line.msgType || '?'})
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Source: {fileName} · Line {lineIndex} · Seq: {seq}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleCopy(line.id, line.content)}
                      className="fx-btn-secondary fx-btn-sm"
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
                      className="fx-btn-secondary fx-btn-sm"
                    >
                      <Eye className="h-3 w-3" />
                      <span className="text-xs">Inspect</span>
                    </button>
                  </div>
                </div>

                {/* Error Messages */}
                <div className="bg-bad/10 border border-bad/30 rounded-lg p-3 space-y-1">
                  <p className="text-xs font-bold text-bad ">Validation Errors</p>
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
                  <p className="text-xs font-bold text-[var(--text-muted)] ">Raw Payload</p>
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
    </Dialog>
  );
}
