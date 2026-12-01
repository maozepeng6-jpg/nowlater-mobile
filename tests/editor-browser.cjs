const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');


const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
async function runMobileFixture(page, exercise, { pointerInput = false } = {}) {
  const payload = JSON.stringify({pages:[page],currentPageID:page.id});
  const seed = '<script>if(!localStorage.nowlater_pages_cache_v1)localStorage.nowlater_pages_cache_v1=' +
    JSON.stringify(payload) + ';</script>';
  const root = path.resolve(__dirname, '..');
  let report, connection, commandID = 0;
  async function dispatch(method, params) {
    if (!connection) {
      const port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      connection = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
      await once(connection, 'open');
    }
    const id = ++commandID;
    const result = new Promise((resolve, reject) => {
      const onMessage = event => {
        const reply = JSON.parse(event.data);
        if (reply.id !== id) return;
        connection.removeEventListener('message', onMessage);
        if (reply.error) reject(Error(reply.error.message)); else resolve();
      };
      connection.addEventListener('message', onMessage);
    });
    connection.send(JSON.stringify({ id, method, params }));
    return result;
  }
  const result = new Promise(resolve => { report = resolve; });
  const server = createServer(async (request, response) => {
    const pathname = request.url.split('?')[0];
    if (pointerInput && pathname === '/pointer' && request.method === 'POST') {
      const supported = ['Input.dispatchMouseEvent', 'Input.dispatchTouchEvent', 'Input.insertText', 'Input.dispatchKeyEvent', 'Emulation.setTouchEmulationEnabled'];
      try {
        let body = '';
        for await (const chunk of request) body += chunk;
        const { method, params } = JSON.parse(body);
        assert.ok(supported.includes(method));
        await dispatch(method, params);
        response.end();
      } catch (error) { response.writeHead(400).end(String(error)); }
      return;
    }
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
  const browser = spawn(chrome, [...(pointerInput ? ['--remote-debugging-port=0'] : []), '--headless=new','--disable-extensions','--disable-background-networking',
    '--no-first-run','--no-default-browser-check','--window-size=900,1000','--user-data-dir=' + profile,
    'http://127.0.0.1:' + server.address().port + '/'], {stdio:'ignore'});
  const exited = once(browser, 'exit');
  const timer = setTimeout(() => report('Browser test timed out'), 18000);
  try { assert.equal(await result, 'ok'); }
  finally {
    clearTimeout(timer); connection?.close(); browser.kill(); await exited;
    server.closeAllConnections(); server.close();
    await rm(profile, {recursive:true,force:true,maxRetries:4,retryDelay:60});
  }
}
module.exports = {chrome, runMobileFixture};
