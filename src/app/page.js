'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import { FileText, Trash2, ArrowRightLeft, ArrowUpDown, Download, ChevronDown, FileSpreadsheet, RefreshCw, X } from 'lucide-react';
import {
  extractTimestamp,
  getTagValue,
  getValueMeaning,
  validateFIXMessage,
  FIX_ORDER_MAP
} from "@/lib/fixParser";
import Chips from "@/components/Chips";
import { messagesCsv } from "@/lib/messagesCsv";
import TagDetailsModal from "@/components/TagDetailsModal";
import ErrorAnalyticsModal from "@/components/ErrorAnalyticsModal";
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from "@/lib/workspaceSession";
import { clearSharedLog, loadLogFiles, loadPastedLog, saveFilesLog, savePastedLog } from "@/lib/sharedLog";
import LogTextarea from "@/components/LogTextarea";
import Dialog from '@/components/Dialog';
import MessageList from '@/components/logs/MessageList';
import MessagePanel from '@/components/logs/MessagePanel';
import IdHistory from '@/components/logs/IdHistory';
import SearchBox from '@/components/SearchBox';
import SampleButton from '@/components/SampleButton';
import Tabs from '@/components/Tabs';
import { SequenceFlow, useOrderFlow } from '@/components/logs/OrderFlow';
import { freeName, mergeByTime } from '@/lib/orderFlow';
import { useStoredState } from '@/lib/useStoredState';
import { ArrowRight, CodeXml, FileCog, Plus, Table2 } from 'lucide-react';
import { Field } from '@/components/Option';
import Link from 'next/link';
import { TOOLS } from '@/lib/tools';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import DropArea from '@/components/DropArea';
import MessagePreview from '@/components/MessagePreview';
import SourceBox, { SourceSummary } from '@/components/SourceBox';
import Stats from '@/components/Stats';
import { SAMPLE_LOG } from '@/lib/sampleLog';
import Loader from '@/components/Loader';

function evaluateFQL(lineContent, query, delimiter = "|") {
  if (!query || !query.trim()) return true;

  const normalizedQuery = query.trim().replace(/\s+and\s+/gi, " AND ").replace(/\s+or\s+/gi, " OR ");

  const hasRelational = /=|!=|>|<|>=|<=/.test(normalizedQuery);
  if (!hasRelational) {
    return lineContent.toLowerCase().includes(query.toLowerCase());
  }

  const orParts = normalizedQuery.split(" OR ");

  return orParts.some(orPart => {
    const andParts = orPart.split(" AND ");
    return andParts.every(condition => {
      const match = condition.trim().match(/^(\d+)\s*(=|!=|>|<|>=|<=)\s*(.+)$/);
      if (!match) return false;

      const tag = match[1];
      const op = match[2];
      let expectedVal = match[3].trim();

      if (expectedVal.startsWith('"') && expectedVal.endsWith('"')) {
        expectedVal = expectedVal.slice(1, -1);
      } else if (expectedVal.startsWith("'") && expectedVal.endsWith("'")) {
        expectedVal = expectedVal.slice(1, -1);
      }

      const actualVal = getTagValue(lineContent, tag, delimiter);
      if (!actualVal) return op === "!=";

      switch (op) {
        case "=":
          return actualVal === expectedVal;
        case "!=":
          return actualVal !== expectedVal;
        case ">":
          return parseFloat(actualVal) > parseFloat(expectedVal);
        case "<":
          return parseFloat(actualVal) < parseFloat(expectedVal);
        case ">=":
          return parseFloat(actualVal) >= parseFloat(expectedVal);
        case "<=":
          return parseFloat(actualVal) <= parseFloat(expectedVal);
        default:
          return false;
      }
    });
  });
}

const MERGED = '\0merged';
const MAX_FILE_BYTES = 100 * 1024 * 1024;

const START_HINTS = {
  '/latency': 'Find slow messages',
  '/twin': 'Learn why orders are rejected',
  '/security-auditor': 'Grade a log and fix it',
  '/payload-generator': 'Build any FIX message',
};
const START_TOOLS = TOOLS.filter((t) => START_HINTS[t.href]).map((t) => ({ ...t, hint: START_HINTS[t.href] }));

const VIEWS = [{ id: 'table', label: 'Table', icon: Table2 }, { id: 'raw', label: 'Raw', icon: CodeXml }];
const LAYOUTS = [{ id: 'files', label: 'By file' }, { id: 'merged', label: 'Merged' }];

let parseRuns = 0;

export default function LogsProcessorPage() {
  const [files, setFiles] = useState([]);
  const [sortOrder, setSortOrder] = useState('asc');
  const [delimiter, setDelimiter] = useState('|');
  const [isProcessing, setIsProcessing] = useState(false);
  const [filesChanged, setFilesChanged] = useState(false);
  // True while the full copy of a large log is read back; processing before that would use the shortened copy.
  const [isRestoring, setIsRestoring] = useState(false);
  const [parsingProgress, setParsingProgress] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [inputMode, setInputMode] = useState('file');
  const [pastedText, setPastedText] = useState('');
  const [selectedLineInfo, setSelectedLineInfo] = useState(null);
  const [inspectorTab, setInspectorTab] = useState("details"); // "details" or "lifecycle"
  const flow = useOrderFlow(files, selectedLineInfo);
  const [isFlowExpanded, setIsFlowExpanded] = useState(false);
  const [layout, setLayout] = useStoredState('fixify-logs-layout', 'files'); // several files: one by one, or merged by time
  const [listView, setListView] = useStoredState('fixify-logs-view', 'table');
  const [perPage, setPerPage] = useStoredState('fixify-logs-per-page', 100, { parse: (text) => Number(text) || 100 });
  const [activeErrorType, setActiveErrorType] = useState(null); // 'checksum', 'length' or null
  const [isClOrdChainModalOpen, setIsClOrdChainModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [notice, setNotice] = useState('');

  const [openFiles, setOpenFiles] = useState({});
  const [highlightedLineId, setHighlightedLineId] = useState(null);
  const lastClickSourceRef = useRef(null);

  // Initialize openFiles state when new files are added
  useEffect(() => {
    if (files.length > 0) {
      setOpenFiles(prev => {
        const next = { ...prev };
        files.forEach((file, idx) => {
          if (next[file.name] === undefined) {
            next[file.name] = (idx === 0);
          }
        });
        return next;
      });
    }
  }, [files]);

  // Handle smooth scroll and highlight transitions on selection from external views
  useEffect(() => {
    if (!selectedLineInfo) return;

    // If the selection happened directly from clicking a row in the main log list, do not scroll
    if (lastClickSourceRef.current === 'main') {
      lastClickSourceRef.current = null;
      return;
    }

    // Find the file containing this message ID
    const targetFile = files.find(f => f.parsedLines.some(l => l.id === selectedLineInfo.id));
    if (!targetFile) {
      lastClickSourceRef.current = null;
      return;
    }

    // Open target file accordion if it's not already open
    setOpenFiles(prev => ({
      ...prev,
      [targetFile.name]: true,
      [MERGED]: true
    }));

    // Wait a short duration for the accordion animation/render to complete
    const timer = setTimeout(() => {
      const element = document.getElementById(`main-msg-${selectedLineInfo.id}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        // Trigger temporary highlight pulse
        setHighlightedLineId(selectedLineInfo.id);
        const highlightTimer = setTimeout(() => {
          setHighlightedLineId(null);
        }, 1500);
        
        return () => clearTimeout(highlightTimer);
      }
    }, 120);

    // Reset click source
    lastClickSourceRef.current = null;

    return () => clearTimeout(timer);
  }, [selectedLineInfo, files]);

  const [stats, setStats] = useState({
    totalMessages: 0,
    validMessages: 0,
    checksumErrors: 0,
    bodyLengthErrors: 0,
    msgTypeCount: {},
    checksumFailedSeqs: [],
    bodyLengthFailedSeqs: []
  });
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTag, setActiveTag] = useState(null);

  // Parsed lines are stored in light mode (no per-tag names); the full tag list is built only for the
  // single message being inspected.
  const selectedTagList = useMemo(
    () => (selectedLineInfo ? validateFIXMessage(selectedLineInfo.content, delimiter)?.tagList || [] : []),
    [selectedLineInfo, delimiter]
  );
  // If no files are present in file mode, automatically clear/reset stats to return to default UI
  useEffect(() => {
    if (inputMode === 'file' && files.length === 0 && stats.totalMessages > 0) {
      setStats({
        totalMessages: 0,
        validMessages: 0,
        checksumErrors: 0,
        bodyLengthErrors: 0,
        msgTypeCount: {},
        checksumFailedSeqs: [],
        bodyLengthFailedSeqs: []
      });
      setSelectedLineInfo(null);
      setActiveErrorType(null);
      setHighlightedLineId(null);
    }
  }, [files, inputMode, stats.totalMessages]);

  // Load state on mount and restore workspace session
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let hasLocalData = false;

    const savedDelim = localStorage.getItem('fixify-logs-delimiter');
    if (savedDelim) setDelimiter(savedDelim || '|');
    const savedSort = localStorage.getItem('fixify-logs-sortOrder');
    if (savedSort) setSortOrder(savedSort || 'asc');
    const savedMode = localStorage.getItem('fixify-logs-inputMode');
    if (savedMode) setInputMode(savedMode || 'file');
    const savedSearch = localStorage.getItem('fixify-logs-searchTerm');
    if (savedSearch) setSearchTerm(savedSearch || '');
    const restores = [];
    const savedText = localStorage.getItem('fixify-logs-pastedText');
    if (savedText && savedText.trim()) {
      setPastedText(savedText);
      hasLocalData = true;
      restores.push(loadPastedLog().then(({ text }) => setPastedText((current) => (current === savedText ? text : current))));
    }

    try {
      const savedStats = localStorage.getItem('fixify-logs-stats');
      if (savedStats) setStats(JSON.parse(savedStats));
      const savedFiles = localStorage.getItem('fixify-logs-files');
      if (savedFiles) {
        const parsed = JSON.parse(savedFiles);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hasLocalData = true;
          const hydrated = parsed.map(file => ({
            ...file,
            // A cut list is only a preview: without this, Process would reuse it instead of parsing the whole file.
            parsedDelimiter: file.isTruncatedInCache ? undefined : file.parsedDelimiter,
            parsedLines: (file.parsedLines || []).map(line => ({
              ...line,
              timestampObj: line.timestampObj ? new Date(line.timestampObj) : new Date()
            }))
          }));
          setFiles(hydrated);
          restores.push(loadLogFiles().then(({ files: full }) => {
            setFiles((current) => current.map((f) => {
              const match = full.find((x) => x.name === f.name && !x.contentTruncated);
              return f.contentTruncated && match ? { ...f, content: match.content, contentTruncated: false } : f;
            }));
          }));
        }
      }
    } catch (e) {
      console.error("Failed to parse saved Logs Processor state", e);
    }
    if (restores.length > 0) {
      setIsRestoring(true);
      Promise.allSettled(restores).then(() => setIsRestoring(false));
    }

    // Restore workspace session if local cache is empty or if workspace context sharing is active
    if (!hasLocalData || isWorkspaceSharingEnabled()) {
      loadWorkspaceSession().then((session) => {
        if (!session?.rawText?.trim()) return;
        // This page shared it: the files themselves are restored above, with their names.
        if (hasLocalData && session.source === 'logs-processor') return;
        setPastedText(session.rawText);
        setInputMode('paste');
      });
    }

    setIsLoaded(true);
  }, []);

  // Listen for cross-tool workspace updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleWsUpdate = async (e) => {
      if (isWorkspaceSharingEnabled()) {
        const session = e.detail?.rawText ? e.detail : await loadWorkspaceSession();
        if (session?.source === 'logs-processor') return; // our own log coming back would replace the files with one paste
        if (session && session.rawText && session.rawText.trim()) {
          setPastedText(session.rawText);
          setInputMode('paste');
        }
      }
    };
    window.addEventListener('fixify-workspace-update', handleWsUpdate);
    window.addEventListener('fixify-workspace-toggle', handleWsUpdate);
    return () => {
      window.removeEventListener('fixify-workspace-update', handleWsUpdate);
      window.removeEventListener('fixify-workspace-toggle', handleWsUpdate);
    };
  }, []);

  // Save states on change
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      savePastedLog(pastedText);
    } catch (e) {
      console.warn("Could not save pasted text", e);
    }
  }, [pastedText, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-logs-delimiter', delimiter);
    } catch (e) {
      console.warn("Could not save delimiter state", e);
    }
  }, [delimiter, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-logs-sortOrder', sortOrder);
    } catch (e) {
      console.warn("Could not save sortOrder state", e);
    }
  }, [sortOrder, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-logs-inputMode', inputMode);
    } catch (e) {
      console.warn("Could not save inputMode state", e);
    }
  }, [inputMode, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-logs-searchTerm', searchTerm);
    } catch (e) {
      console.warn("Could not save searchTerm state", e);
    }
  }, [searchTerm, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      localStorage.setItem('fixify-logs-stats', JSON.stringify(stats));
    } catch (e) {
      console.warn("Could not save stats state", e);
    }
  }, [stats, isLoaded]);

  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    try {
      saveFilesLog(files, delimiter);
    } catch (e) {
      console.warn("Could not save files state", e);
    }
  }, [files, isLoaded, delimiter]);

  const parseLinesChunked = useCallback((lines, fileName, callback) => {
    const total = lines.length;
    const runId = `${Date.now()}-${(parseRuns += 1)}`; // two files may share a name
    const chunkSize = 2500;
    let index = 0;
    const results = [];

    function processNextChunk() {
      const end = Math.min(index + chunkSize, total);
      for (let i = index; i < end; i++) {
        const line = lines[i];
        const validation = validateFIXMessage(line, delimiter, { light: true });
        const t = validation?.tags;
        results.push({
          id: `${fileName}-${i}-${runId}`,
          content: line,
          timestampObj: extractTimestamp(line, delimiter),
          clOrdID: t ? (t['11'] || '') : getTagValue(line, '11', delimiter),
          msgType: t ? (t['35'] || '') : getTagValue(line, '35', delimiter),
          msgSeqNum: t ? (t['34'] || '') : getTagValue(line, '34', delimiter),
          validation
        });
      }
      index = end;
      setParsingProgress(Math.floor((index / total) * 100));

      if (index < total) {
        setTimeout(processNextChunk, 0);
      } else {
        callback(results);
      }
    }

    processNextChunk();
  }, [delimiter]);

  const onDrop = useCallback((acceptedFiles) => {
    if (acceptedFiles.length === 0) return;
    setIsProcessing(true);
    setNotice('');
    setParsingProgress(0);

    const tempFiles = [];
    let fileIndex = 0;

    function processNextFile() {
      if (fileIndex >= acceptedFiles.length) {
        setFiles((prev) => {
          const taken = new Set(prev.map((f) => f.name));
          return [...prev, ...tempFiles.map((f) => ({ ...f, name: freeName(f.name, taken) }))];
        });
        setFilesChanged(true);
        setIsProcessing(false);
        setParsingProgress(0);
        return;
      }

      const file = acceptedFiles[fileIndex];
      if (file.size > MAX_FILE_BYTES) {
        setNotice((n) => `${n} "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(0)} MB; the limit is ${MAX_FILE_BYTES / (1024 * 1024)} MB. Split the log first.`.trim());
        fileIndex++;
        processNextFile();
        return;
      }
      const isLarge = file.size > 1500000;

      const reader = new FileReader();
      reader.onload = () => {
        const textContent = reader.result;
        const lines = textContent.split(/\r?\n/).filter(Boolean);
        
        parseLinesChunked(lines, file.name, (parsedLines) => {
          tempFiles.push({
            name: file.name,
            content: textContent,
            parsedLines,
            size: file.size,
            skipCache: isLarge,
            parsedDelimiter: delimiter
          });
          fileIndex++;
          processNextFile();
        });
      };
      reader.onerror = () => {
        setNotice((n) => `${n} Could not read "${file.name}".`.trim());
        fileIndex++;
        processNextFile();
      };
      reader.readAsText(file);
    }

    processNextFile();
  }, [delimiter, parseLinesChunked]);

  const removeFile = (name) => {
    if (files.length === 1) { clearAll(); return; }
    if (files.find((f) => f.name === name)?.parsedLines.some((l) => l.id === selectedLineInfo?.id)) setSelectedLineInfo(null);
    setFiles((prev) => prev.filter((f) => f.name !== name));
    setFilesChanged(true);
  };

  const clearAll = () => {
    setNotice('');
    setEditingSource(false);
    setFiles([]);
    setPastedText('');
    setStats({ totalMessages: 0, validMessages: 0, checksumErrors: 0, bodyLengthErrors: 0, msgTypeCount: {}, checksumFailedSeqs: [], bodyLengthFailedSeqs: [] });
    setSelectedLineInfo(null);
    if (typeof window !== 'undefined') {
      try {
        clearSharedLog();
        localStorage.removeItem('fixify-logs-stats');
      } catch (e) {}
    }
  };

  const completeLogProcessing = useCallback((activeFiles) => {
    let aggTotal = 0, aggValid = 0, aggChecksumErr = 0, aggLengthErr = 0;
    const aggMsgTypes = {};
    const checksumFailedSeqs = [];
    const bodyLengthFailedSeqs = [];

    const updatedFiles = activeFiles.map((fileObj) => {
      const sortedLines = [...fileObj.parsedLines];
      sortedLines.sort((a, b) => {
        const timeA = a.timestampObj ? a.timestampObj.getTime() : 0;
        const timeB = b.timestampObj ? b.timestampObj.getTime() : 0;
        if (timeA !== timeB) return sortOrder === 'asc' ? timeA - timeB : timeB - timeA;
        if (a.clOrdID && b.clOrdID && a.clOrdID !== b.clOrdID) return a.clOrdID.localeCompare(b.clOrdID);
        const orderA = FIX_ORDER_MAP[a.msgType] || 99;
        const orderB = FIX_ORDER_MAP[b.msgType] || 99;
        if (orderA !== orderB) return orderA - orderB;
        const seqA = a.msgSeqNum ? parseInt(a.msgSeqNum, 10) : 0;
        const seqB = b.msgSeqNum ? parseInt(b.msgSeqNum, 10) : 0;
        if (!isNaN(seqA) && !isNaN(seqB) && seqA !== seqB) {
          return sortOrder === 'asc' ? seqA - seqB : seqB - seqA;
        }
        return 0;
      });

      sortedLines.forEach(({ validation }) => {
        if (!validation) return;
        aggTotal++;
        if (validation.isValid) aggValid++;
        const msgSeq = validation.msgSeqNum ? `#${validation.msgSeqNum}` : `Msg ${aggTotal}`;
        if (validation.errors.some(e => e.toLowerCase().includes("checksum"))) {
          aggChecksumErr++;
          checksumFailedSeqs.push(msgSeq);
        }
        if (validation.errors.some(e => e.toLowerCase().includes("bodylength"))) {
          aggLengthErr++;
          bodyLengthFailedSeqs.push(msgSeq);
        }
        const typeName = validation.msgTypeName || "Other";
        aggMsgTypes[typeName] = (aggMsgTypes[typeName] || 0) + 1;
      });

      return { 
        ...fileObj, 
        parsedLines: sortedLines, 
        parsedDelimiter: delimiter
      };
    });

    setFiles(updatedFiles);
    setStats({ 
      totalMessages: aggTotal, 
      validMessages: aggValid, 
      checksumErrors: aggChecksumErr, 
      bodyLengthErrors: aggLengthErr, 
      msgTypeCount: aggMsgTypes,
      checksumFailedSeqs,
      bodyLengthFailedSeqs
    });
    if (isWorkspaceSharingEnabled()) {
      const combinedRaw = updatedFiles.map(f => f.content || '').join('\n');
      if (combinedRaw.trim()) {
        setWorkspaceSession({ rawText: combinedRaw, parsedCount: aggTotal, source: 'logs-processor' });
      }
    }
    setIsProcessing(false);
    setParsingProgress(0);
  }, [sortOrder, delimiter]);

  const processLogs = useCallback(() => {
    setIsProcessing(true);
    setParsingProgress(0);

    // Yield control back to browser thread to repaint loading states
    setTimeout(() => {
      if (inputMode === 'paste') {
        if (!pastedText.trim()) {
          setIsProcessing(false);
          return;
        }
        const lines = pastedText.split(/\r?\n/).filter(Boolean);
        parseLinesChunked(lines, "pasted", (parsedLines) => {
          const activeFiles = [{ name: "Pasted log.txt", content: pastedText, parsedLines }];
          completeLogProcessing(activeFiles);
        });
      } else {
        const filesToProcess = [...files];
        let fileIndex = 0;

        function processNextFileForLogs() {
          if (fileIndex >= filesToProcess.length) {
            completeLogProcessing(filesToProcess);
            return;
          }

          const f = filesToProcess[fileIndex];
          if (f.parsedDelimiter === delimiter && f.parsedLines && f.parsedLines.length > 0) {
            // Already parsed with this delimiter, reuse parsedLines!
            fileIndex++;
            processNextFileForLogs();
          } else {
            // Delimiter changed or unparsed, re-parse!
            const lines = f.content.split(/\r?\n/).filter(Boolean);
            parseLinesChunked(lines, f.name, (parsedLines) => {
              filesToProcess[fileIndex] = {
                ...f,
                parsedLines,
                parsedDelimiter: delimiter
              };
              fileIndex++;
              processNextFileForLogs();
            });
          }
        }

        processNextFileForLogs();
      }
    }, 50);
  }, [files, inputMode, pastedText, delimiter, parseLinesChunked, completeLogProcessing]);

  // Auto-process files or pasted text automatically on page load/mount
  useEffect(() => {
    if (!isLoaded || isRestoring) return;
    
    const hasFiles = inputMode === 'file' && files.length > 0;
    const hasPastedText = inputMode === 'paste' && pastedText.trim() !== '';
    const isProcessed = stats.totalMessages > 0;

    // Only the first lines of a long file are kept for a reload; its full text brings the rest back.
    const needsFileReparse = hasFiles && files.some(f => !f.parsedLines || f.parsedLines.length === 0 || (f.isTruncatedInCache && !f.contentTruncated && !f.parsedDelimiter));

    if (((hasFiles && needsFileReparse) || (hasPastedText && !isProcessed)) && !isProcessing) {
      processLogs();
    }
  }, [isLoaded, isRestoring, inputMode, files, pastedText, stats.totalMessages, isProcessing, processLogs]);

  // Once a log is sorted, adding or removing a file sorts again, so the totals always cover the files shown.
  useEffect(() => {
    if (!filesChanged || isProcessing || isRestoring) return;
    setFilesChanged(false);
    if (inputMode === 'file' && files.length > 0 && stats.totalMessages > 0) processLogs();
  }, [filesChanged, isProcessing, isRestoring, inputMode, files, stats.totalMessages, processLogs]);

  const downloadFile = (fileObj) => {
    const content = fileObj.sortedContent || fileObj.parsedLines.map((l) => l.content).join('\n');
    saveAs(new Blob([content], { type: "text/plain;charset=utf-8" }), `sorted_${fileObj.name}`);
  };

  const downloadAll = async () => {
    if (files.length === 1) { downloadFile(files[0]); return; }
    const zip = new JSZip();
    files.forEach((f) => zip.file(`sorted_${f.name}`, f.sortedContent || f.parsedLines.map(l => l.content).join('\n')));
    saveAs(await zip.generateAsync({ type: "blob" }), "sorted_FIX_logs.zip");
  };

  const getClOrdChain = useCallback(() => {
    const lifecycleMsgs = flow.all;
    
    // Group by session (49<>56 combo)
    const sessionsMap = {};
    lifecycleMsgs.forEach(m => {
      const s = m.validation?.tags?.['49'] || 'Client';
      const t = m.validation?.tags?.['56'] || 'Server';
      const sessionKey = [s, t].sort().join('<>');
      if (!sessionsMap[sessionKey]) {
        sessionsMap[sessionKey] = [];
      }
      sessionsMap[sessionKey].push(m);
    });

    const getSessionChain = (msgs) => {
      const chain = [];
      let inBetweenMsgs = [];
      
      msgs.forEach((m) => {
        const clOrd = m.clOrdID;
        const origClOrd = m.validation?.tags?.['41'];
        const msgType = m.msgType;
        const msgTypeName = m.validation?.msgTypeName || "Message";
        const timestamp = m.timestampObj;
        const seq = m.validation?.msgSeqNum;
        const execType = m.validation?.tags?.['150'];
        const ordStatus = m.validation?.tags?.['39'];
        
        let isTransition = false;
        if (msgType === 'D' || msgType === 'G' || msgType === 'F' || msgType === '9') {
          isTransition = true;
        } else if (msgType === '8') {
          if (execType && ['0', '5', '4', '8', 'C'].includes(execType)) {
            isTransition = true;
          } else if (!execType && ordStatus && ['0', '4', '8'].includes(ordStatus)) {
            isTransition = true;
          }
        } else if (msgType === '6') {
          isTransition = true;
        } else if (msgType === 'J' || msgType === 'AS' || m.validation?.tags?.['70'] || m.validation?.tags?.['72']) {
          isTransition = true;
        }
        
        if (isTransition) {
          if (inBetweenMsgs.length > 0) {
            const totalCount = inBetweenMsgs.length;
            const execCount = inBetweenMsgs.filter(x => x.msgType === '8').length;
            chain.push({
              type: 'summary',
              totalCount,
              execCount,
              messages: inBetweenMsgs
            });
            inBetweenMsgs = [];
          }
          
          chain.push({
            type: 'transition',
            id: m.id,
            clOrd,
            origClOrd,
            allocID: m.validation?.tags?.['70'],
            refAllocID: m.validation?.tags?.['72'],
            ioiID: m.validation?.tags?.['23'],
            ioiRefID: m.validation?.tags?.['26'],
            ioiTransType: m.validation?.tags?.['28'],
            msgType,
            msgTypeName,
            timestamp,
            seq,
            execType,
            ordStatus
          });
        } else {
          inBetweenMsgs.push(m);
        }
      });
      
      if (inBetweenMsgs.length > 0) {
        const totalCount = inBetweenMsgs.length;
        const execCount = inBetweenMsgs.filter(x => x.msgType === '8').length;
        chain.push({
          type: 'summary',
          totalCount,
          execCount,
          messages: inBetweenMsgs
        });
      }
      
      return chain;
    };

    const sessionsData = Object.entries(sessionsMap).map(([sessionKey, msgs]) => {
      const chain = getSessionChain(msgs);
      const transitionsCount = chain.filter(c => c.type === 'transition').length;
      const summaries = chain.filter(c => c.type === 'summary');
      const totalInBetween = summaries.reduce((acc, curr) => acc + curr.totalCount, 0);
      const execInBetween = summaries.reduce((acc, curr) => acc + curr.execCount, 0);
      
      return {
        sessionKey,
        totalMessages: msgs.length,
        transitionsCount,
        totalInBetween,
        execInBetween,
        chain
      };
    });

    return sessionsData;
  }, [flow.all]);

  const isProcessed = stats.totalMessages > 0;

  // A message chosen in the timeline or the sequence keeps that view open. Take the line itself, without the added file names.
  const pickLinked = (m, source) => {
    lastClickSourceRef.current = source;
    setSelectedLineInfo(files.flatMap((f) => f.parsedLines).find((l) => l.id === m.id) || m);
  };
  const merged = files.length > 1 && layout === 'merged';
  const lists = useMemo(() => (merged ? [{ name: MERGED, parsedLines: mergeByTime(files, sortOrder) }] : files), [files, merged, sortOrder]);

  const nothingLoaded = inputMode === 'file' ? files.length === 0 : !pastedText.trim();
  const settings = (
    <PaneSection title="Reading">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Separator"><input type="text" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} className="fx-input w-full" title="What stands between fields, such as | or SOH. Leave it empty to detect it." placeholder="Auto" maxLength={10} /></Field>
        <Field label="Order of messages"><select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className="fx-input w-full"><option value="asc">Oldest first</option><option value="desc">Newest first</option></select></Field>
      </div>
      <p role="status" className="text-xs text-[var(--text-muted)]">
        {isProcessing ? `Reading messages… ${parsingProgress}%` : <>Sorted by timestamp (tag <code>90052</code>, or <code>52</code>), then by order (tag <code>11</code>), then by message flow.</>}
      </p>
    </PaneSection>
  );
  const messageTypes = useMemo(() => {
    const counts = new Map();
    files.forEach((f) => f.parsedLines?.forEach((l) => { const type = getTagValue(l.content, '35', delimiter); if (type) counts.set(type, (counts.get(type) || 0) + 1); }));
    return [...counts].sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ id: `35=${type}`, label: getValueMeaning('35', type), count }));
  }, [files, delimiter]);
  const typeFilter = isProcessed && messageTypes.length > 1 && (
    <PaneSection collapsible title="Message types">
      <Chips label="Show only" options={messageTypes} value={searchTerm.trim()} onChange={(id) => setSearchTerm(searchTerm.trim() === id ? '' : id)} />
    </PaneSection>
  );
  const exportCsv = () => {
    const lines = lists.flatMap((l) => l.parsedLines).filter((l) => !searchTerm.trim() || evaluateFQL(l.content, searchTerm, delimiter));
    const names = new Map(files.length > 1 ? files.flatMap((f) => f.parsedLines.map((l) => [l.id, f.name])) : []);
    const fileOf = names.size ? (line) => names.get(line.id) : undefined;
    saveAs(new Blob(['\ufeff', messagesCsv(lines, delimiter, fileOf)], { type: 'text/csv;charset=utf-8' }), `${files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'messages'}.csv`);
  };
  const processButton = (
    <button
      type="button"
      onClick={() => { setEditingSource(false); processLogs(); }}
      disabled={isRestoring || isProcessing || nothingLoaded}
      className="fx-btn-primary w-full"
      title={nothingLoaded ? 'Drop or paste a FIX log first' : 'Check every message and put them in order'}
    >
      {isRestoring || isProcessing ? <Loader className="h-3.5 w-3.5" /> : <ArrowUpDown className="h-3.5 w-3.5" />}
      <span>{isRestoring ? 'Loading…' : isProcessing ? 'Sorting…' : 'Check and sort'}</span>
    </button>
  );

  const sourceName = inputMode === 'paste' ? 'Pasted log' : files.length === 1 ? files[0].name : `${files.length} files`;
  const fileList = isProcessed && !editingSource && files.length > 1 && (
    <PaneSection title={`Files (${files.length})`}>
      <ul className="space-y-0.5 text-sm">
        {files.map((f, i) => (
          <li key={f.name} className="flex items-center gap-2">
            {merged && <b className="fx-file-mark" title="This file's letter in the merged list">{String.fromCharCode(65 + (i % 26))}</b>}
            <span className="min-w-0 flex-1 truncate" title={f.name}>{f.name}</span>
            <span className="shrink-0 text-xs tabular-nums text-[var(--text-muted)]">{f.parsedLines.length.toLocaleString('en-US')}</span>
            <button type="button" disabled={isProcessing} onClick={() => removeFile(f.name)} className="fx-icon-btn" title={`Remove ${f.name}`} aria-label={`Remove ${f.name}`}><X aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </PaneSection>
  );
  const sourceBox = isProcessed && !editingSource ? (
    <SourceSummary
      label="Log"
      name={sourceName}
      detail={isProcessing ? `Processing… ${parsingProgress}%` : `${stats.totalMessages.toLocaleString('en-US')} messages`}
      disabled={isProcessing}
      onChange={() => setEditingSource(true)}
    >
      {inputMode === 'file' && (
        <label className={`fx-btn-secondary ${isProcessing ? 'pointer-events-none opacity-60' : ''}`} title="Add more log files to these">
          <input type="file" multiple accept=".txt,.fix,.log" aria-label="Add files" disabled={isProcessing} className="sr-only" onChange={(e) => { onDrop([...e.target.files]); e.target.value = ''; }} />
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add files
        </label>
      )}
    </SourceSummary>
  ) : (
    <SourceBox
      label="Log"
      mode={inputMode}
      onMode={setInputMode}
      disabled={isProcessing}
      actions={
        <>
          {!isProcessed && (
            <SampleButton disabled={isProcessing} onClick={() => { setPastedText(SAMPLE_LOG); setInputMode('paste'); }} />
          )}
          {isProcessed && <button type="button" onClick={() => setEditingSource(false)} className="fx-btn-secondary">Done</button>}
        </>
      }
    >
      {inputMode === 'file' ? (
        <>
          <DropArea
            label="Log files"
            title="Drop logs here, or click to choose them"
            hint=".txt, .fix, .log, up to 100 MB each"
            extensions={['.txt', '.fix', '.log']}
            multiple
            disabled={isProcessing}
            onFiles={onDrop}
          />
            {files.length > 0 && (
              <div className="space-y-2">
                <p className="fx-section-label">{files.length === 1 ? 'Loaded file' : `Loaded files (${files.length})`}</p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {files.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs"
                      style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} />
                      <span className="truncate flex-1 font-mono flex items-center" style={{ color: 'var(--foreground)' }}>
                        {f.name}
                        {(f.skipCache || f.isTruncatedInCache) && (
                          <span 
                            className="ml-2 text-xs font-semibold px-1 py-0.5 rounded border"
                            style={{ background: 'color-mix(in srgb, var(--warn) 8%, transparent)', borderColor: 'color-mix(in srgb, var(--warn) 20%, transparent)', color: 'var(--warn)' }}
                            title="This file is large, so after a reload it takes a moment to come back."
                          >
                            Large
                          </span>
                        )}
                      </span>
                      <button
                        onClick={() => removeFile(f.name)}
                        className="fx-icon-btn"
                        title={`Remove ${f.name}`}
                        aria-label={`Remove ${f.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </>
      ) : (
        <>
          <LogTextarea
            value={pastedText}
            onChange={(e) => { setPastedText(e.target.value); setEditingSource(true); }}
            placeholder={"Paste raw FIX logs (one per line)…"}
            aria-label="Pasted log"
            className="fx-input block h-64 w-full resize-y !p-3"
          />
          <MessagePreview text={pastedText} delimiter={delimiter} />
        </>
      )}
    </SourceBox>
  );

  const failedSeqs = (seqs) => (seqs?.length ? `Seq ${seqs.slice(0, 3).join(', ')}${seqs.length > 3 ? '…' : ''}` : undefined);

  return (
    <Workspace
      id="logs" className={isProcessed ? 'ws-tall' : ''}
      icon={FileCog} title="Logs Processor" description="Check FIX logs, put the messages in order and follow each order through them."
      actions={<>
{files.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={clearAll} className="fx-btn-secondary" title="Clear logs">
              <RefreshCw className="h-3.5 w-3.5" /> <span className="inline">Clear logs</span>
            </button>
            <button onClick={downloadAll} className="fx-btn-primary" title={files.length > 1 ? 'Download every sorted log as a ZIP file' : 'Download the whole sorted log'}>
              <Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Download</span>
            </button>
          </div>
        )}
      </>}
      left={<>
        {sourceBox}
        {notice && <section aria-label="Notice"><p role="alert" className="text-sm text-bad">{notice}</p></section>}
        {fileList}
        {settings}
        {typeFilter}
      </>}
      leftFooter={processButton}
      right={selectedLineInfo && (
        <MessagePanel
          line={selectedLineInfo} fields={selectedTagList} delimiter={delimiter} flow={flow} view={inspectorTab} onView={setInspectorTab}
          file={files.length > 1 ? files.find((f) => f.parsedLines.some((l) => l.id === selectedLineInfo.id))?.name : undefined}
          onTag={setActiveTag} onPick={pickLinked} onChain={() => setIsClOrdChainModalOpen(true)} onExpand={() => setIsFlowExpanded(true)}
        />
      )}
      rightTitle="Message details"
      onCloseRight={() => setSelectedLineInfo(null)}
    >

      {!isProcessed && <EmptyState start busy={isProcessing || isRestoring} icon={FileCog} title={isProcessing || isRestoring ? 'Reading messages…' : 'Load a log to begin'}>Messages are checked and put in order. Click one to see its fields, its order and the message flow.
        <span className="mt-4 grid gap-2 text-left sm:grid-cols-2">
          {START_TOOLS.map(({ href, label, icon: Icon, hint }) => (
            <Link key={href} href={href} className="group flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-[var(--foreground)] hover:border-[var(--text-faint)] hover:bg-[var(--card-hover)]">
              <Icon className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span className="min-w-0"><span className="block text-sm font-medium leading-snug">{label}</span><span className="block truncate text-xs text-[var(--text-muted)]">{hint}</span></span>
              <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          ))}
        </span>
      </EmptyState>}

      {isProcessed && (
        <>
          <Stats
            items={[
              { label: 'Messages', value: stats.totalMessages.toLocaleString('en-US') },
              { label: 'Valid', value: `${((stats.validMessages / stats.totalMessages) * 100).toFixed(1)}%` },
              { label: 'Checksum errors', value: stats.checksumErrors, tone: stats.checksumErrors ? 'bad' : 'ok', hint: failedSeqs(stats.checksumFailedSeqs), onClick: stats.checksumErrors > 0 ? () => setActiveErrorType('checksum') : undefined },
              { label: 'Length errors', value: stats.bodyLengthErrors, tone: stats.bodyLengthErrors ? 'bad' : 'ok', hint: failedSeqs(stats.bodyLengthFailedSeqs), onClick: stats.bodyLengthErrors > 0 ? () => setActiveErrorType('length') : undefined },
            ]}
          />

          <section aria-label="Messages" className="ws-fit flex min-w-0 flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2">
              <h2 className="mr-auto min-w-0 truncate text-sm font-semibold" title={files.length === 1 ? files[0].name : undefined}>{files.length === 1 ? files[0].name : 'Messages'}</h2>
              {files.length > 1 && <Tabs label="Arrange messages" options={LAYOUTS} value={layout} onChange={setLayout} />}
              <Tabs label="Show messages as" options={VIEWS} value={listView} onChange={setListView} iconOnly />
              <SearchBox label="Filter messages" placeholder="Filter messages, e.g. 35=D and 44 > 150" value={searchTerm} onChange={setSearchTerm} className="order-last w-full sm:order-none sm:w-80" />
              <button type="button" onClick={exportCsv} className="fx-icon-btn" title={searchTerm.trim() ? 'Export the filtered messages as CSV' : 'Export these messages as CSV'} aria-label="Export as CSV"><FileSpreadsheet aria-hidden="true" /></button>
            </div>
            <div className="ws-scroll fx-message-scroll flex min-h-0 flex-1 flex-col">
              <div className={`flex flex-[1_0_auto] flex-col ${listView === 'table' ? 'fx-message-rows' : ''}`}>
              {lists.map((fileObj) => {
                const list = (
                  <MessageList
                    lines={fileObj.parsedLines} query={searchTerm} matches={evaluateFQL} delimiter={delimiter} view={listView}
                    pageSize={perPage} onPageSize={setPerPage} focus={selectedLineInfo?.id} highlighted={highlightedLineId}
                    mark={fileObj.name === MERGED ? (l) => String.fromCharCode(65 + (files.findIndex((f) => f.name === l.files[0]) % 26)) : undefined}
                    onSelect={(line) => {
                      lastClickSourceRef.current = 'main';
                      setSelectedLineInfo(line);
                      setInspectorTab('details');
                      flow.reset();
                    }}
                  />
                );
                if (files.length === 1) return <div key={fileObj.name} className="flex flex-[1_0_auto] flex-col">{list}</div>;
                const open = openFiles[fileObj.name] ?? fileObj.name === MERGED;
                return (
                  <details key={fileObj.name} open={open} onToggle={(e) => { const isOpen = e.currentTarget.open; setOpenFiles((prev) => ({ ...prev, [fileObj.name]: isOpen })); }} className="group border-b border-[var(--border)] last:border-b-0">
                    <summary className="sticky left-0 flex w-[100cqw] cursor-pointer list-none items-center gap-2 bg-[var(--background)] px-3 py-1.5 text-sm hover:bg-[var(--card-hover)]">
                      <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-[var(--text-muted)] group-open:rotate-0" aria-hidden="true" />
                      <span className="truncate font-semibold">{fileObj.name === MERGED ? `${files.length} files, by time` : fileObj.name}</span>
                      <span className="text-xs text-[var(--text-muted)]">{fileObj.parsedLines.length.toLocaleString('en-US')}</span>
                      <button type="button" onClick={(e) => { e.preventDefault(); downloadFile(fileObj.name === MERGED ? { ...fileObj, name: 'merged_logs.txt' } : fileObj); }} className="fx-icon-btn ml-auto" title="Download this sorted log" aria-label={`Download ${fileObj.name === MERGED ? 'the merged log' : fileObj.name}`}><Download aria-hidden="true" /></button>
                    </summary>
                    {open && list}
                  </details>
                );
              })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Shared Tag Details Modal */}
      {activeTag && (
        <TagDetailsModal
          tag={activeTag}
          version={selectedTagList.find(t => t.tag === '8')?.val || 'FIX.4.4'}
          isOpen={!!activeTag}
          onClose={() => setActiveTag(null)}
          onTagSelect={setActiveTag}
          present={new Set(selectedTagList.map((t) => t.tag))}
          val1={selectedTagList.find(t => t.tag === activeTag)?.val}
          mappedVal1={selectedTagList.find(t => t.tag === activeTag)?.meaning}
        />
      )}

      {/* Diagnostics Error Analytics Modal */}
      {activeErrorType && (
        <ErrorAnalyticsModal
          errorType={activeErrorType}
          files={files}
          isOpen={!!activeErrorType}
          onClose={() => setActiveErrorType(null)}
          onInspect={(line) => {
            lastClickSourceRef.current = 'diagnostics';
            setSelectedLineInfo(line);
            setActiveErrorType(null);
            setInspectorTab("details");
          }}
        />
      )}

      {isFlowExpanded && flow.messages.length > 0 && (
        <Dialog title="Sequence flow" icon={ArrowRightLeft} size="full" onClose={() => setIsFlowExpanded(false)}>
          <SequenceFlow flow={flow} selected={selectedLineInfo} onSelect={(m) => pickLinked(m, 'sequence')} onChain={() => setIsClOrdChainModalOpen(true)} />
        </Dialog>
      )}

      {/* Client Order ID Chain Modal */}
      {isClOrdChainModalOpen && (
        <IdHistory sessions={getClOrdChain()} onClose={() => setIsClOrdChainModalOpen(false)} />
      )}
    </Workspace>
  );
}
