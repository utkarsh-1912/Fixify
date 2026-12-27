'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Info,
  Trash,
  Check,
  AlertTriangle,
  LineChart,
  Briefcase,
  X,
  Search,
  Send,
  Copy,
  UploadCloud,
  ArrowBigDownDashIcon,
  ArrowBigUpDashIcon,
  Trash2,
} from 'lucide-react';
import { analyzeTicker, backtest, hitRates, walkForward, HORIZON, MIN_SAMPLE } from '@/lib/strategyEngine';
import { 
  parseFixExecutionReport, 
  calculatePortfolioPositions, 
  generateFixNewOrderSingle, 
  previewFixNewOrderSingle,
  mergeExecutions
} from '@/lib/portfolioEngine';
import { getWorkspaceSession, setWorkspaceSession, isWorkspaceSharingEnabled } from '@/lib/workspaceSession';
import Overlay from '@/components/Overlay';
import Workspace from '@/components/Workspace';
import Stats from '@/components/Stats';

// Default list of symbols to scanner
const DEFAULT_SYMBOLS = ['AAPL', 'MSFT', 'TSLA', 'NVDA', 'BTC-USD'];

/** Settings picked on earlier days, traded on later days they never saw. */
function UnseenResults({ result }) {
  if (!result) return <p className="p-6 text-center text-xs text-[var(--text-muted)]">This needs about a year of prices or more. Choose a longer history above.</p>;
  const pct = (n) => `${n > 0 ? '+' : ''}${n}%`;
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--foreground)]">
        On days it had not seen, the strategy returned <strong>{pct(result.testPct)}</strong>. Simply holding returned <strong>{pct(result.buyHoldPct)}</strong>.
      </p>
      <p className="text-xs text-[var(--text-muted)]">
        For each period, the best settings on all earlier days were chosen and then traded on that period. A good result on earlier days and a poor one afterwards means the settings only fitted the past.
        {result.trades < 20 && ` There were only ${result.trades} trades, too few to conclude much.`}
      </p>
      <div className="overflow-x-auto">
        <table className="fx-table">
          <thead><tr><th>Period</th><th>Averages</th><th>RSI limits</th><th className="text-right">Earlier days</th><th className="text-right">This period</th><th className="text-right">Holding</th><th className="text-right">Trades</th></tr></thead>
          <tbody>
            {result.rows.map((r) => (
              <tr key={r.from}>
                <td className="whitespace-nowrap">{r.from} to {r.to}</td>
                <td>{r.settings.smaShortPeriod} / {r.settings.smaLongPeriod}</td>
                <td>{r.settings.rsiOversold} / {r.settings.rsiOverbought}</td>
                <td className="text-right">{pct(r.trainPct)}</td>
                <td className={`text-right font-semibold ${r.testPct >= 0 ? 'text-ok' : 'text-bad'}`}>{pct(r.testPct)}</td>
                <td className="text-right">{pct(r.buyHoldPct)}</td>
                <td className="text-right">{r.trades}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MultiAlgoStudio() {
  // Page states
  const [symbols, setSymbols] = useState(DEFAULT_SYMBOLS);
  const [range, setRange] = useState('1y'); // long enough for the slow averages and a fair number of signals
  const [marketData, setMarketData] = useState({});
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState('');
  const [selectedSymbol, setSelectedSymbol] = useState('AAPL');
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [chartMode, setChartViewMode] = useState('price'); // price, rsi, macd, backtest
  const [hoverIndex, setHoverIndex] = useState(null);
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 });

  // Autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showRecommendations, setShowRecommendations] = useState(false);
  const searchContainerRef = useRef(null);

  // Portfolio & Execution Assistant States
  const [portfolioExecutions, setPortfolioExecutions] = useState([]);
  const [tradeActionMessage, setTradeActionMessage] = useState(null);
  const [activeTab, setActiveTab] = useState('scanner'); // 'scanner' | 'portfolio' | 'sweep'

  // FIX Trade Assistant Modal state
  const [tradeAssistantOpen, setTradeAssistantOpen] = useState(false);
  const [assistantOrderParams, setAssistantOrderParams] = useState({
    symbol: 'AAPL',
    side: 'BUY',
    qty: 100,
    price: 180.00,
    ordType: '2', // Limit
    clOrdId: '',
    senderCompId: 'TRADER_CLIENT',
    targetCompId: 'EXEC_BROKER',
    account: 'ACCT_QUANT_01',
    exDestination: 'NASDAQ',
    timeInForce: '0'
  });
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [rawExecutionReportInput, setRawExecutionReportInput] = useState('');

  // Strategy Configurations
  const [config, setConfig] = useState({
    rsiPeriod: 14,
    rsiOverbought: 70,
    rsiOversold: 30,
    smaShortPeriod: 10,
    smaLongPeriod: 30,
    bBandsPeriod: 20,
    bBandsStdDev: 2,
    macdFast: 12,
    macdSlow: 26,
    macdSignal: 9,
    activeAlgos: {
      sma: true,
      rsi: true,
      macd: true,
      bb: true
    }
  });

  // Fetch market data from server proxy
  const fetchMarketData = async (symbolList = symbols, currentRange = range) => {
    setLoading(true);
    setDataError('');
    try {
      // The API accepts at most 20 symbols per request, so larger watchlists are fetched in chunks.
      const merged = {};
      let failure = '';
      for (let i = 0; i < symbolList.length; i += 20) {
        const chunk = symbolList.slice(i, i + 20);
        const response = await fetch(`/api/market-data?symbols=${encodeURIComponent(chunk.join(','))}&range=${currentRange}`);
        const part = await response.json();
        if (part.success && part.data) Object.assign(merged, part.data);
        else failure = part.error || 'Market data request failed.';
      }
      if (failure) setDataError(failure);
      const json = { success: Object.keys(merged).length > 0, data: merged };
      if (json.success && json.data) {
        setMarketData(json.data);
        // Default selected symbol if current one is not in the list
        if (!symbolList.includes(selectedSymbol)) {
          setSelectedSymbol(symbolList[0] || '');
        }
      }
    } catch (e) {
      console.error("Failed to load market data", e);
      setDataError('Could not reach the market data service.');
    } finally {
      setLoading(false);
    }
  };

  // Autocomplete debounce logic
  useEffect(() => {
    if (!searchQuery.trim()) {
      setRecommendations([]);
      return;
    }

    const delayDebounce = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(`/api/market-data?q=${encodeURIComponent(searchQuery)}`);
        const json = await res.json();
        if (json.success && json.data) {
          setRecommendations(json.data);
        }
      } catch (err) {
        console.warn("Search autocomplete fetch failed", err);
      } finally {
        setSearchLoading(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounce);
  }, [searchQuery]);

  // Handle click outside to close recommendations dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowRecommendations(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load configuration & paper portfolio on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedConfig = localStorage.getItem('fixify-algo-config');
      if (savedConfig) {
        setConfig(JSON.parse(savedConfig));
      }
      const savedSymbols = localStorage.getItem('fixify-algo-symbols');
      if (savedSymbols) {
        setSymbols(JSON.parse(savedSymbols));
      }
    } catch (e) {
      console.warn("Failed to restore state from local storage", e);
    }
  }, []);

  // Sync state to localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('fixify-algo-config', JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('fixify-algo-symbols', JSON.stringify(symbols));
  }, [symbols]);

  // Initial trigger fetch
  useEffect(() => {
    fetchMarketData(symbols, range);
  }, [range]);

  // Select recommendation from autocomplete dropdown
  const handleSelectRecommendation = (item) => {
    const symbol = item.symbol.toUpperCase();
    setShowRecommendations(false);
    setSearchQuery('');
    setRecommendations([]);

    if (symbols.includes(symbol)) {
      setSelectedSymbol(symbol);
      return;
    }

    const updated = [...symbols, symbol];
    setSymbols(updated);
    setSelectedSymbol(symbol);
    fetchMarketData(updated, range);
  };

  // Remove symbol from list
  const handleRemoveSymbol = (symbolToRemove) => {
    const updated = symbols.filter(s => s !== symbolToRemove);
    setSymbols(updated);
    if (selectedSymbol === symbolToRemove) {
      setSelectedSymbol(updated[0] || '');
    }
    fetchMarketData(updated, range);
  };

  // Calculate indicator details for all symbols dynamically
  const analyzedResults = useMemo(() => {
    const results = {};
    Object.keys(marketData).forEach(symbol => {
      const symbolInfo = marketData[symbol];
      if (symbolInfo && symbolInfo.history && symbolInfo.history.length > 0) {
        results[symbol] = {
          ...symbolInfo,
          signals: analyzeTicker(symbolInfo.history, config),
          backtest: backtest(symbolInfo.history, config)
        };
      }
    });
    return results;
  }, [marketData, config]);

  // How often past signals were right, over every watched symbol with real prices.
  const pastHits = useMemo(
    () => hitRates(Object.values(marketData).filter((d) => d?.history?.length && !d.isMock).map((d) => d.history), config),
    [marketData, config]
  );

  // Fetch quote summaries
  const signalsSummary = useMemo(() => {
    let buyCount = 0;
    let sellCount = 0;
    let holdCount = 0;

    Object.keys(analyzedResults).forEach(symbol => {
      const sentiment = analyzedResults[symbol]?.signals?.sentiment || 'HOLD';
      if (sentiment.includes('BUY')) buyCount++;
      else if (sentiment.includes('SELL')) sellCount++;
      else holdCount++;
    });

    return { buyCount, sellCount, holdCount };
  }, [analyzedResults]);

  // Restore portfolio executions from cache on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const cached = localStorage.getItem('fixify-portfolio-executions');
      if (cached) {
        setPortfolioExecutions(JSON.parse(cached));
      }
    } catch (e) {}
  }, []);

  // Compute live portfolio metrics and positions
  const portfolioData = useMemo(() => {
    return calculatePortfolioPositions(portfolioExecutions, analyzedResults);
  }, [portfolioExecutions, analyzedResults]);

  // Open FIX Execution Assistant Modal pre-filled with ticker signal
  const handleOpenFixTradeAssistant = (symbol, action, price) => {
    const isBuy = action.includes('BUY');
    const autoClOrdId = `CL_${symbol}_${Date.now().toString().slice(-6)}`;
    setAssistantOrderParams({
      symbol,
      side: isBuy ? 'BUY' : 'SELL',
      qty: 100,
      price: price || 150.00,
      ordType: '2',
      clOrdId: autoClOrdId,
      senderCompId: 'TRADER_CLIENT',
      targetCompId: 'EXEC_BROKER',
      account: 'ACCT_QUANT_01',
      exDestination: 'NASDAQ',
      timeInForce: '0'
    });
    setTradeAssistantOpen(true);
  };

  // Dispatch / Confirm generated FIX 35=D order
  const handleDispatchFixOrder = (simulateFill = true) => {
    const generatedPayload = previewFixNewOrderSingle(assistantOrderParams);
    if (!generatedPayload.ok) {
      setTradeActionMessage({ type: 'error', text: `Cannot build order: ${generatedPayload.error}` });
      setTimeout(() => setTradeActionMessage(null), 5000);
      return;
    }

    // Copy to clipboard
    try {
      navigator.clipboard.writeText(generatedPayload.pipeMessage);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2500);
    } catch (e) {}

    // Dispatch to Workspace Session if enabled
    if (isWorkspaceSharingEnabled()) {
      setWorkspaceSession({ rawText: generatedPayload.pipeMessage, source: 'multi-algo-assistant' });
    }

    // Optionally record a simulated broker execution fill into portfolio ledger
    if (simulateFill) {
      const mockExec = {
        id: `EXEC_${Date.now()}`,
        execId: `EXEC_${Date.now()}`,
        orderId: `ORD_${Date.now().toString().slice(-6)}`,
        clOrdId: assistantOrderParams.clOrdId,
        symbol: assistantOrderParams.symbol,
        side: assistantOrderParams.side,
        lastPx: parseFloat(assistantOrderParams.price),
        lastQty: parseFloat(assistantOrderParams.qty),
        avgPx: parseFloat(assistantOrderParams.price),
        cumQty: parseFloat(assistantOrderParams.qty),
        execType: 'F',
        ordStatus: '2',
        timestamp: new Date().toLocaleTimeString(),
        rawText: `8=FIX.4.4|35=8|49=${assistantOrderParams.targetCompId}|56=${assistantOrderParams.senderCompId}|11=${assistantOrderParams.clOrdId}|17=EXEC_${Date.now()}|150=F|39=2|55=${assistantOrderParams.symbol}|54=${assistantOrderParams.side === 'BUY' ? '1' : '2'}|38=${assistantOrderParams.qty}|32=${assistantOrderParams.qty}|31=${assistantOrderParams.price}|`
      };

      const updated = mergeExecutions(portfolioExecutions, [mockExec]).merged;
      setPortfolioExecutions(updated);
      localStorage.setItem('fixify-portfolio-executions', JSON.stringify(updated));
    }

    setTradeActionMessage({
      type: 'success',
      text: `FIX Order Payload 35=D generated for ${assistantOrderParams.symbol} (${assistantOrderParams.side} ${assistantOrderParams.qty} @ $${assistantOrderParams.price}) and copied to clipboard!`
    });
    setTradeAssistantOpen(false);
    setTimeout(() => setTradeActionMessage(null), 5000);
  };

  // Ingest raw 35=8 Execution Reports into portfolio
  const handleImportExecutionReport = () => {
    if (!rawExecutionReportInput.trim()) return;
    const lines = rawExecutionReportInput.split(/\r?\n/).filter(Boolean);
    const newExecs = [];

    lines.forEach(line => {
      const parsed = parseFixExecutionReport(line);
      if (parsed) newExecs.push(parsed);
    });

    const { merged: updated, added: count, duplicates } = mergeExecutions(portfolioExecutions, newExecs);
    if (count > 0) {
      setPortfolioExecutions(updated);
      localStorage.setItem('fixify-portfolio-executions', JSON.stringify(updated));
      setRawExecutionReportInput('');
      setTradeActionMessage({
        type: 'success',
        text: `Ingested ${count} fill(s) into the Portfolio Ledger${duplicates ? ` (${duplicates} duplicate ExecID(s) skipped)` : ''}.`
      });
      setTimeout(() => setTradeActionMessage(null), 4000);
    } else {
      alert(newExecs.length ? "All fills in that input were already in the ledger (same ExecID)." : "No fill Execution Reports (35=8 with ExecType F/1/2) found in input.");
    }
  };

  // Clear Portfolio Ledger
  const handleClearPortfolio = () => {
    if (confirm("Are you sure you want to clear all recorded execution reports and active portfolio positions?")) {
      setPortfolioExecutions([]);
      localStorage.removeItem('fixify-portfolio-executions');
    }
  };

  // Selected Ticker Details
  const selectedDetails = analyzedResults[selectedSymbol];
  const unseen = useMemo(
    () => (chartMode === 'unseen' && selectedDetails ? walkForward(selectedDetails.history, config) : null),
    [chartMode, selectedDetails, config]
  );

  // SVG Chart Plotting Helper
  const chartProps = useMemo(() => {
    if (!selectedDetails || !selectedDetails.history || selectedDetails.history.length === 0) return null;

    const history = selectedDetails.history;
    const len = history.length;

    // Dimensions
    const width = 800;
    const height = 300;
    const paddingLeft = 60;
    const paddingRight = 20;
    const paddingTop = 20;
    const paddingBottom = 40;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;

    // Extents
    const closePrices = (history || []).map(h => h.close);
    let allPrices = [...closePrices];

    // Overlay plan targets (SL / TP / Entry Range) in extents to prevent clipping
    if (selectedDetails.signals?.recommendation) {
      const rec = selectedDetails.signals.recommendation;
      allPrices.push(rec.sl, rec.tp, rec.entryMin, rec.entryMax);
    }

    // BB boundaries
    if (config.activeAlgos.bb && selectedDetails.signals?.historyArrays?.bb) {
      const { upper = [], lower = [] } = selectedDetails.signals.historyArrays.bb;
      allPrices = allPrices.concat(upper.filter(x => x !== null), lower.filter(x => x !== null));
    }
    // SMA boundaries
    if (config.activeAlgos.sma && selectedDetails.signals?.historyArrays?.smaShort) {
      const { smaShort = [], smaLong = [] } = selectedDetails.signals.historyArrays;
      allPrices = allPrices.concat(smaShort.filter(x => x !== null), smaLong.filter(x => x !== null));
    }

    const minPrice = allPrices.length > 0 ? Math.min(...allPrices) * 0.995 : 0;
    const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) * 1.005 : 100;

    // Coordinate Mappers
    const getX = (index) => paddingLeft + (index / Math.max(1, len - 1)) * plotWidth;
    const getY = (price) => height - paddingBottom - ((price - minPrice) / Math.max(0.0001, maxPrice - minPrice)) * plotHeight;

    // Price path points & shaded gradient area points
    const pricePoints = (history || []).map((h, i) => `${getX(i)},${getY(h.close)}`).join(' ');
    const areaPoints = history && history.length > 0 ? [
      `${paddingLeft},${height - paddingBottom}`,
      ...(history.map((h, i) => `${getX(i)},${getY(h.close)}`)),
      `${width - paddingRight},${height - paddingBottom}`
    ].join(' ') : '';

    // SMA paths
    let smaShortPoints = '';
    let smaLongPoints = '';
    if (config.activeAlgos.sma && selectedDetails.signals?.historyArrays?.smaShort) {
      const { smaShort = [], smaLong = [] } = selectedDetails.signals.historyArrays;
      smaShortPoints = smaShort
        .map((val, i) => val !== null ? `${getX(i)},${getY(val)}` : '')
        .filter(Boolean)
        .join(' ');
      smaLongPoints = smaLong
        .map((val, i) => val !== null ? `${getX(i)},${getY(val)}` : '')
        .filter(Boolean)
        .join(' ');
    }

    // Bollinger Bands Shaded Area & lines
    let bbArea = '';
    let bbUpperPoints = '';
    let bbLowerPoints = '';
    let bbMiddlePoints = '';
    if (config.activeAlgos.bb && selectedDetails.signals?.historyArrays?.bb) {
      const { upper = [], lower = [], middle = [] } = selectedDetails.signals.historyArrays.bb;
      const upperCoords = upper.map((val, i) => val !== null ? [getX(i), getY(val)] : null).filter(Boolean);
      const lowerCoords = lower.map((val, i) => val !== null ? [getX(i), getY(val)] : null).filter(Boolean);
      bbMiddlePoints = middle.map((val, i) => val !== null ? `${getX(i)},${getY(val)}` : '').filter(Boolean).join(' ');
      
      bbUpperPoints = upperCoords.map(c => `${c[0]},${c[1]}`).join(' ');
      bbLowerPoints = lowerCoords.map(c => `${c[0]},${c[1]}`).join(' ');

      if (upperCoords.length > 0 && lowerCoords.length > 0) {
        const areaPts = [
          ...upperCoords.map(c => `${c[0]},${c[1]}`),
          ...[...lowerCoords].reverse().map(c => `${c[0]},${c[1]}`)
        ].join(' ');
        bbArea = areaPts;
      }
    }

    // RSI sub-chart coordinate mapper (RSI ranges 0 to 100)
    const getRsiY = (rsiVal) => height - paddingBottom - (rsiVal / 100) * plotHeight;
    let rsiPoints = '';
    if (selectedDetails.signals?.historyArrays?.rsi) {
      rsiPoints = (selectedDetails.signals.historyArrays.rsi || [])
        .map((val, i) => val !== null ? `${getX(i)},${getRsiY(val)}` : '')
        .filter(Boolean)
        .join(' ');
    }

    // MACD sub-chart mapper
    let macdPoints = '';
    let signalPoints = '';
    let macdHistBars = [];
    if (selectedDetails.signals?.historyArrays?.macd) {
      const { macdLine = [], signalLine = [], histogram = [] } = selectedDetails.signals.historyArrays.macd;
      const validMacds = macdLine.filter(x => x !== null);
      const validSignals = signalLine.filter(x => x !== null);
      const maxMacdVal = Math.max(...validMacds, ...validSignals, 0.01) * 1.1;
      const minMacdVal = Math.min(...validMacds, ...validSignals, -0.01) * 1.1;
      
      const getMacdY = (val) => height - paddingBottom - ((val - minMacdVal) / Math.max(0.0001, maxMacdVal - minMacdVal)) * plotHeight;

      macdPoints = macdLine
        .map((val, i) => val !== null ? `${getX(i)},${getMacdY(val)}` : '')
        .filter(Boolean)
        .join(' ');
      signalPoints = signalLine
        .map((val, i) => val !== null ? `${getX(i)},${getMacdY(val)}` : '')
        .filter(Boolean)
        .join(' ');

      histogram.forEach((val, i) => {
        if (val !== null) {
          const yZero = getMacdY(0);
          const yVal = getMacdY(val);
          macdHistBars.push({
            x: getX(i) - 2,
            y: Math.min(yZero, yVal),
            w: 4,
            h: Math.abs(yZero - yVal),
            positive: val >= 0
          });
        }
      });
    }

    // Signal Annotation markers: Buy/Sell entry points
    const signalMarkers = [];
    if (selectedDetails.signals?.historyArrays) {
      const { smaShort = [], smaLong = [], rsi = [] } = selectedDetails.signals.historyArrays;
      for (let i = 1; i < len; i++) {
        const px = history[i]?.close || 0;
        const xPos = getX(i);
        const yPos = getY(px);

        // RSI crossovers
        if (rsi[i] !== null && rsi[i-1] !== null) {
          if (rsi[i-1] > config.rsiOversold && rsi[i] <= config.rsiOversold) {
            signalMarkers.push({ index: i, x: xPos, y: yPos, type: 'BUY', label: 'RSI Oversold' });
          } else if (rsi[i-1] < config.rsiOverbought && rsi[i] >= config.rsiOverbought) {
            signalMarkers.push({ index: i, x: xPos, y: yPos, type: 'SELL', label: 'RSI Overbought' });
          }
        }
        // SMA crossovers
        if (smaShort[i] !== null && smaLong[i] !== null && smaShort[i-1] !== null && smaLong[i-1] !== null) {
          if (smaShort[i-1] <= smaLong[i-1] && smaShort[i] > smaLong[i]) {
            signalMarkers.push({ index: i, x: xPos, y: yPos, type: 'BUY', label: 'SMA Golden Cross' });
          } else if (smaShort[i-1] >= smaLong[i-1] && smaShort[i] < smaLong[i]) {
            signalMarkers.push({ index: i, x: xPos, y: yPos, type: 'SELL', label: 'SMA Death Cross' });
          }
        }
      }
    }

    // Generate X Grid Ticks (time series date labels)
    const xGridTicks = [];
    const tickStep = Math.max(1, Math.floor(len / 6));
    for (let i = 0; i < len; i += tickStep) {
      if (history[i]) {
        xGridTicks.push({
          x: getX(i),
          date: history[i].date
        });
      }
    }

    return {
      width,
      height,
      paddingLeft,
      paddingRight,
      paddingTop,
      paddingBottom,
      plotWidth,
      plotHeight,
      minPrice,
      maxPrice,
      getX,
      getY,
      getRsiY,
      pricePoints,
      areaPoints,
      points: pricePoints,
      smaShortPoints,
      smaLongPoints,
      bbArea,
      bbUpperPoints,
      bbLowerPoints,
      bbMiddlePoints,
      rsiPoints,
      macdPoints,
      signalPoints,
      macdHistBars,
      signalMarkers,
      xGridTicks,
      history
    };
  }, [selectedDetails, config]);

  // Handle chart hover interactions
  const handleMouseMove = (e) => {
    if (!chartProps) return;
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    
    const relativeX = clientX - chartProps.paddingLeft;
    if (relativeX < 0 || relativeX > chartProps.plotWidth) {
      setHoverIndex(null);
      return;
    }

    const pct = relativeX / chartProps.plotWidth;
    const index = Math.round(pct * (chartProps.history.length - 1));
    if (index >= 0 && index < chartProps.history.length) {
      setHoverIndex(index);
      setHoverPos({
        x: chartProps.getX(index),
        y: e.clientY - rect.top - 15
      });
    }
  };

  // Config adjustments handlers
  const handleConfigChange = (key, value) => {
    setConfig(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const handleToggleAlgo = (algoKey) => {
    setConfig(prev => ({
      ...prev,
      activeAlgos: {
        ...prev.activeAlgos,
        [algoKey]: !prev.activeAlgos[algoKey]
      }
    }));
  };

  // Calculate stats for paper trading open items
  const openPortfolioStats = useMemo(() => {
    const val = portfolioData?.totalPortfolioValue || 0;
    const pnl = portfolioData?.totalPnL || 0;
    return {
      currentValue: val,
      totalPnl: pnl,
      pnlPercent: val > 0 
        ? parseFloat(((pnl / val) * 100).toFixed(2)) 
        : 0
    };
  }, [portfolioData]);

  const hitText = (sentiment = 'HOLD', isMock) => {
    if (isMock || sentiment === 'HOLD') return '–';
    const past = pastHits[sentiment.includes('BUY') ? 'BUY' : 'SELL'];
    if (past.rate === null) return <span title={`At least ${MIN_SAMPLE} past signals are needed`}>Only {past.count} signals</span>;
    return <span title={`Right ${past.hits} of ${past.count} times. Likely range: ${past.low}% to ${past.high}%`}>{past.rate}% of {past.count}</span>;
  };

  const mockSymbols = Object.values(marketData).filter((d) => d && d.isMock).map((d) => d.symbol);

  return (
    <Workspace
      id="algo"
      icon={LineChart} title="Multi-Algo Trade Studio" description="Scan markets with SMA cross, RSI, MACD, and Bollinger strategies concurrently. Execute simulated trades and track performance." onInfo={() => setInfoModalOpen(true)}
      actions={<>
<div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="flex-1 sm:flex-none px-3 py-1.5 border rounded-xl text-xs font-semibold cursor-pointer outline-none transition-colors focus:border-[var(--primary)]"
            style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
          >
            <option value="1mo">1 Month History</option>
            <option value="3mo">3 Months History</option>
            <option value="6mo">6 Months History</option>
            <option value="1y">1 Year History</option>
            <option value="2y">2 Years History</option>
            <option value="5y">5 Years History</option>
          </select>
          <button
            onClick={() => fetchMarketData(symbols, range)}
            className="fx-btn-secondary shrink-0"
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Scan Updates</span>
          </button>
        </div>
      </>}
      left={<>
          {/* Symbols Search & Autocomplete */}
          <div className="p-5 rounded-xl border space-y-4" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <h2 className="fx-section-label border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              Symbol Scanner List
            </h2>
            
            {/* Search Input Box */}
            <div ref={searchContainerRef} className="relative">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  placeholder="Search & Add Ticker..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowRecommendations(true);
                  }}
                  onFocus={() => setShowRecommendations(true)}
                  className="w-full pl-9 pr-4 py-1.5 text-xs font-mono rounded-xl outline-none border focus:border-[var(--primary)]"
                  style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                />
              </div>

              {/* Recommendations Dropdown */}
              {showRecommendations && (searchQuery.trim() !== '') && (
                <div
                  className="absolute left-0 right-0 mt-1.5 rounded-xl border shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-[var(--border)]"
                  style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
                >
                  {searchLoading ? (
                    <div className="p-3 text-xs font-mono text-[var(--text-muted)] text-center flex items-center justify-center gap-2">
                      <RefreshCw className="h-3 w-3 animate-spin text-[var(--primary)]" />
                      <span>Fetching ticker matches...</span>
                    </div>
                  ) : recommendations.length === 0 ? (
                    <div className="p-3 text-xs font-mono text-[var(--text-muted)] text-center">
                      No matching tickers found
                    </div>
                  ) : (
                    recommendations.map((item) => (
                      <div
                        key={item.symbol}
                        onClick={() => handleSelectRecommendation(item)}
                        className="p-2.5 text-left hover:bg-[var(--primary-faint)]/40 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-xs" style={{ color: 'var(--foreground)' }}>{item.symbol}</span>
                          <span className="text-xs font-mono font-bold px-1 py-0.2 rounded bg-[var(--card-hover)] text-[var(--text-muted)] uppercase">
                            {item.type}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] truncate">{item.name}</div>
                        <div className="text-xs text-[var(--text-muted)] font-mono mt-0.5">{item.exchange} Exchange</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Configured Tickers list */}
            <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
              {symbols.map(sym => (
                <div
                  key={sym}
                  onClick={() => setSelectedSymbol(sym)}
                  className={`flex items-center justify-between p-2 rounded-xl text-xs font-mono cursor-pointer transition-colors border ${selectedSymbol === sym ? 'bg-[var(--primary-faint)] border-[var(--primary-border)]' : 'hover:bg-[var(--background)] border-transparent'}`}
                  style={{ color: 'var(--foreground)' }}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-bold">{sym}</span>
                    {analyzedResults[sym]?.signals?.sentiment && (
                      <span className={`text-xs px-1.5 py-0.5 rounded font-bold ${
                        (analyzedResults[sym].signals.sentiment || '').includes('BUY') ? 'bg-ok/10 text-ok' :
                        (analyzedResults[sym].signals.sentiment || '').includes('SELL') ? 'bg-bad/10 text-bad' : 'bg-[var(--card-hover)] text-[var(--text-muted)]'
                      }`}>
                        {analyzedResults[sym].signals.sentiment}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveSymbol(sym);
                    }}
                    className="p-1 text-[var(--text-muted)] hover:text-bad transition-colors cursor-pointer"
                  >
                    <Trash className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Strategies Checkbox Config */}
          <div className="p-5 rounded-xl border space-y-4" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <h2 className="fx-section-label border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              Active Algorithms
            </h2>
            <div className="space-y-3">
              <label className="flex items-center justify-between text-xs cursor-pointer select-none">
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>SMA Crossover</span>
                <input
                  type="checkbox"
                  checked={config.activeAlgos.sma}
                  onChange={() => handleToggleAlgo('sma')}
                  className="rounded accent-[var(--primary)] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer select-none">
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>RSI Technicals</span>
                <input
                  type="checkbox"
                  checked={config.activeAlgos.rsi}
                  onChange={() => handleToggleAlgo('rsi')}
                  className="rounded accent-[var(--primary)] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer select-none">
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>MACD Oscillator</span>
                <input
                  type="checkbox"
                  checked={config.activeAlgos.macd}
                  onChange={() => handleToggleAlgo('macd')}
                  className="rounded accent-[var(--primary)] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer select-none">
                <span className="font-semibold" style={{ color: 'var(--foreground)' }}>Bollinger Bands</span>
                <input
                  type="checkbox"
                  checked={config.activeAlgos.bb}
                  onChange={() => handleToggleAlgo('bb')}
                  className="rounded accent-[var(--primary)] cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Strategy parameters adjustment */}
          <div className="p-5 rounded-xl border space-y-4" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <h2 className="fx-section-label border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              Parameter Adjustments
            </h2>
            <div className="space-y-4">
              
              {/* RSI Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-[var(--text-muted)]">
                  <span>RSI Limit (Oversold)</span>
                  <span className="font-mono text-[var(--foreground)]">{config.rsiOversold}</span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="45"
                  value={config.rsiOversold}
                  onChange={(e) => handleConfigChange('rsiOversold', parseInt(e.target.value))}
                  className="w-full h-1 bg-[var(--card-hover)] rounded-lg appearance-none cursor-pointer accent-[var(--primary)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-[var(--text-muted)]">
                  <span>RSI Limit (Overbought)</span>
                  <span className="font-mono text-[var(--foreground)]">{config.rsiOverbought}</span>
                </div>
                <input
                  type="range"
                  min="55"
                  max="85"
                  value={config.rsiOverbought}
                  onChange={(e) => handleConfigChange('rsiOverbought', parseInt(e.target.value))}
                  className="w-full h-1 bg-[var(--card-hover)] rounded-lg appearance-none cursor-pointer accent-[var(--primary)]"
                />
              </div>

              {/* SMA lengths */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider block">SMA Short</label>
                  <input
                    type="number"
                    min="5"
                    max="20"
                    value={config.smaShortPeriod}
                    onChange={(e) => handleConfigChange('smaShortPeriod', parseInt(e.target.value) || 10)}
                    className="w-full px-2.5 py-1 text-xs border rounded-lg font-mono outline-none focus:border-[var(--primary)]"
                    style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider block">SMA Long</label>
                  <input
                    type="number"
                    min="25"
                    max="60"
                    value={config.smaLongPeriod}
                    onChange={(e) => handleConfigChange('smaLongPeriod', parseInt(e.target.value) || 30)}
                    className="w-full px-2.5 py-1 text-xs border rounded-lg font-mono outline-none focus:border-[var(--primary)]"
                    style={{ background: 'var(--background)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="trading-cost" className="text-xs font-semibold text-[var(--text-muted)] block">Slippage per trade side (0.01% steps)</label>
                <input
                  id="trading-cost"
                  type="number"
                  min="0"
                  max="100"
                  value={config.slippageBps ?? 5}
                  onChange={(e) => handleConfigChange('slippageBps', Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="fx-input w-full"
                />
              </div>

              {/* BB stdDev */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-[var(--text-muted)]">
                  <span>BB Standard Deviation</span>
                  <span className="font-mono text-[var(--foreground)]">{config.bBandsStdDev}σ</span>
                </div>
                <input
                  type="range"
                  min="1.5"
                  max="3.0"
                  step="0.1"
                  value={config.bBandsStdDev}
                  onChange={(e) => handleConfigChange('bBandsStdDev', parseFloat(e.target.value))}
                  className="w-full h-1 bg-[var(--card-hover)] rounded-lg appearance-none cursor-pointer accent-[var(--primary)]"
                />
              </div>

            </div>
          </div>
      </>}
      leftTitle="Scanner" leftWidth={300}
    >

      {/* Data-quality banners: simulated prices must never pass for live quotes */}
      {mockSymbols.length > 0 && (
        <div role="alert" className="p-3 rounded-xl border text-xs font-sans" style={{ background: 'color-mix(in srgb, var(--warn) 8%, transparent)', borderColor: 'color-mix(in srgb, var(--warn) 35%, transparent)', color: 'var(--warn)' }}>
          <strong>Simulated prices:</strong> live data was unavailable for {mockSymbols.join(', ')}. Signals, backtests and the
          order assistant for these symbols run on generated data and must not be used for trading decisions.
        </div>
      )}
      {dataError && (
        <div role="status" className="p-3 rounded-xl border text-xs font-sans" style={{ background: 'color-mix(in srgb, var(--bad) 8%, transparent)', borderColor: 'color-mix(in srgb, var(--bad) 35%, transparent)', color: 'var(--bad)' }}>
          {dataError}
        </div>
      )}

      {tradeActionMessage && (
        <div
          className="p-3.5 rounded-xl border flex items-center gap-2.5 text-xs animate-in slide-in-from-top-4 duration-300"
          style={{
            background: 'color-mix(in srgb, var(--ok) 8%, transparent)',
            borderColor: 'color-mix(in srgb, var(--ok) 30%, transparent)',
            color: 'var(--ok)'
          }}
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{tradeActionMessage.text}</span>
        </div>
      )}

      {/* Top Overview Cards */}
      <Stats
        items={[
          { label: 'Buy signals', value: signalsSummary.buyCount },
          { label: 'Sell signals', value: signalsSummary.sellCount },
          { label: 'Neutral (hold)', value: signalsSummary.holdCount },
          { label: `Simulated P&L (${openPortfolioStats.pnlPercent}%)`, value: `${openPortfolioStats.totalPnl >= 0 ? '+' : ''}$${openPortfolioStats.totalPnl.toLocaleString()}`, tone: openPortfolioStats.totalPnl >= 0 ? 'ok' : 'bad' },
        ]}
      />

      <div>

        {/* Right Column: Trading Cockpit & Charts */}
        <div className="space-y-4">
          
          {/* Main Tickers matrix table */}
          <div className="rounded-xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)', background: 'var(--background)' }}>
              <h2 className="fx-section-label">
                Market Signals Matrix
              </h2>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                Click any symbol row below to load detailed technical chart overlays
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="fx-table">
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">24H Change</th>
                    <th className="text-center">Sentiment Signal</th>
                    <th className="text-center" title={`How often past signals like this one were right ${HORIZON} trading days later, after costs`}>Past hit rate</th>
                    <th className="text-center">Algo Votes (SMA / RSI / MACD / BB)</th>
                    <th className="text-right">Entry Range</th>
                    <th className="text-right">Target (SL / TP)</th>
                  </tr>
                </thead>
                <tbody style={{ color: 'var(--foreground)' }}>
                  {symbols.map(sym => {
                    const data = analyzedResults[sym];
                    if (!data) {
                      return (
                        <tr key={sym}>
                          <td className="font-bold">{sym}</td>
                          <td colSpan="7" className="p-3 text-[var(--text-muted)] text-center">Loading market data...</td>
                        </tr>
                      );
                    }

                    const sig = data.signals || {};
                    const rec = sig.recommendation || { entryMin: 0, entryMax: 0, sl: 0, tp: 0 };
                    const changeColor = (data.changePercent || 0) >= 0 ? 'text-ok' : 'text-bad';

                    // Form vote bullets color dots
                    const getVoteDot = (algoKey) => {
                      if (!config.activeAlgos[algoKey]) return <span className="h-2 w-2 rounded-full bg-[var(--border)]" title={`${algoKey} disabled`} />;
                      const vote = sig.signals?.[algoKey];
                      if (!vote || vote.action === 'HOLD') return <span className="h-2 w-2 rounded-full bg-[var(--border)]" title={`${algoKey}: Hold`} />;
                      return vote.action === 'BUY' 
                        ? <span className="h-2 w-2 rounded-full bg-ok animate-pulse" title={`${algoKey}: ${vote.detail}`} />
                        : <span className="h-2 w-2 rounded-full bg-bad animate-pulse" title={`${algoKey}: ${vote.detail}`} />;
                    };

                    return (
                      <tr
                        key={sym}
                        onClick={() => setSelectedSymbol(sym)}
                        className={`text-xs cursor-pointer hover:bg-[var(--card-hover)] transition-colors ${selectedSymbol === sym ? 'bg-[var(--primary-faint)]/50 font-semibold' : ''}`}
                      >
                        <td>
                          <div className="font-mono font-bold">{sym}</div>
                          <div className="text-xs text-[var(--text-muted)] truncate max-w-[130px]">{data.name}</div>
                        </td>
                        <td className="text-right font-bold">
                          ${(data.price || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className={`text-right ${changeColor}`}>
                          {(data.changePercent || 0) >= 0 ? '+' : ''}{(data.changePercent || 0).toFixed(2)}%
                        </td>
                        <td className="text-center">
                          <span className={`px-2 py-0.5 rounded font-mono font-bold text-xs ${
                            sig.sentiment === 'STRONG BUY' ? 'bg-ok text-[var(--background)]' :
                            sig.sentiment === 'BUY' ? 'bg-ok/10 text-ok border border-ok/30' :
                            sig.sentiment === 'STRONG SELL' ? 'bg-bad text-[var(--background)]' :
                            sig.sentiment === 'SELL' ? 'bg-bad/10 text-bad border border-bad/30' :
                            'bg-[var(--card-hover)] text-[var(--text-muted)]'
                          }`}>
                            {sig.tooShort ? 'TOO LITTLE DATA' : sig.sentiment || 'HOLD'}
                          </span>
                        </td>
                        <td className="text-center whitespace-nowrap">{hitText(sig.sentiment, data.isMock)}</td>
                        <td>
                          <div className="flex items-center justify-center gap-3">
                            {getVoteDot('sma')}
                            {getVoteDot('rsi')}
                            {getVoteDot('macd')}
                            {getVoteDot('bb')}
                          </div>
                        </td>
                        <td className="text-right text-[var(--text-muted)]">
                          ${rec.entryMin} - ${rec.entryMax}
                        </td>
                        <td className="text-right">
                          <span className="text-bad font-semibold">${rec.sl}</span>
                          <span className="text-[var(--text-muted)] mx-1">/</span>
                          <span className="text-ok font-semibold">${rec.tp}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Interactive SVG Chart or Backtest Panel */}
          {selectedDetails && chartProps ? (
            <div className="p-5 rounded-xl border space-y-4" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
              
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center gap-3">
                  <div className="font-mono text-base font-bold text-[var(--foreground)]">{selectedSymbol}</div>
                  <div className="text-xs text-[var(--text-muted)] truncate max-w-[200px]">{selectedDetails.name}</div>
                  <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-[var(--card-hover)] text-[var(--text-muted)]">
                    {selectedDetails.isMock ? 'Simulated Feed' : 'Live Yahoo Feed'}
                  </span>
                </div>

                {/* Subchart View Modes */}
                <div className="fx-tab-group flex items-center overflow-x-auto max-w-full pb-1 scrollbar-none shrink-0">
                  <button
                    onClick={() => setChartViewMode('price')}
                    className={`fx-tab text-xs font-bold uppercase tracking-wider shrink-0${chartMode === 'price' ? ' active' : ''}`}
                  >
                    Overlay Price
                  </button>
                  <button
                    onClick={() => setChartViewMode('rsi')}
                    className={`fx-tab text-xs font-bold uppercase tracking-wider shrink-0${chartMode === 'rsi' ? ' active' : ''}`}
                  >
                    RSI Wave
                  </button>
                  <button
                    onClick={() => setChartViewMode('macd')}
                    className={`fx-tab text-xs font-bold uppercase tracking-wider shrink-0${chartMode === 'macd' ? ' active' : ''}`}
                  >
                    MACD Bars
                  </button>
                  <button
                    onClick={() => setChartViewMode('backtest')}
                    className={`fx-tab text-xs font-bold uppercase tracking-wider shrink-0${chartMode === 'backtest' ? ' active' : ''}`}
                  >
                    Backtest Report
                  </button>
                  <button
                    onClick={() => setChartViewMode('unseen')}
                    className={`fx-tab text-xs font-bold uppercase tracking-wider shrink-0${chartMode === 'unseen' ? ' active' : ''}`}
                  >
                    Unseen data
                  </button>
                </div>
              </div>

              {chartMode === 'unseen' && <UnseenResults result={unseen} />}
              {/* Conditionally render chart vs backtesting report details */}
              {chartMode === 'unseen' ? null : chartMode === 'backtest' ? (
                /* BACKTEST REPORT VIEW */
                <div className="space-y-5 animate-in fade-in duration-150">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] text-center">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Total Simulated Trades</div>
                      <div className="text-lg font-mono font-bold" style={{ color: 'var(--foreground)' }}>
                        {selectedDetails.backtest?.totalTrades || 0}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] text-center">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Win Rate</div>
                      <div className="text-lg font-mono font-bold text-ok">
                        {selectedDetails.backtest?.winRate || 0}%
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] text-center">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Profit Factor</div>
                      <div className="text-lg font-mono font-bold text-blue-400">
                        {selectedDetails.backtest?.profitFactor === Infinity ? 'No losses' : selectedDetails.backtest?.profitFactor || 0}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] text-center">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Net Profit / Loss</div>
                      <div className={`text-lg font-mono font-bold ${(selectedDetails.backtest?.netProfit || 0) >= 0 ? 'text-ok' : 'text-bad'}`}>
                        {(selectedDetails.backtest?.netProfit || 0) >= 0 ? '+' : ''}${(selectedDetails.backtest?.netProfit || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--text-muted)]">
                    Return {selectedDetails.backtest.returnPct}%, against {selectedDetails.backtest.buyHoldPct}% for simply holding over the same {selectedDetails.backtest.days} days.
                    Largest fall from a high: {selectedDetails.backtest.maxDrawdownPct}%. Each signal trades at the next day&apos;s open, with trading costs included.
                  </p>

                  {/* Backtest trades list */}
                  <div className="border border-[var(--border)] rounded-xl overflow-hidden">
                    <div className="p-3 bg-[var(--background)] border-b border-[var(--border)] fx-section-label">
                      Simulated Trades Chronology (Starting Capital: $10,000)
                    </div>
                    <div className="max-h-52 overflow-y-auto">
                      {(!selectedDetails?.backtest?.trades || selectedDetails.backtest.trades.length === 0) ? (
                        <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                          No trades triggered under the active parameter settings.
                        </div>
                      ) : (
                        <table className="fx-table">
                          <thead>
                            <tr>
                              <th>Type</th>
                              <th>Entry Date</th>
                              <th className="text-right">Entry Price</th>
                              <th>Exit Date</th>
                              <th className="text-right">Exit Price</th>
                              <th className="text-right">P&amp;L</th>
                              <th>Trigger Outcome</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(selectedDetails?.backtest?.trades || []).map((t, idx) => (
                              <tr key={idx}>
                                <td>
                                  <span className={`px-1 py-0.2 rounded font-bold ${t.action === 'BUY' ? 'bg-ok/10 text-ok' : 'bg-bad/10 text-bad'}`}>
                                    {t.action}
                                  </span>
                                </td>
                                <td>{t.entryTime}</td>
                                <td className="text-right">${t.entryPrice.toFixed(2)}</td>
                                <td>{t.exitTime}</td>
                                <td className="text-right">${t.exitPrice.toFixed(2)}</td>
                                <td className={`p-2 text-right font-bold ${t.pnl >= 0 ? 'text-ok' : 'text-bad'}`}>
                                  {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}
                                </td>
                                <td>
                                  <span className={`px-1.5 py-0.2 rounded text-xs font-bold ${
                                    t.reason === 'Take Profit' ? 'bg-ok/10 text-ok' :
                                    t.reason === 'Stop Loss' ? 'bg-bad/10 text-bad' :
                                    'bg-[var(--card-hover)] text-[var(--text-muted)]'
                                  }`}>
                                    {t.reason}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* TECHNICAL CHART VIEW WITH OVERLAYS (Dual X & Y Touch Scrollable) */
                <div className="relative w-full overflow-x-auto overflow-y-auto max-w-full touch-pan-x touch-pan-y scrollbar-thin select-none py-1">
                  <div className="min-w-[620px] sm:min-w-0 relative">
                    <svg
                      viewBox={`0 0 ${chartProps.width} ${chartProps.height}`}
                      className="w-full overflow-visible"
                      onMouseMove={handleMouseMove}
                      onMouseLeave={() => setHoverIndex(null)}
                    >
                      <defs>
                        <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.15" />
                          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.0" />
                        </linearGradient>
                        <linearGradient id="bbShadedGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.05" />
                          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.05" />
                        </linearGradient>
                      </defs>

                      {/* Draw grid lines and labels */}
                      {chartMode === 'price' && (
                        <>
                          {/* Price Grid Y Axis ticks */}
                          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                            const priceVal = chartProps.minPrice + ratio * (chartProps.maxPrice - chartProps.minPrice);
                            const yCoord = chartProps.getY(priceVal);
                            return (
                              <g key={ratio} className="opacity-40">
                                <line
                                  x1={chartProps.paddingLeft}
                                  y1={yCoord}
                                  x2={chartProps.width - chartProps.paddingRight}
                                  y2={yCoord}
                                  stroke="var(--border-subtle)"
                                  strokeDasharray="4,4"
                                />
                                <text
                                  x={chartProps.paddingLeft - 8}
                                  y={yCoord + 3}
                                  className="text-[9px] font-mono text-right"
                                  textAnchor="end"
                                  fill="var(--text-muted)"
                                >
                                  ${priceVal.toFixed(2)}
                                </text>
                              </g>
                            );
                          })}

                          {/* Time Grid X Axis ticks */}
                          {(chartProps?.xGridTicks || []).map((tick, idx) => (
                            <g key={idx} className="opacity-30">
                              <line
                                x1={tick.x}
                                y1={chartProps.paddingTop}
                                x2={tick.x}
                                y2={chartProps.height - chartProps.paddingBottom}
                                stroke="var(--border-subtle)"
                                strokeDasharray="3,3"
                              />
                              <text
                                x={tick.x}
                                y={chartProps.height - 15}
                                className="text-[8px] font-mono text-center"
                                textAnchor="middle"
                                fill="var(--text-muted)"
                              >
                                {tick.date}
                              </text>
                            </g>
                          ))}
                        </>
                      )}

                      {/* Render Main price chart */}
                      {chartMode === 'price' && (
                        <>
                          {/* Bollinger band envelope path */}
                          {config.activeAlgos.bb && chartProps.bbArea && (
                            <>
                              <polygon points={chartProps.bbArea} fill="url(#bbShadedGradient)" />
                              <polyline points={chartProps.bbUpperPoints} fill="none" stroke="rgba(59,130,246,0.3)" strokeWidth="1" strokeDasharray="3,3" />
                              <polyline points={chartProps.bbLowerPoints} fill="none" stroke="rgba(59,130,246,0.3)" strokeWidth="1" strokeDasharray="3,3" />
                            </>
                          )}

                          {/* SMAs */}
                          {config.activeAlgos.sma && chartProps.smaShortPoints && (
                            <polyline points={chartProps.smaShortPoints} fill="none" stroke="var(--warn)" strokeWidth="1.2" className="opacity-80" />
                          )}
                          {config.activeAlgos.sma && chartProps.smaLongPoints && (
                            <polyline points={chartProps.smaLongPoints} fill="none" stroke="#60a5fa" strokeWidth="1.2" className="opacity-80" />
                          )}

                          {/* Suggested plan targets overlays */}
                          {selectedDetails.signals?.recommendation && (
                            <g>
                              {/* Entry Zone rectangle */}
                              <rect
                                x={chartProps.paddingLeft}
                                y={Math.min(chartProps.getY(selectedDetails.signals.recommendation.entryMin), chartProps.getY(selectedDetails.signals.recommendation.entryMax))}
                                width={chartProps.plotWidth}
                                height={Math.abs(chartProps.getY(selectedDetails.signals.recommendation.entryMin) - chartProps.getY(selectedDetails.signals.recommendation.entryMax))}
                                fill="rgba(96,165,250,0.06)"
                                stroke="rgba(96,165,250,0.3)"
                                strokeWidth="0.8"
                                strokeDasharray="3,3"
                              />
                              
                              {/* Take Profit target line */}
                              <line
                                x1={chartProps.paddingLeft}
                                y1={chartProps.getY(selectedDetails.signals.recommendation.tp)}
                                x2={chartProps.width - chartProps.paddingRight}
                                y2={chartProps.getY(selectedDetails.signals.recommendation.tp)}
                                stroke="var(--ok)"
                                strokeWidth="1.5"
                                strokeDasharray="4,4"
                              />
                              <text
                                x={chartProps.width - chartProps.paddingRight - 6}
                                y={chartProps.getY(selectedDetails.signals.recommendation.tp) - 4}
                                className="text-[8px] font-mono font-bold"
                                textAnchor="end"
                                fill="var(--ok)"
                              >
                                TARGET TP: ${selectedDetails.signals.recommendation.tp}
                              </text>

                              {/* Stop Loss risk line */}
                              <line
                                x1={chartProps.paddingLeft}
                                y1={chartProps.getY(selectedDetails.signals.recommendation.sl)}
                                x2={chartProps.width - chartProps.paddingRight}
                                y2={chartProps.getY(selectedDetails.signals.recommendation.sl)}
                                stroke="var(--bad)"
                                strokeWidth="1.5"
                                strokeDasharray="4,4"
                              />
                              <text
                                x={chartProps.width - chartProps.paddingRight - 6}
                                y={chartProps.getY(selectedDetails.signals.recommendation.sl) - 4}
                                className="text-[8px] font-mono font-bold"
                                textAnchor="end"
                                fill="var(--bad)"
                              >
                                STOP LOSS: ${selectedDetails.signals.recommendation.sl}
                              </text>
                            </g>
                          )}

                          {/* Price Shaded area & main Polyline */}
                          <polygon points={chartProps.areaPoints} fill="url(#chartGradient)" />
                          <polyline points={chartProps.pricePoints} fill="none" stroke="var(--primary)" strokeWidth="2" />

                          {/* Signal Markers */}
                          {chartProps.signalMarkers.map((sm, idx) => (
                            <g key={idx}>
                              <circle
                                cx={sm.x}
                                cy={sm.y}
                                r="4"
                                fill={sm.type === 'BUY' ? 'var(--ok)' : 'var(--bad)'}
                                stroke="var(--card)"
                                strokeWidth="1.5"
                              />
                              <text
                                x={sm.x}
                                y={sm.type === 'BUY' ? sm.y + 12 : sm.y - 8}
                                className="text-[8px] font-mono font-bold"
                                textAnchor="middle"
                                fill={sm.type === 'BUY' ? 'var(--ok)' : 'var(--bad)'}
                              >
                                {sm.type}
                              </text>
                            </g>
                          ))}
                        </>
                      )}

                      {/* Render Subchart: RSI Wave */}
                      {chartMode === 'rsi' && (
                        <>
                          <line
                            x1={chartProps.paddingLeft}
                            y1={chartProps.getRsiY(70)}
                            x2={chartProps.width - chartProps.paddingRight}
                            y2={chartProps.getRsiY(70)}
                            stroke="var(--bad)"
                            strokeWidth="1"
                            strokeDasharray="3,3"
                          />
                          <line
                            x1={chartProps.paddingLeft}
                            y1={chartProps.getRsiY(30)}
                            x2={chartProps.width - chartProps.paddingRight}
                            y2={chartProps.getRsiY(30)}
                            stroke="var(--ok)"
                            strokeWidth="1"
                            strokeDasharray="3,3"
                          />
                          {chartProps.rsiPoints && (
                            <polyline points={chartProps.rsiPoints} fill="none" stroke="var(--primary)" strokeWidth="2" />
                          )}
                        </>
                      )}

                      {/* Render Subchart: MACD Bars */}
                      {chartMode === 'macd' && (
                        <>
                          <line
                            x1={chartProps.paddingLeft}
                            y1={chartProps.height / 2}
                            x2={chartProps.width - chartProps.paddingRight}
                            y2={chartProps.height / 2}
                            stroke="var(--border-subtle)"
                            strokeWidth="1"
                          />
                          {chartProps.macdHistBars.map((bar, idx) => (
                            <rect
                              key={idx}
                              x={bar.x}
                              y={bar.y}
                              width={bar.w}
                              height={bar.h}
                              fill={bar.positive ? 'rgba(52,211,153,0.45)' : 'rgba(248,113,113,0.45)'}
                              stroke={bar.positive ? 'var(--ok)' : 'var(--bad)'}
                              strokeWidth="0.5"
                            />
                          ))}
                          {/* MACD and Signal lines */}
                          {chartProps.macdPoints && (
                            <polyline points={chartProps.macdPoints} fill="none" stroke="#60a5fa" strokeWidth="1.5" />
                          )}
                          {chartProps.signalPoints && (
                            <polyline points={chartProps.signalPoints} fill="none" stroke="var(--warn)" strokeWidth="1.5" />
                          )}
                        </>
                      )}

                      {/* Vertical Hover Guides */}
                      {hoverIndex !== null && chartProps.history?.[hoverIndex]?.close != null && (
                        <g>
                          <line
                            x1={chartProps.getX(hoverIndex)}
                            y1={chartProps.paddingTop}
                            x2={chartProps.getX(hoverIndex)}
                            y2={chartProps.height - chartProps.paddingBottom}
                            stroke="var(--border-subtle)"
                            strokeWidth="1.5"
                          />
                          <circle
                            cx={chartProps.getX(hoverIndex)}
                            cy={chartProps.getY(chartProps.history[hoverIndex].close)}
                            r="5"
                            fill="var(--primary)"
                            stroke="var(--card)"
                            strokeWidth="2"
                          />
                        </g>
                      )}
                    </svg>

                    {/* Floating tooltip */}
                    {hoverIndex !== null && chartProps.history[hoverIndex] && (
                      <div
                        className="absolute z-20 p-3 rounded-xl border pointer-events-none shadow-lg text-xs space-y-1 font-mono font-semibold"
                        style={{
                          left: `${hoverPos.x + 10}px`,
                          top: `${hoverPos.y}px`,
                          background: 'var(--card)',
                          borderColor: 'var(--border)',
                          color: 'var(--foreground)'
                        }}
                      >
                        <div className="text-[var(--text-muted)] border-b border-[var(--border)] pb-1 mb-1">
                          {chartProps.history[hoverIndex].date}
                        </div>
                        <div className="flex justify-between gap-4">
                          <span>Close:</span>
                          <span className="font-bold text-[var(--foreground)]">
                            ${chartProps.history[hoverIndex].close.toFixed(2)}
                          </span>
                        </div>
                        
                        {/* Mode specific tooltip additions */}
                        {chartMode === 'price' && (
                          <>
                            {config.activeAlgos.sma && selectedDetails.signals?.historyArrays?.smaShort && (
                              <div className="flex justify-between gap-4 text-warn">
                                <span>SMA({config.smaShortPeriod}):</span>
                                <span>
                                  {selectedDetails.signals.historyArrays.smaShort[hoverIndex] 
                                    ? `$${selectedDetails.signals.historyArrays.smaShort[hoverIndex].toFixed(2)}` 
                                    : 'N/A'}
                                </span>
                              </div>
                            )}
                            {config.activeAlgos.bb && selectedDetails.signals?.historyArrays?.bb && (
                              <div className="flex justify-between gap-4 text-blue-400">
                                <span>BB bands (L/U):</span>
                                <span>
                                  {selectedDetails.signals.historyArrays.bb.lower[hoverIndex]
                                    ? `$${selectedDetails.signals.historyArrays.bb.lower[hoverIndex].toFixed(1)} / $${selectedDetails.signals.historyArrays.bb.upper[hoverIndex].toFixed(1)}`
                                    : 'N/A'}
                                </span>
                              </div>
                            )}
                          </>
                        )}

                        {chartMode === 'rsi' && selectedDetails.signals?.historyArrays?.rsi && (
                          <div className="flex justify-between gap-4 text-[var(--primary)]">
                            <span>RSI:</span>
                            <span>
                              {selectedDetails.signals.historyArrays.rsi[hoverIndex]
                                ? selectedDetails.signals.historyArrays.rsi[hoverIndex].toFixed(1)
                                : 'N/A'}
                            </span>
                          </div>
                        )}

                        {chartMode === 'macd' && selectedDetails.signals?.historyArrays?.macd && (
                          <>
                            <div className="flex justify-between gap-4 text-blue-400">
                              <span>MACD:</span>
                              <span>
                                {selectedDetails.signals.historyArrays.macd.macdLine[hoverIndex]
                                  ? selectedDetails.signals.historyArrays.macd.macdLine[hoverIndex].toFixed(3)
                                  : 'N/A'}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 text-warn">
                              <span>Signal:</span>
                              <span>
                                {selectedDetails.signals.historyArrays.macd.signalLine[hoverIndex]
                                  ? selectedDetails.signals.historyArrays.macd.signalLine[hoverIndex].toFixed(3)
                                  : 'N/A'}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Suggestions Execution Card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
                <div className="md:col-span-2 p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="fx-section-label">Suggested execution parameters</span>
                    <span className="text-xs font-mono text-[var(--text-muted)]">Consensus Strategy</span>
                  </div>
                  
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div className="p-3.5 rounded-lg bg-[var(--background)]">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Recommended Entry</div>
                      <div className="text-xs font-mono font-bold text-[var(--foreground)]">
                        ${selectedDetails?.signals?.recommendation?.entryMin || 0} - ${selectedDetails?.signals?.recommendation?.entryMax || 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[var(--background)]">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Stop Loss</div>
                      <div className="text-xs font-mono font-bold text-bad">
                        ${selectedDetails?.signals?.recommendation?.sl || 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[var(--background)]">
                      <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mb-1">Take Profit Target</div>
                      <div className="text-xs font-mono font-bold text-ok">
                        ${selectedDetails?.signals?.recommendation?.tp || 0}
                      </div>
                    </div>
                  </div>
                </div>

                {/* FIX Trade Dispatch Assistant box */}
                <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-[var(--primary)] uppercase tracking-wider block mb-1">FIX Execution Assistant</span>
                    <p className="text-xs text-[var(--text-muted)] leading-tight">
                      Convert signal parameters into a valid FIX 35=D wire payload ready to copy or dispatch.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleOpenFixTradeAssistant(selectedSymbol, 'BUY', selectedDetails.price)}
                      className="flex-1 fx-btn-primary py-2 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowBigUpDashIcon className="h-3.5 w-3.5" />
                      <span>BUY Order</span>
                    </button>
                    <button
                      onClick={() => handleOpenFixTradeAssistant(selectedSymbol, 'SELL', selectedDetails.price)}
                      className="flex-1 bg-bad/10 hover:bg-bad/10 text-bad border border-bad/30 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowBigDownDashIcon className="h-3.5 w-3.5 transform" />
                      <span>SELL Order</span>
                    </button>
                  </div>
                </div>
              </div>

            </div>
          ) : null}

          {/* Real Portfolio & Execution Manager */}
          <div className="rounded-xl border overflow-hidden space-y-4 p-5" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            
            {/* Header Strip & Summary Metrics */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <Briefcase className="h-5 w-5 text-[var(--primary)]" />
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)] font-mono">
                    Real Portfolio &amp; Execution Ledger (35=8 Fills)
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Real-time Mark-to-Market PnL, cost basis, and positions calculated from FIX Execution Reports.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono">
                <div className="px-3 py-1.5 rounded-lg border bg-[var(--background)]" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span className="text-xs text-[var(--text-muted)] block uppercase font-bold">Total Portfolio Value</span>
                  <span className="text-sm font-bold text-[var(--foreground)]">${(portfolioData?.totalPortfolioValue || 0).toFixed(2)}</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg border bg-[var(--background)]" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span className="text-xs text-[var(--text-muted)] block uppercase font-bold">Unrealized MTM PnL</span>
                  <span className={`text-sm font-bold ${(portfolioData?.totalUnrealizedPnL || 0) >= 0 ? 'text-ok' : 'text-bad'}`}>
                    {(portfolioData?.totalUnrealizedPnL || 0) >= 0 ? '+' : ''}${(portfolioData?.totalUnrealizedPnL || 0).toFixed(2)}
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded-lg border bg-[var(--background)]" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span className="text-xs text-[var(--text-muted)] block uppercase font-bold">Realized PnL</span>
                  <span className={`text-sm font-bold ${(portfolioData?.totalRealizedPnL || 0) >= 0 ? 'text-ok' : 'text-bad'}`}>
                    {(portfolioData?.totalRealizedPnL || 0) >= 0 ? '+' : ''}${(portfolioData?.totalRealizedPnL || 0).toFixed(2)}
                  </span>
                </div>
                {portfolioExecutions.length > 0 && (
                  <button
                    onClick={handleClearPortfolio}
                    className="text-xs font-mono font-bold hover:underline cursor-pointer text-bad p-1.5 rounded-lg hover:bg-[var(--card-hover)] text-[var(--text-muted)]">
                    <Trash2 className="h-4 w-4" />
                 </button>
                )}
              </div>
            </div>

            {/* Active Positions Table */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold font-mono uppercase text-[var(--foreground)]">Active Net Positions</span>
                <span className="text-xs font-mono text-[var(--text-muted)]">{(portfolioData?.positions || []).length} Active Assets</span>
              </div>

              {(!portfolioData?.positions || portfolioData.positions.length === 0) ? (
                <div className="p-6 text-center text-[var(--text-muted)] text-xs space-y-1.5 border rounded-xl" style={{ borderColor: 'var(--border-subtle)', background: 'var(--background)' }}>
                  <p className="font-semibold text-[var(--text-muted)]">No active positions in portfolio ledger</p>
                  <p className="text-xs">Use the &quot;Assist BUY / SELL Order&quot; buttons above or import 35=8 Execution Reports below to record fills.</p>
                </div>
              ) : (
                <div className="overflow-x-auto border rounded-xl" style={{ borderColor: 'var(--border-subtle)' }}>
                  <table className="fx-table">
                    <thead>
                      <tr>
                        <th>Asset</th>
                        <th>Net Position</th>
                        <th className="text-right">Avg Entry Px (Cost Basis)</th>
                        <th className="text-right">Current Price</th>
                        <th className="text-right">Market Value</th>
                        <th className="text-right">Unrealized MTM PnL</th>
                        <th className="text-right">Return %</th>
                      </tr>
                    </thead>
                    <tbody style={{ color: 'var(--foreground)' }}>
                      {(portfolioData?.positions || []).map((pos, idx) => (
                        <tr key={idx}>
                          <td className="font-bold">{pos.symbol}</td>
                          <td>
                            <span className={`px-2 py-0.5 rounded text-xs font-bold ${pos.netQty > 0 ? 'bg-ok/10 text-ok border border-ok/30' : pos.netQty < 0 ? 'bg-bad/10 text-bad border border-bad/30' : 'text-[var(--text-muted)]'}`}>
                              {pos.netQty > 0 ? `LONG +${pos.netQty}` : pos.netQty < 0 ? `SHORT ${pos.netQty}` : 'FLAT'}
                            </span>
                          </td>
                          <td className="text-right">${(pos.avgEntryPrice || 0).toFixed(2)}</td>
                          <td className="text-right">${(pos.currentPrice || 0).toFixed(2)}</td>
                          <td className="text-right">${(pos.marketValue || 0).toFixed(2)}</td>
                          <td className={`text-right font-bold ${(pos.unrealizedPnL || 0) >= 0 ? 'text-ok' : 'text-bad'}`}>
                            {(pos.unrealizedPnL || 0) >= 0 ? '+' : ''}${(pos.unrealizedPnL || 0).toFixed(2)}
                          </td>
                          <td className={`text-right font-bold ${(pos.returnPct || 0) >= 0 ? 'text-ok' : 'text-bad'}`}>
                            {(pos.returnPct || 0) >= 0 ? '+' : ''}${(pos.returnPct || 0).toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Ingest Raw FIX Execution Reports Box */}
            <div className="pt-2 space-y-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-mono font-bold uppercase text-[var(--text-muted)]">Import Raw FIX Execution Reports (35=8)</span>
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={rawExecutionReportInput}
                  onChange={e => setRawExecutionReportInput(e.target.value)}
                  placeholder="Paste 35=8 Execution Reports to ingest fills (e.g. 8=FIX.4.4|35=8|49=EXEC|11=ORD1|17=EX1|150=F|39=2|55=AAPL|54=1|32=100|31=180.50|...)"
                  className="flex-1 p-2 rounded-xl text-xs font-mono border outline-none bg-[var(--background)] text-[var(--foreground)] resize-none"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
                <button
                  onClick={handleImportExecutionReport}
                  className="fx-btn-primary shrink-0 flex items-center gap-1.5"
                >
                  <UploadCloud className="h-4 w-4" /> Ingest Fills
                </button>
              </div>
            </div>

          </div>

        </div>

      </div>

      {/* ── FIX Trade Assistant Modal ── */}
      {tradeAssistantOpen && (
        <Overlay onClose={() => setTradeAssistantOpen(false)} dismissable={false} className="flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            style={{ background: 'var(--card)', borderColor: 'var(--primary-border)' }}
          >
            {/* Modal Header */}
            <div className="p-5 border-b flex items-center justify-between" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl flex items-center justify-center border" style={{ background: 'var(--primary-faint)', borderColor: 'var(--primary-border)' }}>
                  <Send className="h-4.5 w-4.5 text-[var(--primary)]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold font-mono text-[var(--foreground)] uppercase">
                    FIX Trade Execution Assistant — {assistantOrderParams.symbol}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">Configure order parameters to generate valid FIX 35=D wire payload.</p>
                </div>
              </div>
              <button onClick={() => setTradeAssistantOpen(false)} className="p-1.5 rounded-lg hover:bg-[var(--card-hover)] text-[var(--text-muted)]">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Form Content */}
            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">Symbol (55)</label>
                  <input
                    type="text"
                    value={assistantOrderParams.symbol}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, symbol: e.target.value }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>

                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">Side (54)</label>
                  <select
                    value={assistantOrderParams.side}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, side: e.target.value }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <option value="BUY">1 — BUY</option>
                    <option value="SELL">2 — SELL</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">Order Qty (38)</label>
                  <input
                    type="number"
                    value={assistantOrderParams.qty}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, qty: parseFloat(e.target.value) || 0 }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>

                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">Price (44)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={assistantOrderParams.price}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>

                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">OrdType (40)</label>
                  <select
                    value={assistantOrderParams.ordType}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, ordType: e.target.value }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <option value="1">1 — Market</option>
                    <option value="2">2 — Limit</option>
                    <option value="3">3 — Stop</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-mono font-bold text-[var(--text-muted)] uppercase">ClOrdID (11)</label>
                  <input
                    type="text"
                    value={assistantOrderParams.clOrdId}
                    onChange={e => setAssistantOrderParams(prev => ({ ...prev, clOrdId: e.target.value }))}
                    className="w-full p-2 mt-1 rounded-xl border text-xs font-mono bg-[var(--background)] text-[var(--foreground)]"
                    style={{ borderColor: 'var(--border)' }}
                  />
                </div>
              </div>

              {/* Generated FIX Payload Preview Box */}
              {(() => {
                const generated = previewFixNewOrderSingle(assistantOrderParams);
                if (!generated.ok) {
                  return (
                    <div className="pt-2 border-t text-xs font-mono text-warn" style={{ borderColor: 'var(--border)' }}>
                      {generated.error}
                    </div>
                  );
                }
                return (
                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-[var(--primary)] uppercase">Generated FIX Payload (35=D NewOrderSingle)</span>
                      <span className="text-xs font-mono text-[var(--text-muted)]">BodyLength: {generated.bodyLength} | CheckSum: {generated.checksum}</span>
                    </div>
                    <div className="p-3 rounded-xl border bg-[var(--background)] font-mono text-xs text-ok break-all select-all shadow-inner">
                      {generated.pipeMessage}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Actions Footer */}
            <div className="p-5 border-t flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--background)' }}>
              <button
                onClick={() => setTradeAssistantOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-mono font-semibold border"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => handleDispatchFixOrder(false)}
                  className="px-4 py-2 rounded-xl text-xs font-mono font-semibold border transition-all flex items-center gap-1.5"
                  style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--foreground)' }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedPayload ? 'Copied!' : 'Copy Wire Payload Only'}</span>
                </button>
                <button
                  onClick={() => handleDispatchFixOrder(true)}
                  className="fx-btn-primary"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Confirm &amp; Record Execution</span>
                </button>
              </div>
            </div>

          </div>
        </Overlay>
      )}

      {/* Info Help Modal Guide */}
      {infoModalOpen && (
        <Overlay onClose={() => setInfoModalOpen(false)} dismissable={false} className="flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-2xl rounded-xl border p-6 space-y-4 shadow-xl flex flex-col max-h-[90vh] overflow-y-auto"
            style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2 text-[var(--primary)]">
                <Info className="h-5 w-5" />
                <h3 className="text-sm font-bold uppercase tracking-wider font-mono">Multi-Algo Studio Guide</h3>
              </div>
              <button
                onClick={() => setInfoModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="text-xs space-y-4 font-normal leading-relaxed text-[var(--foreground)]">
              <p>
                The **Multi-Algo Trade Studio** scans multiple assets in real-time, fetching quotes and historical close prices via Yahoo Finance (leveraging client proxies).
              </p>

              <div className="space-y-2">
                <p className="font-bold border-b border-[var(--border)] pb-1 uppercase tracking-wider font-mono text-[var(--text-muted)]">Supported Indicators</p>
                <ul className="list-disc pl-5 space-y-2">
                  <li>
                    <span className="font-bold text-[var(--primary)]">SMA Cross Crossover</span>: Golden Cross (when short SMA crosses above long SMA) triggers buy; Death Cross (short crosses below long) triggers sell.
                  </li>
                  <li>
                    <span className="font-bold text-[var(--primary)]">RSI (Relative Strength Index)</span>: Measures price velocity. RSI &lt;= 30 indicates oversold conditions (Buy), while RSI &gt;= 70 indicates overbought conditions (Sell).
                  </li>
                  <li>
                    <span className="font-bold text-[var(--primary)]">MACD (Moving Average Convergence Divergence)</span>: Tracks trend momentum. Bullish crossovers (MACD Line crossing above Signal Line) flag buys; bearish crossovers flag sells.
                  </li>
                  <li>
                    <span className="font-bold text-[var(--primary)]">Bollinger Bands</span>: Standard deviation volatility channels. Touching or breaking below the Lower Band indicates oversold conditions (Buy); touching the Upper Band indicates overbought conditions (Sell).
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-bold border-b border-[var(--border)] pb-1 uppercase tracking-wider font-mono text-[var(--text-muted)]">Trade Target Calculations</p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    **Suggested Entry**: Clamped within a 0.2% variance of the current market price.
                  </li>
                  <li>
                    **Stop Loss**: Positioned just outside the Bollinger Band boundaries or standard 2% thresholds.
                  </li>
                  <li>
                    **Take Profit**: Calibrated to ensure a minimum 1:2.2 Risk-to-Reward ratio relative to the entry price and SL.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <p className="font-bold border-b border-[var(--border)] pb-1 uppercase tracking-wider font-mono text-[var(--text-muted)]">Consensus &amp; Paper Portfolios</p>
                <p>
                  The aggregate **Sentiment** requires agreement among active indicators. If a symbol yields a signal, you can enter a simulated trade into the portfolio ledger to track unrealized gains and closed trade metrics.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                onClick={() => setInfoModalOpen(false)}
                className="fx-btn-primary"
              >
                Got It
              </button>
            </div>
          </div>
        </Overlay>
      )}

    </Workspace>
  );
}
