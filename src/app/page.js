'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import {
  FileText,
  Trash2,
  AlertTriangle,
  CheckCircle,
  ArrowRightLeft,
  ArrowUpDown,
  Download,
  Search,
  Eye,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  extractTimestamp,
  getTagValue,
  validateFIXMessage,
  FIX_ORDER_MAP
} from "@/lib/fixParser";
import TagDetailsModal from "@/components/TagDetailsModal";
import ErrorAnalyticsModal from "@/components/ErrorAnalyticsModal";
import SohVisualizer from "@/components/SohVisualizer";
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from "@/lib/workspaceSession";
import { clearSharedLog, loadLogFiles, loadPastedLog, saveFilesLog, savePastedLog } from "@/lib/sharedLog";
import LogTextarea from "@/components/LogTextarea";
import RowPager from "@/components/RowPager";
import Dialog from '@/components/Dialog';
import SampleButton from '@/components/SampleButton';
import Tabs from '@/components/Tabs';
import { OrderTimeline, SequenceFlow, useOrderFlow } from '@/components/logs/OrderFlow';
import { freeName, mergeByTime } from '@/lib/orderFlow';
import { useStoredState } from '@/lib/useStoredState';
import Overlay from '@/components/Overlay';
import { FileCog } from 'lucide-react';
import Link from 'next/link';
import { TOOLS } from '@/lib/tools';
import Workspace, { EmptyState } from '@/components/Workspace';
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

const LAYOUTS = [{ id: 'files', label: 'By file' }, { id: 'merged', label: 'Merged' }];

export default function LogsProcessorPage() {
  const [files, setFiles] = useState([]);
  const [sortOrder, setSortOrder] = useState('asc');
  const [delimiter, setDelimiter] = useState('|');
  const [isProcessing, setIsProcessing] = useState(false);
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
  const [activeErrorType, setActiveErrorType] = useState(null); // 'checksum', 'length' or null
  const [isClOrdChainModalOpen, setIsClOrdChainModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [showDetailPayload, setShowDetailPayload] = useState(false);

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

  // Tag Breakdown Table Search States
  const [tagSearchQuery, setTagSearchQuery] = useState("");
  const [showTagSearch, setShowTagSearch] = useState(false);

  // Derived state: filtered tags based on search query
  // Parsed lines are stored in light mode (no per-tag names); the full tag list is built only for the
  // single message being inspected.
  const selectedTagList = useMemo(
    () => (selectedLineInfo ? validateFIXMessage(selectedLineInfo.content, delimiter)?.tagList || [] : []),
    [selectedLineInfo, delimiter]
  );
  const displayedTags = (() => {
    const allTags = selectedTagList;
    if (!tagSearchQuery.trim()) return allTags;
    const query = tagSearchQuery.toLowerCase().trim();
    return allTags.filter((t) => {
      const tagStr = String(t.tag).toLowerCase();
      const nameStr = String(t.name || "").toLowerCase();
      const valStr = String(t.val || "").toLowerCase();
      const meaningStr = String(t.meaning || "").toLowerCase();
      return (
        tagStr.includes(query) ||
        nameStr.includes(query) ||
        valStr.includes(query) ||
        meaningStr.includes(query)
      );
    });
  })();

  // Reset tag search when the selected message changes
  useEffect(() => {
    setTagSearchQuery("");
    setShowTagSearch(false);
  }, [selectedLineInfo?.id]);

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
    const runId = Date.now();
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
    setParsingProgress(0);

    const tempFiles = [];
    let fileIndex = 0;

    function processNextFile() {
      if (fileIndex >= acceptedFiles.length) {
        setFiles((prev) => {
          const taken = new Set(prev.map((f) => f.name));
          return [...prev, ...tempFiles.map((f) => ({ ...f, name: freeName(f.name, taken) }))];
        });
        setIsProcessing(false);
        setParsingProgress(0);
        return;
      }

      const file = acceptedFiles[fileIndex];
      if (file.size > MAX_FILE_BYTES) {
        alert(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(0)} MB; the limit is ${MAX_FILE_BYTES / (1024 * 1024)} MB. Split the log first.`);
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
        alert(`Could not read "${file.name}".`);
        fileIndex++;
        processNextFile();
      };
      reader.readAsText(file);
    }

    processNextFile();
  }, [delimiter, parseLinesChunked]);

  const removeFile = (name) => setFiles((prev) => prev.filter((f) => f.name !== name));

  const clearAll = () => {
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
    setShowDetailPayload(false);
  };
  const merged = files.length > 1 && layout === 'merged';
  const lists = useMemo(() => (merged ? [{ name: MERGED, parsedLines: mergeByTime(files, sortOrder) }] : files), [files, merged, sortOrder]);

  const processingControls = (
    <>
          {/* Delimiter input */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[var(--text-muted)]">Separator</span>
            <input
              type="text"
              value={delimiter}
              onChange={(e) => setDelimiter(e.target.value)}
              className="fx-input py-1 text-center w-12"
              aria-label="Separator"
              title="What stands between fields, such as | or SOH. Leave it empty to detect it."
              placeholder="Auto"
              maxLength={10}
            />
          </div>

          {/* Sort select */}
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="fx-input py-1.5 text-xs"
            aria-label="Order of messages"
            title="Order of messages"
          >
            <option value="asc">Oldest first</option>
            <option value="desc">Newest first</option>
          </select>

          {/* Process button */}
          <button
            onClick={() => { setEditingSource(false); processLogs(); }}
            disabled={isRestoring || isProcessing || (inputMode === "file" ? files.length === 0 : !pastedText.trim())}
            className="fx-btn-primary"
            title="Check every message and put them in order"
          >
            {isRestoring || isProcessing ? <Loader className="h-3.5 w-3.5" /> : <ArrowUpDown className="h-3.5 w-3.5" />}
            <span>{isRestoring ? 'Loading…' : isProcessing ? 'Sorting…' : 'Check and sort'}</span>
          </button>
    </>
  );

  const sourceName = inputMode === 'paste' ? 'Pasted log' : files.length === 1 ? files[0].name : `${files.length} files`;
  const sourceBox = isProcessed && !editingSource ? (
    <SourceSummary
      label="Log"
      name={sourceName}
      detail={isProcessing ? `Processing… ${parsingProgress}%` : `${stats.totalMessages.toLocaleString('en-US')} messages`}
      disabled={isProcessing}
      onChange={() => setEditingSource(true)}
    >
      {files.length > 1 && (
        <ul className="basis-full space-y-0.5 text-xs text-[var(--text-muted)]">
          {files.map((f) => <li key={f.name} className="flex justify-between gap-2"><span className="truncate" title={f.name}>{f.name}</span><span className="shrink-0 tabular-nums">{f.parsedLines.length.toLocaleString('en-US')}</span></li>)}
        </ul>
      )}
      {processingControls}
    </SourceSummary>
  ) : (
    <SourceBox
      label="Log"
      mode={inputMode}
      onMode={setInputMode}
      disabled={isProcessing}
      actions={
        <>
          {processingControls}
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
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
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
            className="fx-input block h-64 w-full resize-y !p-4"
          />
          <MessagePreview text={pastedText} delimiter={delimiter} />
        </>
      )}
      <p role="status" className="text-xs text-[var(--text-muted)]">
        {isProcessing
          ? `Reading messages… ${parsingProgress}%`
          : 'Sorted by timestamp (tag 90052, or 52), then by order (tag 11), then by message flow.'}
      </p>
    </SourceBox>
  );

  const failedSeqs = (seqs) => (seqs?.length ? `Seq ${seqs.slice(0, 3).join(', ')}${seqs.length > 3 ? '…' : ''}` : undefined);

  return (
    <Workspace
      id="logs"
      icon={FileCog} title="FIX Logs Processor" description="Check FIX logs, put the messages in order and follow each order through them."
      actions={<>
{files.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={clearAll} className="fx-btn-secondary" title="Clear logs">
              <RefreshCw className="h-3.5 w-3.5" /> <span className="inline">Clear logs</span>
            </button>
            <button onClick={downloadAll} className="fx-btn-primary" title="Download the sorted logs">
              <Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Download</span>
            </button>
          </div>
        )}
      </>}
      left={<>
        {sourceBox}
      </>}
      right={selectedLineInfo && (
        <Overlay docked>
        <div
          className="flex flex-col"
          style={{
            background: 'var(--card)',
            borderLeft: '1px solid var(--border)',
          }}
        >
          {/* Inspector header */}
          <div
            className="flex items-center justify-between px-3.5 py-2.5"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--foreground)' }}>
                Message details
              </h3>
              <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {selectedLineInfo.validation?.msgTypeName || selectedLineInfo.msgType || 'Unknown type'}, sequence {selectedLineInfo.validation?.msgSeqNum || 'unknown'}{files.length > 1 && files.find((f) => f.parsedLines.some((l) => l.id === selectedLineInfo.id)) && `, ${files.find((f) => f.parsedLines.some((l) => l.id === selectedLineInfo.id)).name}`}
              </p>
            </div>
            <button
              onClick={() => setSelectedLineInfo(null)}
              className="fx-icon-btn"
              title="Close"
              aria-label="Close message details"
            >
              <X aria-hidden="true" />
            </button>
          </div>

          {/* Tab Selector */}
          {(selectedLineInfo.clOrdID || selectedLineInfo.validation?.tags?.['37'] || selectedLineInfo.validation?.tags?.['70'] || selectedLineInfo.validation?.tags?.['72'] || selectedLineInfo.validation?.tags?.['23'] || selectedLineInfo.validation?.tags?.['26']) && (
            <div className="fx-tab-group m-3 mb-0 shrink-0">
              <button
                className={`fx-tab flex-1 justify-center ${inspectorTab === 'details' ? 'active' : ''}`}
                onClick={() => setInspectorTab('details')}
              >
                Details
              </button>
              <button
                className={`fx-tab flex-1 justify-center ${inspectorTab === 'lifecycle' ? 'active' : ''}`}
                onClick={() => setInspectorTab('lifecycle')}
              >
                Timeline
              </button>
              <button
                className={`fx-tab flex-1 justify-center ${inspectorTab === 'sequence' ? 'active' : ''}`}
                onClick={() => setInspectorTab('sequence')}
              >
                Sequence flow
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-4">
            {inspectorTab === 'details' ? (
              <>
                {/* Validation status */}
                <div>
                  <p className="fx-section-label mb-2">Checks</p>
                  {selectedLineInfo.validation?.errors?.length > 0 ? (
                    <div
                      className="p-4 rounded-xl space-y-2"
                      style={{ background: 'color-mix(in srgb, var(--bad) 6%, transparent)', border: '1px solid color-mix(in srgb, var(--bad) 20%, transparent)' }}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--bad)' }}>
                        <AlertTriangle className="h-4 w-4" /> This message has errors
                      </div>
                      <ul className="text-xs space-y-1 font-mono" style={{ color: 'var(--bad)' }}>
                        {selectedLineInfo.validation.errors.map((err, idx) => (
                          <li key={idx}>· {err}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div
                      className="p-4 rounded-xl flex items-center gap-2 text-xs font-semibold"
                      style={{ background: 'var(--primary-faint)', border: '1px solid var(--primary-border)', color: 'var(--primary)' }}
                    >
                      <CheckCircle className="h-4 w-4" /> Checksum and length are correct
                    </div>
                  )}
                </div>

                {/* Meta grid */}
                {(() => {
                  const fallbackIds = [];
                  if (selectedLineInfo.clOrdID) {
                    fallbackIds.push({ label: "ClOrdID (Tag 11)", value: selectedLineInfo.clOrdID });
                  } else {
                    const tags = selectedLineInfo.validation?.tags || {};
                    if (tags['70']) fallbackIds.push({ label: "AllocID (Tag 70)", value: tags['70'] });
                    if (tags['72']) fallbackIds.push({ label: "RefAllocID (Tag 72)", value: tags['72'] });
                    if (tags['23']) fallbackIds.push({ label: "IOIid (Tag 23)", value: tags['23'] });
                    if (tags['26']) fallbackIds.push({ label: "IOIRefID (Tag 26)", value: tags['26'] });
                    if (tags['37']) fallbackIds.push({ label: "OrderID (Tag 37)", value: tags['37'] });
                    if (tags['117']) fallbackIds.push({ label: "QuoteID (Tag 117)", value: tags['117'] });
                    if (tags['17']) fallbackIds.push({ label: "ExecID (Tag 17)", value: tags['17'] });
                    if (fallbackIds.length === 0) {
                      fallbackIds.push({ label: "ClOrdID (Tag 11)", value: "N/A" });
                    }
                  }
                  return (
                    <div
                      className="grid grid-cols-2 gap-4 p-4 rounded-xl text-xs font-mono"
                      style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
                    >
                      <div>
                        <span className="block mb-0.5" style={{ color: 'var(--text-muted)' }}>Sent at</span>
                        <span className="font-semibold" style={{ color: 'var(--foreground)' }}>
                          {(() => {
                            const ts = selectedLineInfo.timestampObj instanceof Date 
                              ? selectedLineInfo.timestampObj 
                              : new Date(selectedLineInfo.timestampObj);
                            return isNaN(ts.getTime()) || ts.getTime() === 0 ? 'N/A' : ts.toISOString();
                          })()}
                        </span>
                      </div>
                      {fallbackIds.map((item, idx) => (
                        <div key={idx}>
                          <span className="block mb-0.5" style={{ color: 'var(--text-muted)' }}>{item.label}</span>
                          <span className="font-semibold break-all text-[var(--foreground)]">
                            {item.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Tags table */}
                <div>
                  <div className="flex items-center justify-between gap-4 mb-2 select-none">
                    <p className="fx-section-label">
                      Fields ({selectedTagList.length})
                    </p>
                    
                    {/* Search Trigger / Bar */}
                    <div className="flex items-center gap-1">
                      {showTagSearch ? (
                        <div 
                          className="flex items-center p-0.5 rounded-lg border animate-in slide-in-from-right-2 duration-150"
                          style={{
                            backgroundColor: 'var(--background)',
                            borderColor: 'var(--border)'
                          }}
                        >
                          <Search className="h-3 w-3 ml-1.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                          <input
                            type="text"
                            value={tagSearchQuery}
                            onChange={(e) => {
                              setTagSearchQuery(e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setTagSearchQuery("");
                                setShowTagSearch(false);
                              }
                            }}
                            placeholder="Find tag / name..."
                            className="bg-transparent border-none text-xs font-sans outline-none px-1 w-28 py-0.5"
                            style={{
                              color: 'var(--foreground)'
                            }}
                            autoFocus
                          />
                          
                          {tagSearchQuery.trim() && (
                            <span 
                              className="text-xs font-mono shrink-0 px-1.5 border-l"
                              style={{ 
                                color: displayedTags.length > 0 ? 'var(--text-muted)' : 'var(--bad)',
                                borderColor: 'var(--border)'
                              }}
                            >
                              {displayedTags.length} {displayedTags.length === 1 ? 'match' : 'matches'}
                            </span>
                          )}

                          <button 
                            onClick={() => {
                              setTagSearchQuery("");
                              setShowTagSearch(false);
                            }} 
                            className="fx-icon-btn shrink-0"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setShowTagSearch(true)}
                          title="Search Fields"
                          className="fx-icon-btn"
                        >
                          <Search className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--border)' }}>
                    <table className="fx-table fx-table-compact min-w-[320px]">
                      <thead>
                        <tr>
                          <th>Tag</th>
                          <th>Field Name</th>
                          <th>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedTags.length > 0 ? (
                          displayedTags.map((t, idx) => {
                            const isCrucial = ['8', '9', '35', '11', '10', '52', '90052'].includes(t.tag);
                            return (
                              <tr
                                key={idx}
                                onClick={() => setActiveTag(t.tag)}
                                style={{
                                  borderBottom: '1px solid var(--border-subtle)',
                                  background: isCrucial
                                    ? 'var(--primary-faint)'
                                    : 'transparent',
                                  cursor: 'pointer',
                                  transition: 'all 0.2s ease'
                                }}
                                className="hover:bg-[var(--card-hover)] "
                              >
                                <td
                                  className="font-bold"
                                  style={{ color: isCrucial ? 'var(--primary)' : 'var(--foreground)' }}
                                >
                                  {t.tag}
                                </td>
                                <td style={{ color: 'var(--text-muted)' }}>
                                  {t.name}
                                </td>
                                <td className="truncate max-w-[130px]" style={{ color: 'var(--foreground)' }} title={t.val}>
                                  {t.meaning !== t.val ? (
                                    <span
                                      className="underline decoration-dotted"
                                      style={{ color: 'var(--primary)' }}
                                      title={`Mapped: ${t.meaning}`}
                                    >
                                      {t.val}
                                    </span>
                                  ) : t.val}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={3} className="py-4 text-center text-[var(--text-muted)]" style={{ color: 'var(--text-muted)' }}>
                              No matching fields found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : inspectorTab === 'lifecycle' ? (
              <OrderTimeline flow={flow} selected={selectedLineInfo} onSelect={(m) => pickLinked(m, 'timeline')} onChain={() => setIsClOrdChainModalOpen(true)} />
            ) : (
              <SequenceFlow flow={flow} selected={selectedLineInfo} onSelect={(m) => pickLinked(m, 'sequence')} onChain={() => setIsClOrdChainModalOpen(true)} onExpand={() => setIsFlowExpanded(true)} />
            )}
          </div>

          {/* Raw message */}
          <div className="px-4 py-3" style={{ borderTop: '1px solid var(--border)' }}>
            <button
              className="flex items-center gap-1.5 w-full text-left mb-1"
              onClick={() => setShowDetailPayload(p => !p)}
            >
              {showDetailPayload
                ? <ChevronDown className="h-3 w-3 shrink-0" style={{ color: 'var(--primary)' }} />
                : <ChevronRight className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
              }
              <p className="fx-section-label">Raw message</p>
            </button>
            {showDetailPayload && (
              <div
                className="p-3 rounded-lg text-xs break-all font-mono max-h-20 overflow-y-auto"
                style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}
              >
                <SohVisualizer content={selectedLineInfo.content} delimiter={delimiter} />
              </div>
            )}
          </div>
        </div>
        </Overlay>
      )}
      rightTitle={null}
      onCloseRight={() => setSelectedLineInfo(null)}
    >

      {!isProcessed && <EmptyState preview busy={isProcessing || isRestoring} icon={FileCog} title={isProcessing || isRestoring ? 'Reading messages…' : 'Load a log to begin'}>Messages are checked and put in order. Click one to see its fields, its order and the message flow.
        <span className="mt-6 grid gap-2 text-left sm:grid-cols-2">
          {START_TOOLS.map(({ href, label, icon: Icon, hint }) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] px-3.5 py-3 text-[var(--foreground)] hover:bg-[var(--card-hover)]">
              <Icon className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{label}</span><span className="block truncate text-xs text-[var(--text-muted)]">{hint}</span></span>
            </Link>
          ))}
        </span>
      </EmptyState>}

      {isProcessed && (
        <>
          <Stats
            items={[
              { label: 'Messages', value: stats.totalMessages },
              { label: 'Valid', value: `${((stats.validMessages / stats.totalMessages) * 100).toFixed(1)}%` },
              { label: 'Checksum errors', value: stats.checksumErrors, tone: stats.checksumErrors ? 'bad' : 'ok', hint: failedSeqs(stats.checksumFailedSeqs), onClick: stats.checksumErrors > 0 ? () => setActiveErrorType('checksum') : undefined },
              { label: 'Length errors', value: stats.bodyLengthErrors, tone: stats.bodyLengthErrors ? 'bad' : 'ok', hint: failedSeqs(stats.bodyLengthFailedSeqs), onClick: stats.bodyLengthErrors > 0 ? () => setActiveErrorType('length') : undefined },
            ]}
          />

          <div>
            <div>
              <div
                className="rounded-xl overflow-hidden"
                style={{ border: '1px solid var(--border)', background: 'var(--card)' }}
              >
                {/* Output panel header */}
                <div
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>Messages</h2>
                    {files.length > 1 && <Tabs label="Arrange messages" options={LAYOUTS} value={layout} onChange={setLayout} />}
                  </div>
                  <div className="flex flex-col gap-1 items-end relative w-full sm:w-80">
                    <div className="relative w-full">
                      <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none" style={{ color: 'var(--text-muted)' }}>
                        <Search className="h-3.5 w-3.5" />
                      </span>
                      <input
                        type="text"
                        placeholder="Filter messages (e.g. 35=D)..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="fx-input w-full !pl-8 font-mono"
                       
                       
                       
                      />
                    </div>
                    <span className="text-xs text-[var(--text-muted)] font-mono text-right w-full block">
                      FQL: <span className="text-[var(--primary)] font-semibold">35=D and 55=AAPL</span> or <span className="text-[var(--primary)] font-semibold">44 &gt; 150</span>
                    </span>
                  </div>
                </div>

                <div className="p-2">
                  {files.length > 0 ? (
                    <div className="space-y-3">
                      {lists.map((fileObj) => {
                        const filteredLines = fileObj.parsedLines.filter((l) =>
                          evaluateFQL(l.content, searchTerm, delimiter)
                        );
                        return (
                          <details
                            key={fileObj.name}
                            open={openFiles[fileObj.name] ?? fileObj.name === MERGED}
                            onToggle={(e) => {
                              const isOpen = e.currentTarget.open;
                              setOpenFiles(prev => ({
                                ...prev,
                                [fileObj.name]: isOpen
                              }));
                            }}
                            className="group rounded-xl overflow-hidden"
                            style={{ border: '1px solid var(--border)' }}
                          >
                            <summary
                              className="flex items-center justify-between px-4 py-3 cursor-pointer list-none select-none transition-all"
                              style={{ background: 'var(--background)' }}
                              onMouseEnter={e => e.currentTarget.style.background = 'var(--card-hover)'}
                              onMouseLeave={e => e.currentTarget.style.background = 'var(--background)'}
                            >
                              <div className="flex items-center gap-2 text-sm font-semibold font-mono" style={{ color: 'var(--foreground)' }}>
                                <FileText className="h-4 w-4" style={{ color: 'var(--primary)' }} />
                                <span className="truncate">{fileObj.name === MERGED ? `${files.length} files, by time` : fileObj.name}</span>
                                <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                                  {filteredLines.length.toLocaleString('en-US')}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={(e) => { e.preventDefault(); downloadFile(fileObj.name === MERGED ? { ...fileObj, name: 'merged_logs.txt' } : fileObj); }}
                                  className="fx-icon-btn"
                                  title="Download file"
                                >
                                  <Download className="h-4 w-4" />
                                </button>
                                <ChevronDown
                                  className="h-4 w-4 group-open:rotate-180 transition-transform duration-200"
                                  style={{ color: 'var(--text-muted)' }}
                                />
                              </div>
                            </summary>

                            <div className="p-1.5" style={{ borderTop: '1px solid var(--border)' }}>
                              {filteredLines.length === 0 ? (
                                <p className="text-xs text-center py-4 italic" style={{ color: 'var(--text-muted)' }}>
                                  No messages matching filter.
                                </p>
                              ) : (
                                <div className="fx-custom-scroll font-mono text-xs leading-relaxed max-h-[68vh] overflow-y-auto space-y-0.5 pr-1">
                                  <RowPager items={filteredLines} pageSize={1000} focusIndex={selectedLineInfo ? filteredLines.findIndex((l) => l.id === selectedLineInfo.id) : -1}>{(lineObj, lineIdx) => {
                                    const hasErr = lineObj.validation && !lineObj.validation.isValid;
                                    const isSelected = selectedLineInfo?.id === lineObj.id;
                                    const isHighlighted = highlightedLineId === lineObj.id;
                                    return (
                                      <div
                                        key={lineObj.id}
                                        id={`main-msg-${lineObj.id}`}
                                        onClick={() => {
                                          lastClickSourceRef.current = 'main';
                                          setSelectedLineInfo(lineObj);
                                          setInspectorTab('details');
                                          flow.reset();
                                        }}
                                        className="group/line flex items-start gap-3 px-0.5 sm:px-1 md:px-2 py-1.5 rounded-lg cursor-pointer transition-all duration-350"
                                        style={{
                                          background: isHighlighted
                                            ? 'var(--primary-faint)'
                                            : isSelected
                                              ? 'var(--primary-faint)'
                                              : hasErr
                                                ? 'color-mix(in srgb, var(--bad) 5%, transparent)'
                                                : 'transparent',
                                          border: isHighlighted
                                            ? '1px solid var(--primary)'
                                            : isSelected
                                              ? '1px solid var(--primary-border)'
                                              : hasErr
                                                ? '1px solid color-mix(in srgb, var(--bad) 15%, transparent)'
                                                : '1px solid transparent',
                                          color: isHighlighted
                                            ? 'var(--primary)'
                                            : isSelected 
                                              ? 'var(--primary)' 
                                              : hasErr 
                                                ? 'var(--bad)' 
                                                : 'var(--text-muted)',
                                          boxShadow: isHighlighted ? '0 0 12px var(--primary-border)' : 'none',
                                          transform: isHighlighted ? 'scale(1.01)' : 'scale(1)',
                                        }}
                                      >
                                        <span className="text-xs min-w-[15px] text-right mt-0.5 select-none" style={{ color: 'var(--text-faint)' }}>
                                          {lineIdx + 1}
                                        </span>
                                        <span className="mt-1.5 select-none">
                                          {hasErr ? (
                                            <span className="block w-1.5 h-1.5 rounded-full bg-bad animate-pulse" />
                                          ) : (
                                            <span
                                              className="block w-1.5 h-1.5 rounded-full transition-colors"
                                              style={{ background: isSelected ? 'var(--primary)' : 'var(--border)' }}
                                            />
                                          )}
                                        </span>
                                        {fileObj.name === MERGED && <b className="fx-file-mark mt-0.5" title={lineObj.files[0]}>{String.fromCharCode(65 + (files.findIndex((f) => f.name === lineObj.files[0]) % 26))}</b>}
                                        <span className="break-all flex-1" style={{ color: isSelected ? 'var(--primary)' : 'var(--foreground)' }}>
                                          {lineObj.content}
                                        </span>
                                        <span
                                          className="opacity-0 group-hover/line:opacity-100 transition-opacity shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
                                          style={{ background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--primary)' }}
                                        >
                                          <Eye className="h-3 w-3" /> <span className="hidden sm:inline">Inspect</span>
                                        </span>
                                      </div>
                                    );
                                  }}</RowPager>
                                </div>
                              )}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      className="flex flex-col items-center justify-center py-10 rounded-xl"
                      style={{ border: '2px dashed var(--border)' }}
                    >
                      <FileText className="h-12 w-12 mb-4" style={{ color: 'var(--text-faint)' }} />
                      <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                        No log files uploaded yet
                      </p>
                      <p className="text-xs mt-1 text-center max-w-xs" style={{ color: 'var(--text-muted)' }}>
                        Drag and drop a FIX trading session log or paste raw messages in the panel on the left.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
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
        <ClOrdIdChainModal
          isOpen={isClOrdChainModalOpen}
          onClose={() => setIsClOrdChainModalOpen(false)}
          chain={getClOrdChain()}
        />
      )}
    </Workspace>
  );
}

function ClOrdIdChainModal({ isOpen, onClose, chain: sessionsData }) {
  if (!isOpen) return null;
  return (
    <Dialog title="How the IDs changed" subtitle="Grouped by trading session" onClose={onClose}>
      {sessionsData.length === 0 ? (
        <p className="text-xs text-center italic text-[var(--text-muted)]">No trading sessions found.</p>
      ) : (
        sessionsData.map((session) => (
          <div 
            key={session.sessionKey}
            className="space-y-4 p-4 rounded-xl border"
            style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
          >
            {/* Session Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--primary)]" />
                <span className="text-xs font-bold font-mono text-[var(--foreground)] break-all max-w-[200px] sm:max-w-xs">
                  {session.sessionKey}
                </span>
              </div>
              <div className="text-xs font-mono text-[var(--text-muted)] bg-[var(--card)] px-2 py-0.5 rounded border border-[var(--border)]">
                Cycle: <strong className="text-[var(--primary)] font-bold">{session.transitionsCount}</strong> transitions · <strong className="text-[var(--foreground)]">{session.totalMessages}</strong> total msgs
              </div>
            </div>

            {/* Session Timeline */}
            <div className="relative pl-5 border-l space-y-4 ml-1.5" style={{ borderColor: 'var(--border)' }}>
              {session.chain.map((step, idx) => {
                if (step.type === 'transition') {
                  return (
                    <div key={step.id} className="relative">
                      {/* Bullet */}
                      <div 
                        className="absolute -left-[25px] top-1.5 w-2 h-2 rounded-full border" 
                        style={{ background: 'var(--primary)', borderColor: 'var(--primary-border)' }}
                      />
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-extrabold text-[var(--primary)]">{step.msgTypeName} ({step.msgType})</span>
                          <span style={{ color: 'var(--text-muted)' }}>Seq: {step.seq}</span>
                        </div>
                        <div className="text-xs font-mono p-2.5 rounded-lg border space-y-1" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
                          {step.msgType === '6' ? (
                            <>
                              {step.ioiRefID && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>IOIRefID (26):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)', opacity: 0.8 }}>{step.ioiRefID}</span>
                                </div>
                              )}
                              {step.ioiID && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>IOIid (23):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)' }}>{step.ioiID}</span>
                                </div>
                              )}
                              {step.ioiTransType && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>IOITransType (28):</span>
                                  <span className="font-bold select-all break-all text-right" style={{ color: 'var(--primary)' }}>
                                    {step.ioiTransType === 'N' ? 'New (N)' : step.ioiTransType === 'R' ? 'Replace (R)' : step.ioiTransType === 'C' ? 'Cancel (C)' : step.ioiTransType}
                                  </span>
                                </div>
                              )}
                            </>
                          ) : step.msgType === 'J' || step.msgType === 'AS' || step.allocID || step.refAllocID ? (
                            <>
                              {step.refAllocID && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>RefAllocID (72):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)', opacity: 0.8 }}>{step.refAllocID}</span>
                                </div>
                              )}
                              {step.allocID && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>AllocID (70):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)' }}>{step.allocID}</span>
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              {step.origClOrd && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>OrigClOrdID (41):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)', opacity: 0.8 }}>{step.origClOrd}</span>
                                </div>
                              )}
                              {step.clOrd && (
                                <div className="flex justify-between gap-2">
                                  <span style={{ color: 'var(--text-muted)' }}>ClOrdID (11):</span>
                                  <span className="font-semibold select-all break-all text-right" style={{ color: 'var(--foreground)' }}>{step.clOrd}</span>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                        <div className="text-xs text-right font-mono text-[var(--text-muted)]">
                          {(() => {
                            const ts = step.timestamp instanceof Date ? step.timestamp : new Date(step.timestamp);
                            return isNaN(ts.getTime()) ? 'N/A' : ts.toISOString().split('T')[1].replace('Z', '');
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                } else if (step.type === 'summary') {
                  return (
                    <div key={idx} className="relative py-1">
                      {/* Connector Line overlaying the left border */}
                      <div className="absolute -left-[21px] top-0 bottom-0 border-l border-dashed border-[var(--border)] w-0" />
                      <div 
                        className="text-xs font-mono px-3 py-1.5 rounded-lg border flex items-center justify-between text-[var(--text-muted)] bg-[var(--background)] border-dashed"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <span>
                          {step.totalCount} message{step.totalCount === 1 ? '' : 's'} in between
                        </span>
                        <span className="text-xs bg-[var(--card)] px-1.5 py-0.5 rounded border border-[var(--border)] font-bold">
                          {step.execCount} execution{step.execCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </div>
        ))
      )}
    </Dialog>
  );
}