#!/usr/bin/env node
/*
 * يبني data/scenarios.js من ملفات build/manifest/*.json بعد فحصها.
 *   node build/build_scenarios.js           فحص ثم بناء
 *   node build/build_scenarios.js --check   فحص فقط، ويفشل إن كان الملف المبني قديمًا
 * بلا أي حزم خارجية.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(__dirname, 'manifest');
const OUT = path.join(ROOT, 'data', 'scenarios.js');
const TYPES = ['click', 'type', 'select', 'date'];
const FLAGS = ['none', 'pending-dev', 'needs-recapture'];
const errors = [];
const warnings = [];

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24 || b.toString('latin1', 1, 4) !== 'PNG') return null;
  return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20);
}

function checkScenario(sc, file) {
  const err = (m) => errors.push(file + ': ' + m);
  ['schema', 'id', 'title', 'subsystem', 'status', 'baseUrl'].forEach((k) => { if (!sc[k]) err('حقل ناقص: ' + k); });
  if (!Array.isArray(sc.roles)) err('roles يجب أن تكون قائمة');
  if (!Array.isArray(sc.steps) || !sc.steps.length) { err('لا توجد خطوات'); return; }
  if (sc.id && file !== sc.id + '.json') err('اسم الملف لا يطابق id: ' + sc.id);

  const sizes = new Set();
  sc.steps.forEach((s, i) => {
    const at = 'الخطوة ' + (i + 1);
    if (s.n !== i + 1) err(at + ': الرقم n غير متسلسل (' + s.n + ')');
    ['stage', 'screen', 'title', 'instruction', 'url', 'image'].forEach((k) => { if (!s[k]) err(at + ': حقل ناقص: ' + k); });
    if (!s.why) warnings.push(file + ': ' + at + ': لم يُكتب «لماذا هذه الخطوة؟»');
    if (!FLAGS.includes(s.flag)) err(at + ': flag غير معروف: ' + s.flag);
    if (s.flag === 'needs-recapture') warnings.push(file + ': ' + at + ' تحتاج إعادة التقاط');

    const many = Array.isArray(s.actions);
    if (many && !s.actions.length) err(at + ': actions فارغة');
    const actions = many ? s.actions : [Object.assign({}, s, { type: s.action })];
    actions.forEach((a, k) => {
      const where = at + (many ? '، الفعل ' + (k + 1) : '');
      if (!TYPES.includes(a.type)) err(where + ': نوع فعل غير معروف: ' + a.type);
      if (many && !a.label) err(where + ': label ناقص');
      if (a.type !== 'click' && !a.value) err(where + ': value ناقصة');
      if (a.type === 'select' && !(Array.isArray(a.options) && a.options.includes(a.value))) err(where + ': value غير موجودة في options');
      const h = a.hotspot;
      if (!h || ![h.x, h.y, h.w, h.h].every(Number.isFinite)) err(where + ': hotspot ناقص');
      else if (h.x < 0 || h.y < 0 || h.w <= 0 || h.h <= 0 || h.x + h.w > 100 || h.y + h.h > 100) err(where + ': hotspot خارج حدود الصورة');
      const img = a.image || s.image;
      if (!img) return;
      const abs = path.join(ROOT, img);
      if (!fs.existsSync(abs)) { err(where + ': صورة مفقودة: ' + img); return; }
      if (/\.png$/i.test(img)) {
        const size = pngSize(abs);
        if (size) sizes.add(size); else err(where + ': ملف PNG غير صالح: ' + img);
      }
    });
  });
  if (sizes.size > 1) warnings.push(file + ': مقاسات اللقطات غير موحدة: ' + Array.from(sizes).join(', '));
}

const scenarios = [];
const seen = new Set();
fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().forEach((f) => {
  let sc;
  try { sc = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { errors.push(f + ': JSON غير صالح: ' + e.message); return; }
  if (seen.has(sc.id)) errors.push(f + ': id مكرر: ' + sc.id);
  seen.add(sc.id);
  checkScenario(sc, f);
  scenarios.push(sc);
});

warnings.forEach((w) => console.warn('تنبيه  ' + w));
if (errors.length) {
  errors.forEach((e) => console.error('خطأ   ' + e));
  console.error('لم يُبنَ الملف: ' + errors.length + ' خطأ');
  process.exit(1);
}

// الملاحظات الداخلية تبقى في الـmanifest ولا تصل إلى ملف المتدرّب
const publicJson = JSON.stringify(scenarios, (k, v) => (k === 'internalNotes' ? undefined : v), 2);
const text = '/* ملف مُولَّد — لا تعدّله يدويًا.\n * المصدر: build/manifest/*.json · البناء: node build/build_scenarios.js\n */\n' +
  'window.SAFEER_SCENARIOS = ' + publicJson + ';\n';

if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (current !== text) { console.error('خطأ   data/scenarios.js قديم — شغّل: node build/build_scenarios.js'); process.exit(1); }
  console.log('سليم: ' + scenarios.length + ' سيناريو');
} else {
  fs.writeFileSync(OUT, text);
  console.log('تم البناء: ' + scenarios.length + ' سيناريو');
}
