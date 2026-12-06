import https from 'node:https';

const MONTH_MAP = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12'
};

function normalizeExpiryISO(rawExp) {
  const s = String(rawExp || '').trim().toUpperCase();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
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
  return n >= 1000000 ? n / 100 : n;
}

function buildCompactOptionRow(exch, token, underlyingField, nameField, expiryRaw, strikeRaw, instTypeRaw) {
  const ex = String(exch || '').toUpperCase().trim();
  if (ex !== 'NFO' && ex !== 'BFO') return null;

  const uRaw = String(underlyingField || '').toUpperCase().trim();
  const nRaw = String(nameField || '').toUpperCase().trim();

  // Handle BOTH mStock field order (symbol="NIFTY", name="NIFTY25DEC19500CE")
  // AND standard CSV order (tradingsymbol="NIFTY25DEC19500CE", name="NIFTY")
  const isNifty = uRaw === 'NIFTY' || nRaw === 'NIFTY' ||
    (/^NIFTY\d/.test(nRaw) && !nRaw.startsWith('NIFTYNXT')) ||
    (/^NIFTY\d/.test(uRaw) && !uRaw.startsWith('NIFTYNXT'));
  const isSensex = uRaw === 'SENSEX' || nRaw === 'SENSEX' || uRaw === 'BSX' || nRaw === 'BSX' ||
    (/^(SENSEX|BSX)\d/.test(nRaw) && !nRaw.startsWith('SENSEX50')) ||
    (/^(SENSEX|BSX)\d/.test(uRaw) && !uRaw.startsWith('SENSEX50'));

  if (!isNifty && !isSensex) return null;

  const contractSym = (nRaw.endsWith('CE') || nRaw.endsWith('PE')) ? nRaw : uRaw;
  let optType = '';
  if (contractSym.endsWith('CE')) optType = 'CE';
  else if (contractSym.endsWith('PE')) optType = 'PE';
  else if (String(instTypeRaw).toUpperCase().includes('CE')) optType = 'CE';
  else if (String(instTypeRaw).toUpperCase().includes('PE')) optType = 'PE';
  if (!optType) return null;

  const tok = String(token || '').trim();
  const strike = normalizeStrikeValue(strikeRaw);
  const expiry = normalizeExpiryISO(expiryRaw);
  if (!tok || !strike || !expiry) return null;

  return {
    u: isNifty ? 'NIFTY' : 'SENSEX',
    e: ex,
    t: tok,
    s: contractSym,
    x: expiry,
    k: strike,
    o: optType
  };
}

export function filterScripMasterText(text) {
  const results = [];
  const trimmed = text.trim();

  // Case 1: Standard JSON array or envelope
  if (trimmed.startsWith('[{') && trimmed.includes('"token"')) {
    try {
      const arr = JSON.parse(trimmed);
      for (const r of arr) {
        const row = buildCompactOptionRow(
          r.exch_seg || r.exchange,
          r.token || r.instrument_token,
          r.symbol || r.tradingsymbol,
          r.name || r.tradingsymbol,
          r.expiry,
          r.strike,
          r.instrumenttype || r.instrument_type
        );
        if (row) results.push(row);
      }
      return results;
    } catch {
      // fall through to object regex parser
    }
  }

  // Case 2: Single-quoted Python-style object stream (as seen in MiraeAsset instrument_master mock)
  if (trimmed.startsWith('[{')) {
    const objRegex = /\{[^{}]+\}/g;
    let match;
    while ((match = objRegex.exec(trimmed)) !== null) {
      const block = match[0];
      if (!block.includes('NFO') && !block.includes('BFO')) continue;
      if (!block.includes('NIFTY') && !block.includes('SENSEX') && !block.includes('BSX')) continue;
      try {
        const jsonLike = block.replace(/'/g, '"');
        const r = JSON.parse(jsonLike);
        const row = buildCompactOptionRow(
          r.exch_seg || r.exchange,
          r.token || r.instrument_token,
          r.symbol || r.tradingsymbol,
          r.name || r.tradingsymbol,
          r.expiry,
          r.strike,
          r.instrumenttype || r.instrument_type
        );
        if (row) results.push(row);
      } catch {
        // ignore malformed object
      }
    }
    return results;
  }

  // Case 3: Standard CSV stream (with optional quotes)
  const lines = trimmed.split(/\r?\n/);
  if (lines.length > 1) {
    const cleanCell = (c) => String(c || '').replace(/^"|"$/g, '').trim();
    const header = lines[0].split(',').map((h) => cleanCell(h).toLowerCase());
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

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line || (!line.includes('NFO') && !line.includes('BFO'))) continue;
      if (!line.includes('NIFTY') && !line.includes('SENSEX') && !line.includes('BSX')) continue;
      const cols = line.split(',').map(cleanCell);
      const row = buildCompactOptionRow(
        cols[iExch],
        cols[iToken],
        cols[iSym],
        cols[iName],
        cols[iExp],
        cols[iStrike],
        cols[iType]
      );
      if (row) results.push(row);
    }
  }

  return results;
}

function forwardWithNodeHttps(targetUrl, method, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(targetUrl);
    const reqHeaders = { ...headers };
    if (bodyStr != null) {
      reqHeaders['Content-Length'] = Buffer.byteLength(bodyStr);
    }
    const req = https.request(
      {
        hostname: urlObj.hostname,
        port: 443,
        path: urlObj.pathname + urlObj.search,
        method,
        headers: reqHeaders
      },
      (resp) => {
        const chunks = [];
        resp.on('data', (chunk) => chunks.push(chunk));
        resp.on('end', () => {
          resolve({
            status: resp.statusCode || 200,
            headers: resp.headers || {},
            text: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr != null) {
      req.write(bodyStr);
    }
    req.end();
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-PrivateKey, X-Mirae-Version, X-Target-Method');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const urlObj = new URL(req.url, 'http://localhost');
    let subPath = urlObj.searchParams.get('path') || '';
    urlObj.searchParams.delete('path');

    if (!subPath) {
      subPath = req.url.replace(/^\/(api\/mstock|mstock-api)/, '').split('?')[0];
    }
    if (!subPath.startsWith('/')) {
      subPath = '/' + subPath;
    }

    // Security guard: restrict proxy strictly to official m.Stock OpenAPI routes
    if (!subPath.startsWith('/openapi/')) {
      return res.status(400).json({ status: 'false', message: 'Invalid m.Stock OpenAPI route' });
    }

    const queryStr = urlObj.searchParams.toString();
    const targetUrl = `https://api.mstock.trade${subPath}${queryStr ? '?' + queryStr : ''}`;
    const targetMethod = (req.headers['x-target-method'] || req.method || 'GET').toUpperCase();

    const forwardHeaders = {
      'X-Mirae-Version': req.headers['x-mirae-version'] || '1',
      'Accept': 'application/json, text/csv, text/plain, */*'
    };

    if (req.headers['content-type']) {
      forwardHeaders['Content-Type'] = req.headers['content-type'];
    }
    if (req.headers['x-privatekey']) {
      forwardHeaders['X-PrivateKey'] = req.headers['x-privatekey'];
    }
    if (req.headers['authorization']) {
      forwardHeaders['Authorization'] = req.headers['authorization'];
    }

    let bodyStr = null;
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
      bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (!forwardHeaders['Content-Type']) {
        forwardHeaders['Content-Type'] = 'application/json';
      }
    }

    // Use node:https so even GET-with-JSON-body (required by some m.Stock Type B specs) works reliably
    const upstream = await forwardWithNodeHttps(targetUrl, targetMethod, forwardHeaders, bodyStr);

    // Server-side filter for 19MB+ OpenAPIScripMaster so we stay well below Vercel's 4.5MB limit!
    if (subPath.includes('OpenAPIScripMaster') && upstream.status >= 200 && upstream.status < 300) {
      const filtered = filterScripMasterText(upstream.text);
      res.setHeader('Content-Type', 'application/json');
      return res.status(200).json({
        status: 'True',
        filteredCount: filtered.length,
        data: filtered
      });
    }

    const contentType = upstream.headers['content-type'] || 'application/json';
    res.setHeader('Content-Type', contentType);
    return res.status(upstream.status).send(upstream.text);
  } catch (error) {
    return res.status(500).json({
      status: 'false',
      message: error.message || 'm.Stock proxy error'
    });
  }
}
