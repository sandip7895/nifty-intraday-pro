import React, { useState } from 'react';
import Navbar from './components/Navbar';
import TradingChart from './components/TradingChart';
import SignalCard from './components/SignalCard';
import PaperTradeManager from './components/PaperTradeManager';
import BacktestModal from './components/BacktestModal';
import BrokerSettingsModal from './components/BrokerSettingsModal';
import { useTradingSimulation } from './hooks/useTradingSimulation';
import { isMstockActive, fetchRealOptionSessionData } from './services/mstockService';
import { anchorSignalToRealOptionCandles } from './services/marketDataService';
import {
  RotateCcw,
  Calendar,
  LayoutGrid,
  TrendingUp,
  Zap,
  Database
} from 'lucide-react';

export default function App() {
  const {
    instrument,
    selectInstrument,
    candles: liveCandles,
    currentPrice: livePrice,
    priceChange: livePriceChange,
    priceChangePercent: livePriceChangePercent,
    cpr: liveCpr,
    currentVWAP: liveVwap,
    activeSignal: liveActiveSignal,
    paperBalance,
    positions,
    closedTrades,
    executePaperTrade,
    closePositionManually,
    resetPaperAccount,
    autoPaperEnabled,
    setAutoPaperEnabled,
    autoPaperLots,
    setAutoPaperLots,
    dailyMaxLoss,
    setDailyMaxLoss,
    hasAutoTradedToday,
    isKillSwitchTriggered,
    isMarketOpen,
    isFeedDelayed,
    isPreviousSessionShowing,
    isLiveSession,
    sessionDisplayDate,
    isMstockConnected,
    realOptionCandles,
    realOptionContract,
    realOptionLtp,
    isLoading,
    error: apiError
  } = useTradingSimulation();

  const [isBacktestModalOpen, setIsBacktestModalOpen] = useState(false);
  const [isBrokerModalOpen, setIsBrokerModalOpen] = useState(false);
  const [replayedDay, setReplayedDay] = useState(null);
  const [replayedOptionData, setReplayedOptionData] = useState({ candles: [], contract: null });
  const [mobileTab, setMobileTab] = useState('all'); // 'all', 'chart', 'signal'
  const [chartMode, setChartMode] = useState('SPOT'); // 'SPOT' | 'OPTION'

  // Active display data (live session or historical replay session)
  const isReplaying = Boolean(replayedDay);
  const activeCandles = isReplaying ? replayedDay.candles : liveCandles;
  const currentPrice = isReplaying
    ? (activeCandles.length > 0 ? activeCandles[activeCandles.length - 1].close : 0)
    : livePrice;
  const priceChange = isReplaying && activeCandles.length > 0
    ? Number((currentPrice - activeCandles[0].open).toFixed(2))
    : livePriceChange;
  const priceChangePercent = isReplaying && activeCandles.length > 0 && activeCandles[0].open > 0
    ? Number(((priceChange / activeCandles[0].open) * 100).toFixed(2))
    : livePriceChangePercent;
  const currentVWAP = isReplaying && activeCandles.length > 0
    ? Number((activeCandles.reduce((a, c) => a + c.close, 0) / activeCandles.length).toFixed(2))
    : liveVwap;

  const activeSignal = isReplaying ? {
    action: replayedDay.trade.type,
    actionText: replayedDay.trade.actionText,
    strikeName: replayedDay.trade.strike,
    instrument: replayedDay.trade.instrument || (replayedDay.trade.strike?.includes('SENSEX') ? 'SENSEX' : 'NIFTY'),
    lotSize: replayedDay.trade.lotSize || (replayedDay.trade.strike?.includes('SENSEX') ? 20 : 65),
    spotTrigger: replayedDay.trade.spotEntry,
    optionEntry: replayedDay.trade.entryPrice,
    optionSl: replayedDay.trade.sl,
    optionTarget1: replayedDay.trade.target1,
    optionTarget2: replayedDay.trade.target2,
    accuracy: replayedDay.trade.accuracy || 85,
    timestamp: replayedDay.trade.time,
    rawDate: replayedDay.trade.rawDate,
    result: replayedDay.trade.result,
    status: replayedDay.trade.status,
    entryCandleIndex: replayedDay.trade.entryCandleIndex,
    exitCandleIndex: replayedDay.trade.exitCandleIndex,
    exitPrice: replayedDay.trade.exitPrice,
    pnl: replayedDay.trade.pnl
  } : liveActiveSignal;

  const handleLoadDayToChart = (candles, trade) => {
    setReplayedDay({ candles, trade });
    setReplayedOptionData({ candles: [], contract: null });
    if (isMstockActive() && trade?.strike && trade?.rawDate) {
      const instKey = trade.instrument || (trade.strike?.includes('SENSEX') ? 'SENSEX' : 'NIFTY');
      fetchRealOptionSessionData(trade.strike, trade.rawDate, false)
        .then((optData) => {
          if (optData?.candles?.length > 0) {
            setReplayedOptionData({ candles: optData.candles, contract: optData.contract || null });
            const anchoredTrade = trade.isRealOptionAnchored
              ? trade
              : anchorSignalToRealOptionCandles(trade, optData.candles, candles, instKey);
            setReplayedDay(prev => (
              prev && prev.trade?.rawDate === trade.rawDate && prev.trade?.strike === trade.strike
                ? { ...prev, trade: anchoredTrade }
                : prev
            ));
          }
        })
        .catch(() => {});
    }
  };

  const handleResetToLive = () => {
    setReplayedDay(null);
    setReplayedOptionData({ candles: [], contract: null });
  };

  return (
    <div className="min-h-screen lg:h-screen w-full max-w-full overflow-x-clip flex flex-col bg-[#f8fafc] text-slate-800 lg:overflow-hidden font-sans">

      {/* Top Sleek Sahi / Kite Style Navbar */}
      <Navbar
        selectedInstrument={instrument}
        onSelectInstrument={selectInstrument}
        currentPrice={currentPrice}
        priceChange={priceChange}
        priceChangePercent={priceChangePercent}
        onOpenBacktest={() => setIsBacktestModalOpen(true)}
        onOpenBrokerSettings={() => setIsBrokerModalOpen(true)}
        isMstockConnected={isMstockConnected}
        isMarketOpen={isMarketOpen}
        isFeedDelayed={isFeedDelayed && !isReplaying}
      />

      {/* Main Dashboard Container */}
      <main className="flex-1 min-h-0 w-full p-2 sm:p-3 flex flex-col gap-2.5 lg:overflow-hidden pb-20 lg:pb-2.5">

        {/* Replay Banner if in Historical Replay Mode */}
        {isReplaying && (
          <div className="bg-slate-900 border border-slate-800 text-white px-3 py-1.5 rounded-xl shadow-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
              <Calendar className="w-3.5 h-3.5 text-blue-400" />
              <span>
                REPLAYING REAL SESSION: <strong>{replayedDay.trade.date}</strong> — {replayedDay.trade.type === 'BUY_CE' ? 'CALL' : 'PUT'} Trade Triggered at {replayedDay.trade.time} (Outcome: {replayedDay.trade.result})
              </span>
            </div>
            <button
              onClick={handleResetToLive}
              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold transition flex items-center gap-1 shadow-2xs cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Return to Real Session</span>
            </button>
          </div>
        )}

        {/* Previous Session Fallback Banner (Only shown in early morning when today's candles have not arrived yet) */}
        {!isReplaying && isPreviousSessionShowing && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-xl shadow-2xs flex items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
              <span>
                <strong>{instrument === 'SENSEX' ? 'BSE SENSEX' : 'NIFTY 50'} Feed Opening:</strong> Showing previous session (<strong>{sessionDisplayDate || 'Yesterday'}</strong>) until today&apos;s first candle streams (~09:20 AM).
              </span>
            </div>
            {instrument === 'SENSEX' && (
              <button
                onClick={() => selectInstrument('NIFTY')}
                className="px-2.5 py-0.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-[11px] font-bold transition shrink-0 cursor-pointer"
              >
                Switch to NIFTY 50
              </button>
            )}
          </div>
        )}

        {/* Live BSE Feed Latency Note (Shown only when today's live candles ARE streaming, informing user of ~15-min free exchange latency) */}
        {!isReplaying && !isPreviousSessionShowing && isFeedDelayed && (
          <div className="bg-blue-50/80 border border-blue-200/80 text-blue-900 px-3 py-1.5 rounded-xl shadow-2xs flex items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0"></span>
              <span>
                <strong>{instrument === 'SENSEX' ? 'BSE SENSEX' : 'NIFTY 50'} Live Feed Active ({sessionDisplayDate}):</strong> Today&apos;s live candles &amp; V3 Institutional Signals are running. Free exchange data has ~10-15m update interval.
              </span>
            </div>
          </div>
        )}

        {/* Upper Core Area (Chart + Trade Signal) */}
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 sm:gap-2.5">

          {/* Main Real-Market Chart */}
          <div className={`col-span-12 lg:col-span-8 ${mobileTab === 'all' || mobileTab === 'chart' ? 'block' : 'hidden'
            } lg:block ${mobileTab === 'chart'
              ? 'h-[calc(100dvh-170px)] min-h-[500px]'
              : 'h-[460px] sm:h-[540px] lg:h-full'
            } min-h-0`}>
            <TradingChart
              instrument={isReplaying ? (replayedDay.trade.strike?.includes('SENSEX') ? 'SENSEX' : 'NIFTY') : instrument}
              candles={activeCandles}
              cpr={liveCpr}
              currentVWAP={currentVWAP}
              currentPrice={currentPrice}
              activeSignal={activeSignal}
              onOpenBacktest={() => setIsBacktestModalOpen(true)}
              chartMode={chartMode}
              onToggleChartMode={setChartMode}
              realOptionCandles={isReplaying ? replayedOptionData.candles : realOptionCandles}
              realOptionContract={isReplaying ? replayedOptionData.contract : realOptionContract}
              realOptionLtp={isReplaying ? null : realOptionLtp}
              isMstockConnected={isMstockConnected}
            />
          </div>

          {/* Real-Market Trade Signal & Paper Trade Manager Column */}
          <div className={`col-span-12 lg:col-span-4 ${mobileTab === 'all' || mobileTab === 'signal' ? 'flex' : 'hidden'
            } lg:flex flex-col gap-2.5 min-h-0 lg:h-full lg:overflow-y-auto`}>
            <SignalCard
              activeSignal={activeSignal}
              currentSpotPrice={currentPrice}
              onExecutePaperTrade={executePaperTrade}
              chartMode={chartMode}
              onToggleChartMode={(mode) => {
                setChartMode(mode);
                if (mobileTab === 'signal') setMobileTab('chart');
              }}
            />

            <PaperTradeManager
              paperBalance={paperBalance}
              positions={positions}
              closedTrades={closedTrades}
              onClosePosition={closePositionManually}
              onResetAccount={resetPaperAccount}
              autoPaperEnabled={autoPaperEnabled}
              onToggleAutoPaper={setAutoPaperEnabled}
              autoPaperLots={autoPaperLots}
              onChangeAutoLots={setAutoPaperLots}
              dailyMaxLoss={dailyMaxLoss}
              onChangeDailyMaxLoss={setDailyMaxLoss}
              hasAutoTradedToday={hasAutoTradedToday}
              isKillSwitchTriggered={isKillSwitchTriggered}
              isLiveSession={isLiveSession}
            />
          </div>

        </div>

      </main>

      {/* Sahi / Dhan Style Native Mobile Bottom App Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] px-2 py-1.5 flex items-center justify-around pb-[calc(env(safe-area-inset-bottom,4px)+6px)]">

        {/* Tab 1: Overview */}
        <button
          onClick={() => setMobileTab('all')}
          className={`flex flex-col items-center justify-center flex-1 py-1 transition cursor-pointer ${mobileTab === 'all' ? 'text-blue-600 font-extrabold' : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] tracking-tight">Overview</span>
        </button>

        {/* Tab 2: Chart */}
        <button
          onClick={() => setMobileTab('chart')}
          className={`flex flex-col items-center justify-center flex-1 py-1 transition cursor-pointer ${mobileTab === 'chart' ? 'text-blue-600 font-extrabold' : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
        >
          <TrendingUp className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] tracking-tight">Chart</span>
        </button>

        {/* Tab 3: Signal */}
        <button
          onClick={() => setMobileTab('signal')}
          className={`flex flex-col items-center justify-center flex-1 py-1 transition cursor-pointer relative ${mobileTab === 'signal' ? 'text-blue-600 font-extrabold' : 'text-slate-400 hover:text-slate-600 font-medium'
            }`}
        >
          <Zap className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] tracking-tight">Signal</span>
          {activeSignal && activeSignal.action !== 'WAIT' && (
            <span className="absolute top-0.5 right-1/4 w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          )}
        </button>

        {/* Tab 4: Backtest Report */}
        <button
          onClick={() => setIsBacktestModalOpen(true)}
          className="flex flex-col items-center justify-center flex-1 py-1 text-slate-400 hover:text-slate-600 font-medium transition cursor-pointer"
        >
          <Database className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] tracking-tight">Report</span>
        </button>

      </nav>

      {/* Backtest Modal */}
      <BacktestModal
        isOpen={isBacktestModalOpen}
        onClose={() => setIsBacktestModalOpen(false)}
        onLoadDayToChart={handleLoadDayToChart}
        currentInstrument={instrument}
      />

      {/* m.Stock Direct Type B Broker Login & Settings Modal */}
      <BrokerSettingsModal
        isOpen={isBrokerModalOpen}
        onClose={() => setIsBrokerModalOpen(false)}
        testStrikeName={activeSignal?.strikeName}
        testSessionDate={activeSignal?.rawDate}
      />

    </div>
  );
}
