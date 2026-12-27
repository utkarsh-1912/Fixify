'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import {
  FileText,
  Trash2,
  AlertTriangle,
  CheckCircle,
  ArrowUpDown,
  Download,
  Search,
  Eye,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ZoomIn,
  ZoomOut,
  Info,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  extractTimestamp,
  getTagValue,
  validateFIXMessage,
  getValueMeaning,
  FIX_ORDER_MAP
} from "@/lib/fixParser";
import TagDetailsModal from "@/components/TagDetailsModal";
import ErrorAnalyticsModal from "@/components/ErrorAnalyticsModal";
import SohVisualizer from "@/components/SohVisualizer";
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from "@/lib/workspaceSession";
import { clearSharedLog, loadLogFiles, loadPastedLog, saveFilesLog, savePastedLog } from "@/lib/sharedLog";
import LogTextarea from "@/components/LogTextarea";
import RowPager from "@/components/RowPager";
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

const MAX_FILE_BYTES = 100 * 1024 * 1024;

const START_HINTS = {
  '/latency': 'Find slow messages',
  '/twin': 'Learn why orders are rejected',
  '/security-auditor': 'Grade a log and fix it',
  '/payload-generator': 'Build any FIX message',
};
const START_TOOLS = TOOLS.filter((t) => START_HINTS[t.href]).map((t) => ({ ...t, hint: START_HINTS[t.href] }));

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
  const [selectedOrderIdFilter, setSelectedOrderIdFilter] = useState("all");
  const [activeErrorType, setActiveErrorType] = useState(null); // 'checksum', 'length' or null
  const [isClOrdChainModalOpen, setIsClOrdChainModalOpen] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [showDetailPayload, setShowDetailPayload] = useState(false);

  const [flowZoom, setFlowZoom] = useState(1.0);
  const [flowPage, setFlowPage] = useState(1);
  const [flowPageSize, setFlowPageSize] = useState(10);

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
      [targetFile.name]: true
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

  useEffect(() => {
    setFlowPage(1);
  }, [selectedLineInfo, selectedOrderIdFilter]);

  useEffect(() => {
    setInspectorTab("details");
    setSelectedOrderIdFilter("all");
  }, [selectedLineInfo]);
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
        setFiles((prev) => [...prev, ...tempFiles]);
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
          const activeFiles = [{ name: "pasted_logs.txt", content: pastedText, parsedLines }];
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

    const needsFileReparse = hasFiles && files.some(f => !f.parsedLines || f.parsedLines.length === 0);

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

  const getOrderLifecycleMessages = useCallback(() => {
    if (!selectedLineInfo) return [];
    const seedClOrdID = selectedLineInfo.clOrdID;
    const seedOrigClOrdID = selectedLineInfo.validation?.tags?.['41'];
    const seedOrderID = selectedLineInfo.validation?.tags?.['37'];
    const seedAllocID = selectedLineInfo.validation?.tags?.['70'];
    const seedRefAllocID = selectedLineInfo.validation?.tags?.['72'];
    const seedIOIID = selectedLineInfo.validation?.tags?.['23'];
    const seedIOIRefID = selectedLineInfo.validation?.tags?.['26'];

    if (!seedClOrdID && !seedOrigClOrdID && !seedOrderID && !seedAllocID && !seedRefAllocID && !seedIOIID && !seedIOIRefID) return [];

    const clOrdIDs = new Set();
    const orderIDs = new Set();
    const allocIDs = new Set();
    const ioiIDs = new Set();

    if (seedOrderID) {
      const lowerOid = seedOrderID.toLowerCase();
      orderIDs.add(lowerOid);
      if (seedClOrdID && seedClOrdID.toLowerCase() !== lowerOid) clOrdIDs.add(seedClOrdID.toLowerCase());
      if (seedOrigClOrdID && seedOrigClOrdID.toLowerCase() !== lowerOid) clOrdIDs.add(seedOrigClOrdID.toLowerCase());
    } else {
      if (seedClOrdID) clOrdIDs.add(seedClOrdID.toLowerCase());
      if (seedOrigClOrdID) clOrdIDs.add(seedOrigClOrdID.toLowerCase());
    }
    if (seedAllocID) allocIDs.add(seedAllocID.toLowerCase());
    if (seedRefAllocID) allocIDs.add(seedRefAllocID.toLowerCase());
    if (seedIOIID) ioiIDs.add(seedIOIID.toLowerCase());
    if (seedIOIRefID) ioiIDs.add(seedIOIRefID.toLowerCase());

    let sizeChanged = true;
    let iterations = 0;
    // Transitive closure resolution (max 10 iterations to prevent infinite runs)
    while (sizeChanged && iterations < 10) {
      const prevClOrdSize = clOrdIDs.size;
      const prevOrderSize = orderIDs.size;
      const prevAllocSize = allocIDs.size;
      const prevIOISize = ioiIDs.size;

      files.forEach(fileObj => {
        fileObj.parsedLines.forEach(line => {
          const lineClOrdID = line.clOrdID ? line.clOrdID.toLowerCase() : null;
          const lineOrigClOrdID = line.validation?.tags?.['41'] ? line.validation?.tags?.['41'].toLowerCase() : null;
          const lineOrderID = line.validation?.tags?.['37'] ? line.validation?.tags?.['37'].toLowerCase() : null;
          const lineAllocID = line.validation?.tags?.['70'] ? line.validation?.tags?.['70'].toLowerCase() : null;
          const lineRefAllocID = line.validation?.tags?.['72'] ? line.validation?.tags?.['72'].toLowerCase() : null;
          const lineIOIID = line.validation?.tags?.['23'] ? line.validation?.tags?.['23'].toLowerCase() : null;
          const lineIOIRefID = line.validation?.tags?.['26'] ? line.validation?.tags?.['26'].toLowerCase() : null;

          const matchesClOrd = (lineClOrdID && clOrdIDs.has(lineClOrdID)) || 
                               (lineOrigClOrdID && clOrdIDs.has(lineOrigClOrdID));
          const matchesOrder = line.msgType !== 'D' && lineOrderID && orderIDs.has(lineOrderID);
          const matchesAlloc = (lineAllocID && allocIDs.has(lineAllocID)) ||
                               (lineRefAllocID && allocIDs.has(lineRefAllocID));
          const matchesIOI = (lineIOIID && ioiIDs.has(lineIOIID)) || (lineIOIRefID && ioiIDs.has(lineIOIRefID));
          const isMatch = matchesClOrd || matchesOrder || matchesAlloc || matchesIOI;

          if (isMatch) {
            if (lineOrderID) orderIDs.add(lineOrderID);
            if (lineClOrdID && lineClOrdID !== lineOrderID && !orderIDs.has(lineClOrdID)) {
              clOrdIDs.add(lineClOrdID);
            }
            if (lineOrigClOrdID && lineOrigClOrdID !== lineOrderID && !orderIDs.has(lineOrigClOrdID)) {
              clOrdIDs.add(lineOrigClOrdID);
            }
            if (lineAllocID) allocIDs.add(lineAllocID);
            if (lineRefAllocID) allocIDs.add(lineRefAllocID);
            if (lineIOIID) ioiIDs.add(lineIOIID);
            if (lineIOIRefID) ioiIDs.add(lineIOIRefID);
          }
        });
      });

      sizeChanged = (clOrdIDs.size !== prevClOrdSize) || (orderIDs.size !== prevOrderSize) || (allocIDs.size !== prevAllocSize) || (ioiIDs.size !== prevIOISize);
      iterations++;
    }

    // Gather all matching lines
    const matches = [];
    files.forEach(fileObj => {
      fileObj.parsedLines.forEach(line => {
        const lineClOrdID = line.clOrdID ? line.clOrdID.toLowerCase() : null;
        const lineOrigClOrdID = line.validation?.tags?.['41'] ? line.validation?.tags?.['41'].toLowerCase() : null;
        const lineOrderID = line.validation?.tags?.['37'] ? line.validation?.tags?.['37'].toLowerCase() : null;
        const lineAllocID = line.validation?.tags?.['70'] ? line.validation?.tags?.['70'].toLowerCase() : null;
        const lineRefAllocID = line.validation?.tags?.['72'] ? line.validation?.tags?.['72'].toLowerCase() : null;
        const lineIOIID = line.validation?.tags?.['23'] ? line.validation?.tags?.['23'].toLowerCase() : null;
        const lineIOIRefID = line.validation?.tags?.['26'] ? line.validation?.tags?.['26'].toLowerCase() : null;

        const matchesClOrd = (lineClOrdID && clOrdIDs.has(lineClOrdID)) || 
                             (lineOrigClOrdID && clOrdIDs.has(lineOrigClOrdID));
        const matchesOrder = line.msgType !== 'D' && lineOrderID && orderIDs.has(lineOrderID);
        const matchesAlloc = (lineAllocID && allocIDs.has(lineAllocID)) ||
                             (lineRefAllocID && allocIDs.has(lineRefAllocID));
        const matchesIOI = (lineIOIID && ioiIDs.has(lineIOIID)) || (lineIOIRefID && ioiIDs.has(lineIOIRefID));
        const isMatch = matchesClOrd || matchesOrder || matchesAlloc || matchesIOI;

        if (isMatch) {
          matches.push(line);
        }
      });
    });

    // Sort chronologically by timestamp
    matches.sort((a, b) => a.timestampObj.getTime() - b.timestampObj.getTime());
    return matches;
  }, [selectedLineInfo, files]);

  const getClOrdChain = useCallback(() => {
    const lifecycleMsgs = getOrderLifecycleMessages();
    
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
  }, [getOrderLifecycleMessages]);

  const renderLifecycleTimeline = () => {
    const lifecycleMsgs = getOrderLifecycleMessages();
    if (lifecycleMsgs.length === 0) {
      return (
        <div className="py-12 text-center text-xs italic" style={{ color: 'var(--text-muted)' }}>
          No linked order messages found (ClOrdID not present).
        </div>
      );
    }

    // Extract all unique OrderIDs (Tag 37), ClOrdIDs (Tag 11), AllocIDs (Tag 70), and IOIids (Tag 23) from matches
    const orderIds = Array.from(new Set(
      lifecycleMsgs
        .map(m => m.validation?.tags?.['37'])
        .filter(id => id && id.trim() !== "")
    ));

    const orderIdsLower = new Set(orderIds.map(oid => oid.toLowerCase()));

    const clOrdIds = Array.from(new Set(
      lifecycleMsgs
        .map(m => m.clOrdID)
        .filter(id => id && id.trim() !== "" && !orderIdsLower.has(id.toLowerCase()))
    ));

    const allocIds = Array.from(new Set(
      lifecycleMsgs
        .flatMap(m => [m.validation?.tags?.['70'], m.validation?.tags?.['72']])
        .filter(id => id && id.trim() !== "")
    ));

    const ioiIds = Array.from(new Set(
      lifecycleMsgs
        .flatMap(m => [m.validation?.tags?.['23'], m.validation?.tags?.['26']])
        .filter(id => id && id.trim() !== "")
    ));

    const displayedMsgs = selectedOrderIdFilter === "all"
      ? lifecycleMsgs
      : lifecycleMsgs.filter(m => {
          const oid = m.validation?.tags?.['37'];
          if (oid && oid.toLowerCase() === selectedOrderIdFilter.toLowerCase()) return true;
          
          const mClOrd = m.clOrdID?.toLowerCase();
          const mOrigClOrd = m.validation?.tags?.['41']?.toLowerCase();
          if (!mClOrd && !mOrigClOrd) return false;

          return lifecycleMsgs.some(other => {
            const otherOid = other.validation?.tags?.['37'];
            if (!otherOid || otherOid.toLowerCase() !== selectedOrderIdFilter.toLowerCase()) return false;
            const otherClOrd = other.clOrdID?.toLowerCase();
            const otherOrigClOrd = other.validation?.tags?.['41']?.toLowerCase();
            return (mClOrd && (mClOrd === otherClOrd || mClOrd === otherOrigClOrd)) ||
                   (mOrigClOrd && (mOrigClOrd === otherClOrd || mOrigClOrd === otherOrigClOrd));
          });
        });

    const totalCount = displayedMsgs.length;
    const pageSize = flowPageSize === "all" ? totalCount : Number(flowPageSize);
    const totalPages = pageSize > 0 ? Math.ceil(totalCount / pageSize) : 1;
    const currentPage = Math.max(1, Math.min(flowPage, totalPages));
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = flowPageSize === "all" ? totalCount : startIndex + pageSize;
    const paginatedMsgs = displayedMsgs.slice(startIndex, endIndex);
    
    return (
      <div className="space-y-4">
        {/* Order Info & Dropdown Filter */}
        <div 
          className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl border text-xs font-mono mb-2" 
          style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center gap-3">
            {clOrdIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span style={{ color: 'var(--text-muted)' }}>ClOrdID:</span>
                <span className="font-bold text-[var(--foreground)]">{clOrdIds[0]}</span>
                <button
                  onClick={() => setIsClOrdChainModalOpen(true)}
                  className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                  style={{ color: 'var(--primary)' }}
                  title="View ClOrdID Chain"
                >
                  <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                </button>
              </div>
            )}
            {clOrdIds.length > 0 && (orderIds.length > 0 || allocIds.length > 0 || ioiIds.length > 0) && <span className="text-[var(--text-muted)]">|</span>}
            
            {orderIds.length > 0 && (
              <div className="flex items-center gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Order ID (Tag 37):</span>
                {orderIds.length > 1 ? (
                  <select
                    value={selectedOrderIdFilter}
                    onChange={(e) => setSelectedOrderIdFilter(e.target.value)}
                    className="px-2.5 py-1 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] outline-none focus:border-[var(--primary)] text-xs font-mono cursor-pointer"
                  >
                    <option value="all">All Order IDs ({orderIds.length})</option>
                    {orderIds.map(oid => (
                      <option key={oid} value={oid}>{oid}</option>
                    ))}
                  </select>
                ) : (
                  <span className="font-bold text-[var(--foreground)]">{orderIds[0]}</span>
                )}
              </div>
            )}
            {orderIds.length > 0 && (allocIds.length > 0 || ioiIds.length > 0) && <span className="text-[var(--text-muted)]">|</span>}

            {allocIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span style={{ color: 'var(--text-muted)' }}>AllocID:</span>
                <span className="font-bold text-[var(--foreground)]">{allocIds[0]}</span>
                <button
                  onClick={() => setIsClOrdChainModalOpen(true)}
                  className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                  style={{ color: 'var(--primary)' }}
                  title="View AllocID Chain"
                >
                  <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                </button>
              </div>
            )}
            {allocIds.length > 0 && ioiIds.length > 0 && <span className="text-[var(--text-muted)]">|</span>}

            {ioiIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span style={{ color: 'var(--text-muted)' }}>IOIid (Tag 23):</span>
                <span className="font-bold text-[var(--foreground)]">{ioiIds[0]}</span>
                <button
                  onClick={() => setIsClOrdChainModalOpen(true)}
                  className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                  style={{ color: 'var(--primary)' }}
                  title="View IOIid Chain"
                >
                  <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Pagination Controls */}
        {totalCount > 5 && (
          <div 
            className="flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-xl border text-xs font-mono mb-2" 
            style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Show:</span>
              <select
                value={flowPageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setFlowPageSize(val === "all" ? "all" : Number(val));
                  setFlowPage(1);
                }}
                className="px-1.5 py-0.5 rounded outline-none focus:border-[var(--primary)] text-xs font-mono cursor-pointer border"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
              >
                {[5, 10, 20, 50, 100].map(sz => (
                  <option key={sz} value={sz}>{sz}</option>
                ))}
                <option value="all">All</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setFlowPage(1)}
                disabled={currentPage === 1}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="First Page"
              >
                <ChevronsLeft className="h-3 w-3" />
              </button>
              <button
                onClick={() => setFlowPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Previous Page"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span className="text-xs px-1 select-none font-mono font-bold" style={{ color: 'var(--text-muted)' }}>
                Page {currentPage} of {totalPages} ({totalCount} msgs)
              </span>
              <button
                onClick={() => setFlowPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Next Page"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
              <button
                onClick={() => setFlowPage(totalPages)}
                disabled={currentPage === totalPages}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Last Page"
              >
                <ChevronsRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <div className="space-y-6 relative pl-4 border-l border-[var(--border)] ml-2 py-2">
          {paginatedMsgs.map((msg, index) => {
            const isCurrent = msg.id === selectedLineInfo.id;
            const msgType = msg.validation?.msgTypeName || "Message";
            const ordStatus = msg.validation?.tags?.['39'];
            const execType = msg.validation?.tags?.['150'];
            const text = msg.validation?.tags?.['58'];
            
            let statusText = "";
            let statusColor = "var(--text-muted)";
            
            // Get version from BeginString (Tag 8)
            const beginString = msg.validation?.tags?.['8'] || 'FIX.4.4';
            const isFix44OrNewer = !beginString.startsWith('FIX.4.0') && !beginString.startsWith('FIX.4.1') && !beginString.startsWith('FIX.4.2') && !beginString.startsWith('FIX.4.3');
            
            let resolvedStatus = "";
            if (isFix44OrNewer && execType !== undefined) {
              if (execType === 'F') {
                resolvedStatus = ordStatus !== undefined ? getValueMeaning('39', ordStatus) : "Trade";
              } else {
                resolvedStatus = getValueMeaning('150', execType);
              }
            } else if (ordStatus !== undefined) {
              resolvedStatus = getValueMeaning('39', ordStatus);
            } else if (execType !== undefined) {
              resolvedStatus = getValueMeaning('150', execType);
            }

            // Fallback status/type resolutions for other message categories
            if (!resolvedStatus) {
              if (msg.msgType === '6') {
                const ioiTransType = msg.validation?.tags?.['28'];
                if (ioiTransType !== undefined) {
                  resolvedStatus = getValueMeaning('28', ioiTransType);
                }
              } else if (msg.msgType === 'J' || msg.msgType === 'P' || msg.msgType === 'AK') {
                const allocStatus = msg.validation?.tags?.['87'];
                const allocTransType = msg.validation?.tags?.['71'];
                if (allocStatus !== undefined) {
                  resolvedStatus = getValueMeaning('87', allocStatus);
                } else if (allocTransType !== undefined) {
                  resolvedStatus = getValueMeaning('71', allocTransType);
                }
              }
            }
            
            if (resolvedStatus) {
              statusText = `[Status: ${resolvedStatus}]`;
              const lowerStatus = resolvedStatus.toLowerCase();
              if (lowerStatus.includes('new') || lowerStatus === '0' || lowerStatus === 'a') {
                statusColor = "var(--primary)";
              } else if (lowerStatus.includes('partial') || lowerStatus === '1' || lowerStatus === 'b') {
                statusColor = "var(--shade-2)";
              } else if (lowerStatus.includes('fill') || lowerStatus === '2') {
                statusColor = "var(--ok)";
              } else if (
                lowerStatus.includes('cancel') || 
                lowerStatus.includes('reject') || 
                lowerStatus.includes('expire') || 
                lowerStatus.includes('done for day') || 
                lowerStatus.includes('dfd') || 
                ordStatus === '3' || ordStatus === 'C' || ordStatus === '4' || ordStatus === '8' ||
                execType === '3' || execType === 'C' || execType === '4' || execType === '8'
              ) {
                statusColor = "var(--bad)";
              } else {
                statusColor = "var(--warn)";
              }
            }
            
            const isTerminalOrMuted = 
              resolvedStatus && (
                resolvedStatus.toLowerCase().includes('done for day') ||
                resolvedStatus.toLowerCase().includes('expired') ||
                resolvedStatus.toLowerCase().includes('cancel') ||
                resolvedStatus.toLowerCase().includes('reject') ||
                ordStatus === '3' || ordStatus === 'C' || ordStatus === '4' || ordStatus === '8' ||
                execType === '3' || execType === 'C' || execType === '4' || execType === '8'
              );

            const showExecutionMessageOnly = isTerminalOrMuted && text;
            
            const globalIndex = startIndex + index;
            let latencyStr = "";
            if (globalIndex > 0) {
              const prevMsg = displayedMsgs[globalIndex - 1];
              const diffMs = msg.timestampObj.getTime() - prevMsg.timestampObj.getTime();
              latencyStr = `+${diffMs}ms`;
            }
            
            const qty = msg.validation?.tags?.['38'];
            const px = msg.validation?.tags?.['44'];
            const symbol = msg.validation?.tags?.['55'];
            
            return (
              <div key={msg.id} className="relative group/timeline-item">
                <div 
                  className="absolute -left-[22px] top-1.5 h-3.5 w-3.5 rounded-full border-2 transition-all flex items-center justify-center z-10"
                  style={{ 
                    background: isCurrent ? 'var(--primary)' : 'var(--background)',
                    borderColor: isCurrent ? 'var(--primary)' : 'var(--border)',
                  }}
                />
                
                <div 
                  onClick={() => {
                    lastClickSourceRef.current = 'timeline';
                    setSelectedLineInfo(msg);
                    setShowDetailPayload(false);
                  }}
                  className={`p-3.5 rounded-xl cursor-pointer transition-all space-y-1.5 ${isCurrent ? 'bg-[var(--card-hover)]' : 'hover:bg-[var(--card-hover)]'}`}
                  style={{ 
                    border: isCurrent ? '1px solid var(--primary-border)' : '1px solid var(--border)',
                    background: isCurrent ? 'var(--primary-faint)' : 'transparent'
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="font-extrabold " style={{ color: isCurrent ? 'var(--primary)' : 'var(--foreground)' }}>
                      {msgType} ({msg.msgType})
                    </span>
                    {latencyStr && (
                      <span className="text-[var(--text-muted)] font-bold bg-[var(--background)] px-1 py-0.5 rounded border border-[var(--border)]">
                        {latencyStr}
                      </span>
                    )}
                  </div>
                  
                  <div className="text-xs font-mono space-y-1.5" style={{ color: 'var(--text-muted)' }}>
                    <div className="flex justify-between">
                      <span>Seq: {msg.validation?.msgSeqNum || 'N/A'}</span>
                      <span className="font-semibold" style={{ color: statusColor }}>{statusText}</span>
                    </div>
                    {showExecutionMessageOnly ? (
                      <div className="text-xs font-sans px-2.5 py-1.5 rounded border italic" style={{ backgroundColor: 'var(--primary-faint)', borderColor: 'var(--border)', color: 'var(--foreground)' }}>
                        Message: {text}
                      </div>
                    ) : (
                      <>
                        {(symbol || qty || px) && (
                          <div className="text-xs text-[var(--text-muted)]">
                            {[
                              symbol ? `Sym: ${symbol}` : "",
                              qty ? `Qty: ${qty}` : "",
                              px ? `Px: ${px}` : ""
                            ].filter(Boolean).join(" · ")}
                          </div>
                        )}
                        {text && (
                          <div className="text-xs text-[var(--text-muted)] italic">
                            Text: {text}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                <div className="text-xs font-mono text-[var(--text-muted)] flex justify-between items-center pt-1 border-t border-[var(--border)]">
                  <span className="truncate max-w-[150px]">
                    {(() => {
                      if (msg.validation?.tags?.['70']) {
                        return `AllocID: ${msg.validation.tags['70']}`;
                      }
                      if (msg.validation?.tags?.['23']) {
                        return `IOIid: ${msg.validation.tags['23']}`;
                      }
                      const hasClOrd = msg.clOrdID && !orderIdsLower.has(msg.clOrdID.toLowerCase());
                      const displayClOrd = hasClOrd ? msg.clOrdID : (clOrdIds[0] || 'N/A');
                      return `ClOrdID: ${displayClOrd}`;
                    })()}
                  </span>
                  <span>
                    {msg.timestampObj.toISOString().split('T')[1].replace('Z', '')}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        </div>
      </div>
    );
  };

  const renderSequenceFlowDiagram = () => {
    const lifecycleMsgs = getOrderLifecycleMessages();
    if (lifecycleMsgs.length === 0) {
      return (
        <div className="py-12 text-center text-xs italic" style={{ color: 'var(--text-muted)' }}>
          No linked order messages found.
        </div>
      );
    }

    const orderIds = Array.from(new Set(
      lifecycleMsgs
        .map(m => m.validation?.tags?.['37'])
        .filter(id => id && id.trim() !== "")
    ));

    const orderIdsLower = new Set(orderIds.map(oid => oid.toLowerCase()));

    const clOrdIds = Array.from(new Set(
      lifecycleMsgs
        .map(m => m.clOrdID)
        .filter(id => id && id.trim() !== "" && !orderIdsLower.has(id.toLowerCase()))
    ));

    const allocIds = Array.from(new Set(
      lifecycleMsgs
        .flatMap(m => [m.validation?.tags?.['70'], m.validation?.tags?.['72']])
        .filter(id => id && id.trim() !== "")
    ));

    const ioiIds = Array.from(new Set(
      lifecycleMsgs
        .flatMap(m => [m.validation?.tags?.['23'], m.validation?.tags?.['26']])
        .filter(id => id && id.trim() !== "")
    ));

    const displayedMsgs = selectedOrderIdFilter === "all"
      ? lifecycleMsgs
      : lifecycleMsgs.filter(m => {
          const oid = m.validation?.tags?.['37'];
          if (oid && oid.toLowerCase() === selectedOrderIdFilter.toLowerCase()) return true;
          
          const mClOrd = m.clOrdID?.toLowerCase();
          const mOrigClOrd = m.validation?.tags?.['41']?.toLowerCase();
          if (!mClOrd && !mOrigClOrd) return false;

          return lifecycleMsgs.some(other => {
            const otherOid = other.validation?.tags?.['37'];
            if (!otherOid || otherOid.toLowerCase() !== selectedOrderIdFilter.toLowerCase()) return false;
            const otherClOrd = other.clOrdID?.toLowerCase();
            const otherOrigClOrd = other.validation?.tags?.['41']?.toLowerCase();
            return (mClOrd && (mClOrd === otherClOrd || mClOrd === otherOrigClOrd)) ||
                   (mOrigClOrd && (mOrigClOrd === otherClOrd || mOrigClOrd === otherOrigClOrd));
          });
        });

    // Extract ordered actors: default client leftmost, default server next, then others
    const firstMsg = lifecycleMsgs[0];
    const defaultSender = firstMsg?.validation?.tags?.['49'] || 'Client';
    const defaultTarget = firstMsg?.validation?.tags?.['56'] || 'Server';

    let totalIn = 0;
    let totalOut = 0;
    displayedMsgs.forEach(m => {
      const fromActor = m.validation?.tags?.['49'] || 'Client';
      if (fromActor === defaultSender) {
        totalOut++;
      } else {
        totalIn++;
      }
    });

    const otherActors = Array.from(new Set(
      lifecycleMsgs.flatMap(m => {
        const s = m.validation?.tags?.['49'] || 'Client';
        const t = m.validation?.tags?.['56'] || 'Server';
        return [s, t];
      })
    )).filter(a => a !== defaultSender && a !== defaultTarget);

    const orderedActors = [defaultSender, defaultTarget, ...otherActors];
    const numActors = orderedActors.length;

    // Grid details for SVG
    const actorWidth = 110;
    const padding = 60;
    const width = Math.max(450, numActors * 150) * flowZoom;
    
    // Calculate X coordinate for each actor
    const getActorX = (index) => {
      if (numActors <= 1) return width / 2;
      const step = (width - padding * 2) / (numActors - 1);
      return padding + index * step;
    };

    const totalCount = displayedMsgs.length;
    const pageSize = flowPageSize === "all" ? totalCount : Number(flowPageSize);
    const totalPages = pageSize > 0 ? Math.ceil(totalCount / pageSize) : 1;
    const currentPage = Math.max(1, Math.min(flowPage, totalPages));
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = flowPageSize === "all" ? totalCount : startIndex + pageSize;
    const paginatedMsgs = displayedMsgs.slice(startIndex, endIndex);

    const rowHeight = 48;
    const headerHeight = 50;
    const svgHeight = headerHeight + paginatedMsgs.length * rowHeight + 25;

    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-1 text-xs font-mono mb-2 p-2.5 rounded-xl border" style={{ background: 'var(--background)', borderColor: 'var(--border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {clOrdIds.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>ClOrdID:</span>
                  <span className="font-bold text-[var(--foreground)]">{clOrdIds[0]}</span>
                  <button
                    onClick={() => setIsClOrdChainModalOpen(true)}
                    className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                    style={{ color: 'var(--primary)' }}
                    title="View ClOrdID Chain"
                  >
                    <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                  </button>
                </div>
              )}
              {clOrdIds.length > 0 && (orderIds.length > 0 || allocIds.length > 0 || ioiIds.length > 0) && <span className="text-[var(--text-muted)]">|</span>}

              {orderIds.length > 0 && (
                <div className="flex items-center gap-1">
                  <span style={{ color: 'var(--text-muted)' }}>Order ID:</span>
                  {orderIds.length > 1 ? (
                    <select
                      value={selectedOrderIdFilter}
                      onChange={(e) => setSelectedOrderIdFilter(e.target.value)}
                      className="px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] outline-none focus:border-[var(--primary)] text-xs font-mono cursor-pointer"
                    >
                      <option value="all">All ({orderIds.length})</option>
                      {orderIds.map(oid => (
                        <option key={oid} value={oid}>{oid}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-bold text-[var(--foreground)]">{orderIds[0]}</span>
                  )}
                </div>
              )}
              {orderIds.length > 0 && (allocIds.length > 0 || ioiIds.length > 0) && <span className="text-[var(--text-muted)]">|</span>}

              {allocIds.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>AllocID:</span>
                  <span className="font-bold text-[var(--foreground)]">{allocIds[0]}</span>
                  <button
                    onClick={() => setIsClOrdChainModalOpen(true)}
                    className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                    style={{ color: 'var(--primary)' }}
                    title="View AllocID Chain"
                  >
                    <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                  </button>
                </div>
              )}
              {allocIds.length > 0 && ioiIds.length > 0 && <span className="text-[var(--text-muted)]">|</span>}

              {ioiIds.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>IOIid:</span>
                  <span className="font-bold text-[var(--foreground)]">{ioiIds[0]}</span>
                  <button
                    onClick={() => setIsClOrdChainModalOpen(true)}
                    className="p-1 rounded transition-all flex items-center justify-center hover:bg-[var(--card-hover)]"
                    style={{ color: 'var(--primary)' }}
                    title="View IOIid Chain"
                  >
                    <Info className="h-3.5 w-3.5 inline cursor-pointer" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 text-[var(--text-muted)] text-xs">
              <span>In: <strong className="text-[var(--foreground)] font-bold">{totalIn}</strong></span>
              <span>Out: <strong className="text-[var(--foreground)] font-bold">{totalOut}</strong></span>
              <span className="text-[var(--text-muted)]">|</span>
              <span>Actors: {numActors}</span>
            </div>
          </div>
        </div>

        {/* Pagination Controls */}
        {totalCount > 5 && (
          <div 
            className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl border text-xs font-mono mb-2" 
            style={{ background: 'var(--background)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Show:</span>
              <select
                value={flowPageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setFlowPageSize(val === "all" ? "all" : Number(val));
                  setFlowPage(1);
                }}
                className="px-1.5 py-0.5 rounded outline-none focus:border-[var(--primary)] text-xs font-mono cursor-pointer border"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
              >
                {[5, 10, 20, 50, 100].map(sz => (
                  <option key={sz} value={sz}>{sz}</option>
                ))}
                <option value="all">All</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setFlowPage(1)}
                disabled={currentPage === 1}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="First Page"
              >
                <ChevronsLeft className="h-3 w-3" />
              </button>
              <button
                onClick={() => setFlowPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Previous Page"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span className="text-xs px-1 select-none font-mono font-bold" style={{ color: 'var(--text-muted)' }}>
                Page {currentPage} of {totalPages} ({totalCount} msgs)
              </span>
              <button
                onClick={() => setFlowPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Next Page"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
              <button
                onClick={() => setFlowPage(totalPages)}
                disabled={currentPage === totalPages}
                className="p-1 rounded transition-all flex items-center justify-center border disabled:opacity-30 hover:bg-[var(--card-hover)] "
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--foreground)'
                }}
                title="Last Page"
              >
                <ChevronsRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <div className="relative w-full group/flow-container">
          <div className="overflow-x-auto p-0.5 bg-[var(--background)] rounded-xl border border-[var(--border)] backdrop-blur-md">


          <svg 
            viewBox={`0 0 ${width} ${svgHeight}`} 
            className="h-auto font-mono block mx-auto transition-all"
            style={{ width: `${width}px`, minWidth: '100%' }}
          >
            {/* Draw Actor Headers & Lifelines */}
            {orderedActors.map((actor, idx) => {
              const x = getActorX(idx);
              return (
                <g key={actor}>
                  {/* Lifeline line */}
                  <line
                    x1={x}
                    y1={headerHeight - 10}
                    x2={x}
                    y2={svgHeight - 15}
                    stroke="var(--border)"
                    strokeDasharray="4 4"
                    strokeWidth="1.5"
                  />
                  {/* Actor Header Box */}
                  <rect
                    x={x - actorWidth / 2}
                    y={10}
                    width={actorWidth}
                    height={26}
                    rx={6}
                    fill="var(--background)"
                    stroke="var(--border)"
                    strokeWidth="1"
                  />
                  <text
                    x={x}
                    y={26}
                    textAnchor="middle"
                    fontSize="9px"
                    fontWeight="bold"
                    fill="var(--foreground)"
                  >
                    {actor.length > 22 ? actor.slice(0, 19) + '..' : actor}
                  </text>
                </g>
              );
            })}

            {/* Draw message flows */}
            {paginatedMsgs.map((msg, index) => {
              const fromActor = msg.validation?.tags?.['49'] || 'Client';
              const toActor = msg.validation?.tags?.['56'] || 'Server';
              
              const fromIdx = orderedActors.indexOf(fromActor);
              const toIdx = orderedActors.indexOf(toActor);
              
              const xFrom = getActorX(fromIdx !== -1 ? fromIdx : 0);
              const xTo = getActorX(toIdx !== -1 ? toIdx : 1);
              
              const y = headerHeight + index * rowHeight + 25;
              const isCurrent = msg.id === selectedLineInfo.id;
              
              const msgType = msg.validation?.msgTypeName || "Message";
              const typeCode = msg.msgType;
              const seq = msg.validation?.msgSeqNum || '';
              
              const globalIndex = startIndex + index;
              let latencyStr = "";
              if (globalIndex > 0) {
                const prevMsg = displayedMsgs[globalIndex - 1];
                const diffMs = msg.timestampObj.getTime() - prevMsg.timestampObj.getTime();
                latencyStr = `+${diffMs}ms`;
              }

              const execType = msg.validation?.tags?.['150'];
              const ordStatus = msg.validation?.tags?.['39'];
              const ioiTransType = msg.validation?.tags?.['28'];
              const allocStatus = msg.validation?.tags?.['87'];
              let infoParts = [];
              if (execType) {
                const execTypeMeaning = getValueMeaning('150', execType);
                if (execTypeMeaning && execTypeMeaning !== execType) {
                  infoParts.push(`Exec: ${execTypeMeaning}`);
                }
              }
              if (ordStatus) {
                const ordStatusMeaning = getValueMeaning('39', ordStatus);
                if (ordStatusMeaning && ordStatusMeaning !== ordStatus) {
                  infoParts.push(`Status: ${ordStatusMeaning}`);
                }
              }
              if (ioiTransType) {
                const ioiTransMeaning = getValueMeaning('28', ioiTransType);
                if (ioiTransMeaning && ioiTransMeaning !== ioiTransType) {
                  infoParts.push(`Trans: ${ioiTransMeaning}`);
                }
              }
              if (allocStatus) {
                const allocStatusMeaning = getValueMeaning('87', allocStatus);
                if (allocStatusMeaning && allocStatusMeaning !== allocStatus) {
                  infoParts.push(`AllocStatus: ${allocStatusMeaning}`);
                }
              }
              const infoStr = infoParts.join(', ');

              // Determine arrow direction & markers
              const isLeftToRight = xFrom < xTo;
              
              return (
                <g
                  key={msg.id}
                  onClick={() => {
                    lastClickSourceRef.current = 'sequence';
                    setSelectedLineInfo(msg);
                    setShowDetailPayload(false);
                  }}
                  className="cursor-pointer group/arrow"
                >
                  {/* Invisible broad hover path for easy clicking */}
                  <line
                    x1={xFrom}
                    y1={y}
                    x2={xTo}
                    y2={y}
                    stroke="transparent"
                    strokeWidth="12"
                  />

                  {/* Visual Line */}
                  <line
                    x1={xFrom}
                    y1={y}
                    x2={xTo}
                    y2={y}
                    stroke={isCurrent ? "var(--primary)" : "var(--text-muted)"}
                    strokeWidth={isCurrent ? "2.5" : "1.5"}
                    strokeDasharray={typeCode === '3' || typeCode === '9' ? "2 2" : "none"} // Reject messages dashed
                    className="group-hover/arrow:stroke-[var(--primary)] transition-all"
                  />

                  {/* Arrowhead */}
                  {xFrom !== xTo && (
                    <polygon
                      points={
                        isLeftToRight
                          ? `${xTo - 6},${y - 4} ${xTo},${y} ${xTo - 6},${y + 4}`
                          : `${xTo + 6},${y - 4} ${xTo},${y} ${xTo + 6},${y + 4}`
                      }
                      fill={isCurrent ? "var(--primary)" : "var(--text-muted)"}
                      className="group-hover/arrow:fill-[var(--primary)] transition-all"
                    />
                  )}

                  {/* Label background highlight if selected */}
                  {isCurrent && (
                    <rect
                      x={Math.min(xFrom, xTo) + Math.abs(xFrom - xTo)/2 - 65}
                      y={y - 18}
                      width={130}
                      height={12}
                      rx={3}
                      fill="var(--primary-faint)"
                      stroke="var(--primary-border)"
                      strokeWidth="0.5"
                    />
                  )}

                  {/* Message Label */}
                  <text
                    x={xFrom + (xTo - xFrom) / 2}
                    y={y - 10}
                    textAnchor="middle"
                    fontSize="8px"
                    fontWeight={isCurrent ? "bold" : "normal"}
                    fill={isCurrent ? "var(--primary)" : "var(--foreground)"}
                    className="group-hover/arrow:fill-[var(--primary)] transition-all"
                  >
                    {msgType.length > 25 ? msgType.slice(0, 22) + '..' : msgType} ({typeCode})
                  </text>

                  {/* Latency and sequence subtext */}
                  <text
                    x={xFrom + (xTo - xFrom) / 2}
                    y={y + 9}
                    textAnchor="middle"
                    fontSize="7px"
                    fill="var(--text-muted)"
                  >
                    {seq ? `Seq: ${seq}` : ''} {latencyStr ? `(${latencyStr})` : ''} {infoStr ? `| ${infoStr}` : ''}
                  </text>

                  {/* Small circle node at source point */}
                  <circle
                    cx={xFrom}
                    cy={y}
                    r={3}
                    fill={isCurrent ? "var(--primary)" : "var(--text-muted)"}
                    className="group-hover/arrow:fill-[var(--primary)]"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Floating Zoom overlay inside sequence flow */}
        <div 
          className={`absolute top-1.5 right-1.5 flex items-center gap-0.5 bg-[var(--background)] backdrop-blur border border-[var(--border)] rounded-md p-0.5 z-20 shadow-lg transition-opacity duration-200 ${flowZoom !== 1.0 ? 'opacity-100' : 'opacity-0 group-hover/flow-container:opacity-100'}`}
        >
          <button
            onClick={() => setFlowZoom(prev => Math.min(2.0, Number((prev + 0.1).toFixed(1))))}
            disabled={flowZoom >= 2.0}
            className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] disabled:opacity-30 transition-colors flex items-center justify-center"
            title="Zoom In (Increase Width)"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <span className="text-xs text-[var(--text-muted)] font-bold select-none min-w-[28px] text-center font-mono">
            {Math.round(flowZoom * 100)}%
          </span>
          <button
            onClick={() => setFlowZoom(prev => Math.max(0.4, Number((prev - 0.1).toFixed(1))))}
            disabled={flowZoom <= 0.4}
            className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--foreground)] disabled:opacity-30 transition-colors flex items-center justify-center"
            title="Zoom Out (Reduce Width)"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          {flowZoom !== 1.0 && (
            <button
              onClick={() => setFlowZoom(1.0)}
              className="p-0.5 rounded text-[var(--primary)] hover:text-[var(--foreground)] transition-colors flex items-center justify-center"
              title="Reset Zoom"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

  const isProcessed = stats.totalMessages > 0;

  const processingControls = (
    <>
          {/* Delimiter input */}
          <div className="flex items-center gap-1.5">
            <span className="fx-section-label text-xs">Delim:</span>
            <input
              type="text"
              value={delimiter}
              onChange={(e) => setDelimiter(e.target.value)}
              className="fx-input py-1 text-center w-12"
              title="Enter custom delimiter (e.g. |, SOH, or leave empty for Auto)"
              placeholder="Auto"
              maxLength={10}
            />
          </div>

          {/* Sort select */}
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="fx-input py-1.5 text-xs"
            title="Sort Order"
          >
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>

          {/* Process button */}
          <button
            onClick={() => { setEditingSource(false); processLogs(); }}
            disabled={isRestoring || isProcessing || (inputMode === "file" ? files.length === 0 : !pastedText.trim())}
            className="fx-btn-primary"
            title="Process Logs"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{isRestoring ? 'Loading…' : isProcessing ? 'Sorting…' : 'Process'}</span>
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
            <button type="button" disabled={isProcessing} onClick={() => { setPastedText(SAMPLE_LOG); setInputMode('paste'); }} className="fx-btn-secondary">Load sample</button>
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
                <p className="fx-section-label">Queue ({files.length})</p>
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
                            title="This file exceeds the 1MB cache threshold. Processing memory contains 100% of the messages, but the version saved in localStorage (cache) is truncated."
                          >
                            Cached (Truncated) ⚠️
                          </span>
                        )}
                      </span>
                      <button
                        onClick={() => removeFile(f.name)}
                        className="transition-colors"
                        style={{ color: 'var(--text-muted)' }}
                        onMouseEnter={e => e.currentTarget.style.color = 'var(--bad)'}
                        onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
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
      icon={FileCog} title="FIX Logs Processor" description="Upload session logs and sort chronologically by order flow priority using the FIX protocol standard."
      actions={<>
{files.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={clearAll} className="fx-btn-secondary">
              <RefreshCw className="h-3.5 w-3.5" /> <span className="inline">Reset</span>
            </button>
            <button onClick={downloadAll} className="fx-btn-primary" title="Download Sorted">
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
            className="flex items-center justify-between px-6 py-4"
            style={{ borderBottom: '1px solid var(--border)' }}
          >
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--foreground)' }}>
                Message Inspector
              </h3>
              <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Seq: {selectedLineInfo.validation?.msgSeqNum || 'N/A'} · Type: {selectedLineInfo.msgType || 'Unknown'}
              </p>
            </div>
            <button
              onClick={() => setSelectedLineInfo(null)}
              className="h-8 w-8 rounded-lg flex items-center justify-center transition-all"
              style={{ border: '1px solid var(--border)', color: 'var(--text-muted)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--foreground)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
            >
              ✕
            </button>
          </div>

          {/* Tab Selector */}
          {(selectedLineInfo.clOrdID || selectedLineInfo.validation?.tags?.['37'] || selectedLineInfo.validation?.tags?.['70'] || selectedLineInfo.validation?.tags?.['72'] || selectedLineInfo.validation?.tags?.['23'] || selectedLineInfo.validation?.tags?.['26']) && (
            <div className="flex border-b border-[var(--border)] shrink-0 bg-[var(--background)]">
              <button
                className={`flex-1 py-3 text-xs sm:text-xs font-semibold border-b-2 transition-all ${inspectorTab === 'details' ? 'border-[var(--primary)] text-[var(--primary)] bg-[var(--card)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--foreground)]'}`}
                onClick={() => setInspectorTab('details')}
              >
                Details
              </button>
              <button
                className={`flex-1 py-3 text-xs sm:text-xs font-semibold border-b-2 transition-all ${inspectorTab === 'lifecycle' ? 'border-[var(--primary)] text-[var(--primary)] bg-[var(--card)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--foreground)]'}`}
                onClick={() => setInspectorTab('lifecycle')}
              >
                Timeline
              </button>
              <button
                className={`flex-1 py-3 text-xs sm:text-xs font-semibold border-b-2 transition-all ${inspectorTab === 'sequence' ? 'border-[var(--primary)] text-[var(--primary)] bg-[var(--card)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--foreground)]'}`}
                onClick={() => setInspectorTab('sequence')}
              >
                Sequence Flow
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {inspectorTab === 'details' ? (
              <>
                {/* Validation status */}
                <div>
                  <p className="fx-section-label mb-2">Diagnostics</p>
                  {selectedLineInfo.validation?.errors?.length > 0 ? (
                    <div
                      className="p-4 rounded-xl space-y-2"
                      style={{ background: 'color-mix(in srgb, var(--bad) 6%, transparent)', border: '1px solid color-mix(in srgb, var(--bad) 20%, transparent)' }}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--bad)' }}>
                        <AlertTriangle className="h-4 w-4" /> Message Corrupted or Invalid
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
                      <CheckCircle className="h-4 w-4" /> Checksum &amp; Length Validation Passed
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
                        <span className="block mb-0.5" style={{ color: 'var(--text-muted)' }}>Parsed Timestamp</span>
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
                      Tag Breakdown ({selectedTagList.length} fields)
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
                            className="p-1 rounded shrink-0 cursor-pointer hover:bg-[var(--primary-faint)] transition-colors"
                            style={{
                              color: 'var(--text-muted)'
                            }}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setShowTagSearch(true)}
                          title="Search Fields"
                          className="p-1 rounded transition-all border cursor-pointer hover:bg-[var(--primary-faint)]"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: 'transparent',
                            color: 'var(--text-muted)'
                          }}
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
                            <td colSpan={3} className="py-6 text-center text-[var(--text-muted)]" style={{ color: 'var(--text-muted)' }}>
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
              renderLifecycleTimeline()
            ) : (
              renderSequenceFlowDiagram()
            )}
          </div>

          {/* Raw message */}
          <div className="px-6 py-3" style={{ borderTop: '1px solid var(--border)' }}>
            <button
              className="flex items-center gap-1.5 w-full text-left mb-1"
              onClick={() => setShowDetailPayload(p => !p)}
            >
              {showDetailPayload
                ? <ChevronDown className="h-3 w-3 shrink-0" style={{ color: 'var(--primary)' }} />
                : <ChevronRight className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
              }
              <p className="fx-section-label">Raw Message</p>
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

      {!isProcessed && <EmptyState preview icon={FileCog} title={isProcessing || isRestoring ? 'Reading messages…' : 'Load a log to begin'}>Messages are checked and put in order. Click one to see its fields, its order and the message flow.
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
              { label: 'Total Messages', value: stats.totalMessages },
              { label: 'Validation Rate', value: `${((stats.validMessages / stats.totalMessages) * 100).toFixed(1)}%` },
              { label: 'Checksum Errors', value: stats.checksumErrors, tone: stats.checksumErrors ? 'bad' : 'ok', hint: failedSeqs(stats.checksumFailedSeqs), onClick: stats.checksumErrors > 0 ? () => setActiveErrorType('checksum') : undefined },
              { label: 'Length Errors', value: stats.bodyLengthErrors, tone: stats.bodyLengthErrors ? 'bad' : 'ok', hint: failedSeqs(stats.bodyLengthFailedSeqs), onClick: stats.bodyLengthErrors > 0 ? () => setActiveErrorType('length') : undefined },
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
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}
                >
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--foreground)' }}>
                    Processed Logs View
                  </h2>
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
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs font-mono"
                        style={{
                          background: 'var(--card)',
                          border: '1px solid var(--border)',
                          color: 'var(--foreground)',
                          outline: 'none',
                        }}
                        onFocus={e => e.target.style.borderColor = 'var(--primary)'}
                        onBlur={e => e.target.style.borderColor = 'var(--border)'}
                      />
                    </div>
                    <span className="text-xs text-[var(--text-muted)] font-mono text-right w-full block">
                      FQL: <span className="text-[var(--primary)] font-semibold">35=D and 55=AAPL</span> or <span className="text-[var(--primary)] font-semibold">44 &gt; 150</span>
                    </span>
                  </div>
                </div>

                <div className="p-5">
                  {files.length > 0 ? (
                    <div className="space-y-3">
                      {files.map((fileObj, fIdx) => {
                        const filteredLines = fileObj.parsedLines.filter((l) =>
                          evaluateFQL(l.content, searchTerm, delimiter)
                        );
                        return (
                          <details
                            key={fileObj.name}
                            open={!!openFiles[fileObj.name]}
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
                                <span>{fileObj.name}</span>
                                <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                                  ({filteredLines.length} msgs)
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={(e) => { e.preventDefault(); downloadFile(fileObj); }}
                                  className="p-1.5 rounded-lg transition-all"
                                  title="Download file"
                                  style={{ color: 'var(--text-muted)' }}
                                  onMouseEnter={e => { e.stopPropagation(); e.currentTarget.style.color = 'var(--foreground)'; }}
                                  onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                                >
                                  <Download className="h-4 w-4" />
                                </button>
                                <ChevronDown
                                  className="h-4 w-4 group-open:rotate-180 transition-transform duration-200"
                                  style={{ color: 'var(--text-muted)' }}
                                />
                              </div>
                            </summary>

                            <div className="p-3" style={{ borderTop: '1px solid var(--border)' }}>
                              {filteredLines.length === 0 ? (
                                <p className="text-xs text-center py-6 italic" style={{ color: 'var(--text-muted)' }}>
                                  No messages matching filter.
                                </p>
                              ) : (
                                <div className="font-mono text-xs leading-relaxed max-h-96 overflow-y-auto space-y-0.5 pr-1">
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
                      className="flex flex-col items-center justify-center py-20 rounded-xl"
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
    <Overlay onClose={onClose} className="bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-text animate-fade-in">
      <div 
        className="w-full max-w-lg rounded-xl overflow-hidden shadow-2xl border flex flex-col max-h-[80vh]"
        style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">Order ID Transitions</h3>
            <p className="text-xs text-[var(--text-muted)] font-mono mt-0.5">Segregated by trading session</p>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-sm transition-all hover:bg-[var(--card-hover)] "
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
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
        </div>
      </div>
    </Overlay>
  );
}