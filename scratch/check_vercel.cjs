const https = require('https');

https.get('https://nifty-pro.vercel.app', (res) => {
  console.log('HTTP Status:', res.statusCode);
  let html = '';
  res.on('data', c => html += c);
  res.on('end', () => {
    console.log('HTML length:', html.length);
    console.log('Has root div:', html.includes('id="root"'));
    // Find JS asset link
    const match = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
    if (match) {
      console.log('Main JS bundle path:', match[1]);
      https.get('https://nifty-pro.vercel.app' + match[1], (jsRes) => {
        console.log('JS Bundle Status:', jsRes.statusCode);
        let jsData = '';
        jsRes.on('data', chunk => jsData += chunk);
        jsRes.on('end', () => {
          console.log('JS Bundle size:', jsData.length);
          console.log('Successfully loaded bundle!');
        });
      });
    }
  });
});
