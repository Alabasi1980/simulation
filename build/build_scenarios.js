#!/usr/bin/env node
/*
 * يبني data/scenarios.js من ملفات build/manifest/*.json بعد فحصها.
 *   node build/build_scenarios.js           فحص ثم بناء
 *   node build/build_scenarios.js --check   فحص فقط، ويفشل إن كان الملف المبني قديمًا
 * السيناريو الذي يحمل "published": false مسودة: يُفحص ولا يُنشر ولا يوقف البناء.
 * بلا أي حزم خارجية. يستخدمه الاستوديو أيضًا.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(__dirname, 'manifest');
const OUT = path.join(ROOT, 'data', 'scenarios.js');
const TYPES = ['click', 'type', 'select', 'date'];
const FLAGS = ['none', 'pending-dev', 'needs-recapture'];

/* مقاس الصورة من ترويستها: PNG أو JPEG أو WebP. يعيد null إن لم تكن صورة صالحة */
function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ext: 'png' };
  if (b.length > 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const k = b.toString('latin1', 12, 16);
    if (k === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, ext: 'webp' };
    if (k === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, ext: 'webp' };
    if (k === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1, ext: 'webp' }; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), ext: 'jpg' };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

/* مسار صورة داخل screens/ فقط */
function safeImage(img, root) {
  if (typeof img !== 'string' || !/^screens\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(img) || img.includes('..')) return null;
  return path.join(root || ROOT, img);
}

/* يعيد قائمة ملاحظات: { level: 'error'|'warning', step, action, message } — step و action يبدآن من 0 */
function checkScenario(sc, root) {
  const out = [];
  const add = (level, step, action, message) => out.push({ level, step, action, message });
  const names = { schema: 'الصيغة', id: 'الرمز', title: 'عنوان السيناريو', subsystem: 'النظام الفرعي', status: 'الحالة', baseUrl: 'رابط سفير' };
  Object.keys(names).forEach((k) => { if (!sc[k]) add('error', null, null, 'حقل ناقص: ' + names[k]); });
  if (!Array.isArray(sc.roles)) add('error', null, null, 'الأدوار يجب أن تكون قائمة');
  if (!Array.isArray(sc.steps) || !sc.steps.length) { add('error', null, null, 'لا توجد خطوات بعد'); return out; }

  const sizes = new Set();
  const cache = {};
  sc.steps.forEach((s, i) => {
    const err = (m, k) => add('error', i, k == null ? null : k, m);
    const warn = (m, k) => add('warning', i, k == null ? null : k, m);
    if (s.n !== i + 1) err('رقم الخطوة غير متسلسل (' + s.n + ')');
    const req = { title: 'عنوان الخطوة', instruction: 'المطلوب في الخطوة', stage: 'المرحلة', screen: 'اسم الشاشة', url: 'رابط الشاشة' };
    Object.keys(req).forEach((k) => { if (!s[k]) err('حقل ناقص: ' + req[k]); });
    if (!s.why) warn('لم يُكتب «لماذا هذه الخطوة؟»');
    if (!FLAGS.includes(s.flag)) err('حالة الخطوة غير معروفة: ' + s.flag);
    if (s.flag === 'needs-recapture') warn('تحتاج إعادة التقاط');
    if (s.role && Array.isArray(sc.roles) && !sc.roles.includes(s.role)) warn('الدور «' + s.role + '» ليس ضمن أدوار السيناريو');

    const many = Array.isArray(s.actions);
    if (many && !s.actions.length) err('لا يوجد فعل في الخطوة');
    (many ? s.actions : [Object.assign({}, s, { type: s.action, label: s.title })]).forEach((a, k) => {
      if (!TYPES.includes(a.type)) err('نوع الفعل غير معروف: ' + a.type, k);
      if (!a.label) err('اسم العنصر ناقص', k);
      if (a.type !== 'click' && !a.value) err('القيمة الصحيحة ناقصة', k);
      if (a.type === 'select' && a.value && !(Array.isArray(a.options) && a.options.includes(a.value))) err('القيمة الصحيحة ليست ضمن خيارات القائمة', k);
      if (a.type === 'select' && Array.isArray(a.options) && a.options.length === 1) warn('القائمة بخيار واحد فقط، فلا يوجد ما يختاره المتدرّب', k);
      if (a.type === 'date' && a.value && !/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}$/.test(a.value)) err('التاريخ يجب أن يكون بصيغة يوم/شهر/سنة', k);

      const img = a.image || s.image;
      let size = null;
      if (!img) err('لا توجد لقطة شاشة', k);
      else if (!safeImage(img, root)) err('مسار صورة غير مسموح: ' + img, k);
      else {
        if (!(img in cache)) { try { cache[img] = imageSize(fs.readFileSync(safeImage(img, root))) || 'bad'; } catch (e) { cache[img] = null; } }
        if (!cache[img]) err('صورة مفقودة: ' + img, k);
        else if (cache[img] === 'bad') err('ملف صورة غير صالح: ' + img, k);
        else { size = cache[img]; sizes.add(size.w + 'x' + size.h); }
      }
      const h = a.hotspot;
      if (!h || ![h.x, h.y, h.w, h.h].every(Number.isFinite)) err('لم يُحدَّد موضع العنصر على اللقطة', k);
      else if (h.x < 0 || h.y < 0 || h.w <= 0 || h.h <= 0 || h.x + h.w > 100.05 || h.y + h.h > 100.05) err('الموضع خارج حدود اللقطة', k);
      else if (h.w * h.h > 2500) warn('منطقة النقر كبيرة جدًا، فقد يُقبل النقر في غير مكانه', k);
      else if (size && (h.w / 100 * size.w < 10 || h.h / 100 * size.h < 10)) warn('منطقة النقر صغيرة ويصعب إصابتها', k);
    });
  });
  if (sizes.size > 1) add('warning', null, null, 'مقاسات اللقطات غير موحدة: ' + Array.from(sizes).join('، '));
  return out;
}

/* الملاحظات الداخلية وعلامة النشر لا تصل إلى ملف المتدرّب */
function render(scenarios) {
  const json = JSON.stringify(scenarios, (k, v) => (k === 'internalNotes' || k === 'published' ? undefined : v), 2);
  return '/* ملف مُولَّد — لا تعدّله يدويًا.\n * المصدر: build/manifest/*.json · البناء: node build/build_scenarios.js\n */\n' +
    'window.SAFEER_SCENARIOS = ' + json + ';\n';
}

function where(it) {
  return (it.step == null ? '' : 'الخطوة ' + (it.step + 1) + (it.action == null ? '' : '، الفعل ' + (it.action + 1)) + ': ') + it.message;
}

/* يقرأ كل المصادر ويفحصها. blocking: أخطاء تمنع النشر */
function load() {
  const all = [];
  const blocking = [];
  const warnings = [];
  fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().forEach((f) => {
    let sc;
    try { sc = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { blocking.push(f + ': JSON غير صالح: ' + e.message); return; }
    const draft = sc.published === false;
    const issues = checkScenario(sc);
    if (f !== sc.id + '.json') issues.push({ level: 'error', step: null, action: null, message: 'اسم الملف لا يطابق الرمز: ' + sc.id });
    all.push({ scenario: sc, issues, draft });
    if (draft) { warnings.push(f + ': مسودة، لم تُنشر'); return; }
    issues.forEach((it) => (it.level === 'error' ? blocking : warnings).push(f + ': ' + where(it)));
  });
  return { all, blocking, warnings, text: render(all.filter((x) => !x.draft).map((x) => x.scenario)) };
}

/* يبني الملف إن لم توجد أخطاء مانعة */
function build() {
  const r = load();
  if (!r.blocking.length) fs.writeFileSync(OUT, r.text);
  return r;
}

module.exports = { ROOT, DIR, checkScenario, imageSize, safeImage, render, load, build };

if (require.main === module) {
  const check = process.argv.includes('--check');
  const r = check ? load() : build();
  r.warnings.forEach((w) => console.warn('تنبيه  ' + w));
  if (r.blocking.length) {
    r.blocking.forEach((e) => console.error('خطأ   ' + e));
    console.error('لم يُبنَ الملف: ' + r.blocking.length + ' خطأ');
    process.exit(1);
  }
  const n = r.all.filter((x) => !x.draft).length;
  if (check) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== r.text) { console.error('خطأ   data/scenarios.js قديم — شغّل: node build/build_scenarios.js'); process.exit(1); }
    console.log('سليم: ' + n + ' سيناريو');
  } else console.log('تم البناء: ' + n + ' سيناريو');
}
