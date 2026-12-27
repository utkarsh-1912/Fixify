"use client";

import { useState, useCallback, useEffect } from "react";
import { Activity, Download, FileText, Maximize2, RotateCcw, Search, X } from "lucide-react";
import { loadWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from "@/lib/workspaceSession";
import { loadPastedLog } from "@/lib/sharedLog";
import { analyseLatency, rangeOf, sampleExtremes } from "@/lib/latencyEngine";
import LogSource from "@/components/LogSource";
import Overlay from "@/components/Overlay";
import Pager from "@/components/Pager";
import Panel from "@/components/Panel";
import Stats from "@/components/Stats";
import Tabs from "@/components/Tabs";
import MessageDetails from "@/components/MessageDetails";
import Workspace, { EmptyState, PaneSection } from "@/components/Workspace";

const MEASURES = [{ id: "hop", label: "Hop latency (52 to 60)" }, { id: "rtt", label: "Round trip (RTT)" }];
const DISTRIBUTIONS = [{ id: "stddev", label: "Std dev" }, { id: "cdf", label: "Percentiles" }];
const CHART_TITLES = { timeline: "Latency timeline", distribution: "Standard deviation", cdf: "Percentile CDF" };
const ms = (microseconds) => `${(microseconds / 1000).toFixed(3)} ms`;

const SAMPLE_LATENCY_LOGS = `8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1001|52=20260613-12:00:00.100120|11=ORD_9901|55=AAPL|54=1|60=20260613-12:00:00.102340|38=500|44=175.50|10=220|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2001|52=20260613-12:00:00.106550|37=EX_019|11=ORD_9901|17=EXEC_01|20=0|150=0|39=0|55=AAPL|54=1|38=500|60=20260613-12:00:00.104210|10=185|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1002|52=20260613-12:00:01.250440|11=ORD_9902|55=MSFT|54=2|60=20260613-12:00:01.254180|38=200|44=420.20|10=210|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2002|52=20260613-12:00:01.258900|37=EX_020|11=ORD_9902|17=EXEC_02|20=0|150=2|39=2|55=MSFT|54=2|38=200|60=20260613-12:00:01.256880|10=190|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1003|52=20260613-12:00:02.500210|11=ORD_9903|55=NVDA|54=1|60=20260613-12:00:02.508540|38=1000|44=125.00|10=205|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2003|52=20260613-12:00:02.515900|37=EX_021|11=ORD_9903|17=EXEC_03|20=0|150=0|39=0|55=NVDA|54=1|38=1000|60=20260613-12:00:02.511300|10=195|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1004|52=20260613-12:00:04.110500|11=ORD_9904|55=TSLA|54=1|60=20260613-12:00:04.112150|38=100|44=180.10|10=200|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2004|52=20260613-12:00:04.118200|37=EX_022|11=ORD_9904|17=EXEC_04|20=0|150=0|39=0|55=TSLA|54=1|38=100|60=20260613-12:00:04.115890|10=180|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1005|52=20260613-12:00:06.880150|11=ORD_9905|55=GOOGL|54=2|60=20260613-12:00:06.885600|38=150|44=170.80|10=205|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2005|52=20260613-12:00:06.892400|37=EX_023|11=ORD_9905|17=EXEC_05|20=0|150=2|39=2|55=GOOGL|54=2|38=150|60=20260613-12:00:06.889330|10=185|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1006|52=20260613-12:00:09.115200|11=ORD_9906|55=MSFT|54=1|60=20260613-12:00:09.119100|38=300|44=421.00|10=200|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2006|52=20260613-12:00:09.123500|37=EX_024|11=ORD_9906|17=EXEC_06|20=0|150=0|39=0|55=MSFT|54=1|38=300|60=20260613-12:00:09.121000|10=180|`;

export default function LatencyDashboard() {
  const [log, setLog] = useState(null); // { text, name }
  const [parsedData, setParsedData] = useState([]);
  const [rttPairs, setRttPairs] = useState([]);
  const [stats, setStats] = useState({
    totalMessages: 0,
    hasLatency: 0,
    avgHopLatency: 0,
    maxHopLatency: 0,
    minHopLatency: 0,
    avgRtt: 0,
    totalRttPairs: 0
  });

  const [activeTab, setActiveTab] = useState("hop"); // "hop" or "rtt"
  const [searchTerm, setSearchTerm] = useState("");
  const [hoveredPoint, setHoveredPoint] = useState(null); // Chart tooltip details
  const [loading, setLoading] = useState(false);
  const [expandedChart, setExpandedChart] = useState(null); // "timeline", "distribution" or null
  const [distributionMode, setDistributionMode] = useState('stddev'); // 'stddev' | 'cdf'
  const [percentileScale, setPercentileScale] = useState("max"); // "max", "99", "95", "90"
  const [hideOutliersFromTable, setHideOutliersFromTable] = useState(false);

  // Zoom range states
  const [zoomRange, setZoomRange] = useState(null); // { start: number, end: number } or null
  const [dragStart, setDragStart] = useState(null); // SVG coordinate X
  const [dragCurrent, setDragCurrent] = useState(null); // SVG coordinate X
  const [isDragging, setIsDragging] = useState(false);

  // Pagination states
  const [selected, setSelected] = useState(null); // the message shown in the details pane
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Latency Budgets state (in microseconds)
  const [latencyBudgets] = useState({
    "D": 5000,   // 5ms for New Order Single
    "8": 10000,  // 10ms for Execution Report
    "F": 5000,   // 5ms for Order Cancel Request
    "default": 15000 // 15ms default
  });

  // Reset zoom & page when data/tab/filters change
  useEffect(() => {
    setZoomRange(null);
    setCurrentPage(1);
    setHoveredPoint(null);
  }, [parsedData, activeTab, searchTerm, percentileScale, hideOutliersFromTable]);

  const showResult = useCallback(({ messages, pairs, stats }) => {
    setParsedData(messages);
    setRttPairs(pairs);
    setStats(stats);
    setLoading(false);
  }, []);

  // Parse Latency Logs
  const processLatencyLogs = useCallback((rawLogsText, name) => {
    if (!rawLogsText.trim()) return;
    setLog({ text: rawLogsText, name });
    setSelected(null);
    setLoading(true);

    if (isWorkspaceSharingEnabled()) {
      setWorkspaceSession({ rawText: rawLogsText, source: 'latency' });
    }

    // Parse off the main thread so a large log does not freeze the page.
    const worker = new Worker(new URL("../../lib/latency.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      showResult(e.data);
      worker.terminate();
    };
    worker.onerror = (err) => {
      console.error("Worker error, falling back to main thread:", err);
      worker.terminate();
      showResult(analyseLatency(rawLogsText));
    };
    worker.postMessage(rawLogsText);
  }, [showResult]);

  // Pre-seed search term & auto-load logs from localStorage (or Workspace Session if enabled)
  useEffect(() => {
    let active = true;
    const load = (text) => {
      if (!active || !text?.trim()) return false;
      processLatencyLogs(text, "Loaded log");
      return true;
    };
    (async () => {
      const seed = localStorage.getItem("fixify_investigate_clordid");
      if (seed) {
        setSearchTerm(seed);
        localStorage.removeItem("fixify_investigate_clordid");
        if (load((await loadPastedLog()).text)) return;
      }
      if (isWorkspaceSharingEnabled()) load((await loadWorkspaceSession())?.rawText);
    })();
    return () => {
      active = false;
    };
  }, [processLatencyLogs]);

  // CSV Report Downloader
  const exportCSV = () => {
    if (parsedData.length === 0) return;
    
    const headers = [
      "Sequence",
      "Msg Type",
      "Msg Name",
      "ClOrdID",
      "Sender",
      "Target",
      "SendingTime (52)",
      "TransactTime (60)",
      "Hop Latency (ms)",
      "RTT Duration (ms)"
    ];
    
    const rows = parsedData.map(m => [
      `#${m.seqNum}`,
      m.msgType,
      m.msgTypeName,
      m.clOrdId || "",
      m.sender || "",
      m.target || "",
      m.parsedSend ? m.parsedSend.formattedTime : "",
      m.parsedTransact ? m.parsedTransact.formattedTime : "",
      m.hopLatency !== null ? (m.hopLatency / 1000).toFixed(3) : "",
      m.rttMicroseconds !== undefined ? (m.rttMicroseconds / 1000).toFixed(3) : ""
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(val => `"${val.replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `fixify_latency_report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const clearAll = () => {
    setLog(null);
    setParsedData([]);
    setRttPairs([]);
    setStats({
      totalMessages: 0,
      hasLatency: 0,
      avgHopLatency: 0,
      maxHopLatency: 0,
      minHopLatency: 0,
      avgRtt: 0,
      totalRttPairs: 0
    });
  };

  // SVG Chart Renderer
  const renderSVGChart = () => {
    if (allDataPoints.length === 0) {
      return (
        <div 
          className="h-64 flex flex-col items-center justify-center border border-dashed rounded-xl"
          style={{ borderColor: "var(--border)" }}
        >
          <Activity className="h-8 w-8 mb-2" style={{ color: "var(--text-muted)" }} />
          <p className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
            No data points to render. Upload logs with tags 52, 60, and 11.
          </p>
        </div>
      );
    }

    const dataPoints = zoomRange 
      ? allDataPoints.slice(zoomRange.start, zoomRange.end + 1)
      : allDataPoints;

    const svgWidth = 800;
    const svgHeight = 280;
    const paddingLeft = 100;
    const paddingRight = 40;
    const paddingTop = 30;
    const paddingBottom = 40;

    const chartWidth = svgWidth - paddingLeft - paddingRight;
    const chartHeight = svgHeight - paddingTop - paddingBottom;

    // Get Y bounds for displayed range
    const displayValues = activeTab === "hop" 
      ? dataPoints.map(d => d.hopLatency)
      : dataPoints.map(d => d.rttMicroseconds);

    // Calculate timeline stats (Min, Max) based on displayed range
    const { max: maxVal, min: minVal } = rangeOf(displayValues);

    // Automatically determine if logarithmic scale is needed to prevent peak squashing (evaluated using limitMax)
    const useLogScale = (limitMax / median) > 10 && limitMax > 10000;
    
    // Transform values if log scale is enabled
    const transformValue = (val) => {
      if (useLogScale) {
        // Log base 10 scale (in milliseconds to keep ranges small and clean)
        const ms = val / 1000;
        return ms > 0 ? Math.log10(ms + 1) * 1000 : 0;
      }
      return val;
    };

    const maxValue = transformValue(limitMax);
    const minValue = 0; // standard floor for RTT/latency
    const valueRange = (maxValue - minValue) || 1;

    // Build SVG coordinates
    // Thousands of points share each pixel column on a large log, so draw only the extremes of each.
    const coordinates = sampleExtremes(displayValues, 2000).map((idx) => {
      const dp = dataPoints[idx];
      const rawVal = activeTab === "hop" ? dp.hopLatency : dp.rttMicroseconds;
      const isOutlier = rawVal > limitMax;
      const val = transformValue(Math.min(rawVal, limitMax));
      const x = paddingLeft + (idx / Math.max(1, dataPoints.length - 1)) * chartWidth;
      const y = isOutlier
        ? paddingTop + 2
        : paddingTop + chartHeight - ((val - minValue) / valueRange) * chartHeight;
      const originalIndex = zoomRange ? zoomRange.start + idx : idx;
      return { x, y, data: dp, val: rawVal, originalIndex, isOutlier };
    });

    // Construct path line
    let pathD = "";
    if (coordinates.length > 0) {
      pathD = `M ${coordinates[0].x} ${coordinates[0].y}`;
      for (let i = 1; i < coordinates.length; i++) {
        pathD += ` L ${coordinates[i].x} ${coordinates[i].y}`;
      }
    }

    // Grid ticks (Y-axis)
    const yTicks = 4;
    const gridLines = Array.from({ length: yTicks + 1 }).map((_, idx) => {
      const val = minValue + (idx / yTicks) * valueRange;
      const y = paddingTop + chartHeight - (idx / yTicks) * chartHeight;
      return { val, y };
    });

    // Helper to format axis tick labels depending on log scale
    const formatTickLabel = (val) => {
      if (useLogScale) {
        // Reverse log scale calculation: ms = 10^(val/1000) - 1
        const ms = Math.pow(10, val / 1000) - 1;
        return `${ms.toFixed(2)} ms`;
      }
      return `${(val / 1000).toFixed(2)} ms`;
    };

    const getSvgX = (clientX, svgElement) => {
      if (!svgElement) return 0;
      const rect = svgElement.getBoundingClientRect();
      const x = clientX - rect.left;
      return (x / rect.width) * svgWidth;
    };

    return (
      <div className="space-y-4">
        <div className="relative w-full overflow-visible rounded-xl border border-[var(--border)] bg-[var(--background)]">
          {zoomRange && (
            <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
              <span className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--text-muted)]">
                Zoomed: displaying {zoomRange.start + 1} - {zoomRange.end + 1} of {allDataPoints.length}
              </span>
              <button
                onClick={() => setZoomRange(null)}
                className="fx-btn-secondary"
              >
                Reset Zoom
              </button>
            </div>
          )}
          <div className="overflow-x-auto w-full p-2">
            <svg 
              viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
              style={{ width: "100%" }} 
              className="h-auto select-none overflow-visible transition-all duration-200 cursor-crosshair"
              onMouseDown={(e) => {
                const x = getSvgX(e.clientX, e.currentTarget);
                if (x >= paddingLeft && x <= svgWidth - paddingRight) {
                  setDragStart(x);
                  setDragCurrent(x);
                  setIsDragging(true);
                }
              }}
              onMouseMove={(e) => {
                if (!isDragging || dragStart === null) return;
                const x = getSvgX(e.clientX, e.currentTarget);
                setDragCurrent(Math.max(paddingLeft, Math.min(svgWidth - paddingRight, x)));
              }}
              onMouseUp={(e) => {
                if (!isDragging || dragStart === null || dragCurrent === null) return;
                const x1 = Math.min(dragStart, dragCurrent);
                const x2 = Math.max(dragStart, dragCurrent);
                if (x2 - x1 > 5) {
                  const startIndex = Math.max(0, Math.floor(((x1 - paddingLeft) / chartWidth) * (allDataPoints.length - 1)));
                  const endIndex = Math.min(allDataPoints.length - 1, Math.ceil(((x2 - paddingLeft) / chartWidth) * (allDataPoints.length - 1)));
                  if (endIndex > startIndex) {
                    setZoomRange({ start: startIndex, end: endIndex });
                  }
                }
                setIsDragging(false);
                setDragStart(null);
                setDragCurrent(null);
              }}
              onMouseLeave={() => {
                setIsDragging(false);
                setDragStart(null);
                setDragCurrent(null);
              }}
            >
              {/* Background grid */}
              {gridLines.map((gl, i) => (
                <g key={i}>
                  <line
                    x1={paddingLeft}
                    y1={gl.y}
                    x2={svgWidth - paddingRight}
                    y2={gl.y}
                    stroke="var(--border)"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x={paddingLeft - 8}
                    y={gl.y + 4}
                    textAnchor="end"
                    className="text-[17px] font-mono fill-[var(--text-muted)]"
                  >
                    {formatTickLabel(gl.val)}
                  </text>
                </g>
              ))}

              {/* Selection overlay for dragging */}
              {isDragging && dragStart !== null && dragCurrent !== null && (
                <rect
                  x={Math.min(dragStart, dragCurrent)}
                  y={paddingTop}
                  width={Math.abs(dragStart - dragCurrent)}
                  height={chartHeight}
                  fill="var(--primary)"
                  fillOpacity="0.15"
                  stroke="var(--primary)"
                  strokeWidth="1.5"
                  pointerEvents="none"
                />
              )}

              {/* Line Path */}
              <path
                d={pathD}
                fill="none"
                stroke="var(--primary)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-all duration-300"
              />

              {/* Data Nodes */}
              {coordinates.map((pt, idx) => {
                const isHovered = hoveredPoint && hoveredPoint.index === pt.originalIndex;
                const budget = latencyBudgets[pt.data.msgType] || latencyBudgets.default;
                let strokeCol = "var(--primary)";
                if (pt.isOutlier || pt.val > budget) {
                  strokeCol = "var(--bad)";
                } else if (pt.val > budget * 0.8) {
                  strokeCol = "var(--shade-2)";
                } else {
                  strokeCol = "var(--primary)";
                }
                return (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 6 : pt.isOutlier ? 3.5 : 4}
                    fill={isHovered ? strokeCol : pt.isOutlier ? "var(--bad)" : "var(--background)"}
                    stroke={strokeCol}
                    strokeWidth={isHovered ? 3 : 2}
                    className="cursor-pointer transition-all duration-100"
                    onMouseEnter={(e) => {
                      setHoveredPoint({
                        index: pt.originalIndex,
                        val: pt.val,
                        data: pt.data,
                        x: pt.x,
                        y: pt.y,
                        isOutlier: pt.isOutlier,
                        budget
                      });
                    }}
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                );
              })}

              {/* X-axis indicators */}
              <line
                x1={paddingLeft}
                y1={paddingTop + chartHeight}
                x2={svgWidth - paddingRight}
                y2={paddingTop + chartHeight}
                stroke="var(--border)"
                strokeWidth="1.5"
              />
              <text
                x={paddingLeft + chartWidth / 2}
                y={svgHeight - 10}
                textAnchor="middle"
                className="text-[17px] font-mono fill-[var(--text-muted)]"
              >
                Messages in order
              </text>
            </svg>
          </div>

          {/* Floating Tooltip details */}
          {hoveredPoint && (
            <div
              className="absolute z-30 p-3 rounded-xl border pointer-events-none text-xs font-mono shadow-xl"
              style={{
                background: "var(--card)",
                borderColor: hoveredPoint.isOutlier ? "var(--bad)" : "var(--primary-border)",
                left: `${Math.min(85, Math.max(15, ((hoveredPoint.x / svgWidth) * 100)))}%`,
                top: hoveredPoint.y < 80 
                  ? `${(hoveredPoint.y / svgHeight) * 100 + 6}%` 
                  : hoveredPoint.y > svgHeight - 80 
                    ? `${(hoveredPoint.y / svgHeight) * 100 - 6}%`
                    : hoveredPoint.y < svgHeight / 2 
                      ? `${(hoveredPoint.y / svgHeight) * 100 + 6}%` 
                      : `${(hoveredPoint.y / svgHeight) * 100 - 6}%`,
                transform: hoveredPoint.y < 80 
                  ? "translate(-50%, 0)" 
                  : hoveredPoint.y > svgHeight - 80 
                    ? "translate(-50%, -100%)"
                    : hoveredPoint.y < svgHeight / 2 
                      ? "translate(-50%, 0)" 
                      : "translate(-50%, -100%)"
              }}
            >
              {activeTab === "hop" ? (
                <>
                  <p className="font-bold text-center mb-1 flex items-center justify-center gap-1.5" style={{ color: hoveredPoint.isOutlier ? "var(--bad)" : "var(--primary)" }}>
                    {hoveredPoint.isOutlier && (
                      <span className="rounded border border-[var(--bad)] px-1 text-xs font-bold text-[var(--bad)]">
                        Outlier
                      </span>
                    )}
                    Latency: {(hoveredPoint.val / 1000).toFixed(3)} ms
                  </p>
                  <div className="space-y-0.5 text-xs text-[var(--text-muted)]">
                    <p>Seq: #{hoveredPoint.data.seqNum}</p>
                    <p>Type: {hoveredPoint.data.msgTypeName}</p>
                    <p>Tag 52 (Send): {hoveredPoint.data.parsedSend?.formattedTime}</p>
                    <p>Tag 60 (Trans): {hoveredPoint.data.parsedTransact?.formattedTime}</p>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-bold text-center mb-1 flex items-center justify-center gap-1.5" style={{ color: hoveredPoint.isOutlier ? "var(--bad)" : "var(--primary)" }}>
                    {hoveredPoint.isOutlier && (
                      <span className="rounded border border-[var(--bad)] px-1 text-xs font-bold text-[var(--bad)]">
                        Outlier
                      </span>
                    )}
                    RTT: {(hoveredPoint.val / 1000).toFixed(3)} ms
                  </p>
                  <div className="space-y-0.5 text-xs text-[var(--text-muted)]">
                    <p>ClOrdID: {hoveredPoint.data.clOrdId}</p>
                    <p>Symbol: {hoveredPoint.data.symbol}</p>
                    <p>Req Seq: #{hoveredPoint.data.requestSeq}</p>
                    <p>Resp Seq: #{hoveredPoint.data.responseSeq}</p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Statistical Summary Panel */}
        <div className="grid grid-cols-2 gap-x-0 gap-y-2 text-xs font-mono p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
          <div className="space-y-1 pr-4 fx-v-divider">
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Min:</span> <span className="font-bold text-[var(--ok)]">{(minVal / 1000).toFixed(3)} ms</span></p>
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Max:</span> <span className="font-bold text-[var(--bad)]">{(maxVal / 1000).toFixed(3)} ms</span></p>
          </div>
          <div className="space-y-1 pl-4">
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">90th %ile:</span> <span className="font-bold text-[var(--foreground)]">{(p90Val / 1000).toFixed(3)} ms</span></p>
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">99th %ile:</span> <span className="font-bold text-[var(--warn)]">{(p99Val / 1000).toFixed(3)} ms</span></p>
          </div>
        </div>
      </div>
    );
  };

  const renderDistributionCurve = () => {
    const allDataPoints = activeTab === "hop" 
      ? parsedData.filter(d => d.hopLatency !== null)
      : rttPairs;

    const dataPoints = zoomRange 
      ? allDataPoints.slice(zoomRange.start, zoomRange.end + 1)
      : allDataPoints;

    if (dataPoints.length === 0) {
      return (
        <div className="h-48 flex items-center justify-center border border-dashed rounded-xl" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs font-mono text-[var(--text-muted)]">No data for distribution</p>
        </div>
      );
    }

    const values = activeTab === "hop" 
      ? dataPoints.map(d => d.hopLatency)
      : dataPoints.map(d => d.rttMicroseconds);

    // Math Calculations
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance) || 1;

    const sorted = [...values].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 0;

    const svgWidth = 380;
    const svgHeight = 180;
    const paddingLeft = 40;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 30;

    const chartWidth = svgWidth - paddingLeft - paddingRight;
    const chartHeight = svgHeight - paddingTop - paddingBottom;

    // Helper to generate bell curve bands path
    const getBandPath = (zStart, zEnd) => {
      const steps = 30;
      let path = `M ${paddingLeft + ((zStart - (-3.5)) / 7.0) * chartWidth} ${paddingTop + chartHeight}`;
      for (let i = 0; i <= steps; i++) {
        const z = zStart + (i / steps) * (zEnd - zStart);
        const x = paddingLeft + ((z - (-3.5)) / 7.0) * chartWidth;
        const y = paddingTop + chartHeight - Math.exp(-0.5 * z * z) * (chartHeight - 10);
        path += ` L ${x} ${y}`;
      }
      path += ` L ${paddingLeft + ((zEnd - (-3.5)) / 7.0) * chartWidth} ${paddingTop + chartHeight} Z`;
      return path;
    };

    // Main line path
    let curvePath = "";
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const z = -3.5 + (i / steps) * 7.0;
      const x = paddingLeft + (i / steps) * chartWidth;
      const y = paddingTop + chartHeight - Math.exp(-0.5 * z * z) * (chartHeight - 10);
      curvePath += (i === 0 ? "M" : " L") + ` ${x} ${y}`;
    }

    const zMedian = (median - mean) / stdDev;
    const medianX = paddingLeft + ((Math.max(-3.5, Math.min(3.5, zMedian)) - (-3.5)) / 7.0) * chartWidth;
    const meanX = paddingLeft + 0.5 * chartWidth;

    return (
      <div className="space-y-4">
        <div className="relative w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-2">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: "100%" }} className="h-auto select-none overflow-visible">
            {/* Shaded Standard Dev Bands */}
            <path d={getBandPath(-3, -2)} fill="var(--primary)" fillOpacity="0.04" />
            <path d={getBandPath(2, 3)} fill="var(--primary)" fillOpacity="0.04" />
            <path d={getBandPath(-2, -1)} fill="var(--primary)" fillOpacity="0.09" />
            <path d={getBandPath(1, 2)} fill="var(--primary)" fillOpacity="0.09" />
            <path d={getBandPath(-1, 1)} fill="var(--primary)" fillOpacity="0.16" />

            {/* Bell Curve Main Line */}
            <path d={curvePath} fill="none" stroke="var(--primary)" strokeWidth="2" />

            {/* Mean & Median indicator lines */}
            <line x1={meanX} y1={paddingTop} x2={meanX} y2={paddingTop + chartHeight} stroke="var(--bad)" strokeWidth="1.5" strokeDasharray="3 3" />
            <line x1={medianX} y1={paddingTop} x2={medianX} y2={paddingTop + chartHeight} stroke="var(--shade-2)" strokeWidth="1.5" strokeDasharray="3 3" />

            {/* Labels at lines */}
            <text x={meanX + 4} y={paddingTop + chartHeight - 8} className="text-[8.5px] font-mono fill-[var(--bad)] font-bold">Mean (μ)</text>
            <text x={medianX - 4} y={paddingTop + chartHeight - 8} textAnchor="end" className="text-[8.5px] font-mono fill-[var(--foreground)] font-bold">Med</text>

            {/* X-axis ticks */}
            <line x1={paddingLeft} y1={paddingTop + chartHeight} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight} stroke="var(--border)" strokeWidth="1.5" />
            {[-3, -2, -1, 0, 1, 2, 3].map((z) => {
              const x = paddingLeft + ((z - (-3.5)) / 7.0) * chartWidth;
              const val = mean + z * stdDev;
              return (
                <g key={z}>
                  <line x1={x} y1={paddingTop + chartHeight} x2={x} y2={paddingTop + chartHeight + 4} stroke="var(--border)" />
                  <text x={x} y={paddingTop + chartHeight + 12} textAnchor="middle" className="text-[8.5px] font-mono fill-[var(--text-muted)]">
                    {z === 0 ? "μ" : `${z > 0 ? "+" : ""}${z}σ`}
                  </text>
                  <text x={x} y={paddingTop + chartHeight + 22} textAnchor="middle" className="text-[8.5px] font-mono fill-[var(--primary)]">
                    {(val / 1000).toFixed(1)}ms
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Statistical Summary Panel */}
        <div className="grid grid-cols-2 gap-x-0 gap-y-2 text-xs font-mono p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
          <div className="space-y-1 pr-4 fx-v-divider">
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Mean (μ):</span> <span className="font-bold text-[var(--foreground)]">{(mean / 1000).toFixed(3)} ms</span></p>
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Median:</span> <span className="font-bold text-[var(--ok)]">{(median / 1000).toFixed(3)} ms</span></p>
          </div>
          <div className="space-y-1 pl-4">
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Std Dev (σ):</span> <span className="font-bold text-[var(--foreground)]">{(stdDev / 1000).toFixed(3)} ms</span></p>
            <p className="flex justify-between"><span className="text-[var(--text-muted)]">Variance (σ²):</span> <span className="font-bold text-[var(--warn)]">{(variance / 1000000).toFixed(4)} ms²</span></p>
          </div>
        </div>
      </div>
    );
  };

  const renderCDFCurve = () => {
    const allDataPoints = activeTab === "hop" 
      ? parsedData.filter(d => d.hopLatency !== null)
      : rttPairs;

    const dataPoints = zoomRange 
      ? allDataPoints.slice(zoomRange.start, zoomRange.end + 1)
      : allDataPoints;

    if (dataPoints.length === 0) {
      return (
        <div className="h-48 flex items-center justify-center border border-dashed rounded-xl" style={{ borderColor: "var(--border)" }}>
          <p className="text-xs font-mono text-[var(--text-muted)]">No data for CDF</p>
        </div>
      );
    }

    const values = activeTab === "hop" 
      ? dataPoints.map(d => d.hopLatency)
      : dataPoints.map(d => d.rttMicroseconds);

    const sorted = [...values].sort((a, b) => a - b);
    const count = sorted.length;

    // Calculate percentiles
    const getPercentileVal = (pct) => {
      const idx = Math.min(count - 1, Math.floor((pct / 100) * count));
      return sorted[idx] || 0;
    };

    const p50 = getPercentileVal(50);
    const p90 = getPercentileVal(90);
    const p95 = getPercentileVal(95);
    const p99 = getPercentileVal(99);
    const p999 = getPercentileVal(99.9);
    const max = sorted[count - 1] || 1;

    // Let's filter outlier cutoffs to keep CDF graph scalable
    const limitMax = p999 * 1.2 || max;

    const svgWidth = 380;
    const svgHeight = 180;
    const paddingLeft = 40;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 30;

    const chartWidth = svgWidth - paddingLeft - paddingRight;
    const chartHeight = svgHeight - paddingTop - paddingBottom;

    // Plot coordinates for CDF curve:
    // X-axis: Latency from 0 to limitMax
    // Y-axis: Percentile from 0 to 1
    const steps = 100;
    let pathD = "";
    for (let i = 0; i <= steps; i++) {
      const pct = (i / steps) * 100;
      const val = getPercentileVal(pct);
      const x = paddingLeft + (Math.min(val, limitMax) / limitMax) * chartWidth;
      const y = paddingTop + chartHeight - (pct / 100) * chartHeight;
      pathD += (i === 0 ? "M" : " L") + ` ${x} ${y}`;
    }

    // Helper coordinates for percentile markers
    const getMarkerCoords = (val, pct) => {
      const x = paddingLeft + (Math.min(val, limitMax) / limitMax) * chartWidth;
      const y = paddingTop + chartHeight - (pct / 100) * chartHeight;
      return { x, y };
    };

    const displayMarkers = [
      { label: "p50", val: p50, pct: 50, color: "var(--shade-2)" },
      { label: "p90", val: p90, pct: 90, color: "var(--shade-3)" },
      { label: "p95", val: p95, pct: 95, color: "var(--primary)" },
      { label: "p99", val: p99, pct: 99, color: "var(--bad)" }
    ];

    return (
      <div className="space-y-4">
        <div className="relative w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-2">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: "100%" }} className="h-auto select-none overflow-visible">
            {/* Grid lines (Y-axis: Percentiles) */}
            {[25, 50, 75, 100].map(pct => {
              const y = paddingTop + chartHeight - (pct / 100) * chartHeight;
              return (
                <g key={pct}>
                  <line x1={paddingLeft} y1={y} x2={svgWidth - paddingRight} y2={y} stroke="var(--border)" strokeDasharray="3 3" strokeWidth="0.8" />
                  <text x={paddingLeft - 6} y={y + 3} textAnchor="end" className="text-[8.5px] font-mono fill-[var(--text-muted)]">{pct}%</text>
                </g>
              );
            })}

            {/* CDF Curve Path */}
            <path d={pathD} fill="none" stroke="var(--primary)" strokeWidth="2.5" />

            {/* Percentile Markers */}
            {displayMarkers.map(m => {
              const coords = getMarkerCoords(m.val, m.pct);
              return (
                <g key={m.label}>
                  <circle cx={coords.x} cy={coords.y} r="3.5" fill={m.color} stroke="var(--background)" strokeWidth="1" />
                  <line x1={coords.x} y1={coords.y} x2={coords.x} y2={paddingTop + chartHeight} stroke={m.color} strokeDasharray="2 2" strokeWidth="0.8" />
                  <text x={coords.x} y={coords.y - 6} textAnchor="middle" className="text-[8.5px] font-mono font-bold" fill={m.color}>{m.label}</text>
                </g>
              );
            })}

            {/* X-Axis */}
            <line x1={paddingLeft} y1={paddingTop + chartHeight} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight} stroke="var(--border)" strokeWidth="1.5" />
            
            {/* X-axis ticks (Latency in ms) */}
            {[0, 0.25, 0.5, 0.75, 1.0].map(ratio => {
              const val = ratio * limitMax;
              const x = paddingLeft + ratio * chartWidth;
              return (
                <g key={ratio}>
                  <line x1={x} y1={paddingTop + chartHeight} x2={x} y2={paddingTop + chartHeight + 4} stroke="var(--border)" />
                  <text x={x} y={paddingTop + chartHeight + 12} textAnchor="middle" className="text-[8.5px] font-mono fill-[var(--text-muted)]">
                    {(val / 1000).toFixed(1)}ms
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Legend / Info Metrics Table */}
        <div className="grid grid-cols-4 gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 text-center font-mono text-xs">
          {displayMarkers.map(m => (
            <div key={m.label} className="p-1">
              <span className="block font-bold" style={{ color: m.color }}>{m.label}</span>
              <span className="font-semibold text-[var(--foreground)]">{(m.val / 1000).toFixed(3)} ms</span>
            </div>
          ))}
        </div>
      </div>
    );
  };




  // Calculate limitMax and cutoff calculations in component body scope
  const allDataPoints = activeTab === "hop" 
    ? parsedData.filter(d => d.hopLatency !== null)
    : rttPairs;

  const rawValues = allDataPoints.map(d => activeTab === "hop" ? d.hopLatency : d.rttMicroseconds);
  const absoluteMax = rawValues.length > 0 ? rangeOf(rawValues).max : 1000;
  const sortedValues = [...rawValues].sort((a, b) => a - b);
  const sortedAllValues = [...rawValues].sort((a, b) => a - b); // sorted values of active selection
  const median = sortedValues.length > 0 ? sortedValues[Math.floor(sortedValues.length / 2)] : 1;

  const p90Idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil(sortedValues.length * 0.9) - 1));
  const p90Val = sortedValues.length > 0 ? sortedValues[p90Idx] : 0;
  const p99Idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil(sortedValues.length * 0.99) - 1));
  const p99Val = sortedValues.length > 0 ? sortedValues[p99Idx] : 0;

  let cutoffValue = absoluteMax;
  if (percentileScale === "99" && sortedAllValues.length > 0) {
    const idx = Math.min(sortedAllValues.length - 1, Math.max(0, Math.ceil(sortedAllValues.length * 0.99) - 1));
    cutoffValue = sortedAllValues[idx] || absoluteMax;
  } else if (percentileScale === "95" && sortedAllValues.length > 0) {
    const idx = Math.min(sortedAllValues.length - 1, Math.max(0, Math.ceil(sortedAllValues.length * 0.95) - 1));
    cutoffValue = sortedAllValues[idx] || absoluteMax;
  } else if (percentileScale === "90" && sortedAllValues.length > 0) {
    const idx = Math.min(sortedAllValues.length - 1, Math.max(0, Math.ceil(sortedAllValues.length * 0.90) - 1));
    cutoffValue = sortedAllValues[idx] || absoluteMax;
  }

  const limitMax = percentileScale === "max" ? absoluteMax : cutoffValue;

  const filteredLogs = parsedData.filter((m) => {
    const matchesSearch = m.seqNum.includes(searchTerm) ||
      m.msgTypeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.clOrdId && m.clOrdId.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;

    if (hideOutliersFromTable) {
      if (activeTab === "hop") {
        if (m.hopLatency !== null && m.hopLatency > limitMax) return false;
      } else {
        if (m.rttMicroseconds !== undefined && m.rttMicroseconds > limitMax) return false;
      }
    }

    return true;
  });

  const totalItems = filteredLogs.length;
  const effectivePageSize = pageSize === "all" ? Math.max(1, totalItems) : Number(pageSize);
  const totalPages = Math.ceil(totalItems / effectivePageSize) || 1;
  const paginatedLogs = pageSize === "all" 
    ? filteredLogs 
    : filteredLogs.slice((currentPage - 1) * effectivePageSize, currentPage * effectivePageSize);

  const expand = (chart) => (
    <button type="button" onClick={() => setExpandedChart(chart)} className="fx-btn-secondary !p-2" title={`Expand ${CHART_TITLES[chart]}`} aria-label={`Expand ${CHART_TITLES[chart]}`}>
      <Maximize2 className="h-4 w-4" />
    </button>
  );

  return (
    <Workspace
      id="latency"
      icon={Activity}
      title="Latency Hop Dashboard"
      description="Measures the gap between SendingTime (52) and TransactTime (60), and the round trip from order to response."
      actions={log && (
        <>
          <button title="Export CSV" type="button" onClick={exportCSV} className="fx-btn-primary" disabled={loading || parsedData.length === 0}><Download className="h-4 w-4" /> Export CSV</button>
          <button title="Reset" type="button" onClick={clearAll} className="fx-btn-secondary" disabled={loading}><RotateCcw className="h-4 w-4" /> Reset</button>
        </>
      )}
      left={<>
      <LogSource
        log={log}
        detail={`${stats.totalMessages.toLocaleString("en-US")} messages`}
        onLoad={processLatencyLogs}
        sample={SAMPLE_LATENCY_LOGS}
        busy={loading}
        placeholder="Paste FIX messages with SendingTime (52) and TransactTime (60)…"
      />
        {parsedData.length > 0 && (
          <PaneSection title="Chart">
            <Tabs label="Measure" options={MEASURES} value={activeTab} onChange={setActiveTab} />
            <div className="space-y-3 text-xs text-[var(--text-muted)]">
              <label className="flex items-center justify-between gap-2">
                Chart limit
                <select value={percentileScale} onChange={(e) => setPercentileScale(e.target.value)} className="fx-input cursor-pointer">
                  <option value="max">Slowest message</option>
                  <option value="99">99th percentile</option>
                  <option value="95">95th percentile</option>
                  <option value="90">90th percentile</option>
                </select>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={hideOutliersFromTable} onChange={(e) => setHideOutliersFromTable(e.target.checked)} className="h-4 w-4 cursor-pointer accent-[var(--primary)]" />
                Hide messages above the limit
              </label>
            </div>
          </PaneSection>
        )}
      </>}
      right={selected && <MessageDetails text={selected.content} />}
      rightTitle={selected && `${selected.msgTypeName} #${selected.seqNum}`}
      onCloseRight={() => setSelected(null)}
    >
      {!log && <EmptyState icon={Activity} title="Load a log to measure it" onExample={() => processLatencyLogs(SAMPLE_LATENCY_LOGS, "Sample log")}>You get the delay of every message, the round trip of every order, and charts that show the slow ones.</EmptyState>}

      {log && loading && parsedData.length === 0 && <EmptyState icon={Activity} title="Measuring the log…" />}

      {log && !loading && parsedData.length === 0 && (
        <p role="status" className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-5 py-10 text-center text-sm text-[var(--text-muted)]">
          No FIX messages were found in this log. Choose Change to load a different one.
        </p>
      )}

      {parsedData.length > 0 && (
        <>
          <Stats
            items={[
              { label: "Messages", value: stats.totalMessages },
              { label: "Average hop latency", value: stats.avgHopLatency ? ms(stats.avgHopLatency) : "N/A" },
              { label: "Round trips matched", value: stats.totalRttPairs },
              { label: "Average round trip", value: stats.avgRtt ? ms(stats.avgRtt) : "N/A" },
            ]}
          />

          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]">
            <Panel icon={Activity} title={CHART_TITLES.timeline} actions={expand("timeline")}>
              {renderSVGChart()}
            </Panel>
            <Panel
              icon={Activity}
              title="Distribution"
              actions={
                <>
                  <Tabs label="Distribution" options={DISTRIBUTIONS} value={distributionMode} onChange={setDistributionMode} />
                  {expand(distributionMode === "stddev" ? "distribution" : "cdf")}
                </>
              }
            >
              {distributionMode === "stddev" ? renderDistributionCurve() : renderCDFCurve()}
            </Panel>
          </div>

          <Panel
            flush
            icon={FileText}
            title="Messages"
            actions={
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                <input type="search" aria-label="Filter messages" placeholder="Sequence, type or ClOrdID" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="fx-input w-64 !pl-9" />
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="fx-table">
                <thead>
                  <tr>
                    <th>Seq</th>
                    <th>Message</th>
                    <th>ClOrdID</th>
                    <th>SendingTime (52)</th>
                    <th>TransactTime (60)</th>
                    <th className="text-right">Hop latency</th>
                    <th className="text-right">Round trip</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.map((m) => (
                    <tr key={m.id} onClick={() => setSelected(m)} aria-selected={selected?.id === m.id} className="cursor-pointer">
                      <td>#{m.seqNum}</td>
                      <td className="whitespace-nowrap"><span className="text-[var(--foreground)]">{m.msgTypeName}</span> ({m.msgType})</td>
                      <td className="max-w-40 truncate" title={m.clOrdId}>{m.clOrdId || "—"}</td>
                      <td>{m.parsedSend ? m.parsedSend.formattedTime : "—"}</td>
                      <td>{m.parsedTransact ? m.parsedTransact.formattedTime : "—"}</td>
                      <td className="text-right"><span className="font-semibold text-[var(--foreground)]">{m.hopLatency !== null ? ms(m.hopLatency) : "—"}</span></td>
                      <td className="text-right"><span className="font-semibold text-[var(--foreground)]">{m.rttMicroseconds !== undefined ? ms(m.rttMicroseconds) : "—"}</span></td>
                    </tr>
                  ))}
                  {paginatedLogs.length === 0 && <tr><td colSpan={7} className="!py-10 text-center">No messages match this filter.</td></tr>}
                </tbody>
              </table>
            </div>
            {totalItems > 0 && (
              <div className="border-t border-[var(--border)] px-5 pb-3.5">
                <Pager page={currentPage} pageCount={totalPages} total={totalItems} noun="messages" pageSize={pageSize} sizes={[10, 25, 50, 100]} onPage={setCurrentPage} onPageSize={(size) => { setPageSize(size); setCurrentPage(1); }} />
              </div>
            )}
          </Panel>
        </>
      )}

      {expandedChart && (
        <Overlay label={CHART_TITLES[expandedChart]} onClose={() => setExpandedChart(null)} className="flex items-center justify-center bg-black/60 p-4">
          <Panel
            icon={Activity}
            title={CHART_TITLES[expandedChart]}
            className="max-h-[90vh] w-full max-w-4xl !overflow-y-auto shadow-2xl"
            actions={
              <>
                <Tabs label="Measure" options={MEASURES} value={activeTab} onChange={setActiveTab} />
                <button type="button" onClick={() => setExpandedChart(null)} className="fx-btn-secondary !p-2" title="Close" aria-label="Close"><X className="h-4 w-4" /></button>
              </>
            }
          >
            {expandedChart === "timeline" && renderSVGChart()}
            {expandedChart === "distribution" && renderDistributionCurve()}
            {expandedChart === "cdf" && renderCDFCurve()}
          </Panel>
        </Overlay>
      )}
    </Workspace>
  );
}
