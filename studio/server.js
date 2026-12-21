#!/usr/bin/env node
/*
 * استوديو سيناريوهات سفير — خادم محلي بلا حزم خارجية.
 *   node studio/server.js [--port 4173] [--no-open]
 * يعمل على هذا الجهاز فقط (127.0.0.1) ويكتب داخل مجلد المشروع فقط.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const B = require('../build/build_scenarios.js');
const zip = require('./zip.js');

const ROOT = B.ROOT;
const BACKUP = path.join(ROOT, 'build', 'backup');
const MAX_BACKUPS = 15;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8' };
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; };

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }

/* ---------- الملفات ---------- */
const goodId = (id) => { if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(id || '')) throw new Fail(400, 'الرمز: حروف إنجليزية وأرقام وشرطات فقط'); return id; };
const manifest = (id) => path.join(B.DIR, goodId(id) + '.json');
const hash = (t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 16);
function read(id) {
  const f = manifest(id);
  if (!fs.existsSync(f)) throw new Fail(404, 'السيناريو ' + id + ' غير موجود');
  const text = fs.readFileSync(f, 'utf8');
  return { scenario: JSON.parse(text), rev: hash(text) };
}
function write(id, sc) {
  const text = JSON.stringify(sc, null, 2) + '\n';
  const f = manifest(id);
  fs.writeFileSync(f + '.tmp', text);
  fs.renameSync(f + '.tmp', f);
  return hash(text);
}
const backedUp = new Set();
/* نسخة واحدة عن كل سيناريو في كل جلسة عمل، قبل أول تعديل، أو عند الطلب */
function backup(id, force) {
  if (!force && backedUp.has(id)) return;
  const f = manifest(id);
  if (!fs.existsSync(f)) return;
  backedUp.add(id);
  const dir = path.join(BACKUP, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(f, path.join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '.json'));
  fs.readdirSync(dir).sort().reverse().slice(MAX_BACKUPS).forEach((x) => fs.rmSync(path.join(dir, x)));
}
const imagesOf = (sc) => new Set((sc.steps || []).flatMap((s) => [s.image].concat((s.actions || []).map((a) => a.image))).filter(Boolean));
/* صور مجلد السيناريو التي لا يستخدمها أي سيناريو محفوظ */
function unused(id) {
  const dir = path.join(ROOT, 'screens', goodId(id));
  if (!fs.existsSync(dir)) return [];
  const used = new Set();
  fs.readdirSync(B.DIR).filter((f) => f.endsWith('.json')).forEach((f) => { imagesOf(JSON.parse(fs.readFileSync(path.join(B.DIR, f), 'utf8'))).forEach((x) => used.add(x)); });
  return fs.readdirSync(dir).map((f) => 'screens/' + id + '/' + f).filter((p) => B.safeImage(p) && !used.has(p));
}
/* بناء ملف المشغّل بعد كل حفظ */
function publish() {
  const r = B.build();
  return { ok: !r.blocking.length, blocking: r.blocking };
}

/* ---------- الالتقاط ---------- */
let cap = null;
function startCapture(b) {
  if (cap && cap.running) throw new Fail(409, 'نافذة الالتقاط مفتوحة بالفعل');
  const { scenario } = read(b.id);
  if (!fs.existsSync(path.join(ROOT, 'build', 'capture', 'node_modules', 'playwright-core'))) throw new Fail(400, 'أداة الالتقاط غير مثبتة. أغلق الاستوديو وشغّله من studio.bat لتثبيتها.');
  const args = [path.join(ROOT, 'build', 'capture', 'capture.js'), b.id, '--no-review'];
  const n = Number(b.n);
  if (!Number.isInteger(n) || n < 0 || n > scenario.steps.length || (b.mode === 'step' && n < 1)) throw new Fail(400, 'رقم خطوة غير صالح');
  args.push(b.mode === 'step' ? '--step' : '--after', String(n));
  if (/^\d{3,4}x\d{3,4}$/.test(b.size || '')) args.push('--size', b.size);
  if (b.hide) args.push('--hide', String(b.hide).slice(0, 200));
  backup(b.id, true);
  const child = spawn(process.execPath, args, { cwd: ROOT });
  cap = { running: true, id: b.id, mode: b.mode, n, before: scenario.steps.length, log: '', code: null, child };
  const add = (d) => { cap.log = (cap.log + d.toString('utf8')).slice(-6000); };
  child.stdout.on('data', add); child.stderr.on('data', add);
  child.on('error', (e) => { add(e.message); cap.running = false; cap.code = 1; });
  child.on('close', (code) => { cap.running = false; cap.code = code; });
}
const capState = () => (cap ? { running: cap.running, id: cap.id, mode: cap.mode, n: cap.n, before: cap.before, log: cap.log, code: cap.code } : { running: false });

/* ---------- حزمة العميل ---------- */
function makePackage(b) {
  const ids = Array.isArray(b.ids) ? b.ids.map(goodId) : [];
  if (!ids.length) throw new Fail(400, 'اختر سيناريو واحدًا على الأقل');
  const list = ids.map((id) => read(id).scenario);
  list.forEach((sc) => {
    const e = B.checkScenario(sc).filter((x) => x.level === 'error');
    if (e.length) throw new Fail(400, sc.id + ': أصلح ' + e.length + ' خطأ قبل التصدير');
  });
  const link = String(b.baseUrl || '').trim().replace(/\/+$/, '');
  if (link && !/^https?:\/\/[^\s"'<>]+$/.test(link)) throw new Fail(400, 'رابط سفير غير صالح');
  const images = new Set();
  const out = list.map((sc) => { imagesOf(sc).forEach((x) => images.add(x)); return Object.assign({}, sc, { baseUrl: link }); });
  const entries = [];
  const put = (rel) => entries.push({ name: rel, data: fs.readFileSync(path.join(ROOT, rel)) });
  put('index.html'); put('assets/app.css'); put('assets/app.js');
  fs.readdirSync(path.join(ROOT, 'assets', 'fonts')).forEach((f) => put('assets/fonts/' + f));
  images.forEach((img) => { if (B.safeImage(img)) put(img); });
  entries.push({ name: 'data/scenarios.js', data: Buffer.from(B.render(out).replace(/^\/\*[\s\S]*?\*\/\n/, '')) });
  entries.push({ name: 'اقرأني.txt', data: Buffer.from('\ufeffمشغّل سيناريوهات سفير\r\n\r\n1. فك ضغط المجلد كاملًا.\r\n2. افتح index.html بنقرة مزدوجة.\r\n\r\nيعمل بلا إنترنت على Chrome وEdge.\r\n\r\nالسيناريوهات:\r\n' + out.map((s) => '- ' + s.id + ': ' + s.title).join('\r\n') + '\r\n') });
  return zip(entries);
}

/* ---------- المسارات ---------- */
const previews = new Map();
async function body(req, limit) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Fail(413, 'الملف كبير جدًا'); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function json(req) { try { return JSON.parse((await body(req, 8e6)).toString('utf8')); } catch (e) { if (e instanceof Fail) throw e; throw new Fail(400, 'طلب غير صالح'); } }

async function api(req, parts) {
  const m = req.method;
  const [kind, id, sub] = parts;
  if (kind === 'scenarios' && !id) {
    if (m === 'GET') {
      const r = B.load();
      return { broken: r.blocking.filter((x) => /JSON غير صالح/.test(x)), items: r.all.map(({ scenario: s, issues, draft }) => ({
        id: s.id, title: s.title, subsystem: s.subsystem, draft, steps: (s.steps || []).length,
        actions: (s.steps || []).reduce((t, x) => t + (x.actions ? x.actions.length : 1), 0),
        errors: issues.filter((x) => x.level === 'error').length, warnings: issues.filter((x) => x.level === 'warning').length,
        updated: fs.statSync(manifest(s.id)).mtimeMs, baseUrl: s.baseUrl,
        cover: ((s.steps || [])[0] || {}).image || '',
      })) };
    }
    if (m === 'POST') {
      const b = await json(req);
      const f = manifest(b.id);
      if (fs.existsSync(f)) throw new Fail(409, 'الرمز ' + b.id + ' مستخدم. اختر رمزًا آخر.');
      let sc;
      if (b.copyOf) { sc = Object.assign(read(b.copyOf).scenario, { id: b.id, title: String(b.title || '').trim(), published: false }); } else {
        sc = { schema: 'safeer-sim/2', id: b.id, title: String(b.title || '').trim(), subsystem: String(b.subsystem || '').trim() || 'عام', summary: '', roles: [], prerequisites: [], status: 'partial', durationMin: 1, baseUrl: 'https://erp.safeersoft.com', capture: { locale: 'ar', capturedAt: new Date().toLocaleDateString('en-CA') }, notes: '', published: false, steps: [] };
      }
      if (!sc.title) throw new Fail(400, 'اكتب عنوان السيناريو');
      write(b.id, sc);
      return { id: b.id };
    }
  }
  if (kind === 'scenarios' && id && !sub) {
    if (m === 'GET') { const r = read(id); return Object.assign(r, { issues: B.checkScenario(r.scenario), unused: unused(id) }); }
    if (m === 'PUT') {
      const b = await json(req);
      if (!b.scenario || b.scenario.id !== id || !Array.isArray(b.scenario.steps)) throw new Fail(400, 'بيانات السيناريو غير صالحة');
      if (cap && cap.running && cap.id === id) throw new Fail(409, 'الالتقاط جارٍ لهذا السيناريو');
      const cur = read(id);
      if (cur.rev !== b.rev) throw new Fail(409, 'تغيّر الملف خارج هذه النافذة', { conflict: true });
      backup(id);
      const rev = write(id, b.scenario);
      return { rev, issues: B.checkScenario(b.scenario), publish: publish(), unused: unused(id) };
    }
    if (m === 'DELETE') {
      if (cap && cap.running && cap.id === id) throw new Fail(409, 'الالتقاط جارٍ لهذا السيناريو');
      read(id); backup(id, true);
      fs.rmSync(manifest(id));
      return { publish: publish() };
    }
  }
  if (kind === 'scenarios' && sub === 'images') {
    read(id);
    if (m === 'POST') {
      const data = await body(req, 25e6);
      const size = B.imageSize(data);
      if (!size) throw new Fail(400, 'الملف ليس صورة PNG أو JPG أو WebP');
      const rel = 'screens/' + id + '/img-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex') + '.' + size.ext;
      fs.mkdirSync(path.join(ROOT, 'screens', id), { recursive: true });
      fs.writeFileSync(path.join(ROOT, rel), data);
      return { path: rel, w: size.w, h: size.h };
    }
    if (m === 'DELETE') { const l = unused(id); l.forEach((p) => fs.rmSync(B.safeImage(p))); return { removed: l.length }; }
  }
  if (kind === 'scenarios' && sub === 'backups' && m === 'GET') {
    const dir = path.join(BACKUP, goodId(id));
    const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse() : [];
    return list.map((f) => { const p = path.join(dir, f); const s = JSON.parse(fs.readFileSync(p, 'utf8')); return { at: fs.statSync(p).mtimeMs, steps: s.steps.length, scenario: s }; });
  }
  if (kind === 'check' && m === 'POST') return B.checkScenario(await json(req));
  if (kind === 'preview' && m === 'POST') {
    const sc = await json(req);
    const key = crypto.randomBytes(8).toString('hex');
    previews.set(key, B.render([sc]));
    if (previews.size > 5) previews.delete(previews.keys().next().value);
    return { key };
  }
  if (kind === 'capture') {
    if (m === 'GET') return capState();
    if (m === 'POST') { startCapture(await json(req)); return capState(); }
    if (m === 'DELETE') { if (cap && cap.running) cap.child.kill(); return capState(); }
  }
  throw new Fail(404, 'مسار غير معروف');
}

function send(res, status, type, data) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}
function file(res, rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(res, 404, 'text/plain; charset=utf-8', 'غير موجود');
  send(res, 200, MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream', fs.readFileSync(abs));
}

function handler(port) {
  const hosts = ['localhost:' + port, '127.0.0.1:' + port];
  return async (req, res) => {
    try {
      // يمنع المواقع الأخرى المفتوحة في المتصفح من مخاطبة الاستوديو
      if (!hosts.includes(req.headers.host)) throw new Fail(403, 'مرفوض');
      const origin = req.headers.origin;
      if (origin && !hosts.some((h) => origin === 'http://' + h)) throw new Fail(403, 'مرفوض');
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.startsWith('/api/')) {
        if (req.method !== 'GET' && req.headers['x-studio'] !== '1') throw new Fail(403, 'مرفوض');
        if (p === '/api/package' && req.method === 'POST') { const z = makePackage(await json(req)); return send(res, 200, 'application/zip', z); }
        return send(res, 200, MIME['.json'], JSON.stringify(await api(req, p.slice(5).split('/'))));
      }
      if (p === '/') return file(res, 'studio/index.html');
      let m;
      if ((m = /^\/(studio\.(?:css|js))$/.exec(p))) return file(res, 'studio/' + m[1]);
      if ((m = /^\/preview\/([0-9a-f]{16})\/(.*)$/.exec(p))) {
        if (m[2] === 'data/scenarios.js') return previews.has(m[1]) ? send(res, 200, MIME['.js'], previews.get(m[1])) : send(res, 404, 'text/plain', '');
        if (m[2] === '' || m[2] === 'index.html') return file(res, 'index.html');
        if (/^(assets|screens)\/[\w./-]+$/.test(m[2]) && !m[2].includes('..')) return file(res, m[2]);
      }
      if (/^\/(assets|screens)\/[\w./-]+$/.test(p) && !p.includes('..')) return file(res, p.slice(1));
      throw new Fail(404, 'غير موجود');
    } catch (e) {
      if (!e.status) console.error(e);
      send(res, e.status || 500, MIME['.json'], JSON.stringify(Object.assign({ error: e.status ? e.message : 'خطأ غير متوقع: ' + e.message }, e.extra)));
    }
  };
}

function open(url) {
  const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

function start(port, tries) {
  const srv = http.createServer(handler(port));
  srv.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && tries > 0) return start(port + 1, tries - 1);
    console.error('تعذّر تشغيل الاستوديو: ' + e.message); process.exit(1);
  });
  srv.listen(port, '127.0.0.1', () => {
    const url = 'http://localhost:' + port;
    console.log('استوديو سفير يعمل: ' + url + '\nأبقِ هذه النافذة مفتوحة أثناء العمل، وأغلقها عند الانتهاء.');
    if (!process.argv.includes('--no-open')) open(url);
  });
}
start(Number(arg('port')) || 4173, 10);
