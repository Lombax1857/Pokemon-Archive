#!/usr/bin/env node
/* Rebuilds the app icons from tools/icon.html in installed Chrome, headless. Chrome opens the
   page once per icon — the page draws itself at the exact pixel size asked for and POSTs the
   PNG back to the little server below, which writes it over the old file. No --screenshot and
   no DevTools protocol, so there is nothing to install:  node tools/build-icons.js
   (the page fetches its ball from Imgur, so this wants a connection).

   Chrome is found through CHROME_PATH, else in the usual places. Each run gets a temporary
   --user-data-dir; only the Chrome this script spawned is ever killed; the directory is
   deleted afterwards. Any error, or a page that does not report back within 60 seconds,
   ends the build with a non-zero exit. */
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PAGE = '/tools/icon.html';
const RUN_MS = 60000;

const ICONS = [
  { file: 'icon-green-512.png',          size: 512, maskable: 0 },
  { file: 'icon-green-192.png',          size: 192, maskable: 0 },
  { file: 'icon-green-180.png',          size: 180, maskable: 0 },
  { file: 'icon-green-maskable-512.png', size: 512, maskable: 1 },
];
const BY_NAME = new Map(ICONS.map(j => [j.file, j]));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
};

const waiters = new Map();            /* icon filename -> finish(err) of the run waiting on it */

function findChrome() {
  const from = process.env.CHROME_PATH;
  if (from) {
    if (fs.existsSync(from)) return from;
    throw new Error('CHROME_PATH points at nothing (' + from + ')');
  }
  const places = process.platform === 'win32' ? [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
  ] : process.platform === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ] : [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    '/usr/bin/chromium-browser', '/snap/bin/chromium',
  ];
  for (const p of places) if (p && fs.existsSync(p)) return p;
  throw new Error('Chrome was not found; point CHROME_PATH at it');
}

/* ---- the server: the pages, and the PNGs they POST back ---- */

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'POST') return takeUpload(req, res, u);
      let p = decodeURIComponent(u.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.normalize(path.join(ROOT, p));
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function takeUpload(req, res, u) {
  const name = u.searchParams.get('save');
  const job = name && BY_NAME.get(name);      /* the four known icons, and nothing else */
  if (!job) { res.writeHead(403); return res.end('only the four icon filenames are accepted'); }
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    let err = null;
    try {
      const body = Buffer.concat(chunks).toString('utf8').trim();
      if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new Error('the page did not send a PNG data URL');
      const png = Buffer.from(body.slice(22), 'base64');
      const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (png.length < 24 || !png.subarray(0, 8).equals(SIG)) throw new Error('what arrived is not a PNG');
      const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
      if (w !== job.size || h !== job.size) throw new Error('it is ' + w + 'x' + h + ', not the ' + job.size + 'x' + job.size + ' asked for');
      fs.writeFileSync(path.join(ROOT, job.file), png);
    } catch (e) { err = e; }
    res.writeHead(err ? 500 : 200);
    res.end(err ? String(err.message || err) : 'ok');
    const finish = waiters.get(job.file);
    if (finish) { waiters.delete(job.file); finish(err ? new Error(job.file + ': ' + (err.message || err)) : null); }
  });
}

/* ---- Chrome ---- */

function kill(child) {                  /* only ever the one this script spawned */
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  }
  try { child.kill('SIGKILL'); } catch {}
}

function runOne(job, port, chrome, userDir) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = err => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      waiters.delete(job.file);
      kill(child);
      if (err) reject(err); else resolve();
    };
    const timer = setTimeout(() => finish(new Error(job.file + ': no PNG within 60s')), RUN_MS);
    waiters.set(job.file, finish);
    /* localhost, not 127.0.0.1: Imgur answers 403 when the Referer host is an IP literal */
    const url = 'http://localhost:' + port + PAGE
      + '?size=' + job.size + '&maskable=' + job.maskable + '&save=' + encodeURIComponent(job.file);
    const child = spawn(chrome, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars',
      '--no-first-run', '--no-default-browser-check',
      '--user-data-dir=' + userDir, url,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let tail = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', s => { tail = (tail + s).slice(-1500); });
    child.on('error', e => finish(new Error(job.file + ': Chrome would not start: ' + e.message)));
    child.on('exit', () => finish(new Error(job.file + ': Chrome left without sending the icon' + (tail ? '\n' + tail : ''))));
  });
}

/* ---- the build ---- */

function makeUserDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'archive-icons-'));
}

async function drop(dir) {              /* Chrome lets go of its profile slowly on Windows */
  for (let i = 0; i < 10; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return true; }
    catch { await new Promise(r => setTimeout(r, 300)); }
  }
  return false;
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'tools', 'icon.html'))) throw new Error('tools/icon.html is missing');
  const chrome = findChrome();
  const userDir = makeUserDir();
  const { server, port } = await startServer();
  console.log('serving ' + ROOT + ' at http://127.0.0.1:' + port);
  console.log('chrome   ' + chrome);
  const t0 = Date.now();
  try {
    for (const job of ICONS) {
      await runOne(job, port, chrome, userDir);
      console.log('wrote    ' + job.file.padEnd(22) + job.size + 'x' + job.size + (job.maskable ? '  maskable' : ''));
    }
  } finally {
    server.close();
    if (!await drop(userDir)) console.error('could not delete ' + userDir);
  }
  console.log('done in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

main().then(() => process.exit(0), err => {
  console.error('build-icons: ' + (err && err.stack || err));
  process.exit(1);
});
