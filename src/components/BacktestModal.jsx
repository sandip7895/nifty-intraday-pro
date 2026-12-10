import React, { useState, useEffect } from 'react';
import {
  X,
  Database,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Loader2,
  TrendingUp,
  TrendingDown,
  RotateCcw
} from 'lucide-react';
import {
  fetchHistoricalCandles,
  runBacktest,
  INSTRUMENTS
} from '../services/marketDataService';
import {
  isMstockActive,
  fetchMstockSpotCandles,
  fetchMstockMultiMonthSpotCandles,
  getTodayIST
} from '../services/mstockService';

export default function BacktestModal({
  isOpen,
  onClose,
  onLoadDayToChart,
  currentInstrument = 'NIFTY'
}) {
  const [selectedInstrument, setSelectedInstrument] = useState(currentInstrument);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [backtestResult, setBacktestResult] = useState(null);
  const [sessionsData, setSessionsData] = useState([]);
  const [allSessionsData, setAllSessionsData] = useState([]);
  const [datePreset, setDatePreset] = useState('30d'); // '30d' | '60d' | '6m' | 'custom'
  const [slMode, setSlMode] = useState('WICK'); // 'WICK' | 'CLOSE_CAP'
  const [sixMonthSessionsByInst, setSixMonthSessionsByInst] = useState({});
  const [sixMonthStatus, setSixMonthStatus] = useState('');
  const [loadingMsg, setLoadingMsg] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [tradeOutcomeFilter, setTradeOutcomeFilter] = useState('ALL'); // 'ALL' | 'WIN' | 'LOSS'

  // Sync selected instrument with prop when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedInstrument(currentInstrument);
      setDatePreset('30d');
      setShowCustomPicker(false);
      setSixMonthStatus('');
      loadRealBacktestData(currentInstrument);
    }
  }, [isOpen, currentInstrument]);

  const applyFilter = (preset, customStart, customEnd, sessionsList, inst = selectedInstrument, mode = slMode) => {
    const baseList = (preset === '6m' && sixMonthSessionsByInst[inst]?.length)
      ? sixMonthSessionsByInst[inst]
      : (sessionsList || allSessionsData);
    if (!baseList || baseList.length === 0) return;

    let filteredSessions = [];
    const latestDate = baseList[baseList.length - 1]?.date;
    const latestYearMonth = latestDate ? latestDate.slice(0, 7) : '';

    if (preset === 'this_month') {
      filteredSessions = baseList.filter(item => item.date.startsWith(latestYearMonth));
    } else if (preset === 'last_month') {
      const yearMonths = Array.from(new Set(baseList.map(item => item.date.slice(0, 7)))).sort();
      const prevYearMonth = yearMonths.length >= 2 ? yearMonths[yearMonths.length - 2] : latestYearMonth;
      filteredSessions = baseList.filter(item => item.date.startsWith(prevYearMonth));
    } else if (preset === '7d') {
      filteredSessions = baseList.slice(Math.max(0, baseList.length - 7));
    } else if (preset === '15d') {
      filteredSessions = baseList.slice(Math.max(0, baseList.length - 15));
    } else if (preset === '30d') {
      filteredSessions = baseList.slice(Math.max(0, baseList.length - 30));
    } else if (preset === '60d' || preset === '6m') {
      filteredSessions = baseList;
    } else if (preset === 'custom') {
      const s = customStart || startDate;
      const e = customEnd || endDate;
      filteredSessions = baseList.filter(item => item.date >= s && item.date <= e);
    }

    if (!filteredSessions || filteredSessions.length === 0) {
      filteredSessions = baseList;
    }

    setError(null);
    setSessionsData(filteredSessions);
    const results = runBacktest(filteredSessions, inst, { slMode: mode });
    setBacktestResult(results);
  };

  const handleLoadSixMonthsMstock = async (inst = selectedInstrument) => {
    if (!isMstockActive()) {
      setError('6 Months (5-min) backtest needs m.Stock broker login. Connect m.Stock first (free Yahoo feed is limited to 60 days).');
      return;
    }

    setIsLoading(true);
    setError(null);
    setShowCustomPicker(false);
    setDatePreset('6m');
    setLoadingMsg(`Fetching 6 Months (5-min) candles from m.Stock for ${inst}...`);

    try {
      const { sessions, lastHistError } = await fetchMstockMultiMonthSpotCandles(inst, 6, (p) => {
        setLoadingMsg(`Fetching m.Stock 6M (${p.step}/${p.total}): ${p.from} → ${p.to}...`);
      });

      if (!sessions || sessions.length < 2) {
        throw new Error(
          `m.Stock returned ${sessions?.length || 0} historical sessions${lastHistError ? ` (${lastHistError})` : ''}. Your m.Stock account may restrict older 5-min index history.`
        );
      }

      // Merge any Yahoo 60d sessions missing from m.Stock chunks (e.g. partial edges)
      const mergedMap = new Map();
      (allSessionsData || []).forEach(s => mergedMap.set(s.date, s));
      sessions.forEach(s => mergedMap.set(s.date, s));
      const merged = Array.from(mergedMap.values()).sort((a, b) => a.date.localeCompare(b.date));

      setSixMonthSessionsByInst(prev => ({ ...prev, [inst]: merged }));
      setSixMonthStatus(`${merged.length} sessions loaded (${merged[0]?.date} → ${merged[merged.length - 1]?.date})`);
      setStartDate(merged[0]?.date || '');
      setEndDate(merged[merged.length - 1]?.date || '');
      setSessionsData(merged);
      setBacktestResult(runBacktest(merged, inst, { slMode }));
    } catch (err) {
      setError(err.message || 'Failed to load 6-Month m.Stock data.');
      setDatePreset('60d');
    } finally {
      setIsLoading(false);
      setLoadingMsg('');
    }
  };

  const loadRealBacktestData = async (inst = selectedInstrument) => {
    setIsLoading(true);
    setError(null);

    try {
      const todayIST = getTodayIST();
      const [daySessions, mTodayCandles] = await Promise.all([
        fetchHistoricalCandles('60d', inst),
        isMstockActive() ? fetchMstockSpotCandles(inst, todayIST).catch(() => []) : Promise.resolve([])
      ]);
      if (!daySessions || daySessions.length === 0) {
        throw new Error(`No historical candles returned from ${inst} market feed`);
      }

      if (mTodayCandles && mTodayCandles.length > 0) {
        const displayDate = new Date(`${todayIST}T09:15:00+05:30`).toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        });
        const existingIdx = daySessions.findIndex(s => s.date === todayIST);
        const todayEntry = { date: todayIST, displayDate, candles: mTodayCandles };
        if (existingIdx >= 0) {
          daySessions[existingIdx] = todayEntry;
        } else {
          daySessions.push(todayEntry);
        }
      }

      setAllSessionsData(daySessions);
      const defaultStart = daySessions[0]?.date;
      const defaultEnd = daySessions[daySessions.length - 1]?.date;
      setStartDate(defaultStart);
      setEndDate(defaultEnd);

      applyFilter(datePreset, defaultStart, defaultEnd, daySessions, inst);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to fetch historical data from real market feed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleInstrumentSwitch = (newInst) => {
    if (newInst === selectedInstrument) return;
    setSelectedInstrument(newInst);
    setDatePreset('30d');
    setSixMonthStatus('');
    loadRealBacktestData(newInst);
  };

  if (!isOpen) return null;

  const lotQty = selectedInstrument === 'SENSEX' ? 20 : 65;

  const allTrades = backtestResult?.trades || [];
  const winCount = allTrades.filter(t => t.pnl > 0).length;
  const lossCount = allTrades.filter(t => t.pnl <= 0).length;
  const filteredTrades = allTrades.filter(t => {
    if (tradeOutcomeFilter === 'WIN') return t.pnl > 0;
    if (tradeOutcomeFilter === 'LOSS') return t.pnl <= 0;
    return true;
  });

  const getTitle = () => {
    if (datePreset === '30d') return '30 Days';
    if (datePreset === '60d') return '60 Days';
    if (datePreset === '6m') return `6 Months (${sessionsData.length}d)`;
    return 'Custom Date';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-1.5 sm:p-4 overflow-hidden">
      <div className="relative w-full max-w-4xl bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 sm:p-4.5 h-[94dvh] sm:h-[90vh] max-h-[95dvh] sm:max-h-[92vh] flex flex-col overflow-hidden my-auto">

        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-slate-100 shrink-0 min-w-0">
          {/* Left: Icon + Title */}
          <div className="flex items-center gap-2 shrink-0 h-7 sm:h-8">
            {/* Obsidian Squircle Logo Mark */}
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-slate-900 border border-slate-700/60 flex items-center justify-center text-blue-400 shadow-xs shrink-0">
              <Database className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-400" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 whitespace-nowrap tracking-tight flex items-center h-full">
              Summary Report
            </h2>
          </div>

          {/* Right: Switcher + Close Button */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 h-7 sm:h-8">
            {/* Instrument Switcher inside Backtest Modal */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 shrink-0 h-7 sm:h-8">
              <button
                type="button"
                onClick={() => handleInstrumentSwitch('NIFTY')}
                className={`px-2 h-full text-[10px] sm:text-xs font-bold rounded transition cursor-pointer flex items-center justify-center ${
                  selectedInstrument === 'NIFTY'
                    ? 'bg-blue-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                NIFTY<span className="hidden sm:inline"> 50</span>
              </button>
              <button
                type="button"
                onClick={() => handleInstrumentSwitch('SENSEX')}
                className={`px-2 h-full text-[10px] sm:text-xs font-bold rounded transition cursor-pointer flex items-center justify-center ${
                  selectedInstrument === 'SENSEX'
                    ? 'bg-slate-900 text-white shadow-2xs font-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                SENSEX
              </button>
            </div>

            {/* Close Modal Button */}
            <button
              onClick={onClose}
              aria-label="Close modal"
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Quick Date Range & Custom Filter Bar */}
        {!isLoading && allSessionsData.length > 0 && (
          <div className="mb-2 shrink-0 bg-slate-50 border border-slate-200/90 rounded-xl p-1.5 sm:p-2 shadow-2xs">
            <div className="flex items-center justify-between gap-1 flex-wrap">

              {/* Presets (30 Days, 60 Days, 6M m.Stock, Custom Date) */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-0.5 hidden xs:inline">
                  Range:
                </span>
                {[
                  { id: '30d', label: '30 Days' },
                  { id: '60d', label: '60 Days' }
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setDatePreset(p.id);
                      setShowCustomPicker(false);
                      applyFilter(p.id, startDate, endDate, allSessionsData, selectedInstrument, slMode);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                      datePreset === p.id && !showCustomPicker
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}

                <button
                  onClick={() => handleLoadSixMonthsMstock(selectedInstrument)}
                  title="Fetch 6 Months (5-min) history via connected m.Stock session"
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${
                    datePreset === '6m' && !showCustomPicker
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <span>6M (m.Stock)</span>
                </button>

                <button
                  onClick={() => {
                    const next = !showCustomPicker;
                    setShowCustomPicker(next);
                    if (next) setDatePreset('custom');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${
                    showCustomPicker || datePreset === 'custom'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>Custom Date</span>
                </button>
              </div>

              {/* SL Comparison Toggle (Wick SL vs Candle Close SL + 1.5x Hard Cap) */}
              <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSlMode('WICK');
                    applyFilter(datePreset, startDate, endDate, allSessionsData, selectedInstrument, 'WICK');
                  }}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition cursor-pointer ${
                    slMode === 'WICK' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Wick SL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSlMode('CLOSE_CAP');
                    applyFilter(datePreset, startDate, endDate, allSessionsData, selectedInstrument, 'CLOSE_CAP');
                  }}
                  title="Test Candle Close SL with 1.5x emergency wick cap"
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition cursor-pointer ${
                    slMode === 'CLOSE_CAP' ? 'bg-amber-600 text-white' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Close SL (1.5x)
                </button>
              </div>

            </div>

            {datePreset === '6m' && sixMonthStatus && (
              <div className="mt-1.5 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-800 flex items-center justify-between gap-2 flex-wrap">
                <span>m.Stock 6M Range: {sixMonthStatus}</span>
                {slMode === 'CLOSE_CAP' && (
                  <span className="text-amber-700 font-bold">Testing Candle Close SL (1.5x Hard Cap)</span>
                )}
              </div>
            )}

            {/* Custom Date Pickers */}
            {showCustomPicker && (
              <div className="flex items-center gap-2 pt-1.5 mt-1.5 border-t border-slate-200 text-xs flex-wrap">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500 font-bold uppercase">From:</span>
                  <input
                    type="date"
                    value={startDate}
                    min={allSessionsData[0]?.date}
                    max={allSessionsData[allSessionsData.length - 1]?.date}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      applyFilter('custom', e.target.value, endDate, allSessionsData, selectedInstrument);
                    }}
                    className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700 text-xs font-mono"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500 font-bold uppercase">To:</span>
                  <input
                    type="date"
                    value={endDate}
                    min={allSessionsData[0]?.date}
                    max={allSessionsData[allSessionsData.length - 1]?.date}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      applyFilter('custom', startDate, e.target.value, allSessionsData, selectedInstrument);
                    }}
                    className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700 text-xs font-mono"
                  />
                </div>

                <span className="text-[10px] text-slate-400">
                  (Showing {sessionsData.length} sessions)
                </span>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="py-16 text-center flex flex-col items-center justify-center">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
            <h3 className="text-sm font-bold text-slate-800">
              {loadingMsg || `Fetching 4,500+ Real 5-Minute Candles for ${selectedInstrument}...`}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Calculating 7-Layer Confluence across all historical trading sessions
            </p>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="p-3 sm:p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => loadRealBacktestData(selectedInstrument)}
              className="px-3 py-1 rounded bg-rose-600 text-white font-bold text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* Backtest Statistics - 4 Executive Metric Cards */}
        {!isLoading && backtestResult && (
          <div className="space-y-2 sm:space-y-2.5 flex-1 min-h-0 flex flex-col overflow-hidden">

            {/* 4 Executive Metric Cards (Compact 2-Line Design) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 shrink-0">

              {/* Stat 1: Total Trades */}
              <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-2 sm:p-2.5 flex flex-col justify-between h-[52px] sm:h-[56px] shadow-2xs min-w-0 overflow-hidden">
                <span className="text-[9.5px] sm:text-[10px] font-bold text-slate-500 uppercase tracking-wider block truncate leading-none">
                  Total Sessions
                </span>
                <div className="flex items-baseline justify-between gap-1 mt-0.5 min-w-0">
                  <span className="text-sm sm:text-lg font-black font-mono text-slate-800 whitespace-nowrap leading-none">
                    {backtestResult.totalTrades}
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-slate-400 font-medium whitespace-nowrap leading-none">
                    (1 trade/day)
                  </span>
                </div>
              </div>

              {/* Stat 2: Win Rate */}
              <div className="bg-emerald-50/40 border border-emerald-200/70 rounded-xl p-2 sm:p-2.5 flex flex-col justify-between h-[52px] sm:h-[56px] shadow-2xs min-w-0 overflow-hidden">
                <span className="text-[9.5px] sm:text-[10px] font-bold text-emerald-700 uppercase tracking-wider block truncate leading-none">
                  Win Rate (Accuracy)
                </span>
                <div className="flex items-baseline justify-between gap-1 mt-0.5 min-w-0">
                  <span className="text-sm sm:text-lg font-black font-mono text-emerald-600 whitespace-nowrap leading-none">
                    {backtestResult.winRate}%
                  </span>
                  <span className="text-[9px] sm:text-[9.5px] font-bold font-mono text-emerald-700 bg-emerald-100/70 border border-emerald-200/80 px-1 sm:px-1.5 py-0.5 rounded whitespace-nowrap leading-none shrink-0">
                    {backtestResult.winningTrades}W / {backtestResult.losingTrades}L
                  </span>
                </div>
              </div>

              {/* Stat 3: Net Profit */}
              <div className={`border rounded-xl p-2 sm:p-2.5 flex flex-col justify-between h-[52px] sm:h-[56px] shadow-2xs min-w-0 overflow-hidden ${
                backtestResult.netPnl >= 0 ? 'bg-emerald-50/40 border-emerald-200/70' : 'bg-rose-50/40 border-rose-200/70'
              }`}>
                <span className="text-[9.5px] sm:text-[10px] font-bold text-slate-600 uppercase tracking-wider block truncate leading-none">
                  Net P&L (1 Lot • {lotQty} Qty)
                </span>
                <div className="flex items-baseline justify-between gap-1 mt-0.5 min-w-0">
                  <span className={`text-sm sm:text-lg font-black font-mono whitespace-nowrap leading-none truncate ${
                    backtestResult.netPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}>
                    {backtestResult.netPnl >= 0 ? '+' : ''}₹{backtestResult.netPnl.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] sm:text-[9.5px] font-bold font-mono text-slate-600 bg-white border border-slate-200 px-1 sm:px-1.5 py-0.5 rounded whitespace-nowrap leading-none shrink-0">
                    PF: {backtestResult.profitFactor}
                  </span>
                </div>
              </div>

              {/* Stat 4: Max Drawdown */}
              <div className="bg-rose-50/30 border border-rose-200/60 rounded-xl p-2 sm:p-2.5 flex flex-col justify-between h-[52px] sm:h-[56px] shadow-2xs min-w-0 overflow-hidden">
                <span className="text-[9.5px] sm:text-[10px] font-bold text-rose-700 uppercase tracking-wider block truncate leading-none">
                  Max Drawdown (Risk)
                </span>
                <div className="flex items-baseline justify-between gap-1 mt-0.5 min-w-0">
                  <span className="text-sm sm:text-lg font-black font-mono text-rose-600 whitespace-nowrap leading-none truncate">
                    -₹{backtestResult.maxDrawdown.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] sm:text-[9.5px] font-bold font-mono text-rose-700 bg-rose-100/70 border border-rose-200/80 px-1 sm:px-1.5 py-0.5 rounded whitespace-nowrap leading-none shrink-0">
                    14% SL
                  </span>
                </div>
              </div>

            </div>

            {/* Day-by-Day Historical Trades Section */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between gap-1.5 mb-1.5 shrink-0 min-w-0">
                <div className="flex items-center gap-1.5 shrink-0">
                  <h3 className="text-[11px] sm:text-xs font-bold text-slate-800 uppercase tracking-wide whitespace-nowrap">
                    Trades ({getTitle()})
                  </h3>
                  {/* Quick Outcome Filter Pills */}
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setTradeOutcomeFilter('ALL')}
                      className={`px-1.5 py-0.5 rounded transition cursor-pointer leading-none ${
                        tradeOutcomeFilter === 'ALL'
                          ? 'bg-white text-slate-900 shadow-2xs font-black'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      All ({allTrades.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTradeOutcomeFilter('WIN')}
                      className={`px-1.5 py-0.5 rounded transition cursor-pointer leading-none ${
                        tradeOutcomeFilter === 'WIN'
                          ? 'bg-emerald-600 text-white shadow-2xs font-black'
                          : 'text-emerald-700 hover:text-emerald-900'
                      }`}
                    >
                      Wins ({winCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTradeOutcomeFilter('LOSS')}
                      className={`px-1.5 py-0.5 rounded transition cursor-pointer leading-none ${
                        tradeOutcomeFilter === 'LOSS'
                          ? 'bg-rose-600 text-white shadow-2xs font-black'
                          : 'text-rose-700 hover:text-rose-900'
                      }`}
                    >
                      Losses ({lossCount})
                    </button>
                  </div>
                </div>

                <span className="hidden sm:inline text-[10px] text-slate-400 whitespace-nowrap">
                  Click <strong>"Replay Day"</strong> for chart
                </span>
              </div>

              {/* Mobile View (< sm): Sleek Zerodha-Style Trade Card List (No Horizontal Scroll!) */}
              <div className="sm:hidden flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
                {filteredTrades.map((trade, idx) => {
                  const isProfit = trade.pnl > 0;
                  return (
                    <div
                      key={trade.id || `${trade.date}-${trade.time}-${idx}`}
                      className="bg-slate-50/70 border border-slate-200/90 rounded-xl p-2 sm:p-2.5 flex flex-col gap-1.5 shadow-2xs"
                    >
                      {/* Top Row: Date & Time (Left) vs P&L + Outcome Badge (Right) */}
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1 text-[11px] text-slate-600 font-sans whitespace-nowrap min-w-0 truncate">
                          <span className="font-bold text-slate-900 whitespace-nowrap">{trade.date}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-[9.5px] text-slate-400 font-mono whitespace-nowrap">{trade.time}</span>
                        </div>

                        <div className="flex items-center gap-1 font-mono whitespace-nowrap shrink-0">
                          <span className={`text-[11px] font-black whitespace-nowrap ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {isProfit ? '+' : ''}₹{trade.pnl.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                          </span>
                          <span className={`text-[9px] font-bold px-1 py-0.5 rounded leading-none whitespace-nowrap shrink-0 ${
                            isProfit ? 'bg-emerald-100/70 text-emerald-800 border border-emerald-200/80' : 'bg-rose-100/70 text-rose-800 border border-rose-200/80'
                          }`}>
                            {trade.result ? trade.result.replace(' Achieved', '') : ''}
                          </span>
                        </div>
                      </div>

                      {/* Bottom Row: Contract & Prices (Left) vs 1-Tap Replay Button (Right) */}
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-black uppercase border leading-none ${
                              trade.type === 'BUY_CE'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                            }`}>
                              {trade.type === 'BUY_CE' ? 'CALL' : 'PUT'}
                            </span>
                            <span className="font-bold text-xs text-slate-800 truncate">{trade.strike}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                            <span>₹{trade.entryPrice} → <strong className="text-slate-800">₹{trade.exitPrice}</strong></span>
                            <span className="text-slate-300">•</span>
                            <span>Spot ₹{trade.spotEntry}</span>
                          </div>
                        </div>

                        {/* Replay Day Button */}
                        <button
                          type="button"
                          onClick={() => {
                            const matchingSession = sessionsData.find(s => s.date === trade.rawDate || s.displayDate === trade.date);
                            if (matchingSession) {
                              onLoadDayToChart(matchingSession.candles, trade);
                              onClose();
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-sans text-[10.5px] font-bold transition cursor-pointer shadow-2xs shrink-0"
                        >
                          <RotateCcw className="w-2.5 h-2.5 text-white" />
                          <span>Replay</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop View (>= sm): Complete 8-Column Data Table */}
              <div className="hidden sm:block border border-slate-200 rounded-xl overflow-x-auto flex-1 min-h-0 overflow-y-auto shadow-2xs">
                <table className="w-full text-xs text-left min-w-[620px]">
                  <thead className="bg-slate-50/95 border-b border-slate-200 text-slate-500 text-[10px] uppercase font-bold sticky top-0 backdrop-blur-xs">
                    <tr>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">DATE & TIME</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">CONTRACT</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">SPOT</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">ENTRY</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">EXIT</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">P&L ({lotQty} QTY)</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3">OUTCOME</th>
                      <th className="py-2 px-2.5 sm:py-2.5 sm:px-3 text-right">ACTION</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {filteredTrades.map((trade, idx) => {
                      const isProfit = trade.pnl > 0;
                      return (
                        <tr key={trade.id || `${trade.date}-${trade.time}-${idx}`} className="hover:bg-blue-50/40 transition">
                          <td className="py-2 px-3 text-slate-600 font-sans">
                            <span className="font-semibold block">{trade.date}</span>
                            <span className="text-[10px] text-slate-400">{trade.time}</span>
                          </td>

                          <td className="py-2 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                              trade.type === 'BUY_CE'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/80'
                                : 'bg-rose-50 text-rose-800 border-rose-200/80'
                            }`}>
                              {trade.type === 'BUY_CE' ? 'CALL' : 'PUT'}
                            </span>
                            <span className="ml-1.5 font-bold text-slate-800">{trade.strike}</span>
                          </td>

                          <td className="py-2 px-3 text-slate-600 font-semibold">
                            ₹{trade.spotEntry}
                          </td>

                          <td className="py-2 px-3 text-slate-600">
                            ₹{trade.entryPrice}
                          </td>

                          <td className="py-2 px-3 text-slate-900 font-bold">
                            ₹{trade.exitPrice}
                          </td>

                          <td className={`py-2 px-3 font-extrabold whitespace-nowrap ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {isProfit ? '+' : ''}₹{trade.pnl.toFixed(2)}
                          </td>

                          <td className="py-2 px-3 font-sans text-xs whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 whitespace-nowrap ${isProfit ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}`}>
                              {isProfit ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : null}
                              {trade.result}
                            </span>
                          </td>

                          <td className="py-2 px-3 text-right">
                            <button
                              onClick={() => {
                                const matchingSession = sessionsData.find(s => s.date === trade.rawDate || s.displayDate === trade.date);
                                if (matchingSession) {
                                  onLoadDayToChart(matchingSession.candles, trade);
                                  onClose();
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-sans text-[11px] font-semibold transition cursor-pointer shadow-xs active:scale-95"
                            >
                              <RotateCcw className="w-3 h-3 text-white" />
                              <span>Replay Day</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  );
}
