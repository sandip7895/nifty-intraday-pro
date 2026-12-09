import React, { useState, useEffect } from 'react';
import {
  X,
  Zap,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Eye,
  EyeOff,
  Server,
  RefreshCw,
  Lock,
  Trash2,
  KeyRound,
  LogOut
} from 'lucide-react';
import {
  getMstockConfig,
  saveMstockConfig,
  clearMstockConfig,
  isMstockActive,
  mstockLoginStep1,
  mstockVerifySession,
  diagnoseMstockOptionFeed,
  getTodayIST
} from '../services/mstockService';

export default function BrokerSettingsModal({ isOpen, onClose, testStrikeName = 'NIFTY 26000 CE', testSessionDate }) {
  const [config, setConfig] = useState(getMstockConfig);
  const [clientCodeInput, setClientCodeInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authMode, setAuthMode] = useState('TOTP'); // 'TOTP' | 'OTP'
  const [otpInput, setOtpInput] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);

  useEffect(() => {
    if (isOpen) {
      const cfg = getMstockConfig();
      setConfig(cfg);
      setClientCodeInput(cfg.clientCode || '');
      setApiKeyInput(cfg.apiKey || '');
      setPasswordInput('');
      setOtpInput('');
      setRefreshToken('');
      setStatusBanner(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isSessionLive = isMstockActive();
  const isSessionExpired = config.status === 'SESSION_EXPIRED';

  const handleStep1Login = async (e) => {
    e?.preventDefault();
    setStatusBanner(null);
    setIsSubmitting(true);
    try {
      const res = await mstockLoginStep1(clientCodeInput, passwordInput, apiKeyInput);
      setRefreshToken(res.refreshToken);
      setPasswordInput(''); // clear password from memory immediately
      setConfig(getMstockConfig());
      setStatusBanner({
        success: true,
        message: authMode === 'TOTP'
          ? 'Step 1 verified! Enter your 6-digit Authenticator TOTP below.'
          : 'OTP sent to your registered mobile/email! Enter the OTP below.'
      });
    } catch (err) {
      setStatusBanner({
        success: false,
        message: err.message || 'Step 1 login failed. Check Client Code, Password & API Key.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStep2Verify = async (e) => {
    e?.preventDefault();
    setStatusBanner(null);
    setIsSubmitting(true);
    try {
      const res = await mstockVerifySession(apiKeyInput, refreshToken, otpInput, authMode);
      setConfig(res.config || getMstockConfig());
      setOtpInput('');
      setRefreshToken('');
      setStatusBanner({
        success: true,
        message: res.message
      });
    } catch (err) {
      setStatusBanner({
        success: false,
        message: err.message || '2FA verification failed. Please double-check your code.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTestQuote = async () => {
    setIsTesting(true);
    setStatusBanner(null);
    try {
      if (!isMstockActive()) {
        setStatusBanner({
          success: false,
          message: 'Complete today’s 2FA Login first to test live Exchange quotes.'
        });
        return;
      }
      const diag = await diagnoseMstockOptionFeed(testStrikeName || 'NIFTY 26000 CE', testSessionDate || getTodayIST());
      if (diag.ok && diag.candlesCount > 0) {
        window.dispatchEvent(new Event('mstock-config-updated'));
        setStatusBanner({
          success: true,
          message: `m.Stock Real Feed Ready! NIFTY Spot: ${diag.spotLtp || '--'} • Master: ${diag.masterCount} contracts • ${diag.contract.tradingSymbol}: ${diag.candlesCount} candles (Close ₹${diag.lastCandle?.close}, Live LTP ₹${diag.optLtp || '--'})`
        });
      } else {
        setStatusBanner({
          success: false,
          message: `Diagnostic (${diag.step}): Spot=${diag.spotLtp || '--'}, Master=${diag.masterCount ?? 0}, Contract=${diag.contract?.tradingSymbol || 'none'} (${diag.contract?.token || ''}), Candles=${diag.candlesCount ?? 0}. ${diag.lastHistError || diag.message || ''}`
        });
      }
    } catch (err) {
      setStatusBanner({
        success: false,
        message: err.message || 'Diagnostic test failed.'
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleDisconnectSession = () => {
    const updated = saveMstockConfig({
      accessToken: '',
      tokenDate: '',
      isEnabled: false,
      status: 'DISCONNECTED'
    });
    if (updated) setConfig(updated);
    setRefreshToken('');
    setStatusBanner({ success: true, message: 'Daily session disconnected. Falling back to Yahoo feed.' });
  };

  const handleClearAll = () => {
    clearMstockConfig();
    setConfig(getMstockConfig());
    setClientCodeInput('');
    setApiKeyInput('');
    setPasswordInput('');
    setOtpInput('');
    setRefreshToken('');
    setStatusBanner(null);
  };

  const handleCopyKey = () => {
    if (apiKeyInput) {
      navigator.clipboard.writeText(apiKeyInput);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto font-sans">
      <div className="relative w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 sm:p-5 flex flex-col my-auto max-h-[92dvh] overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white shadow-xs shrink-0">
              <Zap className="w-4 h-4 fill-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-1.5 flex-wrap">
                <span>m.Stock Live Feed</span>
                <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase border leading-none ${
                  isSessionLive
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : isSessionExpired
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}>
                  {isSessionLive ? 'LIVE TODAY' : isSessionExpired ? 'TOKEN EXPIRED' : 'DISCONNECTED'}
                </span>
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium truncate">
                Mirae Asset Type B API • Real Exchange Spot &amp; Option Candles
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Security Shield Banner */}
        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5 mb-3 text-xs flex items-start gap-2">
          <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span className="text-emerald-900 text-[10.5px] leading-snug">
            <strong>Private Client-Side Session:</strong> Password &amp; OTP are never saved. Only your daily JWT token &amp; API Key stay inside your own browser&apos;s storage.
          </span>
        </div>

        {isSessionLive ? (
          /* Active Live Session View */
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  m.Stock Direct Feed Connected
                </span>
                <span className="font-mono text-[10px] font-bold text-emerald-700 bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                  {getTodayIST()}
                </span>
              </div>
              <p className="text-[11px] text-emerald-800">
                Client: <strong className="font-mono">{config.clientCode}</strong> • Real NSE/BSE Option Candles &amp; Quotes enabled when contracts are active.
              </p>
            </div>

            {statusBanner && (
              <div className={`p-2 rounded-lg text-xs flex items-center gap-1.5 ${
                statusBanner.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {statusBanner.success ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                <span>{statusBanner.message}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTestQuote}
                  disabled={isTesting}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                  <span>Test Live Quote</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectSession}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 hover:bg-amber-50 text-amber-800 text-xs font-bold transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleClearAll}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                <span>Clear Keys</span>
              </button>
            </div>
          </div>
        ) : (
          /* 2-Step Type B Daily Login Wizard */
          <form onSubmit={refreshToken ? handleStep2Verify : handleStep1Login} className="space-y-3 text-xs">

            {/* Step 1 Fields: Client Code, API Key, Password */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Client Code
                </label>
                <input
                  type="text"
                  value={clientCodeInput}
                  onChange={(e) => setClientCodeInput(e.target.value)}
                  disabled={Boolean(refreshToken)}
                  placeholder="e.g. AB12345"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-slate-900 font-mono font-bold text-xs transition disabled:opacity-60"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  2FA Method
                </label>
                <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAuthMode('TOTP')}
                    disabled={Boolean(refreshToken)}
                    className={`flex-1 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      authMode === 'TOTP' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    TOTP App
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('OTP')}
                    disabled={Boolean(refreshToken)}
                    className={`flex-1 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      authMode === 'OTP' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    SMS OTP
                  </button>
                </div>
              </div>
            </div>

            {/* API Key */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  API Key (Type B)
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="p-0.5 hover:bg-slate-200 rounded text-slate-500 transition cursor-pointer"
                    title={showApiKey ? 'Hide' : 'Show'}
                  >
                    {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="p-0.5 hover:bg-slate-200 rounded text-slate-500 transition cursor-pointer"
                    title="Copy Key"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                disabled={Boolean(refreshToken)}
                placeholder="Paste your regenerated m.Stock Type B API Key..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-slate-900 font-mono text-xs transition disabled:opacity-60"
              />
            </div>

            {!refreshToken ? (
              /* Step 1: Password */
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    m.Stock Login Password (Used Once, Never Saved)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-0.5 hover:bg-slate-200 rounded text-slate-500 transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your m.Stock trading password..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-slate-900 font-mono text-xs transition"
                />
              </div>
            ) : (
              /* Step 2: 6-digit TOTP or OTP */
              <div>
                <label className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block mb-1">
                  Enter 6-Digit {authMode === 'TOTP' ? 'Authenticator TOTP' : 'SMS / Email OTP'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder={authMode === 'TOTP' ? '6-digit code from Google Auth / TOTP app' : 'Enter OTP received on mobile'}
                  className="w-full px-3 py-2 rounded-lg border-2 border-blue-400 bg-white text-slate-900 font-mono font-extrabold text-sm tracking-widest transition"
                />
              </div>
            )}

            {/* Hybrid Fallback Info */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2 text-[10.5px] text-slate-600 flex items-start gap-2">
              <Server className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span className="text-slate-500 leading-snug">
                When connected, charts pull <strong>real Exchange Option Candles &amp; 3s LTP</strong> directly from m.Stock. Without login, the free Yahoo engine continues working smoothly.
              </span>
            </div>

            {statusBanner && (
              <div className={`p-2 rounded-lg text-xs flex items-center gap-1.5 ${
                statusBanner.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {statusBanner.success ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                <span>{statusBanner.message}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
              <div className="flex items-center gap-1.5">
                {refreshToken && (
                  <button
                    type="button"
                    onClick={() => { setRefreshToken(''); setOtpInput(''); setStatusBanner(null); }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    ← Back
                  </button>
                )}
                {(config.apiKey || config.clientCode) && (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {isSubmitting
                    ? 'Connecting...'
                    : refreshToken
                      ? `Verify ${authMode} & Go Live`
                      : 'Login & Continue'}
                </span>
              </button>
            </div>
          </form>
        )}

      </div>
    </div>
  );
}
