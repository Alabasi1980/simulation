#!/usr/bin/env node
/*
 * مسجّل السيناريوهات: تنفّذ السيناريو على سفير، وهو يلتقط الشاشة وموضع العنصر قبل كل نقرة.
 *   node build/capture/capture.js SC-HR-02              سيناريو جديد
 *   node build/capture/capture.js SC-HR-01 --step 5     إعادة التقاط الخطوة 5
 *   node build/capture/capture.js SC-HR-01 --after 4    إضافة خطوات بعد الخطوة 4
 * خيارات: --url <رابط البداية>  --size 1600x900  --hide "<محدد CSS لإخفائه من اللقطات>"
 */
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const MAX_OPTIONS = 8;
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--no-review') o.noReview = true;
    else if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i]; else o._.push(argv[i]);
  }
  return o;
}

/* فعل خام من الصفحة ← فعل بصيغة safeer-sim/2 */
function toAction(a) {
  const label = a.label || 'العنصر';
  const name = label.replace(/\s*\*\s*$/, '');
  let type = a.kind;
  const value = a.value || '';
  if (type !== 'click' && (!value || value === a.before)) type = 'click';
  const out = { type, label, selector: a.selector, hotspot: a.hotspot, image: a.image };
  if (type === 'click') out.instruction = 'انقر «' + name + '».';
  if (type === 'type') out.instruction = 'اكتب «' + value + '» في حقل «' + name + '».';
  if (type === 'date') out.instruction = 'أدخل التاريخ ' + value + ' في حقل «' + name + '».';
  if (type === 'select') {
    out.instruction = 'اختر «' + value + '» من قائمة «' + name + '».';
    const rest = (a.options || []).filter((x) => x !== value);
    const all = Array.from(new Set(a.options || []));
    out.options = all.includes(value) && all.length <= MAX_OPTIONS ? all : [value].concat(rest.slice(0, MAX_OPTIONS - 1)).sort();
  }
  if (type !== 'click') out.value = value;
  return out;
}

/* خطوات التسجيل ← خطوات السيناريو. old: الخطوة التي يُعاد التقاطها، فتبقى نصوصها */
function toStep(raw, old) {
  const actions = raw.actions.map(toAction);
  const key = (s) => String(s || '').replace(/[*\s]/g, '');
  const step = Object.assign({
    n: 0, stage: raw.actions[0].screen, screen: raw.actions[0].screen, title: '', instruction: '', why: '', impact: '', flag: 'none',
  }, old || {});
  ['action', 'value', 'selector', 'hotspot'].forEach((k) => delete step[k]);
  if (raw.title || !step.title) step.title = raw.title || step.screen;
  if (raw.why) step.why = raw.why;
  if (!step.instruction) step.instruction = actions.length === 1 ? actions[0].instruction : 'نفّذ بالترتيب: ' + actions.map((a) => a.label.replace(/\s*\*$/, '')).join('، ') + '.';
  if (old && old.actions) actions.forEach((a) => {
    const o = old.actions.find((x) => x.type === a.type && key(x.label) === key(a.label) && (x.value || '') === (a.value || ''));
    if (o && o.instruction) a.instruction = o.instruction;
  });
  step.url = raw.actions[0].url;
  step.image = actions[0].image;
  if (raw.actions.some((a) => !a.stable)) step.flag = 'needs-recapture';
  else if (step.flag === 'needs-recapture') step.flag = 'none';
  step.actions = actions;
  return step;
}

async function openBrowser(opts) {
  let pw;
  try { pw = require('playwright-core'); } catch (e) { throw new Error('المكتبة غير مثبتة. شغّل من مجلد build/capture: npm install'); }
  const size = /^(\d+)x(\d+)$/.exec(opts.size || '');
  const base = Object.assign({
    headless: false,
    viewport: size ? { width: +size[1], height: +size[2] } : null,
    args: ['--start-maximized'],
    locale: 'ar',
  }, process.env.SAFEER_BROWSER ? { executablePath: process.env.SAFEER_BROWSER } : {}, opts.launch || {});
  const profile = opts.profile || path.join(__dirname, '.profile');
  if (base.executablePath) return pw.chromium.launchPersistentContext(profile, base);
  const tried = [];
  for (const channel of ['chrome', 'msedge']) {
    try { return await pw.chromium.launchPersistentContext(profile, Object.assign({ channel }, base)); } catch (e) { tried.push(channel + ': ' + e.message.split('\n')[0]); }
  }
  throw new Error('تعذّر فتح Chrome أو Edge. إن كانت نافذة التقاط سابقة مفتوحة فأغلقها.\n' + tried.join('\n'));
}

/* يسجّل حتى «إنهاء وحفظ» ويعيد الخطوات الخام. onReady للاختبار الآلي */
async function record(ctx, opts) {
  const { id, startUrl, hide } = opts;
  const root = opts.root || ROOT;
  const dir = path.join(root, 'screens', id);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = Date.now().toString(36);
  const steps = [];
  let open = [];
  let recording = false;
  let warn = '';
  let seq = 0;
  let finish;
  const finished = new Promise((r) => { finish = r; });

  const all = () => steps.flatMap((s) => s.actions).concat(open);
  const state = () => {
    const l = all();
    return { recording, count: l.length, stepCount: open.length, step: (opts.firstStep || 1) + steps.length, last: l.length ? l[l.length - 1].label : '', warn };
  };
  const push = () => Promise.all(ctx.pages().map((p) => p.evaluate((s) => window.__recState && window.__recState(s), state()).catch(() => {})));
  const setValue = (v) => {
    const a = v && all().find((x) => x.id === v.id);
    if (!a) return;
    if (v.value) a.value = v.value;
    a.before = v.before;
    if (v.options && v.options.length) a.options = v.options;
  };
  const drop = (a) => fs.rmSync(path.join(root, a.image), { force: true });

  await ctx.exposeBinding('__recInit', () => state());
  await ctx.exposeBinding('__recShot', async ({ page }) => {
    const file = 'cap-' + stamp + '-' + String(++seq).padStart(2, '0') + '.png';
    await page.screenshot({ path: path.join(dir, file), style: 'safeer-recorder{visibility:hidden!important}' + (hide ? hide + '{visibility:hidden!important}' : '') });
    return 'screens/' + id + '/' + file;
  });
  await ctx.exposeBinding('__recAction', async (_, a) => {
    setValue(a.prev);
    const act = { id: ++seq, kind: a.kind, label: a.label, selector: a.selector, screen: a.screen, url: a.url, image: a.file, hotspot: a.hotspot, stable: a.stable };
    open.push(act);
    warn = a.stable ? '' : 'تحرّكت الشاشة أثناء التقاط «' + a.label + '» — اضغط «تراجع» وأعد النقرة';
    await push();
    return act.id;
  });
  await ctx.exposeBinding('__recValue', (_, v) => setValue(v));
  await ctx.exposeBinding('__recReplay', ({ page }, x, y) => page.mouse.click(x, y));
  await ctx.exposeBinding('__recToggle', async (_, prev) => { setValue(prev); recording = !recording; await push(); });
  await ctx.exposeBinding('__recUndo', async () => {
    if (!open.length && steps.length) open = steps.pop().actions;
    if (open.length) drop(open.pop());
    warn = 'أُزيل الفعل من التسجيل فقط، وما نُفّذ في سفير باقٍ';
    await push();
  });
  await ctx.exposeBinding('__recStep', async (_, info) => {
    setValue(info.prev);
    if (open.length) steps.push({ title: info.title, why: info.why, actions: open });
    open = []; warn = '';
    await push();
  });
  await ctx.exposeBinding('__recFinish', () => { recording = false; finish(true); });
  await ctx.addInitScript({ path: path.join(__dirname, 'page.js') });

  ctx.on('close', () => finish(false));
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(startUrl, { waitUntil: 'domcontentloaded' });
  if (opts.onReady) opts.onReady(page).catch((e) => { console.error(e); finish(false); });

  const complete = await finished;
  if (!complete && open.length) steps.push({ title: '', why: '', actions: open });  // أُغلقت النافذة: لا يضيع ما سُجّل
  // حذف لقطات محضّرة لم تُستخدم
  const used = new Set(steps.flatMap((s) => s.actions).map((a) => path.basename(a.image)));
  fs.readdirSync(dir).filter((f) => f.startsWith('cap-' + stamp + '-') && !used.has(f)).forEach((f) => fs.rmSync(path.join(dir, f)));
  return { steps, complete };
}

function merge(existing, meta, raw, opts) {
  const sc = existing || {
    schema: 'safeer-sim/2', id: meta.id, title: meta.title, subsystem: meta.subsystem, summary: '', roles: [], prerequisites: [],
    status: 'partial', durationMin: 1, baseUrl: meta.baseUrl, capture: {}, notes: '', steps: [],
  };
  sc.schema = 'safeer-sim/2';
  if (opts.step) {
    const i = opts.step - 1;
    sc.steps.splice(i, 1, ...raw.map((r, k) => toStep(r, k === 0 ? sc.steps[i] : null)));
  } else {
    sc.steps.splice(opts.after == null ? sc.steps.length : opts.after, 0, ...raw.map((r) => toStep(r)));
  }
  sc.steps.forEach((s, i) => { s.n = i + 1; });
  sc.capture = Object.assign({}, sc.capture, { locale: 'ar', capturedAt: today() });
  if (!existing) sc.durationMin = Math.max(1, Math.round(sc.steps.reduce((t, s) => t + s.actions.length, 0) * 0.25));
  return sc;
}

/* صفحة مراجعة: كل لقطة وفوقها مواضع أفعالها */
function reviewHtml(sc) {
  const e = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>مراجعة ' + e(sc.id) + '</title><style>body{font:14px/1.7 "Segoe UI",Tahoma,sans-serif;margin:24px auto;max-width:1200px;padding:0 16px;color:#16233a;background:#f5f7fa}' +
    'figure{margin:0 0 28px}figure div{position:relative;border:1px solid #ccd5e0}img{display:block;width:100%}i{position:absolute;border:3px solid #e5484d;border-radius:4px;box-shadow:0 0 0 2px #fff}figcaption{margin-bottom:6px}</style>' +
    '<h1>مراجعة ' + e(sc.id) + ' — ' + e(sc.title) + '</h1><p>تأكد أن كل إطار أحمر فوق العنصر المذكور. لإعادة خطوة: <bdi dir="ltr">capture.bat ' + e(sc.id) + ' --step N</bdi></p>' +
    sc.steps.map((s) => '<h2>' + s.n + '. ' + e(s.title) + (s.flag !== 'none' ? ' (' + e(s.flag) + ')' : '') + '</h2>' +
      (s.actions || [Object.assign({ label: s.title, type: s.action }, s)]).map((a) => {
        const h = a.hotspot;
        return '<figure><figcaption><b>' + e(a.label) + '</b> — ' + e(a.instruction) + '</figcaption><div><img loading="lazy" src="../' + e(a.image || s.image) + '"><i style="left:' + h.x + '%;top:' + h.y + '%;width:' + h.w + '%;height:' + h.h + '%"></i></div></figure>';
      }).join('')).join('') + '</html>';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const id = (args._[0] || await rl.question('رمز السيناريو (مثل SC-HR-02): ')).trim();
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('رمز غير صالح: حروف إنجليزية وأرقام وشرطات فقط');
  const file = path.join(ROOT, 'build', 'manifest', id + '.json');
  const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const opts = { step: args.step && +args.step, after: args.after == null ? null : +args.after };
  if (existing && !opts.step && opts.after == null) throw new Error('السيناريو ' + id + ' موجود. استخدم --step N لإعادة خطوة أو --after N للإضافة.');
  if (!existing && (opts.step || opts.after != null)) throw new Error('السيناريو ' + id + ' غير موجود.');
  if (opts.step != null && !(existing.steps[opts.step - 1])) throw new Error('لا توجد خطوة رقم ' + args.step);
  if (opts.after != null && !(Number.isInteger(opts.after) && opts.after >= 0 && opts.after <= existing.steps.length)) throw new Error('قيمة --after غير صالحة');
  const meta = existing || { id, title: (await rl.question('عنوان السيناريو: ')).trim() || id, subsystem: (await rl.question('النظام الفرعي (مثل شؤون الموظفين): ')).trim() || 'عام', baseUrl: 'https://erp.safeersoft.com' };
  rl.close();

  console.log('\nسجّل دخولك في النافذة وانتقل إلى شاشة البداية، ثم اضغط «ابدأ التسجيل».\nاستخدم حسابًا تجريبيًا: النقرات تُنفَّذ فعليًا في سفير.\n');
  const startUrl = args.url || meta.baseUrl + (opts.step ? existing.steps[opts.step - 1].url : '/ar');
  const ctx = await openBrowser(args);
  const { steps, complete } = await record(ctx, { id, startUrl, hide: args.hide, firstStep: opts.step || (opts.after != null ? opts.after + 1 : 1) });
  if (!steps.length) { console.log('لم يُسجَّل شيء، ولم يتغير أي ملف.'); await ctx.close().catch(() => {}); return; }

  const sc = merge(existing, meta, steps, opts);
  fs.writeFileSync(file, JSON.stringify(sc, null, 2) + '\n');
  const review = path.join(ROOT, 'build', 'review.html');
  fs.writeFileSync(review, reviewHtml(sc));
  console.log('حُفظت ' + steps.length + ' خطوة في build/manifest/' + id + '.json');
  spawnSync(process.execPath, [path.join(ROOT, 'build', 'build_scenarios.js')], { stdio: 'inherit' });
  if (args.noReview) { await ctx.close().catch(() => {}); return; }
  if (!complete) { console.log('راجع اللقطات: ' + review); return; }
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('file:///' + review.replace(/\\/g, '/').replace(/^\//, '')).catch(() => {});
  console.log('راجع اللقطات في النافذة المفتوحة، ثم أغلقها.');
  await new Promise((r) => ctx.on('close', r));
}

module.exports = { record, merge, reviewHtml, openBrowser };
if (require.main === module) main().then(() => process.exit(0), (e) => { console.error('\nخطأ: ' + e.message); process.exit(1); });
