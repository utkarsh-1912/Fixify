'use client';

import React, { useState, useEffect } from 'react';
import {
  ScanEyeIcon,
  Clipboard,
  Check,
  RotateCcw,
  FileText,
  Upload,
  Layers,
  Settings,
  Lock,
  Download,
  Info,
} from 'lucide-react';
import { sanitizeLog } from '@/lib/sanitizer';
import LogSource from '@/components/LogSource';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from '@/lib/workspaceSession';
import Overlay from '@/components/Overlay';
import PageHeader from '@/components/PageHeader';

// Browsers choke on rendering / copying giant strings in the DOM, so large results are previewed
// and only the download / copy actions touch the full text.
const PREVIEW_CHARS = 200000;

const SAMPLE_LOG = `8=FIX.4.4|9=122|35=A|49=SENDER_A|56=TARGET_B|34=1|52=20260716-12:00:00|554=MySecretPassword99|10=188|
8=FIX.4.4|9=154|35=D|49=SENDER_A|56=TARGET_B|34=2|52=20260716-12:00:05|11=CLORD_7788|55=MSFT|54=1|38=500|44=182.25|60=20260716-12:00:05|10=210|`;

export default function LogSanitizerPage() {
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [useHashing, setUseHashing] = useState(false);
  const [saltVal, setSaltVal] = useState('');
  const [copied, setCopied] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [progress, setProgress] = useState(0);
  const [showSetup, setShowSetup] = useState(true);
  const [fileName, setFileName] = useState('');
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  // Masking configuration
  const [maskCredentials, setMaskCredentials] = useState(true);
  const [maskCompIds, setMaskCompIds] = useState(true);
  const [maskAccounts, setMaskAccounts] = useState(true);
  const [maskIpAddress, setMaskIpAddress] = useState(true);
  const [maskFinancialPii, setMaskFinancialPii] = useState(true);
  const [maskPrices, setMaskPrices] = useState(false);
  const [maskSizes, setMaskSizes] = useState(false);
  const [customTagsStr, setCustomTagsStr] = useState('');
  const [tagRemapsStr, setTagRemapsStr] = useState('');
  const [replacementStr, setReplacementStr] = useState('[MASKED]');

  // Stats
  const [stats, setStats] = useState({
    messageCount: 0,
    fieldsMasked: 0,
    byteReduction: 0
  });

  const handleReset = () => {
    setInputText('');
    setOutputText('');
    setMaskCredentials(true);
    setMaskCompIds(true);
    setMaskPrices(false);
    setMaskSizes(false);
    setCustomTagsStr('');
    setReplacementStr('[MASKED]');
    setUseHashing(false);
    setSaltVal('');
    setStats({ messageCount: 0, fieldsMasked: 0, byteReduction: 0 });
    setCopied(false);
    setShowSetup(true);
    setFileName('');
    setErrorMsg('');
  };

  const handleLoad = (text, name) => {
    setInputText(text);
    setFileName(name);
    setOutputText('');
    setErrorMsg('');
    setShowSetup(true);
  };

  const handleSanitize = () => {
    performSanitize(inputText);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isWorkspaceSharingEnabled()) {
      let active = true;
      loadWorkspaceSession().then((session) => {
        if (!active || !session?.rawText) return;
        setInputText(session.rawText);
      });
      return () => {
        active = false;
      };
    }
  }, []);

  const performSanitize = async (text) => {
    if (!text.trim()) return;
    setIsProcessing(true);
    setErrorMsg('');
    setProgress(0);

    if (isWorkspaceSharingEnabled()) {
      setWorkspaceSession({ rawText: text, source: 'sanitizer' });
    }

    try {
      const { output, stats: result, warnings } = await sanitizeLog(text, {
        groups: {
          credentials: maskCredentials,
          compIds: maskCompIds,
          accounts: maskAccounts,
          ips: maskIpAddress,
          pii: maskFinancialPii,
          prices: maskPrices,
          sizes: maskSizes,
        },
        customTags: customTagsStr,
        remaps: tagRemapsStr,
        replacement: replacementStr,
        useHashing,
        salt: saltVal,
        onProgress: setProgress,
      });
      setOutputText(output);
      setStats({
        messageCount: result.messageCount,
        fieldsMasked: result.fieldsMasked,
        byteReduction: result.byteReduction,
      });
      const notes = [...warnings];
      if (result.skippedLines > 0) {
        notes.push(`${result.skippedLines} line(s) were not FIX messages and were passed through unchanged.`);
      }
      setErrorMsg(notes.join(' '));
      setShowSetup(false);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopy = () => {
    if (!outputText) return;
    navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!outputText) return;
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sanitized_fix_logs.log';
    link.click();
    URL.revokeObjectURL(url);
  };

  const isProcessed = !!outputText;

  const renderSetupPanel = () => (
    <Panel title="What to mask">
      <div className="space-y-4">
        <div className={isProcessed ? "space-y-3" : "grid gap-3 md:grid-cols-2"}>
          <label className="flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer hover:bg-[var(--card-hover)]  transition-colors" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-warn" />
              <div>
                <p className="font-bold text-[var(--foreground)]">Mask Credentials &amp; Key Material</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Password (554), RawData (96), Signature (89)</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={maskCredentials}
              onChange={(e) => setMaskCredentials(e.target.checked)}
              className="accent-[var(--primary)] h-4 w-4 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer hover:bg-[var(--card-hover)]  transition-colors" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--primary)]" />
              <div>
                <p className="font-bold text-[var(--foreground)]">Mask Session CompIDs</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Sender (49), Target (56), OnBehalfOf (115)</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={maskCompIds}
              onChange={(e) => setMaskCompIds(e.target.checked)}
              className="accent-[var(--primary)] h-4 w-4 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer hover:bg-[var(--card-hover)]  transition-colors" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-ok" />
              <div>
                <p className="font-bold text-[var(--foreground)]">Mask Prices &amp; Execution Yields</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Price (44), StopPx (99), LastPx (31), AvgPx (6)</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={maskPrices}
              onChange={(e) => setMaskPrices(e.target.checked)}
              className="accent-[var(--primary)] h-4 w-4 cursor-pointer"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer hover:bg-[var(--card-hover)]  transition-colors" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-indigo-500" />
              <div>
                <p className="font-bold text-[var(--foreground)]">Mask Quantities &amp; Order Sizes</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">OrderQty (38), LastQty (32), CumQty (14)</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={maskSizes}
              onChange={(e) => setMaskSizes(e.target.checked)}
              className="accent-[var(--primary)] h-4 w-4 cursor-pointer"
            />
          </label>
        </div>

        <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="space-y-1">
            <label className="fx-section-label">
              Custom Tags to Mask (Comma separated)
            </label>
            <input
              type="text"
              value={customTagsStr}
              onChange={(e) => setCustomTagsStr(e.target.value)}
              placeholder="e.g. 11, 37, 58"
              className="w-full fx-input"
              style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
            />
          </div>

          <label className="flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer hover:bg-[var(--card-hover)]  transition-colors" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-cyan-500" />
              <div className="text-left">
                <p className="font-bold text-[var(--foreground)]">Enable Cryptographic Hashing</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">Use salted SHA-256 (cyrb128) tokenization instead of static replacement text.</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={useHashing}
              onChange={(e) => setUseHashing(e.target.checked)}
              className="accent-[var(--primary)] h-4 w-4 cursor-pointer"
            />
          </label>

          {useHashing ? (
            <div className="space-y-1">
              <label className="fx-section-label">
                Cryptographic Salt Key
              </label>
              <input
                type="text"
                value={saltVal}
                onChange={(e) => setSaltVal(e.target.value)}
                placeholder="secret salt (required)"
                className="w-full fx-input font-mono"
                style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
              />
            </div>
          ) : (
            <div className="space-y-1">
              <label className="fx-section-label">
                Mask Replacement Text
              </label>
              <input
                type="text"
                value={replacementStr}
                onChange={(e) => setReplacementStr(e.target.value)}
                placeholder="[MASKED]"
                className="w-full fx-input"
                style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
              />
            </div>
          )}
        </div>

        <button
          onClick={handleSanitize}
          disabled={isProcessing || !inputText.trim()}
          className="w-full fx-btn-primary justify-center font-bold py-2.5 px-4 rounded-xl text-xs flex items-center gap-2 cursor-pointer mt-4"
        >
          <ScanEyeIcon className="h-4 w-4" />
          <span>{isProcessing ? `Processing... ${Math.round(progress * 100)}%` : 'Sanitize Raw Logs'}</span>
        </button>
        {errorMsg && (
          <p role="status" className="text-xs font-mono mt-3 text-warn">{errorMsg}</p>
        )}
      </div>
    </Panel>
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader icon={ScanEyeIcon} title="Log Sanitizer &amp; Anonymizer" description="Mask credentials, client identifiers, prices, and sizes in raw logs. Auto-recalculates checksums and lengths." onInfo={() => setInfoModalOpen(true)} >
        <div className="flex items-center gap-2 shrink-0">
          {isProcessed && (
            <button
              onClick={() => setShowSetup(!showSetup)}
              className="fx-btn-secondary"
              title="Toggle configuration sidebar"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{showSetup ? 'Hide Settings' : 'Show Settings'}</span>
            </button>
          )}
          {(inputText || isProcessed) && (
            <button onClick={handleReset} className="fx-btn-secondary">
              <RotateCcw className="h-3.5 w-3.5" /> <span>Reset</span>
            </button>
          )}
        </div>
      </PageHeader>

      <LogSource
        log={inputText.trim() ? { text: inputText, name: fileName || 'Loaded log' } : null}
        detail={inputText.length < 1024 * 1024 ? `${Math.ceil(inputText.length / 1024)} KB` : `${(inputText.length / (1024 * 1024)).toFixed(1)} MB`}
        onLoad={handleLoad}
        sample={SAMPLE_LOG}
        busy={isProcessing}
        action="Use this log"
        placeholder="Paste raw FIX logs here..."
      />

      {!isProcessed ? (
        renderSetupPanel()
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-in fade-in duration-200">
          {showSetup && (
            <div className="lg:col-span-4 space-y-6">
              {renderSetupPanel()}
            </div>
          )}
          <div className={showSetup ? "lg:col-span-8 space-y-6" : "lg:col-span-12 space-y-6"}>
            {/* Card 3: Anonymization stats */}
            <Stats
              items={[
                { label: 'Messages Sanitized', value: stats.messageCount.toLocaleString('en-US') },
                { label: 'Fields Masked', value: stats.fieldsMasked.toLocaleString('en-US') },
                { label: 'Size Change', value: stats.byteReduction > 0 ? `-${stats.byteReduction} B` : `${Math.abs(stats.byteReduction)} B` },
              ]}
            />

            {/* Card 4: Output Container */}
            <div
              className="rounded-xl border overflow-hidden"
              style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
            >
              {/* Toolbar */}
              <div
                className="px-5 py-3.5 flex items-center justify-between border-b"
                style={{ borderColor: 'var(--border)', background: 'var(--background)' }}
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--primary)]" />
                  <span className="text-xs font-bold font-mono text-[var(--foreground)]">Sanitized Log Stream</span>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={handleDownload} className="fx-btn-secondary" title="Download log file">
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                  <button onClick={handleCopy} className="fx-btn-primary">
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Content Textarea */}
              <div className="p-5">
                <pre
                  className="w-full min-h-[300px] max-h-[500px] overflow-y-auto p-4 rounded-xl border font-mono text-xs leading-relaxed break-all whitespace-pre-wrap select-all"
                  style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                >
                  {outputText.length > PREVIEW_CHARS ? outputText.slice(0, PREVIEW_CHARS) : outputText}
                </pre>
                {outputText.length > PREVIEW_CHARS && (
                  <p className="text-xs font-mono mt-2 text-warn">
                    Preview shows the first {PREVIEW_CHARS.toLocaleString()} of {outputText.length.toLocaleString()} characters. Download or Copy gives the full result.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {infoModalOpen && (
        <Overlay onClose={() => setInfoModalOpen(false)} className="backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg z-50 p-6 rounded-xl border shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh] overflow-hidden"
            style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b pb-4 mb-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-[var(--primary)]" />
                <h3 className="text-sm font-bold uppercase tracking-wider font-mono">Usage & Help Guide</h3>
              </div>
              <button
                onClick={() => setInfoModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors text-xs font-semibold font-mono cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Content */}
            <div className="overflow-y-auto space-y-4 pr-1 text-xs leading-relaxed scrollbar-thin">
              <div className="space-y-2">
                <p className="font-bold text-[var(--foreground)]">What is the Log Sanitizer &amp; Anonymizer?</p>
                <p className="text-[var(--text-muted)] text-xs leading-relaxed">
                  Raw FIX logs often contain sensitive client identifiers, passwords, transaction prices, or sizes. The Sanitizer masks these fields using customizable substitution tokens while automatically recalculating the standard MsgLength (9) and CheckSum (10) headers to ensure the parsed logs remain compatible with external test systems or debuggers.
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-bold text-[var(--foreground)]">How to use:</p>
                <ul className="list-disc pl-4 space-y-1 text-[var(--text-muted)] text-xs leading-relaxed">
                  <li><strong>Upload / Paste Logs:</strong> Choose a file or select Paste tab to insert your raw FIX log stream.</li>
                  <li><strong>Select Masking Rules:</strong> Toggle rules to mask Credentials (e.g. tag 554), CompIDs (e.g. tag 49), Prices (e.g. tag 44), and Sizes (e.g. tag 38).</li>
                  <li><strong>Custom Tags:</strong> Enter additional custom tag numbers separated by commas (e.g., <code>115,120</code>) to mask counterparty-specific tags.</li>
                  <li><strong>Mask replacement:</strong> Specify your replacement string (defaults to <code>[MASKED]</code>).</li>
                  <li><strong>Download & Copy:</strong> Retrieve the sanitized logs, review stats detailing byte reductions, and copy or download the anonymized stream.</li>
                </ul>
              </div>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

