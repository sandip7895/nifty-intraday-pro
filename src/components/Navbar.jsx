import React, { useState, useEffect } from 'react';
import {
  BarChart2,
  Maximize2,
  Minimize2,
  Plug
} from 'lucide-react';

export default function Navbar({
  selectedInstrument = 'NIFTY',
  onSelectInstrument,
  currentPrice,
  priceChange,
  priceChangePercent,
  onOpenBacktest,
  onOpenBrokerSettings,
  isMstockConnected = false,
  isMarketOpen,
  isFeedDelayed = false
}) {
  const isUp = priceChange >= 0;
  const [isFullscreen, setIsFullscreen] = useState(false);

  const statusDotClass = isFeedDelayed
    ? 'bg-amber-500 animate-pulse'
    : isMarketOpen
      ? 'bg-emerald-500 animate-pulse'
      : 'bg-slate-400';

  const statusLabel = isMstockConnected
    ? 'm.Stock Live'
    : isFeedDelayed
      ? `${selectedInstrument === 'SENSEX' ? 'BSE' : 'NSE'} 15m Delayed`
      : isMarketOpen
        ? (selectedInstrument === 'SENSEX' ? 'BSE Live (3s)' : 'NSE Live (3s)')
        : 'Closed';

  const statusTextClass = isMstockConnected
    ? 'text-emerald-700'
    : isFeedDelayed
      ? 'text-amber-700'
      : 'text-slate-600';

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => console.log(err));
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(err => console.log(err));
      }
    }
  };

  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-2.5 sm:px-4 py-1.5 sm:py-2 shrink-0 z-30 shadow-2xs w-full max-w-full overflow-hidden sticky top-0 font-sans">
      <div className="w-full flex items-center justify-between gap-2 sm:gap-2.5 min-w-0">
        
        {/* Left: Brand Identity (INTRADAY PRO) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Institutional Obsidian Squircle Logo Icon */}
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-slate-950 p-1 flex items-center justify-center shadow-xs border border-slate-800 shrink-0 relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600/10 via-transparent to-emerald-600/10 pointer-events-none"></div>
            {/* Geometric Candlestick & Breakout Emblem */}
            <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full shrink-0">
              <defs>
                <linearGradient id="imSurge" x1="14" y1="18" x2="25" y2="6" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#10b981" />
                </linearGradient>
              </defs>
              {/* Pillar 1 */}
              <line x1="8.5" y1="7" x2="8.5" y2="25" stroke="#38bdf8" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
              <rect x="7" y="11" width="3" height="9" rx="0.8" fill="#38bdf8" />
              
              {/* Pillar 2 */}
              <line x1="15.5" y1="9" x2="15.5" y2="24" stroke="#60a5fa" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
              <rect x="14" y="13" width="3" height="8" rx="0.8" fill="#3b82f6" />
              
              {/* Surge Line */}
              <path d="M15.5 13L19.5 17L24.5 7" stroke="url(#imSurge)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              
              {/* Breakout Candle */}
              <line x1="24.5" y1="4.5" x2="24.5" y2="23" stroke="#10b981" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
              <rect x="23" y="7" width="3" height="11" rx="0.8" fill="#10b981" />
              
              {/* Target Apex Spark */}
              <circle cx="24.5" cy="7" r="1.6" fill="#ffffff" stroke="#10b981" strokeWidth="1" />
            </svg>
          </div>

          {/* Premium Typography Wordmark */}
          <div className="flex flex-col justify-center leading-none">
            <div className="flex items-center gap-1 leading-none">
              <span className="font-black text-slate-900 text-xs sm:text-sm tracking-tight font-sans leading-none">
                INTRADAY
              </span>
              <span className="px-1 py-0.5 rounded text-[8px] sm:text-[8.5px] font-bold uppercase tracking-wider bg-blue-600 text-white shadow-2xs font-mono leading-none flex items-center">
                PRO
              </span>
            </div>
            <span className="text-[7px] sm:text-[7.5px] text-slate-400 font-extrabold tracking-widest uppercase mt-0.5 font-sans leading-none">
              TERMINAL
            </span>
          </div>
        </div>

        {/* Center: Desktop/Tablet High-Contrast Spot Ticker (Mobile moves cleanly to row 2 below) */}
        <div className="hidden sm:flex items-center justify-center gap-1.5 font-mono shrink-0">
          <span className="text-sm md:text-base font-extrabold text-slate-900 tracking-tight leading-none whitespace-nowrap">
            ₹{currentPrice.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
          </span>
          <span className={`text-xs font-bold px-1.5 py-0.5 rounded leading-none shrink-0 whitespace-nowrap flex items-center justify-center ${
            isUp ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
          }`}>
            {isUp ? '+' : ''}{priceChangePercent}%
          </span>
        </div>

        {/* Right: Switcher + Market Status + Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0 justify-end">
          
          {/* Sahi / Kite Style Index Switcher Pill */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => onSelectInstrument && onSelectInstrument('NIFTY')}
              className={`px-2 py-1 sm:py-0.5 text-[10px] sm:text-xs font-black rounded-md transition cursor-pointer leading-none flex items-center justify-center ${
                selectedInstrument === 'NIFTY'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              NIFTY
            </button>
            <button
              type="button"
              onClick={() => onSelectInstrument && onSelectInstrument('SENSEX')}
              className={`px-2 py-1 sm:py-0.5 text-[10px] sm:text-xs font-black rounded-md transition cursor-pointer leading-none flex items-center justify-center ${
                selectedInstrument === 'SENSEX'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              SENSEX
            </button>
          </div>

          {/* Market Status Dot (Desktop) */}
          <div className="items-center gap-1 text-[10px] text-slate-500 pl-1 border-l border-slate-200 hidden lg:flex shrink-0">
            <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`}></span>
            <span className={`text-[10px] uppercase font-bold ${statusTextClass}`}>
              {statusLabel}
            </span>
          </div>

          {/* Broker Connect Button (Fits cleanly on mobile with icon + dot, full text on >=370px/sm+) */}
          {onOpenBrokerSettings && (
            <button
              type="button"
              onClick={onOpenBrokerSettings}
              title={isMstockConnected ? 'm.Stock Live Feed Connected' : 'Connect m.Stock Broker API'}
              className={`flex items-center gap-1 px-2 sm:px-2.5 h-[26px] sm:h-[32px] rounded-lg border text-[10.5px] sm:text-[11px] font-bold transition cursor-pointer shadow-2xs shrink-0 whitespace-nowrap ${
                isMstockConnected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-500 hover:text-blue-600'
              }`}
            >
              <Plug className={`w-3.5 h-3.5 shrink-0 ${isMstockConnected ? 'text-emerald-600' : 'text-slate-500'}`} />
              <span className="hidden min-[380px]:inline">{isMstockConnected ? 'm.Stock' : 'Broker'}</span>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isMstockConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`}></span>
            </button>
          )}

          {/* Backtest Button - Visible on Tablet & Desktop (Mobile has bottom tab) */}
          <button
            onClick={onOpenBacktest}
            className="hidden sm:flex items-center gap-1 px-2.5 h-[30px] sm:h-[32px] rounded-lg border border-slate-200 hover:border-blue-500 hover:text-blue-600 bg-slate-50/80 hover:bg-white text-slate-700 text-[11px] sm:text-xs font-semibold transition cursor-pointer shadow-2xs shrink-0"
          >
            <BarChart2 className="w-3.5 h-3.5 text-blue-600" />
            <span>Backtest Report</span>
          </button>

          {/* Native Fullscreen (Desktop only) */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            className="hidden md:flex w-[30px] sm:w-[32px] h-[30px] sm:h-[32px] items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer shrink-0"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

        </div>

      </div>

      {/* Mobile Row 2: Clean Spot Ticker + Feed Status Bar (Never clips on small screens) */}
      <div className="flex sm:hidden items-center justify-between gap-2 mt-1.5 pt-1.5 border-t border-slate-100">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-black text-slate-700 uppercase tracking-wide shrink-0">
            {selectedInstrument === 'SENSEX' ? 'BSE SENSEX' : 'NIFTY 50'}
          </span>
          <span className="text-slate-300 text-[10px]">•</span>
          <span className="flex items-center gap-1 min-w-0">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`}></span>
            <span className={`text-[9.5px] uppercase font-bold truncate ${statusTextClass}`}>
              {statusLabel}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 font-mono shrink-0">
          <span className="text-xs font-extrabold text-slate-900 tracking-tight leading-none whitespace-nowrap">
            ₹{currentPrice.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
          </span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded leading-none whitespace-nowrap ${
            isUp ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
          }`}>
            {isUp ? '+' : ''}{priceChangePercent}%
          </span>
        </div>
      </div>
    </header>
  );
}
