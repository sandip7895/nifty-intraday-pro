export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-PrivateKey, X-Mirae-Version');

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

    const fetchOptions = {
      method: req.method,
      headers: forwardHeaders
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
      fetchOptions.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (!forwardHeaders['Content-Type']) {
        forwardHeaders['Content-Type'] = 'application/json';
      }
    }

    const response = await fetch(targetUrl, fetchOptions);
    const contentType = response.headers.get('content-type') || 'application/json';
    const text = await response.text();

    res.setHeader('Content-Type', contentType);
    return res.status(response.status).send(text);
  } catch (error) {
    return res.status(500).json({
      status: 'false',
      message: error.message || 'm.Stock proxy error'
    });
  }
}
