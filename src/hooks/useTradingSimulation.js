import { useState, useEffect, useCallback, useRef } from 'react';
import {
  calculateCPR,
  calculateEMA,
  calculateVWAP
} from '../data/tradingLogic';
import {
  INSTRUMENTS,
  fetchLatestSession,
  updateLockedTradeStatus,
  calculateDynamicOptionPremium,
  calcOptionPriceFromSpot,
  getLockedLiveSignal,
  saveLockedLiveSignal,
  anchorTradeToRealOptionLtp,
  anchorSignalToRealOptionCandles
} from '../services/marketDataService';
import {
  isMstockActive,
  fetchRealOptionSessionData,
  getTodayIST
} from '../services/mstockService';
import {
  playSignalChime,
  playTargetChime,
  playSlChime
} from '../services/audioService';

// Check if Indian Stock Market (NSE / BSE) is open in IST
export function checkIsMarketOpen() {
  const now = new Date();
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);

  const day = istDate.getDay();
  if (day === 0 || day === 6) return false; // Saturday / Sunday

  const hours = istDate.getHours();
  const minutes = istDate.getMinutes();
  const totalMins = hours * 60 + minutes;

  const marketOpenMins = 9 * 60 + 15; // 09:15 AM IST
  const marketCloseMins = 15 * 60 + 30; // 03:30 PM IST

  return totalMins >= marketOpenMins && totalMins <= marketCloseMins;
}

function getIstMinutesNow() {
  const now = new Date();
  const istDate = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  return istDate.getHours() * 60 + istDate.getMinutes();
}

export function useTradingSimulation() {
  const [instrument, setInstrument] = useState('NIFTY'); // 'NIFTY' | 'SENSEX'
  const [candles, setCandles] = useState([]);
  const [prevDay, setPrevDay] = useState(null);
  const [confirmedTrade, setConfirmedTrade] = useState(null);
  const [isMarketOpen, setIsMarketOpen] = useState(checkIsMarketOpen());
  const [isFeedDelayed, setIsFeedDelayed] = useState(false);
  const [isPreviousSessionShowing, setIsPreviousSessionShowing] = useState(false);
  const [isLiveSession, setIsLiveSession] = useState(false);
  const [sessionDisplayDate, setSessionDisplayDate] = useState('');
  const [feedSource, setFeedSource] = useState('Yahoo Exchange');
  const [isMstockConnected, setIsMstockConnected] = useState(isMstockActive);
  const [realOptionCandles, setRealOptionCandles] = useState([]);
  const [realOptionContract, setRealOptionContract] = useState(null);
  const [realOptionLtp, setRealOptionLtp] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Paper Trading State with LocalStorage Persistence across Page Refresh
  const [paperBalance, setPaperBalance] = useState(() => {
    if (typeof window === 'undefined') return 100000;
    try {
      const saved = localStorage.getItem('nifty_pro_paper_balance');
      return saved !== null && !isNaN(Number(saved)) ? Number(saved) : 100000;
    } catch {
      return 100000;
    }
  });

  const [positions, setPositions] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('nifty_pro_paper_positions');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [closedTrades, setClosedTrades] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('nifty_pro_paper_closed_trades');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Auto Paper Trading Pilot State (persisted in localStorage; runs in-browser with strict safety guards)
  const [autoPaperEnabled, setAutoPaperEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('nifty_pro_auto_paper_enabled') === 'true';
    } catch {
      return false;
    }
  });

  const [autoPaperLots, setAutoPaperLots] = useState(() => {
    if (typeof window === 'undefined') return 1;
    try {
      const v = Number(localStorage.getItem('nifty_pro_auto_paper_lots'));
      return v >= 1 && v <= 10 ? v : 1;
    } catch {
      return 1;
    }
  });

  const [dailyMaxLoss, setDailyMaxLoss] = useState(() => {
    if (typeof window === 'undefined') return 3000;
    try {
      const v = Number(localStorage.getItem('nifty_pro_daily_max_loss'));
      return v >= 500 ? v : 3000;
    } catch {
      return 3000;
    }
  });

  const [autoTradedKeys, setAutoTradedKeys] = useState(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('nifty_pro_auto_traded_keys');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('nifty_pro_auto_paper_enabled', String(autoPaperEnabled)); } catch {}
  }, [autoPaperEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('nifty_pro_auto_paper_lots', String(autoPaperLots)); } catch {}
  }, [autoPaperLots]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('nifty_pro_daily_max_loss', String(dailyMaxLoss)); } catch {}
  }, [dailyMaxLoss]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('nifty_pro_auto_traded_keys', JSON.stringify(autoTradedKeys)); } catch {}
  }, [autoTradedKeys]);

  // Automatically sync paper trade changes to localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('nifty_pro_paper_balance', String(paperBalance));
    } catch (e) {
      console.error('Failed to save paper balance:', e);
    }
  }, [paperBalance]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('nifty_pro_paper_positions', JSON.stringify(positions));
    } catch (e) {
      console.error('Failed to save paper positions:', e);
    }
  }, [positions]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('nifty_pro_paper_closed_trades', JSON.stringify(closedTrades));
    } catch (e) {
      console.error('Failed to save paper closed trades:', e);
    }
  }, [closedTrades]);

  const currentConfig = INSTRUMENTS[instrument] || INSTRUMENTS.NIFTY;
  const activeInstrumentRef = useRef(instrument);
  const lastOutcomeRef = useRef({}); // Track per-signal status so Target/SL chime fires ONCE live
  const isFetchingRef = useRef(false); // Guard to prevent overlapping fetches during ultra-fast 3s polling

  // Fetch real market session for the selected instrument
  const loadRealMarketData = useCallback(async (targetInstrument = instrument, silent = false, force = false) => {
    if (isFetchingRef.current && !force && activeInstrumentRef.current === targetInstrument) return;
    isFetchingRef.current = true;
    try {
      if (!silent) setIsLoading(true);
      setError(null);
      const data = await fetchLatestSession(targetInstrument);

      // Guard against stale async responses if user switched instrument mid-request
      if (activeInstrumentRef.current !== targetInstrument) return;

      if (data && data.candles && data.candles.length > 0) {
        setCandles(data.candles);
        setPrevDay(data.prevDay);
        setIsFeedDelayed(Boolean(data.isFeedDelayed));
        setIsPreviousSessionShowing(Boolean(data.isPreviousSessionShowing));
        setIsLiveSession(Boolean(data.isLiveSession));
        setSessionDisplayDate(data.sessionDisplayDate || '');
        setFeedSource(data.feedSource || 'Yahoo Exchange');

        const existingLocked = getLockedLiveSignal(targetInstrument, data.latestDate);
        const candidateStrike = existingLocked?.strike || data.confirmedTrade?.strike;
        let realOptionState = null;

        // Fetch real Exchange Option candles + live LTP BEFORE locking/evaluating so Signal, Chart & Paper Trade stay 1:1
        if (isMstockActive() && candidateStrike) {
          try {
            const optData = await fetchRealOptionSessionData(candidateStrike, data.latestDate, true);
            if (activeInstrumentRef.current !== targetInstrument) return;
            if (optData) {
              setRealOptionCandles(optData.candles || []);
              setRealOptionContract(optData.contract || null);
              const optLtp = optData.liveQuote?.ltp ?? null;
              setRealOptionLtp(optLtp);
              realOptionState = {
                ltp: optLtp,
                candles: optData.candles || []
              };
            } else {
              setRealOptionCandles([]);
              setRealOptionContract(null);
              setRealOptionLtp(null);
            }
          } catch {
            // fallback gracefully to Spot-derived option model
          }
        } else {
          setRealOptionCandles([]);
          setRealOptionContract(null);
          setRealOptionLtp(null);
        }

        let finalTrade = data.confirmedTrade;

        if (data.isLiveSession) {
          // LIVE SESSION LOCKING: Once a signal fires in live market, lock it for the day
          // so it NEVER flickers, disappears, or repaints on subsequent polls!
          if (existingLocked) {
            let baseLocked = existingLocked;
            // Re-anchor an OPEN unanchored signal to real Option LTP / candles if available now
            if (!baseLocked.isRealOptionAnchored && baseLocked.status === 'OPEN') {
              if (realOptionState?.ltp != null) {
                baseLocked = anchorTradeToRealOptionLtp(baseLocked, realOptionState.ltp, targetInstrument);
              } else if (realOptionState?.candles?.length > 0) {
                baseLocked = anchorSignalToRealOptionCandles(baseLocked, realOptionState.candles, data.candles, targetInstrument);
              }
            }
            const updatedLocked = updateLockedTradeStatus(
              baseLocked,
              data.candles,
              data.regularMarketPrice,
              targetInstrument,
              realOptionState
            );
            // Fire audio chime if trade just transitioned live from OPEN -> TARGET_HIT or SL_HIT
            const lockKey = `${targetInstrument}_${data.latestDate}`;
            if (existingLocked.status === 'OPEN' && updatedLocked.status === 'TARGET_HIT' && lastOutcomeRef.current[lockKey] !== 'TARGET_HIT') {
              playTargetChime();
              lastOutcomeRef.current[lockKey] = 'TARGET_HIT';
            } else if (existingLocked.status === 'OPEN' && updatedLocked.status === 'SL_HIT' && lastOutcomeRef.current[lockKey] !== 'SL_HIT') {
              playSlChime();
              lastOutcomeRef.current[lockKey] = 'SL_HIT';
            }
            saveLockedLiveSignal(targetInstrument, data.latestDate, updatedLocked);
            finalTrade = updatedLocked;
          } else if (data.confirmedTrade) {
            // First time signal triggers live today -> anchor to real Option LTP / candles (if live) & lock immediately!
            let anchoredTrade = data.confirmedTrade;
            if (realOptionState?.ltp != null) {
              anchoredTrade = anchorTradeToRealOptionLtp(anchoredTrade, realOptionState.ltp, targetInstrument);
              anchoredTrade = { ...anchoredTrade, currentOptPrice: realOptionState.ltp };
            } else if (realOptionState?.candles?.length > 0) {
              anchoredTrade = anchorSignalToRealOptionCandles(anchoredTrade, realOptionState.candles, data.candles, targetInstrument);
            }
            saveLockedLiveSignal(targetInstrument, data.latestDate, anchoredTrade);
            playSignalChime();
            finalTrade = anchoredTrade;
          }
        } else {
          if (data.latestDate === getTodayIST() && existingLocked && (existingLocked.status === 'TARGET_HIT' || existingLocked.status === 'SL_HIT' || existingLocked.isRealOptionAnchored)) {
            // After market close on today's date, preserve the live locked signal so Main Chart matches Summary Report & Replay
            finalTrade = existingLocked;
          }
          // For any post-close / previous-day session, if real Option candles loaded, anchor Entry/SL/Targets onto them
          if (finalTrade && !finalTrade.isRealOptionAnchored && realOptionState?.candles?.length > 0) {
            finalTrade = anchorSignalToRealOptionCandles(finalTrade, realOptionState.candles, data.candles, targetInstrument);
          }
        }

        setConfirmedTrade(finalTrade);
      }
    } catch (err) {
      console.error(`Error fetching real market data for ${targetInstrument}:`, err);
      setError(err.message || 'Error loading live market data');
    } finally {
      isFetchingRef.current = false;
      if (!silent) setIsLoading(false);
    }
  }, [instrument]);

  // Switch between NIFTY 50 and BSE SENSEX
  const selectInstrument = useCallback((newInstrument) => {
    if (newInstrument === instrument) return;
    activeInstrumentRef.current = newInstrument;
    isFetchingRef.current = false; // Immediately release lock for instant switch
    setInstrument(newInstrument);
    setCandles([]);
    setConfirmedTrade(null);
    setRealOptionCandles([]);
    setRealOptionContract(null);
    setRealOptionLtp(null);
  }, [instrument]);

  // Fetch on mount or when instrument changes + ultra-fast 3s live market polling + m.Stock auth sync
  useEffect(() => {
    activeInstrumentRef.current = instrument;
    isFetchingRef.current = false;
    loadRealMarketData(instrument, false, true); // Force immediate fetch!

    const handleBrokerUpdate = () => {
      setIsMstockConnected(isMstockActive());
      isFetchingRef.current = false;
      loadRealMarketData(activeInstrumentRef.current, false, true);
    };
    window.addEventListener('mstock-config-updated', handleBrokerUpdate);

    const interval = setInterval(() => {
      const open = checkIsMarketOpen();
      setIsMarketOpen(open);
      setIsMstockConnected(isMstockActive());
      loadRealMarketData(instrument, true, false);
    }, 3000); // 3s ultra-fast live polling

    return () => {
      clearInterval(interval);
      window.removeEventListener('mstock-config-updated', handleBrokerUpdate);
    };
  }, [instrument, loadRealMarketData]);

  // Derived metrics from 100% real candles
  const hasCandles = candles.length > 0;
  const lastCandle = hasCandles ? candles[candles.length - 1] : null;
  const firstCandle = hasCandles ? candles[0] : null;

  const currentPrice = lastCandle ? lastCandle.close : currentConfig.defaultPrice;
  const dayOpen = firstCandle ? firstCandle.open : currentPrice;
  const dayHigh = hasCandles ? Math.max(...candles.map(c => c.high)) : currentPrice;
  const dayLow = hasCandles ? Math.min(...candles.map(c => c.low)) : currentPrice;
  const priceChange = hasCandles ? Number((currentPrice - dayOpen).toFixed(2)) : 0;
  const priceChangePercent = (hasCandles && dayOpen > 0) ? Number(((priceChange / dayOpen) * 100).toFixed(2)) : 0;

  // Real CPR calculation
  const cpr = prevDay
    ? calculateCPR(prevDay.high, prevDay.low, prevDay.close)
    : (hasCandles ? calculateCPR(dayHigh, dayLow, currentPrice) : {
      pivot: currentPrice,
      tc: currentPrice + (instrument === 'SENSEX' ? 45 : 15),
      bc: currentPrice - (instrument === 'SENSEX' ? 45 : 15),
      r1: currentPrice + (instrument === 'SENSEX' ? 100 : 35),
      s1: currentPrice - (instrument === 'SENSEX' ? 100 : 35),
      r2: currentPrice + (instrument === 'SENSEX' ? 200 : 70),
      s2: currentPrice - (instrument === 'SENSEX' ? 200 : 70),
      cprWidth: instrument === 'SENSEX' ? 90 : 30,
      cprType: 'Narrow CPR (Trending)'
    });

  // Real Technical Indicators
  const vwapSeries = hasCandles ? calculateVWAP(candles) : [];
  const currentVWAP = vwapSeries.length > 0 ? vwapSeries[vwapSeries.length - 1].value : currentPrice;
  const ema9Series = hasCandles ? calculateEMA(candles, 9) : [];
  const ema21Series = hasCandles ? calculateEMA(candles, 21) : [];
  const currentEma9 = ema9Series.length > 0 ? ema9Series[ema9Series.length - 1].value : currentPrice;
  const currentEma21 = ema21Series.length > 0 ? ema21Series[ema21Series.length - 1].value : currentPrice;

  // Active Signal synchronizes 100% with confirmedTrade
  const activeSignal = confirmedTrade ? {
    action: confirmedTrade.type,
    actionText: confirmedTrade.type === 'BUY_CE' ? 'BUY CALL (BULLISH)' : 'BUY PUT (BEARISH)',
    strikeName: confirmedTrade.strike,
    instrument: confirmedTrade.instrument || currentConfig.id,
    lotSize: confirmedTrade.lotSize || currentConfig.lotSize,
    spotTrigger: confirmedTrade.spotEntry,
    optionEntry: confirmedTrade.entryPrice,
    currentOptPrice: confirmedTrade.currentOptPrice || confirmedTrade.exitPrice || confirmedTrade.entryPrice,
    optionSl: confirmedTrade.sl,
    optionTarget1: confirmedTrade.target1,
    optionTarget2: confirmedTrade.target2,
    accuracy: confirmedTrade.accuracy || 88,
    timestamp: confirmedTrade.time,
    rawDate: confirmedTrade.rawDate,
    result: confirmedTrade.result,
    status: confirmedTrade.status,
    entryCandleIndex: confirmedTrade.entryCandleIndex,
    exitCandleIndex: confirmedTrade.exitCandleIndex,
    exitPrice: confirmedTrade.exitPrice,
    pnl: confirmedTrade.pnl
  } : (() => {
    const waitAtmStrike = Math.round(currentPrice / currentConfig.strikeStep) * currentConfig.strikeStep;
    const nowSec = Math.floor(Date.now() / 1000);
    const dynamicWaitEntry = calculateDynamicOptionPremium(
      currentPrice,
      waitAtmStrike,
      'BUY_CE',
      nowSec,
      instrument
    );
    return {
      action: 'WAIT',
      actionText: 'Awaiting Setup',
      strikeName: `${currentConfig.shortName} ${waitAtmStrike} CE`,
      instrument: currentConfig.id,
      lotSize: currentConfig.lotSize,
      spotTrigger: currentPrice,
      optionEntry: dynamicWaitEntry,
      currentOptPrice: dynamicWaitEntry,
      optionSl: Number((dynamicWaitEntry * (1 - currentConfig.slPct)).toFixed(1)),
      optionTarget1: Number((dynamicWaitEntry * (1 + currentConfig.target1Pct)).toFixed(1)),
      optionTarget2: Number((dynamicWaitEntry * (1 + currentConfig.target2Pct)).toFixed(1)),
      accuracy: 0,
      timestamp: '--'
    };
  })();

  // Audio alert chime when a new non-locked signal appears
  const lastSignalRef = useRef(null);
  useEffect(() => {
    if (activeSignal && activeSignal.action !== 'WAIT' && activeSignal.strikeName) {
      const sigKey = `${activeSignal.instrument}_${activeSignal.strikeName}_${activeSignal.timestamp}`;
      if (lastSignalRef.current && lastSignalRef.current !== sigKey) {
        playSignalChime();
      }
      lastSignalRef.current = sigKey;
    }
  }, [activeSignal?.instrument, activeSignal?.strikeName, activeSignal?.timestamp, activeSignal?.action]);

  const todayIST = getTodayIST();
  const todayClosedPnl = closedTrades
    .filter(t => t.rawDate === todayIST)
    .reduce((acc, t) => acc + (t.pnl || 0), 0);
  const isKillSwitchTriggered = todayClosedPnl <= -dailyMaxLoss;
  const autoTradeKeyToday = `${instrument}_${todayIST}`;
  const hasAutoTradedToday = autoTradedKeys.includes(autoTradeKeyToday);

  // Paper Trade Execution (Supports both Manual Click & Automated Paper Pilot)
  const executePaperTrade = useCallback((signal, options = { isAuto: false }) => {
    if (!signal || signal.action === 'WAIT') return false;

    const isAuto = Boolean(options?.isAuto);
    const qty = signal.lotSize || currentConfig.lotSize;

    // When m.Stock is live & connected, prefer real Exchange Option LTP as execution fill price
    const liveEntry = (isMstockConnected && realOptionLtp != null && confirmedTrade?.strike === signal.strikeName)
      ? Number(realOptionLtp.toFixed(1))
      : signal.optionEntry;

    const t1Spread = Math.max(5, Number((signal.optionTarget1 - signal.optionEntry).toFixed(1)));
    const t2Spread = Math.max(10, Number((signal.optionTarget2 - signal.optionEntry).toFixed(1)));
    const slSpread = Math.max(4, Number((signal.optionEntry - signal.optionSl).toFixed(1)));

    const requiredMargin = Math.round(liveEntry * qty);

    if (paperBalance < requiredMargin) {
      if (!isAuto) {
        alert(`Insufficient virtual balance! Required: ₹${requiredMargin.toLocaleString('en-IN')}. Please reset funds.`);
      }
      return false;
    }

    const newPosition = {
      id: (isAuto ? 'auto-' : 'pos-') + Date.now(),
      isAuto,
      rawDate: getTodayIST(),
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      type: signal.action,
      strike: signal.strikeName,
      instrument: signal.instrument || currentConfig.id,
      qty,
      entryPrice: liveEntry,
      currentPrice: liveEntry,
      spotAtEntry: (hasCandles && currentPrice) ? currentPrice : (signal.spotTrigger || currentConfig.defaultPrice),
      sl: Number(Math.max(1, liveEntry - slSpread).toFixed(1)),
      target1: Number((liveEntry + t1Spread).toFixed(1)),
      target2: Number((liveEntry + t2Spread).toFixed(1)),
      pnl: 0,
      pnlPercent: 0
    };

    setPaperBalance(prev => prev - requiredMargin);
    setPositions(prev => [newPosition, ...prev]);
    return true;
  }, [paperBalance, currentConfig.id, currentConfig.lotSize, currentConfig.defaultPrice, hasCandles, currentPrice, isMstockConnected, realOptionLtp, confirmedTrade?.strike]);

  // Auto Paper Buy Engine (Triggers ONLY during real live market hours when OPEN setup fires & passes guards)
  useEffect(() => {
    if (!autoPaperEnabled || !isLiveSession || isLoading || !hasCandles) return;
    if (!confirmedTrade || confirmedTrade.status !== 'OPEN') return;
    if (isKillSwitchTriggered || hasAutoTradedToday) return;

    const istMins = getIstMinutesNow();
    if (istMins < (9 * 60 + 15) || istMins >= (15 * 60 + 10)) return;

    const alreadyOpenSameStrike = positions.some(
      p => p.instrument === instrument && p.strike === confirmedTrade.strike
    );
    if (alreadyOpenSameStrike) return;

    const ok = executePaperTrade(
      { ...activeSignal, lotSize: currentConfig.lotSize * autoPaperLots },
      { isAuto: true }
    );
    if (ok) {
      setAutoTradedKeys(prev => (prev.includes(autoTradeKeyToday) ? prev : [...prev, autoTradeKeyToday]));
      playSignalChime();
    }
  }, [
    autoPaperEnabled,
    isLiveSession,
    isLoading,
    hasCandles,
    confirmedTrade,
    isKillSwitchTriggered,
    hasAutoTradedToday,
    positions,
    instrument,
    activeSignal,
    currentConfig.lotSize,
    autoPaperLots,
    autoTradeKeyToday,
    executePaperTrade
  ]);

  // Live P&L tracking and Auto Target 1 / SL / 3:15 PM EOD Exit for open paper trade positions
  useEffect(() => {
    // CRITICAL GUARD: Never evaluate live P&L or auto-exits during initial loading or before real candles are fetched.
    // This prevents dummy initial fallback prices from triggering a false premature Stop Loss on page refresh!
    if (positions.length === 0 || !hasCandles || isLoading || !currentPrice) return;

    const isEodSquareOff = isLiveSession && getIstMinutesNow() >= (15 * 60 + 15);
    let hasExits = false;
    const remainingPositions = [];
    const newClosed = [];
    let fundToAdd = 0;

    positions.forEach(pos => {
      // Never evaluate a NIFTY position against SENSEX spot price (or vice versa) when user switches tabs
      if (pos.instrument && pos.instrument !== instrument) {
        remainingPositions.push(pos);
        return;
      }

      const isCe = pos.type === 'BUY_CE';
      const spotDelta = isCe ? (currentPrice - pos.spotAtEntry) : (pos.spotAtEntry - currentPrice);
      const posDelta = pos.instrument === 'SENSEX' ? 0.50 : 0.52;
      const useRealOptQuote = isMstockConnected && realOptionLtp != null && confirmedTrade?.strike === pos.strike;
      const liveOptPrice = useRealOptQuote
        ? Number(realOptionLtp.toFixed(1))
        : calcOptionPriceFromSpot(pos.entryPrice, spotDelta, posDelta, 1);
      const livePnl = Number(((liveOptPrice - pos.entryPrice) * pos.qty).toFixed(2));
      const livePnlPct = Number((((liveOptPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(1));
      const t1Pct = pos.entryPrice > 0 ? Math.abs(Math.round(((pos.target1 - pos.entryPrice) / pos.entryPrice) * 100)) : 18;
      const slPct = pos.entryPrice > 0 ? Math.abs(Math.round(((pos.entryPrice - pos.sl) / pos.entryPrice) * 100)) : 14;

      // Auto Target 1 Exit
      if (liveOptPrice >= pos.target1) {
        hasExits = true;
        fundToAdd += pos.target1 * pos.qty;
        playTargetChime();
        newClosed.push({
          id: 'closed-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          isAuto: Boolean(pos.isAuto),
          rawDate: pos.rawDate || todayIST,
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          type: pos.type,
          strike: pos.strike,
          instrument: pos.instrument,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice: pos.target1,
          pnl: Number(((pos.target1 - pos.entryPrice) * pos.qty).toFixed(2)),
          reason: pos.isAuto ? `🤖 Auto-Booked Target 1 (+${t1Pct}%)` : `🎯 Target 1 Auto-Booked (+${t1Pct}%)`,
          status: 'PROFIT'
        });
      }
      // Auto Stop Loss Exit
      else if (liveOptPrice <= pos.sl) {
        hasExits = true;
        fundToAdd += pos.sl * pos.qty;
        playSlChime();
        newClosed.push({
          id: 'closed-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          isAuto: Boolean(pos.isAuto),
          rawDate: pos.rawDate || todayIST,
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          type: pos.type,
          strike: pos.strike,
          instrument: pos.instrument,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice: pos.sl,
          pnl: Number(((pos.sl - pos.entryPrice) * pos.qty).toFixed(2)),
          reason: pos.isAuto ? `🤖 Auto-Cut SL (-${slPct}%)` : `🛑 Stop Loss Auto-Cut (-${slPct}%)`,
          status: 'LOSS'
        });
      }
      // Auto 03:15 PM Intraday Square-Off
      else if (pos.isAuto && isEodSquareOff) {
        hasExits = true;
        fundToAdd += liveOptPrice * pos.qty;
        newClosed.push({
          id: 'closed-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          isAuto: true,
          rawDate: pos.rawDate || todayIST,
          time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          type: pos.type,
          strike: pos.strike,
          instrument: pos.instrument,
          qty: pos.qty,
          entryPrice: pos.entryPrice,
          exitPrice: liveOptPrice,
          pnl: livePnl,
          reason: '🤖 3:15 PM Auto Square-Off',
          status: livePnl >= 0 ? 'PROFIT' : 'LOSS'
        });
      }
      // Position still active - update live price & PnL
      else {
        remainingPositions.push({
          ...pos,
          currentPrice: liveOptPrice,
          pnl: livePnl,
          pnlPercent: livePnlPct
        });
      }
    });

    if (hasExits) {
      if (fundToAdd > 0) setPaperBalance(b => b + fundToAdd);
      setClosedTrades(closed => [...newClosed, ...closed]);
      setPositions(remainingPositions);
    } else {
      const changed = positions.some((p, idx) => {
        const updated = remainingPositions[idx];
        return updated && (p.currentPrice !== updated.currentPrice || p.pnl !== updated.pnl);
      });
      if (changed) {
        setPositions(remainingPositions);
      }
    }
  }, [currentPrice, realOptionLtp, isMstockConnected, confirmedTrade?.strike, instrument, hasCandles, isLoading, isLiveSession, todayIST, currentConfig.delta]);

  const closePositionManually = (positionId) => {
    const pos = positions.find(p => p.id === positionId);
    if (!pos) return;

    const returnFund = pos.currentPrice * pos.qty;
    setPaperBalance(b => b + returnFund);

    setClosedTrades(closed => [
      {
        id: 'closed-' + Date.now(),
        isAuto: Boolean(pos.isAuto),
        rawDate: pos.rawDate || todayIST,
        time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        type: pos.type,
        strike: pos.strike,
        instrument: pos.instrument,
        qty: pos.qty,
        entryPrice: pos.entryPrice,
        exitPrice: pos.currentPrice,
        pnl: pos.pnl,
        reason: 'Manual Exit by Trader',
        status: pos.pnl >= 0 ? 'PROFIT' : 'LOSS'
      },
      ...closed
    ]);

    setPositions(prev => prev.filter(p => p.id !== positionId));
  };

  const resetPaperAccount = useCallback(() => {
    setPaperBalance(100000);
    setPositions([]);
    setClosedTrades([]);
    setAutoTradedKeys([]);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nifty_pro_paper_balance', '100000');
        localStorage.removeItem('nifty_pro_paper_positions');
        localStorage.removeItem('nifty_pro_paper_closed_trades');
        localStorage.removeItem('nifty_pro_auto_traded_keys');
      } catch (e) {
        console.error('Failed to clear paper storage:', e);
      }
    }
  }, []);

  return {
    instrument,
    instrumentConfig: currentConfig,
    selectInstrument,
    candles,
    hasCandles,
    currentPrice,
    dayOpen,
    dayHigh,
    dayLow,
    priceChange,
    priceChangePercent,
    cpr,
    currentVWAP,
    currentEma9,
    currentEma21,
    activeSignal,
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
    todayClosedPnl,
    isMarketOpen,
    isFeedDelayed,
    isPreviousSessionShowing,
    isLiveSession,
    sessionDisplayDate,
    feedSource,
    isMstockConnected,
    realOptionCandles,
    realOptionContract,
    realOptionLtp,
    isLoading,
    error,
    refreshData: () => loadRealMarketData(instrument, false, true)
  };
}
