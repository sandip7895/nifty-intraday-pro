// m.Stock (Mirae Asset) Direct Type B OpenAPI Service
// Powers zero-lag live market quotes, real NSE/BSE Option historical candles, and real-time option LTP

const STORAGE_KEY = 'nifty_pro_mstock_config';
const MASTER_CACHE_PREFIX = 'nifty_pro_mstock_opt_master_v2_';
const PROXY_BASE = '/mstock-api';

export function getTodayIST() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

// Zero-Exposure Secure Default: No credentials hardcoded in codebase or public git bundles
const DEFAULT_CONFIG = {
  clientCode: '',
  apiKey: '',
  accessToken: '',
  tokenDate: '',
  isEnabled: false,
  brokerName: 'm.Stock (Mirae Asset)',
  apiType: 'Type B',
  status: 'DISCONNECTED', // 'DISCONNECTED' | 'SESSION_EXPIRED' | 'ACTIVE'
  lastConnected: null
};

// Index Spot token mapping for m.Stock Type B
export const MSTOCK_TOKENS = {
  NIFTY: {
    symbol: 'NIFTY 50',
    exchange: 'NSE',
    optExchange: 'NFO',
    token: '26000',
    lotSize: 65,
    strikeStep: 50
  },
  SENSEX: {
    symbol: 'SENSEX',
    exchange: 'BSE',
    optExchange: 'BFO',
    token: '1',
    lotSize: 20,
    strikeStep: 100
  }
};

function notifyConfigUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('mstock-config-updated'));
  }
}

/**
 * Get m.Stock broker configuration strictly from user's private browser localStorage
 */
export function getMstockConfig() {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    // Auto-detect daily JWT expiration across calendar days
    if (parsed.accessToken && parsed.tokenDate && parsed.tokenDate !== getTodayIST()) {
      return {
        ...parsed,
        accessToken: '',
        status: 'SESSION_EXPIRED'
      };
    }
    return parsed;
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Save updated m.Stock broker configuration (never stores passwords or OTPs)
 */
export function saveMstockConfig(newConfig) {
  if (typeof window === 'undefined') return null;
  try {
    const current = getMstockConfig();
    const merged = { ...current, ...newConfig, lastUpdated: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    notifyConfigUpdated();
    return merged;
  } catch (err) {
    console.error('Failed to save m.Stock config:', err);
    return null;
  }
}

/**
 * Remove credentials & cached master from browser completely
 */
export function clearMstockConfig() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(MASTER_CACHE_PREFIX)) localStorage.removeItem(k);
    });
    notifyConfigUpdated();
  } catch {
    // ignore
  }
}

/**
 * Check if m.Stock direct broker session is valid & active for today
 */
export function isMstockActive() {
  const config = getMstockConfig();
  return Boolean(
    config.isEnabled &&
    config.apiKey &&
    config.clientCode &&
    config.accessToken &&
    config.tokenDate === getTodayIST()
  );
}

function isApiSuccess(json) {
  if (!json) return false;
  const s = String(json.status || '').toLowerCase();
  return s === 'true' || s === 'success' || s === 'ok';
}

function getAuthHeaders(config = getMstockConfig()) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Mirae-Version': '1',
    'X-PrivateKey': config.apiKey
  };
  if (config.accessToken) {
    headers['Authorization'] = `Bearer ${config.accessToken}`;
  }
  return headers;
}

function handlePotentialAuthExpiry(statusCode, json) {
  const msg = String(json?.message || '');
  const isTokenErr = json?.error_type === 'TokenException' || /token.*(expired|invalid)|jwt.*expired/i.test(msg);
  if (statusCode === 401 || isTokenErr) {
    saveMstockConfig({
      accessToken: '',
      status: 'SESSION_EXPIRED'
    });
    return true;
  }
  return false;
}

/**
 * Step 1 of m.Stock Type B Login: Client Code + Password -> returns refreshToken & triggers OTP (if not using TOTP)
 */
export async function mstockLoginStep1(clientCode, password, apiKey) {
  const cleanClient = String(clientCode || '').trim();
  const cleanKey = String(apiKey || '').trim();
  if (!cleanClient || !password || !cleanKey) {
    throw new Error('Client Code, Password, and API Key are required.');
  }

  const response = await fetch(`${PROXY_BASE}/openapi/typeb/connect/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Mirae-Version': '1',
      'X-PrivateKey': cleanKey
    },
    body: JSON.stringify({
      clientcode: cleanClient,
      password,
      totp: '',
      state: ''
    })
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || !isApiSuccess(json)) {
    throw new Error(json?.message || `Login failed (HTTP ${response.status})`);
  }

  const refreshToken = json?.data?.jwtToken || json?.data?.refreshToken || json?.data?.request_token;
  if (!refreshToken) {
    throw new Error('Login succeeded but m.Stock did not return a refresh/request token.');
  }

  // Persist only non-sensitive Client Code & API Key locally (never the password!)
  saveMstockConfig({
    clientCode: cleanClient,
    apiKey: cleanKey
  });

  return {
    refreshToken,
    message: json?.message || 'Credentials verified. Enter your OTP or TOTP.'
  };
}

/**
 * Step 2 of m.Stock Type B Login: Verify 6-digit TOTP or SMS OTP to obtain today's live JWT Access Token
 */
export async function mstockVerifySession(apiKey, refreshToken, code, mode = 'TOTP') {
  const cleanKey = String(apiKey || '').trim();
  const cleanCode = String(code || '').trim();
  if (!cleanKey || !refreshToken || !cleanCode) {
    throw new Error('API Key, session token, and verification code are required.');
  }

  const isTotp = mode === 'TOTP';
  const endpoint = isTotp
    ? `${PROXY_BASE}/openapi/typeb/session/verifytotp`
    : `${PROXY_BASE}/openapi/typeb/session/token`;

  const payload = isTotp
    ? { api_key: cleanKey, refreshToken, totp: cleanCode }
    : { refreshToken, otp: cleanCode };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Mirae-Version': '1',
      'X-PrivateKey': cleanKey
    },
    body: JSON.stringify(payload)
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || !isApiSuccess(json)) {
    throw new Error(json?.message || `Verification failed (HTTP ${response.status})`);
  }

  const accessToken = json?.data?.jwtToken || json?.data?.access_token;
  if (!accessToken) {
    throw new Error('Verification succeeded but no JWT access token was returned.');
  }

  const updated = saveMstockConfig({
    apiKey: cleanKey,
    accessToken,
    tokenDate: getTodayIST(),
    isEnabled: true,
    status: 'ACTIVE',
    lastConnected: Date.now()
  });

  return {
    config: updated,
    message: 'm.Stock Type B Live Session activated for today!'
  };
}

/**
 * Parse quote object regardless of slight Type B envelope differences
 */
function extractQuoteEntry(json, exchange, token) {
  const data = json?.data;
  if (!data) return null;

  if (data[exchange] && data[exchange][token]) {
    return data[exchange][token];
  }
  if (Array.isArray(data.fetched) && data.fetched.length > 0) {
    return data.fetched.find(
      (item) => String(item.symbolToken || item.token || item.exchangeToken) === String(token)
    ) || data.fetched[0];
  }
  if (Array.isArray(data) && data.length > 0) {
    return data[0];
  }
  return null;
}

/**
 * Fetch live quote (LTP / OHLC) for ANY exchange + token from m.Stock Type B
 */
export async function fetchMstockTokenQuote(exchange, token) {
  if (!isMstockActive()) return null;
  const config = getMstockConfig();

  try {
    const response = await fetch(`${PROXY_BASE}/openapi/typeb/instruments/quote`, {
      method: 'POST',
      headers: getAuthHeaders(config),
      body: JSON.stringify({
        mode: 'OHLC',
        exchangeTokens: {
          [exchange]: [String(token)]
        }
      })
    });

    const json = await response.json().catch(() => null);
    if (!response.ok) {
      handlePotentialAuthExpiry(response.status, json);
      return null;
    }
    if (!isApiSuccess(json)) {
      handlePotentialAuthExpiry(response.status, json);
      return null;
    }

    const q = extractQuoteEntry(json, exchange, String(token));
    const ltp = q?.ltp ?? q?.lastPrice ?? q?.close;
    if (ltp != null && !isNaN(Number(ltp))) {
      return {
        ltp: Number(ltp),
        open: q?.open != null ? Number(q.open) : null,
        high: q?.high != null ? Number(q.high) : null,
        low: q?.low != null ? Number(q.low) : null,
        close: q?.close != null ? Number(q.close) : null,
        timestamp: Date.now(),
        source: 'm.Stock Direct'
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Convenience wrapper for Index Spot Quote ('NIFTY' | 'SENSEX')
 */
export async function fetchMstockQuote(instrumentKey = 'NIFTY') {
  const mapping = MSTOCK_TOKENS[instrumentKey] || MSTOCK_TOKENS.NIFTY;
  return fetchMstockTokenQuote(mapping.exchange, mapping.token);
}

/**
 * Parse m.Stock candle timestamp (e.g. "2026-12-04 09:15", "2026-12-04T09:15:00+05:30", "2026-12-04T09:15:00+05")
 * Always treats bare timestamps as IST (+05:30).
 */
function parseMstockTimestampSec(tsStr) {
  if (typeof tsStr === 'number') {
    return Math.floor(tsStr > 1e12 ? tsStr / 1000 : tsStr);
  }
  const s = String(tsStr || '').trim();
  if (!s) return null;

  // Normalize "+05" shorthand (found in mStock mocks) to "+05:30"
  let normalized = s.replace(' ', 'T');
  if (/[+-]\d{2}$/.test(normalized)) {
    normalized = normalized.replace(/([+-]\d{2})$/, (m) => (m === '+05' ? '+05:30' : `${m}:00`));
  }
  if (!/[+-]\d{2}:?\d{2}|Z$/i.test(normalized)) {
    // Bare timestamp: append IST offset
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
      normalized += ':00+05:30';
    } else {
      normalized += '+05:30';
    }
  }
  const ms = Date.parse(normalized);
  return isNaN(ms) ? null : Math.floor(ms / 1000);
}

const winningHistComboByExch = {};
let lastHistError = '';

function getNowClampedIstHHMM() {
  const now = new Date();
  const istStr = now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  if (istStr < '09:16') return '09:16';
  if (istStr > '15:30') return '15:30';
  return istStr;
}

function toDmyDate(isoDateTimeStr, includeTime = false) {
  const m = String(isoDateTimeStr || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/);
  if (!m) return isoDateTimeStr;
  const dmy = `${m[3]}-${m[2]}-${m[1]}`;
  return (includeTime && m[4]) ? `${dmy} ${m[4]}` : dmy;
}

/**
 * Fetch real 5-minute OHLCV candles for an Index Spot or Option Token from m.Stock Type B
 */
export async function fetchMstockHistoricalCandles(exchange, symboltoken, fromDateStr, toDateStr) {
  if (!isMstockActive() || !exchange || !symboltoken) return [];
  const config = getMstockConfig();

  const tryFetch = async ({ targetMethod, interval, useDmy, includeTime }) => {
    const fDate = useDmy ? toDmyDate(fromDateStr, includeTime) : (includeTime ? fromDateStr : fromDateStr.slice(0, 10));
    const tDate = useDmy ? toDmyDate(toDateStr, includeTime) : (includeTime ? toDateStr : toDateStr.slice(0, 10));

    const headers = getAuthHeaders(config);
    if (targetMethod === 'GET') {
      headers['X-Target-Method'] = 'GET';
    }

    const response = await fetch(`${PROXY_BASE}/openapi/typeb/instruments/historical`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        exchange,
        symboltoken: String(symboltoken),
        interval,
        fromdate: fDate,
        todate: tDate
      })
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !isApiSuccess(json) || !Array.isArray(json?.data?.candles)) {
      lastHistError = json?.message || `HTTP ${response.status} (${targetMethod} ${interval})`;
      return { ok: false, status: response.status, json, candles: null };
    }
    return { ok: true, status: response.status, json, candles: json.data.candles };
  };

  try {
    const cachedCombo = winningHistComboByExch[exchange];
    const combos = cachedCombo ? [cachedCombo] : [
      { targetMethod: 'POST', interval: 'FIVE_MINUTE', useDmy: false, includeTime: true },
      { targetMethod: 'GET', interval: 'FIVE_MINUTE', useDmy: false, includeTime: true },
      { targetMethod: 'POST', interval: '5minute', useDmy: false, includeTime: true },
      { targetMethod: 'GET', interval: '5minute', useDmy: false, includeTime: true },
      { targetMethod: 'POST', interval: 'FIVE_MINUTE', useDmy: true, includeTime: false },
      { targetMethod: 'GET', interval: 'FIVE_MINUTE', useDmy: true, includeTime: false }
    ];

    let rawCandles = null;
    for (const combo of combos) {
      const res = await tryFetch(combo);
      if (res.ok && res.candles && res.candles.length > 0) {
        winningHistComboByExch[exchange] = combo;
        rawCandles = res.candles;
        lastHistError = '';
        break;
      }
      if (res.candles && res.candles.length === 0) {
        // Valid response, just empty for that range
        rawCandles = [];
      }
    }

    if (!rawCandles || rawCandles.length === 0) return [];

    const bucketMap = new Map();
    for (const row of rawCandles) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const rawSec = parseMstockTimestampSec(row[0]);
      if (!rawSec) continue;
      const time = Math.floor(rawSec / 300) * 300;
      const open = Number(row[1]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const volume = Number(row[5]) || 1000;
      if ([open, high, low, close].some((v) => isNaN(v))) continue;

      bucketMap.set(time, { time, open, high, low, close, volume });
    }

    return Array.from(bucketMap.values()).sort((a, b) => a.time - b.time);
  } catch (err) {
    lastHistError = err?.message || 'Network error';
    return [];
  }
}

// Month name lookup for expiry parsing (e.g., "08DEC2026" or "08-DEC-2026")
const MONTH_MAP = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12'
};

function normalizeExpiryISO(rawExp) {
  const s = String(rawExp || '').trim().toUpperCase();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  // "08DEC2026" or "08-DEC-2026" or "08DEC26"
  const m = s.match(/^(\d{1,2})[-/\s]?([A-Z]{3})[-/\s]?(\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = MONTH_MAP[m[2]] || '01';
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

function normalizeStrikeValue(rawStrike) {
  const n = Number(rawStrike);
  if (!n || isNaN(n)) return 0;
  // Many Indian broker scrip masters store F&O strikes multiplied by 100 (paise)
  return n >= 1000000 ? n / 100 : n;
}

function extractOptionEntry(symbol, name, rawExch, rawToken, rawExpiry, rawStrike, rawInstType) {
  const exch = String(rawExch || '').toUpperCase().trim();
  if (exch !== 'NFO' && exch !== 'BFO') return null;

  const sym = String(symbol || '').toUpperCase().trim();
  const nm = String(name || '').toUpperCase().trim();

  // Handle BOTH mStock field order (symbol="NIFTY", name="NIFTY25DEC19500CE")
  // AND standard CSV order (tradingsymbol="NIFTY25DEC19500CE", name="NIFTY")
  const isNifty = nm === 'NIFTY' || sym === 'NIFTY' ||
    (/^NIFTY\d/.test(nm) && !nm.startsWith('NIFTYNXT')) ||
    (/^NIFTY\d/.test(sym) && !sym.startsWith('NIFTYNXT'));
  const isSensex = nm === 'SENSEX' || sym === 'SENSEX' || nm === 'BSX' || sym === 'BSX' ||
    (/^(SENSEX|BSX)\d/.test(nm) && !nm.startsWith('SENSEX50')) ||
    (/^(SENSEX|BSX)\d/.test(sym) && !sym.startsWith('SENSEX50'));
  if (!isNifty && !isSensex) return null;

  const contractSym = (nm.endsWith('CE') || nm.endsWith('PE')) ? nm : sym;
  let optType = '';
  if (contractSym.endsWith('CE')) optType = 'CE';
  else if (contractSym.endsWith('PE')) optType = 'PE';
  else if (String(rawInstType).toUpperCase().includes('CE')) optType = 'CE';
  else if (String(rawInstType).toUpperCase().includes('PE')) optType = 'PE';
  if (!optType) return null;

  const strike = normalizeStrikeValue(rawStrike);
  const expiryISO = normalizeExpiryISO(rawExpiry);
  const token = String(rawToken || '').trim();
  if (!token || !strike || !expiryISO) return null;

  return {
    u: isNifty ? 'NIFTY' : 'SENSEX',
    e: exch,
    t: token,
    s: contractSym,
    x: expiryISO,
    k: strike,
    o: optType
  };
}

let memoryOptionMaster = null;
let memoryOptionMasterDate = '';
let masterLoadPromise = null;

/**
 * Download & cache today's NIFTY/SENSEX active NFO/BFO Option Contracts from m.Stock OpenAPIScripMaster
 */
export async function getMstockOptionMaster() {
  if (!isMstockActive()) return [];
  const todayIST = getTodayIST();

  if (memoryOptionMaster && memoryOptionMaster.length > 0 && memoryOptionMasterDate === todayIST) {
    return memoryOptionMaster;
  }

  // Check localStorage compact cache
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(`${MASTER_CACHE_PREFIX}${todayIST}`);
      if (cached) {
        const parsedCache = JSON.parse(cached);
        if (Array.isArray(parsedCache) && parsedCache.length > 0) {
          memoryOptionMaster = parsedCache;
          memoryOptionMasterDate = todayIST;
          return memoryOptionMaster;
        }
      }
    } catch {
      // ignore cache parse errors
    }
  }

  if (masterLoadPromise) return masterLoadPromise;

  masterLoadPromise = (async () => {
    const config = getMstockConfig();
    try {
      const response = await fetch(`${PROXY_BASE}/openapi/typeb/instruments/OpenAPIScripMaster`, {
        method: 'GET',
        headers: {
          'X-Mirae-Version': '1',
          'X-PrivateKey': config.apiKey,
          'Authorization': `Bearer ${config.accessToken}`
        }
      });

      if (!response.ok) return [];
      const text = await response.text();
      const parsed = [];

      if (text.trim().startsWith('[') || text.trim().startsWith('{')) {
        const json = JSON.parse(text);
        const rows = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : []);
        for (const r of rows) {
          // Handle server-filtered compact shape { u, e, t, s, x, k, o } directly
          if (r && r.u && r.e && r.t && r.k && r.o && r.x) {
            parsed.push(r);
            continue;
          }
          const item = extractOptionEntry(
            r.tradingsymbol || r.symbol,
            r.name,
            r.exchange || r.exch_seg,
            r.instrument_token || r.token,
            r.expiry,
            r.strike,
            r.instrument_type || r.instrumenttype
          );
          if (item) parsed.push(item);
        }
      } else {
        // Standard CSV stream
        const lines = text.split(/\r?\n/);
        if (lines.length > 1) {
          const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
          const idx = (names) => {
            for (const n of names) {
              const i = header.indexOf(n);
              if (i !== -1) return i;
            }
            return -1;
          };
          const iToken = idx(['instrument_token', 'token']);
          const iSym = idx(['tradingsymbol', 'symbol']);
          const iName = idx(['name']);
          const iExp = idx(['expiry']);
          const iStrike = idx(['strike']);
          const iType = idx(['instrument_type', 'instrumenttype']);
          const iExch = idx(['exchange', 'exch_seg']);

          for (let li = 1; li < lines.length; li++) {
            const line = lines[li];
            if (!line || (!line.includes('NFO') && !line.includes('BFO'))) continue;
            if (!line.includes('NIFTY') && !line.includes('SENSEX')) continue;
            const cols = line.split(',');
            const item = extractOptionEntry(
              cols[iSym],
              cols[iName],
              cols[iExch],
              cols[iToken],
              cols[iExp],
              cols[iStrike],
              cols[iType]
            );
            if (item) parsed.push(item);
          }
        }
      }

      if (parsed.length > 0) {
        memoryOptionMaster = parsed;
        memoryOptionMasterDate = todayIST;
      }

      if (typeof window !== 'undefined' && parsed.length > 0) {
        try {
          Object.keys(localStorage).forEach((k) => {
            if (k.startsWith('nifty_pro_mstock_opt_master_')) localStorage.removeItem(k);
          });
          localStorage.setItem(`${MASTER_CACHE_PREFIX}${todayIST}`, JSON.stringify(parsed));
        } catch {
          // ignore quota limit if scrip list is large; memory cache still works
        }
      }

      return parsed;
    } catch {
      return [];
    } finally {
      masterLoadPromise = null;
    }
  })();

  return masterLoadPromise;
}

function getExpectedWeeklyExpiryISO(sessionDateISO, underlying) {
  const targetDow = underlying === 'SENSEX' ? 4 : 2; // NIFTY: Tuesday (2), SENSEX: Thursday (4)
  const dt = new Date(`${sessionDateISO}T09:15:00+05:30`);
  if (isNaN(dt.getTime())) return sessionDateISO;
  const currentDow = dt.getUTCDay(); // safe with IST date since 09:15 IST is 03:45 UTC (same calendar date!)
  const daysUntil = (targetDow - currentDow + 7) % 7;
  dt.setUTCDate(dt.getUTCDate() + daysUntil);
  return dt.toISOString().slice(0, 10);
}

/**
 * Find exact exchange token & contract for e.g. "NIFTY 25600 PE" or "SENSEX 83300 PE" on a given IST date.
 * Rejects next-week contracts when the session's true weekly expiry has already expired from OpenAPIScripMaster.
 */
export async function findMstockOptionContract(strikeName, sessionDateISO = getTodayIST()) {
  if (!isMstockActive() || !strikeName) return null;
  const m = String(strikeName).trim().toUpperCase().match(/^(NIFTY|SENSEX)\s+(\d+)\s+(CE|PE)$/);
  if (!m) return null;

  const [, underlying, strikeStr, optType] = m;
  const targetStrike = Number(strikeStr);
  const maxWeeklyExpiryISO = getExpectedWeeklyExpiryISO(sessionDateISO, underlying);

  const master = await getMstockOptionMaster();
  if (!master || master.length === 0) return null;

  const candidates = master
    .filter((item) =>
      item.u === underlying &&
      item.o === optType &&
      Math.abs(item.k - targetStrike) < 0.5 &&
      item.x >= sessionDateISO &&
      item.x <= maxWeeklyExpiryISO
    )
    .sort((a, b) => a.x.localeCompare(b.x));

  if (candidates.length === 0) return null;
  const best = candidates[0];
  return {
    exchange: best.e,
    token: best.t,
    tradingSymbol: best.s,
    expiry: best.x,
    strike: best.k,
    optionType: best.o
  };
}

// Lightweight in-memory cache so 3s polling doesn't re-pull historical bars unnecessarily
const candleCache = new Map();

async function fetchCandlesCached(exchange, token, dateISO, ttlMs = 15000) {
  const key = `${exchange}_${token}_${dateISO}`;
  const now = Date.now();
  const cached = candleCache.get(key);
  if (cached && (now - cached.ts) < ttlMs && cached.data.length > 0) {
    return cached.data;
  }
  const endHHMM = dateISO === getTodayIST() ? getNowClampedIstHHMM() : '15:30';
  const candles = await fetchMstockHistoricalCandles(
    exchange,
    token,
    `${dateISO} 09:15`,
    `${dateISO} ${endHHMM}`
  );
  if (candles && candles.length > 0) {
    candleCache.set(key, { ts: now, data: candles });
  }
  return candles || [];
}

/**
 * Fetch 5-min Spot candles for today/session from m.Stock Type B (throttled to 15s)
 */
export async function fetchMstockSpotCandles(instrumentKey = 'NIFTY', dateISO = getTodayIST()) {
  if (!isMstockActive()) return [];
  const mapping = MSTOCK_TOKENS[instrumentKey] || MSTOCK_TOKENS.NIFTY;
  return fetchCandlesCached(mapping.exchange, mapping.token, dateISO, 15000);
}

/**
 * Fetch REAL Option Contract 5-min candles + live Option LTP for any active strike (e.g. "NIFTY 25600 PE")
 */
export async function fetchRealOptionSessionData(strikeName, sessionDateISO = getTodayIST(), fetchLiveQuote = true) {
  if (!isMstockActive() || !strikeName) return null;

  const contract = await findMstockOptionContract(strikeName, sessionDateISO);
  if (!contract) return null;

  const [candles, liveQuote] = await Promise.all([
    fetchCandlesCached(contract.exchange, contract.token, sessionDateISO, 15000),
    fetchLiveQuote ? fetchMstockTokenQuote(contract.exchange, contract.token) : Promise.resolve(null)
  ]);

  if ((!candles || candles.length === 0) && !liveQuote) {
    return null;
  }

  let mergedCandles = candles ? [...candles] : [];
  if (liveQuote?.ltp && mergedCandles.length > 0 && sessionDateISO === getTodayIST()) {
    const lastIdx = mergedCandles.length - 1;
    const lc = mergedCandles[lastIdx];
    const ltp = Number(liveQuote.ltp.toFixed(2));
    mergedCandles[lastIdx] = {
      ...lc,
      close: ltp,
      high: Math.max(lc.high, ltp),
      low: Math.min(lc.low, ltp)
    };
  }

  return {
    contract,
    candles: mergedCandles,
    liveQuote
  };
}

/**
 * Full diagnostic check for m.Stock Spot Quote, Option Scrip Master, Contract Lookup, and Historical Option Candles
 */
export async function diagnoseMstockOptionFeed(strikeName = 'NIFTY 26000 CE', sessionDateISO = getTodayIST()) {
  if (!isMstockActive()) {
    return { ok: false, step: 'AUTH', message: 'Not logged in for today.' };
  }
  const spotQuote = await fetchMstockQuote('NIFTY');
  const master = await getMstockOptionMaster();
  const contract = await findMstockOptionContract(strikeName, sessionDateISO);
  if (!contract) {
    return {
      ok: false,
      step: 'CONTRACT_LOOKUP',
      spotLtp: spotQuote?.ltp || null,
      masterCount: master?.length || 0,
      message: master?.length > 0
        ? `Loaded ${master.length} option contracts, but could not match ${strikeName} for expiry >= ${sessionDateISO}.`
        : 'OpenAPIScripMaster returned 0 NIFTY/SENSEX option contracts.'
    };
  }
  const candles = await fetchMstockHistoricalCandles(
    contract.exchange,
    contract.token,
    `${sessionDateISO} 09:15`,
    `${sessionDateISO} 15:30`
  );
  const optQuote = await fetchMstockTokenQuote(contract.exchange, contract.token);
  return {
    ok: candles.length > 0 || Boolean(optQuote?.ltp),
    step: candles.length > 0 ? 'READY' : 'HISTORICAL_EMPTY',
    spotLtp: spotQuote?.ltp || null,
    masterCount: master?.length || 0,
    contract,
    candlesCount: candles.length,
    firstCandle: candles[0] || null,
    lastCandle: candles[candles.length - 1] || null,
    optLtp: optQuote?.ltp || null,
    lastHistError
  };
}

function addDaysISO(dateISO, deltaDays) {
  const dt = new Date(`${dateISO}T09:15:00+05:30`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Fetch up to `months` (default 6 = ~180 calendar days) of 5-min Spot candles from m.Stock Type B
 * by paginating in 12-day calendar chunks (safe under m.Stock's 1,000-candle per-request cap).
 */
export async function fetchMstockMultiMonthSpotCandles(instrumentKey = 'NIFTY', months = 6, onProgress = null) {
  if (!isMstockActive()) {
    throw new Error('Connect m.Stock broker login first to fetch 6-Month historical data.');
  }

  const mapping = MSTOCK_TOKENS[instrumentKey] || MSTOCK_TOKENS.NIFTY;
  const totalCalendarDays = months * 30;
  const chunkDays = 12;
  const todayISO = getTodayIST();
  const oldestTargetISO = addDaysISO(todayISO, -totalCalendarDays);

  const chunks = [];
  let cursorEnd = todayISO;
  while (cursorEnd >= oldestTargetISO) {
    const cursorStart = addDaysISO(cursorEnd, -(chunkDays - 1));
    const clampedStart = cursorStart < oldestTargetISO ? oldestTargetISO : cursorStart;
    chunks.push({ from: clampedStart, to: cursorEnd });
    cursorEnd = addDaysISO(clampedStart, -1);
  }

  const allCandlesMap = new Map();
  let emptyStreak = 0;

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const toTime = ch.to === todayISO ? getNowClampedIstHHMM() : '15:30';
    if (onProgress) {
      onProgress({
        step: i + 1,
        total: chunks.length,
        from: ch.from,
        to: ch.to,
        candlesSoFar: allCandlesMap.size
      });
    }

    const candles = await fetchMstockHistoricalCandles(
      mapping.exchange,
      mapping.token,
      `${ch.from} 09:15`,
      `${ch.to} ${toTime}`
    );

    if (candles && candles.length > 0) {
      emptyStreak = 0;
      candles.forEach(c => allCandlesMap.set(c.time, c));
    } else {
      emptyStreak++;
      // If 3 consecutive historical 12-day chunks (36 days) return empty, broker retention limit was likely reached
      if (emptyStreak >= 3 && allCandlesMap.size > 0) {
        break;
      }
    }
  }

  const sortedCandles = Array.from(allCandlesMap.values()).sort((a, b) => a.time - b.time);
  const daysMap = {};
  for (const candle of sortedCandles) {
    const dateKey = new Date(candle.time * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    if (!daysMap[dateKey]) daysMap[dateKey] = [];
    daysMap[dateKey].push(candle);
  }

  const sessions = Object.keys(daysMap)
    .sort()
    .map(dateKey => ({
      date: dateKey,
      displayDate: new Date(`${dateKey}T09:15:00+05:30`).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }),
      candles: daysMap[dateKey]
    }))
    .filter(s => s.candles.length >= 10);

  return {
    sessions,
    totalCandles: sortedCandles.length,
    lastHistError
  };
}
