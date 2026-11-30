const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');


const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
async function runMobileFixture(page, exercise) {
  const payload = JSON.stringify({pages:[page],currentPageID:page.id});
  const seed = '<script>if(!localStorage.nowlater_pages_cache_v1)localStorage.nowlater_pages_cache_v1=' +
    JSON.stringify(payload) + ';</script>';
  const root = path.resolve(__dirname, '..');
  let report;
  const result = new Promise(resolve => { report = resolve; });
  const server = createServer(async (request, response) => {
    const pathname = request.url.split('?')[0];
    if (pathname === '/result') {
      let body = '';
      for await (const chunk of request) body += chunk;
      response.end(); report(body); return;
    }
    if (pathname === '/') {
      const script = 'document.querySelector("iframe").addEventListener("load", async () => {' +
        'try { document.querySelector("iframe").contentDocument.querySelector("#m-close")?.click();' +
        'await (' + exercise.toString() + ')(); await fetch("/result",{method:"POST",body:"ok"}); }' +
        'catch(e){await fetch("/result",{method:"POST",body:e.stack});} },{once:true});';
      response.writeHead(200, {'content-type':'text/html; charset=utf-8'});
      response.end('<iframe src="/index.html" width="550" height="810"></iframe><script>' + script + '</script>');
      return;
    }
    const mime = { '/index.html':'text/html', '/app.js':'text/javascript', '/daily-planner.js':'text/javascript', '/styles.css':'text/css' }[pathname];
    if (!mime) { response.writeHead(404).end(); return; }
    let source = await readFile(path.join(root, pathname), 'utf8');
    if (pathname === '/index.html') source = source.replace('<head>', '<head>' + seed);
    response.writeHead(200, {'content-type':mime+'; charset=utf-8'}); response.end(source);
  });
  const profile = await mkdtemp(path.join(os.tmpdir(), 'nowlater-editor-'));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const browser = spawn(chrome, ['--headless=new','--disable-extensions','--disable-background-networking',
    '--no-first-run','--no-default-browser-check','--window-size=900,1000','--user-data-dir=' + profile,
    'http://127.0.0.1:' + server.address().port + '/'], {stdio:'ignore'});
  const exited = once(browser, 'exit');
  const timer = setTimeout(() => report('Browser test timed out'), 18000);
  try { assert.equal(await result, 'ok'); }
  finally {
    clearTimeout(timer); browser.kill(); await exited;
    server.closeAllConnections(); server.close();
    await rm(profile, {recursive:true,force:true,maxRetries:4,retryDelay:60});
  }
}
module.exports = {chrome, runMobileFixture};
