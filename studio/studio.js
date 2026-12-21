/* استوديو سيناريوهات سفير — واجهة بلا مكتبات خارجية */
(function () {
'use strict';

/* ------------------------------------------------------------ أدوات */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const clone = (o) => JSON.parse(JSON.stringify(o));
const round = (n) => Math.round(n * 100) / 100;
const plain = (l) => String(l || '').replace(/\s*\*\s*$/, '');
const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);
const num = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? n + ' ' + few : n + ' ' + many;
const nSteps = (n) => n ? num(n, 'خطوة واحدة', 'خطوتان', 'خطوات', 'خطوة') : 'بلا خطوات';
const nActs = (n) => num(n, 'فعل واحد', 'فعلان', 'أفعال', 'فعلًا');
const nErr = (n) => num(n, 'خطأ واحد', 'خطآن', 'أخطاء', 'خطأ');
const nWarn = (n) => num(n, 'تنبيه واحد', 'تنبيهان', 'تنبيهات', 'تنبيهًا');
const TYPES = { click: ['نقر', 'click'], type: ['كتابة', 'type'], select: ['قائمة', 'list'], date: ['تاريخ', 'date'] };

const I = {
  back: '<path d="M5 12h14M12 5l7 7-7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  play: '<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>', rec: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="#E5484D" stroke="none"/>', box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', err: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.01"/>', warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
  cursor: '<path d="m5 3 6 17 2.5-7L21 10z"/>', wand: '<path d="m4 20 11-11"/><path d="M17 3v4M15 5h4M20 10v3M18.500 11.500h3M9 3v3M7.500 4.500h3"/>', draw: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>', redact: '<rect x="3" y="8" width="18" height="8" fill="currentColor" stroke="none"/><path d="M6 4h12M6 20h12"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="m3 16 5-5 5 5 3-3 5 5"/><circle cx="16" cy="9" r="1.500"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V4H4v12h4"/>',
  merge: '<path d="M12 3v6M8 6l4 4 4-4M12 21v-6M8 18l4-4 4 4M4 12h16"/>', split: '<path d="M12 10V3M8 6l4-3 4 3M12 14v7M8 18l4 3 4-3M4 12h16"/>', minus: '<path d="M5 12h14"/>', click: '<path d="m9 9 4.500 11 2-4.500 4.500-2z"/><path d="M8 3v2M3 8h2M4.500 4.500 6 6"/>', type: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01"/>', date: '<rect x="4" y="5" width="16" height="16" rx="1"/><path d="M4 10h16M8 3v4M16 3v4"/>', edit: '<path d="m4 20 1-4L16 5l3 3L8 19z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const ic = (n, s) => `<svg width="${s || 17}" height="${s || 17}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

async function api(method, url, data, raw) {
  let r;
  try {
    r = await fetch('/api/' + url, { method, headers: Object.assign({ 'X-Studio': '1' }, data && !raw ? { 'Content-Type': 'application/json' } : {}), body: raw ? data : data ? JSON.stringify(data) : undefined });
  } catch (e) { throw Object.assign(new Error('الاستوديو متوقف. أعد تشغيل studio.bat.'), { offline: true }); }
  if (/zip/.test(r.headers.get('content-type'))) return r.blob();
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error), j);
  return j;
}
function toast(msg, o) {
  o = o || {};
  const t = document.createElement('div');
  t.className = 'toast' + (o.bad ? ' bad' : ''); t.textContent = msg;
  if (o.act) { const b = document.createElement('button'); b.textContent = o.act; b.onclick = () => { t.remove(); o.fn(); }; t.append(b); }
  const host = $('#toasts'); while (host.children.length > 2) host.firstChild.remove();
  host.append(t); setTimeout(() => t.remove(), o.bad ? 7000 : o.act ? 6000 : 2800);
}
const oops = (e) => toast(e.message, { bad: true });

/* حوار: يعيد عنصر dialog. onOk يُبقي الحوار مفتوحًا إن رمى خطأ */
function dialog(html, o) {
  o = o || {};
  const d = document.createElement('dialog');
  if (o.full) d.className = 'full';
  d.innerHTML = '<form method="dialog" class="dlg">' + html + '</form>';
  document.body.append(d);
  d.addEventListener('close', () => { d.remove(); if (o.onClose) o.onClose(); });
  d.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) d.close(); });
  $('form', d).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!o.onOk) return;
    const b = $('button.pri', d); b.disabled = true;
    try { if (await o.onOk(d) !== false) d.close(); } catch (er) { const x = $('.err', d); if (x) x.textContent = er.message; else oops(er); }
    b.disabled = false;
  });
  d.showModal();
  return d;
}
const confirmBox = (title, text, ok, fn) => dialog(`<header><h2>${esc(title)}</h2></header><div class="bd"><p>${esc(text)}</p><p class="err" role="alert"></p></div><footer><button class="b pri">${esc(ok)}</button><button type="button" class="b" data-x>إلغاء</button></footer>`, { onOk: fn });

/* ------------------------------------------------------------ الحالة */
const S = { sc: null, rev: '', issues: [], unused: [], si: 0, ai: 0, tab: 'act', tool: 'select', zoom: 0, undo: [], redo: [], dirty: false, saving: null, note: '', offline: false, publishErr: '' };
const step = () => S.sc && S.sc.steps[S.si];
const act = () => { const s = step(); return s && s.actions[S.ai]; };
const imgOf = (s, a) => (a && a.image) || (s && s.image) || '';
const curImg = () => imgOf(step(), act());

/* الصيغة القديمة ذات الفعل الواحد ← قائمة أفعال */
function upgrade(sc) {
  sc.schema = 'safeer-sim/2';
  sc.steps.forEach((s) => {
    if (!Array.isArray(s.actions)) s.actions = [Object.assign({ type: s.action || 'click', label: s.title, selector: s.selector || '', hotspot: s.hotspot }, s.value ? { value: s.value } : {})];
    ['action', 'value', 'selector', 'hotspot'].forEach((k) => delete s[k]);
  });
  return sc;
}
/* صورة الخطوة هي صورة أول فعل، ولا تتكرر داخل الأفعال */
function fixImages(s) {
  const eff = s.actions.map((a) => imgOf(s, a));
  if (eff[0]) s.image = eff[0];
  s.actions.forEach((a, i) => { if (eff[i] && eff[i] !== s.image) a.image = eff[i]; else delete a.image; });
}
function autoText(a) {
  const l = plain(a.label) || 'العنصر', v = a.value || '…';
  return a.type === 'type' ? (a.accept === 'any' ? `اكتب قيمة في حقل «${l}».` : `اكتب «${v}» في حقل «${l}».`) : a.type === 'select' ? `اختر «${v}» من قائمة «${l}».` : a.type === 'date' ? `أدخل التاريخ ${v} في حقل «${l}».` : `انقر «${l}».`;
}

/* كل تعديل يمر من هنا: تراجع + حفظ تلقائي + فحص */
let lastKey = '', lastAt = 0;
function change(fn, o) {
  o = o || {};
  const now = Date.now();
  if (!o.key || o.key !== lastKey || now - lastAt > 1500) {
    S.undo.push({ sc: JSON.stringify(S.sc), si: S.si, ai: S.ai });
    if (S.undo.length > 100) S.undo.shift();
    S.redo = [];
  }
  lastKey = o.key || ''; lastAt = now;
  fn(S.sc);
  S.sc.steps.forEach((s, i) => { s.n = i + 1; fixImages(s); });
  S.si = clamp(S.si, 0, Math.max(0, S.sc.steps.length - 1));
  S.ai = clamp(S.ai, 0, Math.max(0, step() ? step().actions.length - 1 : 0));
  touched();
  if (o.typing) { renderFilm(); renderTop(); drawSpots(); } else render();
}
function travel(from, to) {
  if (!S[from].length) return;
  S[to].push({ sc: JSON.stringify(S.sc), si: S.si, ai: S.ai });
  const p = S[from].pop(); S.sc = JSON.parse(p.sc); S.si = p.si; S.ai = p.ai; lastKey = '';
  touched(); render();
}
/* تحديثات الخلفية (حفظ، فحص) تنتظر رفع الفأرة، كي لا يُستبدل العنصر أثناء النقر أو السحب */
let held = false, dragging = false; const waiting = new Set();
function calm(fn) { if (held || dragging) waiting.add(fn); else fn(); }
function settle() { setTimeout(() => { if (held || dragging) return; const l = Array.from(waiting); waiting.clear(); if (S.sc) l.forEach((f) => f()); }, 0); }
addEventListener('pointerdown', () => { held = true; }, true);
['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, () => { held = false; settle(); }, true));
addEventListener('dragstart', () => { dragging = true; }, true);
addEventListener('dragend', () => { dragging = false; held = false; settle(); }, true);
let saveT, checkT, checkN = 0;
function touched() {
  S.dirty = true; clearTimeout(saveT); saveT = setTimeout(() => save().catch(() => {}), 1100);
  clearTimeout(checkT); checkT = setTimeout(check, 350);
}
async function check() {
  const n = ++checkN;
  try { const r = await api('POST', 'check', S.sc); if (n === checkN) { S.issues = r; calm(renderTop); calm(renderFilm); calm(renderProblems); } } catch (e) { /* يظهر في حالة الحفظ */ }
}
async function save(force) {
  clearTimeout(saveT);
  if (S.saving) { await S.saving.catch(() => {}); if (!S.dirty) return; }
  if (!S.sc || (!S.dirty && !force)) return;
  const id = S.sc.id;
  S.dirty = false;
  S.saving = api('PUT', 'scenarios/' + id, { scenario: S.sc, rev: S.rev });
  calm(renderTop);
  try {
    const r = await S.saving;
    if (!S.sc || S.sc.id !== id) return;
    S.rev = r.rev; S.unused = r.unused; S.offline = false;
    S.publishErr = S.sc.published === false || r.publish.ok ? '' : r.publish.blocking[0];
    if (!S.dirty) S.issues = r.issues;
  } catch (e) {
    S.dirty = true;
    if (e.conflict) conflict();
    else { S.offline = e.message; saveT = setTimeout(() => save().catch(() => {}), 4000); }
    throw e;
  } finally { S.saving = null; calm(renderTop); calm(renderScenarioExtras); }
}
let conflictOpen = false;
function conflict() {
  if (conflictOpen) return; conflictOpen = true;
  dialog(`<header><h2>تغيّر السيناريو خارج هذه النافذة</h2></header><div class="bd"><p>عُدّل الملف من مكان آخر، مثل نافذة ثانية أو تحديث من Git. اختر النسخة التي تريد إبقاءها.</p><p class="err"></p></div><footer><button class="b pri">تحميل النسخة الجديدة</button><button type="button" class="b" id="mine">إبقاء نسختي</button></footer>`, {
    onOk: async () => { S.dirty = false; await openEditor(S.sc.id, S.si); }, onClose: () => { conflictOpen = false; },
  }).querySelector('#mine').onclick = async (e) => {
    const d = e.target.closest('dialog');
    try { S.rev = (await api('GET', 'scenarios/' + S.sc.id)).rev; S.dirty = true; d.close(); await save(); toast('حُفظت نسختك'); } catch (er) { oops(er); }
  };
}

/* ------------------------------------------------------------ المكتبة */
let items = [], query = '';
async function openLibrary() {
  if (S.sc) { try { await save(); } catch (e) { return; } }
  S.sc = null; document.title = 'استوديو سيناريوهات سفير';
  if (location.hash) history.replaceState(null, '', '/');
  let r; try { r = await api('GET', 'scenarios'); } catch (e) { return oops(e); }
  items = r.items;
  $('#app').innerHTML = `<header class="top"><h1 class="grow">استوديو سيناريوهات سفير</h1></header>
    <main class="lib"><div class="lib-head"><div class="grow"><h2>السيناريوهات</h2><p>سجّل عملك على سفير، ثم راجعه هنا وانشره للمتدربين.</p></div>
    <input class="search" type="search" placeholder="ابحث بالعنوان أو الرمز" aria-label="بحث" value="${esc(query)}">
    <button class="b" data-pack ${items.length ? '' : 'disabled'}>${ic('box')}حزمة للعميل</button><button class="b pri" data-new>${ic('plus')}سيناريو جديد</button></div>
    ${r.broken.map((b) => `<div class="prob e" style="margin-bottom:10px">${ic('err', 16)}${esc(b)}</div>`).join('')}<div class="rows" id="rows"></div></main>`;
  $('.search').oninput = (e) => { query = e.target.value; renderRows(); };
  $('[data-new]').onclick = newDialog; $('[data-pack]').onclick = packDialog;
  renderRows();
}
function health(i) {
  return i.errors ? `<span class="health e">${ic('err', 15)}${nErr(i.errors)}</span>` : i.warnings ? `<span class="health w">${ic('warn', 15)}${nWarn(i.warnings)}</span>` : `<span class="health k">${ic('check', 15)}جاهز</span>`;
}
function renderRows() {
  const q = query.trim().toLowerCase();
  const l = items.filter((i) => !q || (i.title + ' ' + i.id + ' ' + i.subsystem).toLowerCase().includes(q));
  $('#rows').innerHTML = l.map((i) => `<article class="row" data-id="${esc(i.id)}">
    <button class="cover" data-open tabindex="-1" aria-hidden="true" ${i.cover ? `style="background-image:url('/${esc(i.cover)}')"` : ''}>${i.cover ? '' : 'لا لقطات بعد'}</button>
    <div><h3><button data-open>${esc(i.title)}</button></h3><div class="facts"><bdi dir="ltr">${esc(i.id)}</bdi><span>${esc(i.subsystem)}</span><span>${nSteps(i.steps)}${i.actions ? '، ' + nActs(i.actions) : ''}</span></div>
    <div class="facts"><span>${i.draft ? 'مسودة' : 'منشور للمتدربين'}</span>${health(i)}</div></div>
    <div class="row-act"><button class="b" data-open>${ic('edit')}تحرير</button><button class="b ic" data-dup title="نسخ" aria-label="نسخ ${esc(i.title)}">${ic('copy')}</button><button class="b ic red" data-del title="حذف" aria-label="حذف ${esc(i.title)}">${ic('trash')}</button></div></article>`).join('') ||
    (items.length ? `<div class="empty"><strong>لا نتائج لـ «${esc(query)}»</strong>جرّب كلمة أخرى.</div>` : `<div class="empty"><strong>لا سيناريوهات بعد</strong>أنشئ أول سيناريو، ثم سجّله من سفير أو أضف لقطات جاهزة.</div>`);
  $$('.row').forEach((r) => {
    const i = items.find((x) => x.id === r.dataset.id);
    $$('[data-open]', r).forEach((b) => { b.onclick = () => openEditor(i.id); });
    $('[data-dup]', r).onclick = () => newDialog(null, i);
    $('[data-del]', r).onclick = () => confirmBox('حذف السيناريو؟', `سيُحذف «${i.title}» من المكتبة ومن المشغّل. تبقى لقطاته، وتُحفظ نسخة احتياطية منه في build/backup.`, 'حذف السيناريو', async () => { await api('DELETE', 'scenarios/' + i.id); toast('حُذف السيناريو'); openLibrary(); });
  });
}
function nextId(from) {
  const m = /^(.*?)(\d+)$/.exec(from || (items[items.length - 1] || {}).id || 'SC-HR-00');
  if (!m) return '';
  let n = +m[2]; let id;
  do { n++; id = m[1] + String(n).padStart(m[2].length, '0'); } while (items.some((i) => i.id === id));
  return id;
}
function newDialog(e, copy) {
  const subs = Array.from(new Set(items.map((i) => i.subsystem)));
  dialog(`<header><h2>${copy ? 'نسخ السيناريو' : 'سيناريو جديد'}</h2></header><div class="bd">
    <div class="fld"><label for="n-t">العنوان</label><input class="in" id="n-t" required value="${copy ? esc('نسخة من ' + copy.title) : ''}" placeholder="مثل: طلب إجازة سنوية واعتمادها"></div>
    <div class="pair"><div class="fld"><label for="n-i">الرمز</label><input class="in" id="n-i" dir="ltr" required value="${esc(nextId(copy && copy.id))}"></div>
    ${copy ? '' : `<div class="fld"><label for="n-s">النظام الفرعي</label><input class="in" id="n-s" list="subs" placeholder="مثل: شؤون الموظفين"><datalist id="subs">${subs.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></div>`}</div>
    <p class="err" role="alert"></p></div><footer><button class="b pri">${copy ? 'إنشاء النسخة' : 'إنشاء السيناريو'}</button><button type="button" class="b" data-x>إلغاء</button></footer>`, {
    onOk: async (d) => {
      const r = await api('POST', 'scenarios', { id: $('#n-i', d).value.trim(), title: $('#n-t', d).value, subsystem: copy ? '' : $('#n-s', d).value, copyOf: copy ? copy.id : '' });
      await openEditor(r.id);
    },
  });
}
function packDialog() {
  dialog(`<header><h2>حزمة للعميل</h2><p>ملف مضغوط يعمل بلا إنترنت، ولا يتضمن الملاحظات الداخلية.</p></header><div class="bd">
    <div class="pick">${items.map((i) => `<label><input type="checkbox" value="${esc(i.id)}" ${i.errors ? 'disabled' : i.draft ? '' : 'checked'}><span><b>${esc(i.title)}</b><span>${i.errors ? 'أصلح ' + nErr(i.errors) + ' أولًا' : nSteps(i.steps) + (i.draft ? '، مسودة' : '')}</span></span></label>`).join('')}</div>
    <div class="fld"><label for="p-u">رابط سفير لدى العميل</label><input class="in" id="p-u" dir="ltr" placeholder="https://erp.client.com"><p class="help">اتركه فارغًا لإخفاء أزرار «افتح في سفير».</p></div>
    <p class="err" role="alert"></p></div><footer><button class="b pri">تنزيل الحزمة</button><button type="button" class="b" data-x>إلغاء</button></footer>`, {
    onOk: async (d) => {
      const ids = $$('.pick input:checked', d).map((x) => x.value);
      const b = await api('POST', 'package', { ids, baseUrl: $('#p-u', d).value });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'safeer-scenarios-' + new Date().toLocaleDateString('en-CA') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('نُزّلت الحزمة');
    },
  });
}

/* ------------------------------------------------------------ المحرر */
async function openEditor(id, si) {
  let r; try { r = await api('GET', 'scenarios/' + id); } catch (e) { return oops(e); }
  Object.assign(S, { sc: upgrade(r.scenario), rev: r.rev, issues: r.issues, unused: r.unused, si: clamp(si || 0, 0, Math.max(0, r.scenario.steps.length - 1)), ai: 0, tab: 'act', tool: 'select', zoom: 0, undo: [], redo: [], dirty: false, offline: false, publishErr: '' });
  history.replaceState(null, '', '#' + id);
  $('#app').innerHTML = `<div class="ed"><header class="top" id="top"></header><nav class="film" aria-label="خطوات السيناريو"><div class="film-list" id="film"></div><div class="film-foot"><button class="b" data-addstep>${ic('plus')}خطوة</button><button class="b" data-img>${ic('image')}من لقطة</button></div></nav>
    <main class="desk"><div class="tools" id="tools" role="toolbar" aria-label="أدوات اللقطة"></div><div class="well" id="well"></div><div class="hint" id="hint"></div></main><aside class="insp" id="insp" aria-label="الخصائص"></aside></div>`;
  $('[data-addstep]').onclick = () => addStep('');
  $('[data-img]').onclick = () => pickFiles((f) => addShots(f));
  bindFilm(); bindWell();
  render();
}
function render() { if (!S.sc) return; renderTop(); renderFilm(); renderTools(); renderWell(); renderInsp(); }
const counts = () => ({ e: S.issues.filter((x) => x.level === 'error').length, w: S.issues.filter((x) => x.level === 'warning').length });

function renderTop() {
  const t = $('#top'); if (!t || !S.sc) return;
  const c = counts(), pub = S.sc.published !== false;
  document.title = S.sc.title + ' · استوديو سفير';
  const st = S.offline ? ['bad', 'لم يُحفظ: ' + S.offline] : S.publishErr ? ['bad', 'محفوظ، ولم يُنشر بسبب أخطاء'] : S.dirty || S.saving ? ['', 'جارٍ الحفظ…'] : ['', 'محفوظ'];
  const focus = t.contains(document.activeElement) && document.activeElement.dataset.k;
  t.innerHTML = `<button class="b bare ic" data-k="back" title="كل السيناريوهات" aria-label="كل السيناريوهات">${ic('back', 19)}</button><h1 title="${esc(S.sc.title)}">${esc(S.sc.title)}</h1><bdi class="code hide-sm" dir="ltr">${esc(S.sc.id)}</bdi>
    <span class="save ${st[0]}" title="${esc(S.publishErr)}">${esc(st[1])}</span><span class="grow"></span>
    <button class="b bare ic" data-k="undo" title="تراجع (Ctrl+Z)" aria-label="تراجع" ${S.undo.length ? '' : 'disabled'}>${ic('undo')}</button><button class="b bare ic" data-k="redo" title="إعادة (Ctrl+Y)" aria-label="إعادة" ${S.redo.length ? '' : 'disabled'}>${ic('redo')}</button><span class="sep"></span>
    <button class="b" data-k="check">الفحص ${c.e ? `<span class="count e">${c.e}</span>` : ''}${c.w ? `<span class="count w">${c.w}</span>` : ''}${c.e || c.w ? '' : `<span class="count k">${ic('check', 12)}</span>`}</button>
    <button class="b" data-k="cap">${ic('rec')}التقاط</button><button class="b pri" data-k="play" ${S.sc.steps.length ? '' : 'disabled'}>${ic('play', 14)}معاينة</button><span class="sep"></span>
    <label class="sw"><input type="checkbox" role="switch" data-k="pub" ${pub ? 'checked' : ''}>${pub ? 'منشور' : 'مسودة'}</label>`;
  const on = (k, f) => { $(`[data-k=${k}]`, t).onclick = f; };
  on('back', openLibrary); on('undo', () => travel('undo', 'redo')); on('redo', () => travel('redo', 'undo'));
  on('check', checkDialog); on('cap', captureDialog); on('play', preview);
  $('[data-k=pub]', t).onchange = (e) => {
    if (e.target.checked && counts().e) { e.target.checked = false; toast('أصلح ' + nErr(counts().e) + ' قبل النشر', { bad: true }); checkDialog(); return; }
    const v = e.target.checked; change((sc) => { sc.published = v; }); toast(v ? 'نُشر: يظهر الآن في المشغّل' : 'أصبح مسودة: لا يظهر للمتدربين');
  };
  if (focus) { const f = $(`[data-k=${focus}]`, t); if (f) f.focus(); }
}

/* ---- شريط الخطوات */
const dims = {};   // أبعاد الصور وبكسلاتها
function loadImg(src) {
  if (!src) return Promise.reject(new Error('لا صورة'));
  if (!dims[src]) dims[src] = new Promise((ok, no) => { const im = new Image(); im.onload = () => ok({ im, w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => { delete dims[src]; no(new Error('تعذّر تحميل اللقطة')); }; im.src = '/' + src; });
  return dims[src];
}
/* قصاصة من العنصر المستهدف نفسه */
function paintCrop(el, src, h, up) {
  loadImg(src).then((d) => {
    const W = el.clientWidth, H = el.clientHeight, pw = h.w / 100 * d.w, ph = h.h / 100 * d.h;
    const k = Math.min(W / (pw + 10), H / (ph + 8), 1.4), z = Math.max(k, 0.62);
    // النص العربي يبدأ من اليمين: عند ضيق المساحة يُعرض طرف العنصر الأيمن
    const cx = pw * z > W ? (h.x + h.w) / 100 * d.w - W / 2 / z + 4 : (h.x + h.w / 2) / 100 * d.w, cy = (h.y + h.h / 2) / 100 * d.h - (up || 0);
    el.style.backgroundImage = `url("/${src}")`; el.style.backgroundSize = d.w * z + 'px'; el.style.backgroundPosition = `${W / 2 - cx * z}px ${H / 2 - cy * z}px`;
  }).catch(() => { el.textContent = 'صورة مفقودة'; });
}
function renderFilm() {
  const f = $('#film'); if (!f) return;
  const bad = (i, k) => { const l = S.issues.filter((x) => x.step === i && (k == null || x.action === k)); return l.some((x) => x.level === 'error') ? 'e' : l.length ? 'w' : ''; };
  const top = f.scrollTop;
  f.innerHTML = S.sc.steps.map((s, i) => {
    const b = bad(i);
    return `<section class="step ${i === S.si ? 'on' : ''}" data-s="${i}"><div class="step-h" draggable="true" role="button" tabindex="0" aria-expanded="${i === S.si}"><span class="num">${i + 1}</span><b>${esc(s.title || 'خطوة بلا عنوان')}</b>${b ? `<span class="dot ${b}" title="${b === 'e' ? 'فيها خطأ' : 'فيها تنبيه'}"></span>` : ''}</div>
      ${i === S.si ? `<div class="acts">${s.actions.map((a, k) => { const c = bad(i, k); return `<div class="act ${k === S.ai ? 'on' : ''}" data-a="${k}" draggable="true" role="button" tabindex="0" ${k === S.ai ? 'aria-current="true"' : ''}><span class="crop" data-crop="${k}">${a.hotspot && imgOf(s, a) ? '' : 'بلا موضع'}</span><span class="t">${esc(a.label || 'بلا اسم')}<em>${TYPES[a.type] ? TYPES[a.type][0] : ''}</em></span>${c ? `<span class="dot ${c}"></span>` : ''}</div>`; }).join('')}
      <button class="b sm bare" data-addact>${ic('plus', 15)}فعل</button></div>` : ''}</section>`;
  }).join('') || `<div class="empty"><strong>لا خطوات بعد</strong>سجّل السيناريو من سفير، أو أضف لقطة.</div>`;
  f.scrollTop = top;
  $$('[data-crop]', f).forEach((el) => { const s = step(), a = s.actions[+el.dataset.crop]; if (a.hotspot && imgOf(s, a)) paintCrop(el, imgOf(s, a), a.hotspot, a.type === 'click' ? 0 : 11); });   // يُظهر اسم الحقل فوقه
}
function go(si, ai) { S.si = si; S.ai = ai || 0; render(); const e = $('.step.on'); if (e) e.scrollIntoView({ block: 'nearest' }); }
function bindFilm() {
  const f = $('#film'); let drag = null;
  const hit = (e) => { const s = e.target.closest('.step'); if (!s) return null; const a = e.target.closest('.act'); return { s: +s.dataset.s, a: a ? +a.dataset.a : null, el: a || s }; };
  f.addEventListener('click', (e) => { if (e.target.closest('[data-addact]')) return addAction(); const h = hit(e); if (!h) return; if (h.a != null) { S.tab = 'act'; go(h.s, h.a); } else if (h.s !== S.si) go(h.s); else { S.tab = 'step'; renderInsp(); } });
  f.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
  const clear = () => $$('.drop-before,.drop-in', f).forEach((x) => x.classList.remove('drop-before', 'drop-in'));
  f.addEventListener('dragstart', (e) => { const h = hit(e); if (!h) return; drag = h; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); h.el.classList.add('dragging'); });
  f.addEventListener('dragover', (e) => { if (!drag) return; e.preventDefault(); clear(); const h = hit(e); if (!h) return; if (drag.a == null) f.children[h.s].classList.add('drop-before'); else if (h.a != null) h.el.classList.add('drop-before'); else f.children[h.s].classList.add('drop-in'); });
  f.addEventListener('dragend', () => { drag = null; clear(); $$('.dragging', f).forEach((x) => x.classList.remove('dragging')); });
  f.addEventListener('drop', (e) => {
    if (!drag) return; e.preventDefault(); dragging = held = false; const h = hit(e), d = drag; drag = null; clear();
    if (d.a == null) { const to = h ? h.s : S.sc.steps.length; if (to === d.s) return renderFilm(); change((sc) => { const [x] = sc.steps.splice(d.s, 1); const at = to > d.s ? to - 1 : to; sc.steps.splice(at, 0, x); S.si = at; S.ai = 0; }); return; }
    if (!h || (h.s === d.s && h.a === d.a)) return renderFilm();
    change((sc) => {
      const from = sc.steps[d.s], a = from.actions[d.a]; a.image = imgOf(from, a);
      from.actions.forEach((x) => { x.image = imgOf(from, x); });
      from.actions.splice(d.a, 1);
      const dest = sc.steps[h.s]; let at = h.a == null ? dest.actions.length : h.a; if (dest === from && at > d.a) at--;
      dest.actions.forEach((x) => { x.image = imgOf(dest, x); });
      dest.actions.splice(at, 0, a); S.si = h.s; S.ai = at;
    });
  });
}

/* ---- عمليات الخطوات */
function blankStep(image) {
  const p = step() || {};
  return { n: 0, stage: p.stage || '', screen: p.screen || '', title: '', instruction: '', why: '', impact: '', flag: 'none', url: p.url || '/ar', image: image || '', actions: [{ type: 'click', label: '', instruction: '', selector: '' }] };
}
function addStep(image) {
  change((sc) => { const at = sc.steps.length ? S.si + 1 : 0; sc.steps.splice(at, 0, blankStep(image)); S.si = at; S.ai = 0; });
  S.tool = image ? 'wand' : 'select'; S.tab = 'act'; render();
}
function addAction() {
  change(() => { const s = step(); s.actions.push({ type: 'click', label: '', instruction: '', selector: '', image: curImg() }); S.ai = s.actions.length - 1; });
  S.tool = 'wand'; S.tab = 'act'; render();
}
function delAction() {
  if (!act()) return;
  if (step().actions.length === 1) return delStep();
  change(() => { const s = step(); s.actions.forEach((x) => { x.image = imgOf(s, x); }); s.actions.splice(S.ai, 1); });
  toast('حُذف الفعل', { act: 'تراجع', fn: () => travel('undo', 'redo') });
}
function delStep() { if (!step()) return; change((sc) => { sc.steps.splice(S.si, 1); S.ai = 0; }); toast('حُذفت الخطوة', { act: 'تراجع', fn: () => travel('undo', 'redo') }); }
function dupStep() { change((sc) => { sc.steps.splice(S.si + 1, 0, clone(step())); S.si++; S.ai = 0; }); }
function mergeNext() {
  change((sc) => { const a = sc.steps[S.si], b = sc.steps[S.si + 1]; [a, b].forEach((s) => s.actions.forEach((x) => { x.image = imgOf(s, x); })); a.actions = a.actions.concat(b.actions); if (b.internalNotes) a.internalNotes = (a.internalNotes || []).concat(b.internalNotes); sc.steps.splice(S.si + 1, 1); });
  toast('دُمجت الخطوتان. راجع نص المطلوب.');
}
function splitHere() {
  change((sc) => { const s = step(); s.actions.forEach((x) => { x.image = imgOf(s, x); }); const n = Object.assign(clone(s), { title: '', instruction: '', why: '', impact: '', actions: s.actions.splice(S.ai) }); delete n.internalNotes; delete n.image; n.image = n.actions[0].image; sc.steps.splice(S.si + 1, 0, n); S.si++; S.ai = 0; });
  S.tab = 'step'; render(); toast('قُسمت الخطوة. اكتب عنوان الخطوة الجديدة.');
}

/* ---- الصور */
let fileCb;
function pickFiles(cb) { fileCb = cb; const f = $('#file'); f.value = ''; f.click(); }
$('#file').onchange = (e) => { if (e.target.files.length) fileCb(Array.from(e.target.files)); };
const upload = (blob) => api('POST', 'scenarios/' + S.sc.id + '/images', blob, true).then((r) => r.path);
async function addShots(files) {
  files = files.filter((f) => /^image\//.test(f.type)); if (!files.length) return toast('الملف ليس صورة', { bad: true });
  try {
    for (const f of files) {
      const p = await upload(f), s = step();
      if (s && !s.image) { change(() => { s.actions.forEach((a) => { delete a.image; }); s.image = p; }); S.tool = 'wand'; render(); } else addStep(p);
    }
    toast(files.length > 1 ? 'أُضيفت اللقطات' : 'أُضيفت اللقطة. حدّد العنصر الآن.');
  } catch (e) { oops(e); }
}
async function replaceShot(onlyAct) {
  pickFiles(async ([f]) => {
    try {
      const p = await upload(f), old = curImg();
      change(() => { const s = step(); if (onlyAct) act().image = p; else { s.actions.forEach((a) => { if (imgOf(s, a) === old) a.image = p; }); if (s.image === old) s.image = p; } });
      toast('استُبدلت اللقطة. تأكد من الموضع.');
    } catch (e) { oops(e); }
  });
}
async function redact(r) {
  const src = curImg();
  try {
    const d = await loadImg(src), c = document.createElement('canvas'); c.width = d.w; c.height = d.h;
    const g = c.getContext('2d'); g.drawImage(d.im, 0, 0); g.fillStyle = '#CDD6E2';
    g.fillRect(Math.floor(r.x / 100 * d.w), Math.floor(r.y / 100 * d.h), Math.ceil(r.w / 100 * d.w), Math.ceil(r.h / 100 * d.h));
    const p = await upload(new Blob([Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0))], { type: 'image/png' }));   // toBlob قد يتأخر ثواني
    change((sc) => sc.steps.forEach((s) => { s.actions.forEach((a) => { if (a.image === src) a.image = p; }); if (s.image === src) s.image = p; }));
    toast('أُخفيت المنطقة في كل خطوة تستخدم هذه اللقطة');
  } catch (e) { oops(e); }
}

/* ---- الأدوات واللقطة */
function renderTools() {
  const has = !!curImg(), t = (k, icon, label, key, dis) => `<button class="tool" data-tool="${k}" aria-pressed="${S.tool === k}" title="${label} (${key})" ${dis ? 'disabled' : ''}>${ic(icon)}<span>${label}</span></button>`;
  $('#tools').innerHTML = t('select', 'cursor', 'تحريك', 'V', !has) + t('wand', 'wand', 'تحديد ذكي', 'W', !has || !act()) + t('draw', 'draw', 'رسم الموضع', 'R', !has || !act()) + t('redact', 'redact', 'إخفاء بيانات', 'B', !has) +
    `<span class="grow"></span><button class="tool" data-rep ${step() ? '' : 'disabled'}>${ic('image')}<span>${has ? 'استبدال اللقطة' : 'إضافة لقطة'}</span></button><button class="b sm ic bare" data-z="-1" title="تصغير" aria-label="تصغير" ${has ? '' : 'disabled'}>${ic('minus')}</button><button class="tool zoom" data-z="0" title="ملاءمة الشاشة (0)" ${has ? '' : 'disabled'}></button><button class="b sm ic bare" data-z="1" title="تكبير" aria-label="تكبير" ${has ? '' : 'disabled'}>${ic('plus')}</button>`;
  $$('[data-tool]', $('#tools')).forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });
  $('[data-rep]').onclick = () => (has ? replaceShot() : pickFiles((f) => addShots(f)));
  $$('[data-z]').forEach((b) => { b.onclick = () => zoomBy(+b.dataset.z); });
}
const HINTS = {
  select: 'اسحب الإطار لتحريكه أو مقابضه لتغيير حجمه. الأسهم تحرّكه بدقة، ومع Shift أسرع.',
  wand: 'مرّر المؤشر فوق الحقل أو الزر حتى يظهر إطاره، ثم انقر لتحديده.',
  draw: 'اسحب لرسم موضع العنصر المحدد.',
  redact: 'اسحب فوق البيانات الحساسة لإخفائها نهائيًا من اللقطة.',
};
function setTool(t) { if (!curImg()) return; S.tool = t; renderTools(); showZoom(); $('#hint').textContent = HINTS[t]; const f = $('.frame'); if (f) { f.dataset.tool = t; $$('.ghost', f).forEach((x) => x.remove()); } }
let shown = '';
function renderWell() {
  const w = $('#well'), src = curImg();
  $('#hint').textContent = src ? HINTS[S.tool] : '';
  if (!src) {
    shown = '';
    w.innerHTML = `<div class="blank"><strong>${step() ? 'هذه الخطوة بلا لقطة' : 'ابدأ بالتقاط السيناريو'}</strong>${step() ? 'ألصق لقطة بـ Ctrl+V، أو اسحب ملفها إلى هنا.' : 'نفّذ العمل على سفير مرة واحدة، فتُسجَّل الخطوات واللقطات تلقائيًا. أو ألصق لقطة بـ Ctrl+V.'}<div><button class="b pri" data-c>${ic('rec')}التقاط من سفير</button><button class="b" data-u>${ic('image')}اختيار لقطة</button></div></div>`;
    $('[data-c]', w).onclick = captureDialog; $('[data-u]', w).onclick = () => pickFiles((f) => addShots(f)); return;
  }
  if (shown !== src || !$('.frame', w)) {
    shown = src; w.innerHTML = `<div class="frame"><img alt="لقطة ${esc(step().screen)}" src="/${esc(src)}"></div>`;
    loadImg(src).then(sizeFrame).catch(() => { if (shown === src) { shown = ''; w.innerHTML = `<div class="blank"><strong>تعذّر تحميل اللقطة</strong><bdi dir="ltr">${esc(src)}</bdi><div><button class="b pri" data-u>${ic('image')}اختيار لقطة بديلة</button></div></div>`; $('[data-u]', w).onclick = () => replaceShot(); } });
  }
  $('.frame', w).dataset.tool = S.tool; sizeFrame(); drawSpots();
}
function sizeFrame() {
  const f = $('.frame'), w = $('#well'); if (!f || !shown) return;
  loadImg(shown).then((d) => {
    const fit = Math.min((w.clientWidth - 36) / d.w, (w.clientHeight - 36) / d.h), z = S.zoom || Math.min(fit, 1.5);
    f.style.width = Math.round(d.w * z) + 'px'; f.style.height = Math.round(d.h * z) + 'px'; f._z = z; showZoom();
  }).catch(() => {});
}
function showZoom() { const f = $('.frame'), z = $('.zoom'); if (z) z.textContent = f && f._z ? Math.round(f._z * 100) + '%' : ''; }
function zoomBy(d, at) {
  const f = $('.frame'), w = $('#well'); if (!f) return;
  const old = f._z || 1, r = f.getBoundingClientRect(), wr = w.getBoundingClientRect(), a = act();
  const p = at || (a && a.hotspot && r.width <= wr.width + 40 ? { x: r.left + (a.hotspot.x + a.hotspot.w / 2) / 100 * r.width, y: r.top + (a.hotspot.y + a.hotspot.h / 2) / 100 * r.height } : { x: wr.left + wr.width / 2, y: wr.top + wr.height / 2 });
  const fx = (p.x - r.left) / r.width, fy = (p.y - r.top) / r.height;
  S.zoom = d ? clamp(old * (d > 0 ? 1.25 : 0.8), 0.2, 4) : 0;
  loadImg(shown).then(() => { sizeFrame(); return null; }).then(() => requestAnimationFrame(() => { const n = f.getBoundingClientRect(); w.scrollLeft += n.left + fx * n.width - (at ? p.x : wr.left + wr.width / 2); w.scrollTop += n.top + fy * n.height - (at ? p.y : wr.top + wr.height / 2); }));
}
const HANDLES = [['nw', 0, 0], ['n', 50, 0], ['ne', 100, 0], ['e', 100, 50], ['se', 100, 100], ['s', 50, 100], ['sw', 0, 100], ['w', 0, 50]];
function drawSpots() {
  const f = $('.frame'); if (!f) return;
  $$('.hs', f).forEach((x) => x.remove());
  const s = step(); if (!s) return;
  s.actions.forEach((a, k) => {
    if (!a.hotspot || imgOf(s, a) !== shown) return;
    const e = document.createElement('div'); e.className = 'hs' + (k === S.ai ? ' on' : '') + (a.type !== 'click' ? ' fill' : ''); e.dataset.k = k; place(e, a.hotspot);
    e.innerHTML = `<i>${k + 1}</i>` + (k === S.ai ? HANDLES.filter(([n]) => f.clientHeight * a.hotspot.h / 100 > 30 || !/^[ns]$/.test(n)).map(([n, x, y]) => `<span class="h" data-h="${n}" style="left:${x}%;top:${y}%;cursor:${n}-resize"></span>`).join('') : '');
    f.append(e);
  });
}
const place = (e, r) => { e.style.left = r.x + '%'; e.style.top = r.y + '%'; e.style.width = r.w + '%'; e.style.height = r.h + '%'; };
const fixRect = (r) => { const w = clamp(r.w, 0.3, 100), h = clamp(r.h, 0.3, 100); return { x: round(clamp(r.x, 0, 100 - w)), y: round(clamp(r.y, 0, 100 - h)), w: round(w), h: round(h) }; };

/* التحديد الذكي: يملأ المساحة المتجانسة تحت المؤشر حتى حدودها */
const pix = {};
function pixels(src) {
  if (!pix[src]) pix[src] = loadImg(src).then((d) => { const c = document.createElement('canvas'); c.width = d.w; c.height = d.h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(d.im, 0, 0); return { w: d.w, h: d.h, d: new Uint32Array(g.getImageData(0, 0, d.w, d.h).data.buffer), seen: new Uint32Array(d.w * d.h), run: 0 }; });
  return pix[src];
}
function detect(p, px, py) {
  px = clamp(Math.floor(px), 0, p.w - 1); py = clamp(Math.floor(py), 0, p.h - 1);
  // لون الخلفية الغالب حول المؤشر، كي لا يُفسد النقر على حرف النتيجةَ
  const n = new Map(); let best = 0, col = 0;
  for (let y = Math.max(0, py - 5); y <= Math.min(p.h - 1, py + 5); y++) for (let x = Math.max(0, px - 9); x <= Math.min(p.w - 1, px + 9); x++) { const c = p.d[y * p.w + x], k = (n.get(c) || 0) + 1; n.set(c, k); if (k > best) { best = k; col = c; } }
  let start = -1, dist = 1e9;
  for (let y = Math.max(0, py - 5); y <= Math.min(p.h - 1, py + 5); y++) for (let x = Math.max(0, px - 9); x <= Math.min(p.w - 1, px + 9); x++) if (p.d[y * p.w + x] === col) { const q = (x - px) ** 2 + (y - py) ** 2; if (q < dist) { dist = q; start = y * p.w + x; } }
  const R = col & 255, G = col >> 8 & 255, B = col >> 16 & 255, T = 7, run = ++p.run, max = p.w * p.h * 0.22;
  const ok = (i) => { if (p.seen[i] === run) return false; const c = p.d[i]; return Math.abs((c & 255) - R) <= T && Math.abs((c >> 8 & 255) - G) <= T && Math.abs((c >> 16 & 255) - B) <= T; };
  const st = [start]; let x0 = p.w, x1 = 0, y0 = p.h, y1 = 0, area = 0; p.seen[start] = run;
  while (st.length) {
    const i = st.pop(), x = i % p.w, y = (i - x) / p.w;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (++area > max) return null;
    if (x > 0 && ok(i - 1)) { p.seen[i - 1] = run; st.push(i - 1); } if (x < p.w - 1 && ok(i + 1)) { p.seen[i + 1] = run; st.push(i + 1); }
    if (y > 0 && ok(i - p.w)) { p.seen[i - p.w] = run; st.push(i - p.w); } if (y < p.h - 1 && ok(i + p.w)) { p.seen[i + p.w] = run; st.push(i + p.w); }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w < 12 || h < 10 || w * h > p.w * p.h * 0.25) return null;
  return fixRect({ x: (x0 - 1) / p.w * 100, y: (y0 - 1) / p.h * 100, w: (w + 2) / p.w * 100, h: (h + 2) / p.h * 100 });
}
function setSpot(r, key) { change(() => { act().hotspot = fixRect(r); }, { key, typing: true }); }

function bindWell() {
  const w = $('#well');
  const pos = (e) => { const r = $('.frame').getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width * 100, 0, 100), y: clamp((e.clientY - r.top) / r.height * 100, 0, 100) }; };
  const ghost = (r, red) => { const f = $('.frame'); let g = $('.ghost', f); if (!r) { if (g) g.remove(); return; } if (!g) { g = document.createElement('div'); f.append(g); } g.className = 'ghost' + (red ? ' red' : ''); place(g, r); };
  let wandBusy = false;
  w.addEventListener('pointermove', (e) => {
    if (S.tool !== 'wand' || wandBusy || !e.target.closest('.frame')) return;
    wandBusy = true; const q = pos(e), src = shown;
    pixels(src).then((p) => requestAnimationFrame(() => { wandBusy = false; if (S.tool === 'wand' && shown === src && $('.frame')) ghost(detect(p, q.x / 100 * p.w, q.y / 100 * p.h)); })).catch(() => { wandBusy = false; });
  });
  w.addEventListener('pointerleave', () => { if (S.tool === 'wand' && $('.frame')) ghost(null); });
  w.addEventListener('pointerdown', async (e) => {
    if (e.button || !e.target.closest('.frame')) return;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    e.preventDefault();
    const a0 = pos(e);
    if (S.tool === 'wand') {
      if (!act()) return;
      const p = await pixels(shown), r = detect(p, a0.x / 100 * p.w, a0.y / 100 * p.h);
      if (!r) return toast('لا حدود واضحة هنا. استخدم «رسم الموضع».');
      ghost(null); setSpot(r); S.tool = 'select'; S.tab = 'act'; render(); if (!act().label) { const l = $('#f-label'); if (l) l.focus(); } return;
    }
    const hs = e.target.closest('.hs');
    if (S.tool === 'select' && hs && +hs.dataset.k !== S.ai) { S.tab = 'act'; return go(S.si, +hs.dataset.k); }
    if (S.tool === 'select' && !hs) return;
    const mode = S.tool === 'select' ? (e.target.dataset.h || 'move') : 'new', r0 = act() && act().hotspot; let r = null;
    const move = (ev) => {
      const q = pos(ev), dx = q.x - a0.x, dy = q.y - a0.y;
      if (mode === 'new') { r = { x: Math.min(a0.x, q.x), y: Math.min(a0.y, q.y), w: Math.abs(dx), h: Math.abs(dy) }; return ghost(r, S.tool === 'redact'); }
      if (mode === 'move') r = { x: clamp(r0.x + dx, 0, 100 - r0.w), y: clamp(r0.y + dy, 0, 100 - r0.h), w: r0.w, h: r0.h };
      else {
        let l = r0.x, t = r0.y, R = r0.x + r0.w, B = r0.y + r0.h;
        if (mode.includes('w')) l = Math.min(l + dx, R - 0.4); if (mode.includes('e')) R = Math.max(R + dx, l + 0.4); if (mode.includes('n')) t = Math.min(t + dy, B - 0.4); if (mode.includes('s')) B = Math.max(B + dy, t + 0.4);
        l = Math.max(0, l); t = Math.max(0, t); R = Math.min(100, R); B = Math.min(100, B); r = { x: l, y: t, w: R - l, h: B - t };
      }
      place(hs, r);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if ($('.frame')) ghost(null);
      if (!r || (mode === 'new' && (r.w < 0.3 || r.h < 0.3))) return;
      if (S.tool === 'redact') return redact(r);
      setSpot(r); if (mode === 'new') { S.tool = 'select'; S.tab = 'act'; render(); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  w.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY }); }, { passive: false });
  w.addEventListener('dragover', (e) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); w.classList.add('over'); } });
  w.addEventListener('dragleave', () => w.classList.remove('over'));
  w.addEventListener('drop', (e) => { w.classList.remove('over'); if (e.dataTransfer.files.length) { e.preventDefault(); addShots(Array.from(e.dataTransfer.files)); } });
}

/* ---- الخصائص */
const fld = (id, label, html, help, extra) => `<div class="fld"><label for="f-${id}"><span>${label}</span>${extra || ''}</label>${html}${help ? `<p class="help">${help}</p>` : ''}</div>`;
const inp = (id, v, ph, dir) => `<input class="in" id="f-${id}" value="${esc(v)}" placeholder="${esc(ph || '')}" ${dir ? `dir="${dir}"` : 'dir="auto"'}>`;
const area = (id, v, ph) => `<textarea class="in" id="f-${id}" placeholder="${esc(ph || '')}">${esc(v)}</textarea>`;
const seg = (name, cur, list) => `<div class="seg" role="radiogroup" data-seg="${name}">${list.map(([v, t, i]) => `<button type="button" role="radio" aria-checked="${v === cur}" data-v="${v}">${i ? ic(i, 15) : ''}${t}</button>`).join('')}</div>`;

function renderInsp() {
  const p = $('#insp'); if (!p) return;
  if (!step() && S.tab !== 'sc') S.tab = 'sc';
  p.innerHTML = `<div class="tabs" role="tablist">${[['act', 'الفعل'], ['step', 'الخطوة'], ['sc', 'السيناريو']].map(([k, t]) => `<button role="tab" aria-selected="${S.tab === k}" data-tab="${k}" ${k !== 'sc' && !step() ? 'disabled' : ''}>${t}</button>`).join('')}</div><div class="form"><div class="probs" id="probs"></div>${S.tab === 'act' ? actForm() : S.tab === 'step' ? stepForm() : scForm()}</div>`;
  $$('[data-tab]', p).forEach((b) => { b.onclick = () => { S.tab = b.dataset.tab; renderInsp(); }; });
  renderProblems(); ({ act: bindAct, step: bindStep, sc: bindSc })[S.tab]();
}
function renderProblems() {
  const p = $('#probs'); if (!p) return;
  const l = S.issues.filter((x) => (S.tab === 'sc' ? x.step == null : x.step === S.si && (S.tab === 'act' ? x.action === S.ai : x.action == null)));
  p.hidden = !l.length; p.innerHTML = l.map((x) => `<div class="prob ${x.level === 'error' ? 'e' : 'w'}">${ic(x.level === 'error' ? 'err' : 'warn', 16)}<span>${esc(x.message)}</span></div>`).join('');
}
/* يربط حقلًا بمساره في البيانات */
function bind(id, set, o) { const e = $('#f-' + id); if (e) e.oninput = () => change(() => set(e.value), Object.assign({ key: id + S.si + '.' + S.ai, typing: true }, o)); }

function actForm() {
  const a = act(); if (!a) return `<p>لا أفعال في هذه الخطوة.</p><button class="b" data-addact2>${ic('plus')}إضافة فعل</button>`;
  const acc = a.accept === 'any' ? 'any' : Array.isArray(a.accept) ? 'list' : 'exact';
  let v = '';
  if (a.type === 'type') v = `<div><span class="lbl">ما الذي يُقبل من المتدرّب؟</span>${seg('acc', acc, [['exact', 'القيمة فقط'], ['list', 'قيم محددة'], ['any', 'أي نص']])}</div>` + fld('value', acc === 'any' ? 'القيمة في العرض التلقائي' : 'القيمة الصحيحة', inp('value', a.value)) + (acc === 'list' ? fld('accept', 'قيم أخرى مقبولة', area('accept', (a.accept || []).join('\n'), 'قيمة في كل سطر')) : '');
  if (a.type === 'date') v = fld('value', 'التاريخ الصحيح', inp('value', a.value, 'يوم/شهر/سنة', 'ltr'));
  if (a.type === 'select') v = fld('options', 'خيارات القائمة', area('options', (a.options || []).join('\n'), 'خيار في كل سطر')) + fld('value', 'الخيار الصحيح', `<select class="in" id="f-value"><option value="">اختر…</option>${(a.options || []).map((x) => `<option ${x === a.value ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`);
  const s = step();
  return `<div><span class="lbl">ماذا يفعل المتدرّب؟</span>${seg('type', a.type, Object.keys(TYPES).map((k) => [k, TYPES[k][0], TYPES[k][1]]))}</div>
    ${fld('label', 'اسم العنصر كما في سفير', inp('label', a.label, 'مثل: الاسم الأول *'))}${v}
    ${fld('ins', 'المطلوب', area('ins', a.instruction, autoText(a)), '', '<button type="button" class="link" data-auto>اكتبه تلقائيًا</button>')}
    ${fld('hint', 'تلميح عند الخطأ', inp('hint', a.hint, 'اختياري'))}<hr>
    <div class="btns">${S.ai > 0 ? `<button class="b sm" data-split title="ينقل هذا الفعل وما بعده إلى خطوة جديدة">${ic('split', 15)}تقسيم من هنا</button>` : ''}<button class="b sm" data-own>${ic('image', 15)}لقطة خاصة بالفعل</button>${a.image && s.actions.length > 1 ? '<button class="b sm" data-shared>استخدام لقطة الخطوة</button>' : ''}<button class="b sm red" data-dela>${ic('trash', 15)}حذف الفعل</button></div>`;
}
function bindAct() {
  const p = $('#insp'), a = act(); if (!a) { $('[data-addact2]', p).onclick = addAction; return; }
  // النص المولّد تلقائيًا يتبع الاسم والقيمة ما لم يُعدَّل يدويًا
  const follow = (fn) => (v) => { const x = act(), was = !x.instruction || x.instruction === autoText(x); fn(x, v); if (was && x.label) { x.instruction = autoText(x); const t = $('#f-ins'); if (t) t.value = x.instruction; } };
  bind('label', follow((x, v) => { x.label = v; })); bind('ins', (v) => { act().instruction = v; }); bind('hint', (v) => { if (v) act().hint = v; else delete act().hint; });
  bind('value', follow((x, v) => { x.value = v.trim(); })); bind('accept', (v) => { act().accept = lines(v); });
  const o = $('#f-options'); if (o) { bind('options', (v) => { act().options = lines(v); }); o.onchange = () => { const x = act(); if (x.value && !x.options.includes(x.value)) change(() => { x.value = ''; }); else renderInsp(); }; }
  $$('[data-seg=type] button', p).forEach((b) => { b.onclick = () => { if (b.dataset.v === act().type) return; change(() => follow((x) => { x.type = b.dataset.v; if (x.type === 'click') delete x.value; if (x.type !== 'select') delete x.options; else x.options = x.value ? [x.value] : []; if (x.type !== 'type') delete x.accept; })()); }; });
  $$('[data-seg=acc] button', p).forEach((b) => { b.onclick = () => change(() => follow((x) => { if (b.dataset.v === 'exact') delete x.accept; else x.accept = b.dataset.v === 'any' ? 'any' : Array.isArray(x.accept) ? x.accept : []; })()); });
  $('[data-auto]', p).onclick = () => change(() => { act().instruction = autoText(act()); });
  $('[data-dela]', p).onclick = delAction; $('[data-own]', p).onclick = () => replaceShot(true);
  const sp = $('[data-split]', p), sh = $('[data-shared]', p); if (sp) sp.onclick = splitHere; if (sh) sh.onclick = () => change(() => { delete act().image; });
}
function stepForm() {
  const s = step(), roles = S.sc.roles || [];
  return fld('title', 'عنوان الخطوة', inp('title', s.title, 'مثل: إنشاء طلب توظيف جديد')) + fld('sins', 'المطلوب في الخطوة', area('sins', s.instruction), '', '<button type="button" class="link" data-sauto>اكتبه من الأفعال</button>') +
    fld('why', 'لماذا هذه الخطوة؟', area('why', s.why, 'السبب الذي يقتنع به الموظف')) + fld('impact', 'الأثر في النظام', area('impact', s.impact, 'ماذا يتغير في سفير بعدها؟')) +
    fld('role', 'من ينفّذها؟', `<select class="in" id="f-role"><option value="">غير محدد</option>${roles.concat(s.role && !roles.includes(s.role) ? [s.role] : []).map((r) => `<option ${r === s.role ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>`, roles.length ? '' : 'أضف الأدوار من تبويب «السيناريو».') +
    `<div><span class="lbl">حالة الخطوة</span>${seg('flag', s.flag, [['none', 'جاهزة'], ['pending-dev', 'قيد التطوير'], ['needs-recapture', 'تُعاد لقطتها']])}${s.flag === 'pending-dev' ? '<p class="help">تُعرض للتوضيح ولا تُحتسب في الدقة.</p>' : ''}</div><hr>
    <div class="pair">${fld('stage', 'المرحلة', inp('stage', s.stage))}${fld('screen', 'الشاشة', inp('screen', s.screen))}</div>${fld('url', 'رابط الشاشة', inp('url', s.url, '/ar/…', 'ltr'))}
    ${fld('notes', 'ملاحظات داخلية', area('notes', (s.internalNotes || []).join('\n'), 'ملاحظة في كل سطر'), 'لا تصل إلى المتدرّب.')}<hr>
    <div class="btns"><button class="b sm" data-dup>${ic('copy', 15)}نسخ الخطوة</button>${S.si < S.sc.steps.length - 1 ? `<button class="b sm" data-merge>${ic('merge', 15)}دمج مع التالية</button>` : ''}<button class="b sm red" data-dels>${ic('trash', 15)}حذف الخطوة</button></div>`;
}
const setNotes = (o, v) => { const l = v.split('\n').filter((x) => x.trim()); if (l.length) o.internalNotes = l; else delete o.internalNotes; };
function bindStep() {
  const p = $('#insp'), f = (id, k) => bind(id, (v) => { step()[k] = v; });
  f('title', 'title'); f('sins', 'instruction'); f('why', 'why'); f('impact', 'impact'); f('stage', 'stage'); f('screen', 'screen');
  bind('url', (v) => { step().url = v.trim().replace(/^https?:\/\/[^/]+/, ''); }); bind('role', (v) => { if (v) step().role = v; else delete step().role; }); bind('notes', (v) => setNotes(step(), v));
  $('[data-sauto]', p).onclick = () => change(() => { const s = step(); s.instruction = s.actions.length === 1 ? (s.actions[0].instruction || autoText(s.actions[0])) : 'نفّذ بالترتيب: ' + s.actions.map((a) => plain(a.label) || '…').join('، ') + '.'; });
  $$('[data-seg=flag] button', p).forEach((b) => { b.onclick = () => change(() => { step().flag = b.dataset.v; }); });
  $('[data-dup]', p).onclick = dupStep; $('[data-dels]', p).onclick = delStep; const m = $('[data-merge]', p); if (m) m.onclick = mergeNext;
}
function scForm() {
  const s = S.sc;
  return fld('st', 'عنوان السيناريو', inp('st', s.title)) + `<div class="pair">${fld('sub', 'النظام الفرعي', inp('sub', s.subsystem))}${fld('dur', 'المدة بالدقائق', `<input class="in" id="f-dur" type="number" min="1" max="240" value="${esc(s.durationMin)}">`)}</div>` +
    fld('sum', 'الملخص', area('sum', s.summary, 'سطران يصفان الدورة للمتدرّب')) + fld('roles', 'الأدوار', area('roles', (s.roles || []).join('\n'), 'دور في كل سطر')) + fld('pre', 'المتطلبات المسبقة', area('pre', (s.prerequisites || []).join('\n'), 'متطلب في كل سطر')) +
    `<div><span class="lbl">اكتمال السيناريو</span>${seg('status', s.status, [['partial', 'جزئي'], ['done', 'مكتمل']])}</div>` +
    fld('note', 'تنبيه يظهر أعلى المشغّل', area('note', s.notes, 'اختياري')) + fld('base', 'رابط سفير', inp('base', s.baseUrl, 'https://', 'ltr')) + fld('snotes', 'ملاحظات داخلية', area('snotes', (s.internalNotes || []).join('\n'), 'ملاحظة في كل سطر'), 'لا تصل إلى المتدرّب.') + '<hr><div class="btns" id="extras"></div>';
}
function bindSc() {
  const f = (id, k, g) => bind(id, (v) => { S.sc[k] = g ? g(v) : v; });
  f('st', 'title'); f('sub', 'subsystem'); f('dur', 'durationMin', (v) => clamp(parseInt(v, 10) || 1, 1, 240)); f('sum', 'summary'); f('roles', 'roles', lines); f('pre', 'prerequisites', lines); f('note', 'notes'); f('base', 'baseUrl', (v) => v.trim().replace(/\/+$/, '')); bind('snotes', (v) => setNotes(S.sc, v));
  $$('[data-seg=status] button').forEach((b) => { b.onclick = () => change((sc) => { sc.status = b.dataset.v; }); });
  renderScenarioExtras();
}
function renderScenarioExtras() {
  const x = $('#extras'); if (!x) return;
  x.innerHTML = `<button class="b sm" data-bk>${ic('clock', 15)}نسخ سابقة</button>${S.unused.length ? `<button class="b sm red" data-cl>${ic('trash', 15)}حذف ${num(S.unused.length, 'لقطة غير مستخدمة', 'لقطتين غير مستخدمتين', 'لقطات غير مستخدمة', 'لقطة غير مستخدمة')}</button>` : ''}`;
  $('[data-bk]', x).onclick = backupsDialog;
  const c = $('[data-cl]', x); if (c) c.onclick = () => confirmBox('حذف اللقطات غير المستخدمة؟', 'تُحذف نهائيًا من مجلد المشروع. لن تعمل بعدها النسخ السابقة أو «تراجع» إن كانت تعتمد عليها.', 'حذف نهائيًا', async () => { await save(); const r = await api('DELETE', 'scenarios/' + S.sc.id + '/images'); S.unused = []; S.undo = []; S.redo = []; render(); toast('حُذف: ' + r.removed); });
}
async function backupsDialog() {
  let l; try { l = await api('GET', 'scenarios/' + S.sc.id + '/backups'); } catch (e) { return oops(e); }
  dialog(`<header><h2>نسخ سابقة</h2><p>تُحفظ نسخة عند بداية كل جلسة عمل وقبل كل التقاط.</p></header><div class="bd">${l.length ? `<div class="pick">${l.map((b, i) => `<label><input type="radio" name="bk" value="${i}" ${i ? '' : 'checked'}><span><b>${esc(new Date(b.at).toLocaleString('ar-JO-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }))}</b><span>${nSteps(b.steps)}</span></span></label>`).join('')}</div>` : '<p>لا نسخ سابقة بعد.</p>'}<p class="err"></p></div><footer>${l.length ? '<button class="b pri">استعادة النسخة</button>' : ''}<button type="button" class="b" data-x>إغلاق</button></footer>`, {
    onOk: (d) => { const b = l[+$('[name=bk]:checked', d).value]; change(() => { S.sc = upgrade(clone(b.scenario)); }); toast('استُعيدت النسخة', { act: 'تراجع', fn: () => travel('undo', 'redo') }); },
  });
}

/* ---- الفحص والمعاينة والالتقاط */
function checkDialog() {
  const l = S.issues.slice().sort((a, b) => (a.level > b.level ? 1 : a.level < b.level ? -1 : 0)), c = counts();
  const d = dialog(`<header><h2>${c.e ? nErr(c.e) + ' قبل النشر' : c.w ? 'صالح للنشر، مع ' + nWarn(c.w) : 'السيناريو جاهز'}</h2><p>${l.length ? 'اختر ملاحظة للانتقال إلى مكانها.' : 'لا أخطاء ولا تنبيهات.'}</p></header><div class="bd"><div class="probs">${l.map((x, i) => `<button type="button" class="issue" data-i="${i}"><div class="prob ${x.level === 'error' ? 'e' : 'w'}">${ic(x.level === 'error' ? 'err' : 'warn', 16)}<span>${x.step == null ? '' : `<b>الخطوة ${x.step + 1}${x.action == null ? '' : '، الفعل ' + (x.action + 1)}:</b> `}${esc(x.message)}</span></div></button>`).join('')}</div></div><footer><button type="button" class="b" data-x>إغلاق</button></footer>`);
  $$('[data-i]', d).forEach((b) => { b.onclick = () => { const x = l[+b.dataset.i]; d.close(); S.tab = x.step == null ? 'sc' : x.action == null ? 'step' : 'act'; if (x.step == null) renderInsp(); else go(x.step, x.action || 0); }; });
}
async function preview() {
  const miss = S.sc.steps.findIndex((s) => !s.actions.length || s.actions.some((a) => !imgOf(s, a)));
  if (miss >= 0) { go(miss); return toast('أضف لقطة وفعلًا للخطوة ' + (miss + 1) + ' قبل المعاينة', { bad: true }); }
  let key; try { key = (await api('POST', 'preview', S.sc)).key; } catch (e) { return oops(e); }
  let mode = 'train';
  const url = () => `/preview/${key}/index.html?${mode}${Date.now()}#play=${S.sc.id}&mode=${mode}&step=${S.si + 1}`;
  const d = dialog(`<header><h2 class="grow">كما يراها المتدرّب، من الخطوة ${S.si + 1}</h2>${seg('pm', mode, [['train', 'تدريب'], ['auto', 'عرض تلقائي']])}<button type="button" class="b" data-x>${ic('x')}إغلاق</button></header><iframe title="معاينة" src="${url()}"></iframe>`, { full: true });
  $$('[data-seg=pm] button', d).forEach((b) => { b.onclick = () => { mode = b.dataset.v; $$('[data-seg=pm] button', d).forEach((x) => x.setAttribute('aria-checked', x === b)); $('iframe', d).src = url(); }; });
}
function captureDialog() {
  const n = S.sc.steps.length, cur = S.si + 1;
  dialog(`<header><h2>التقاط من سفير</h2><p>تُفتح نافذة سفير. سجّل دخولك، ثم اضغط «ابدأ التسجيل» ونفّذ العمل كالمعتاد.</p></header><div class="bd">
    ${n ? `<div class="pick"><label><input type="radio" name="m" value="step"><span><b>إعادة التقاط الخطوة ${cur}</b><span>${esc(step().title)}. تبقى نصوصها.</span></span></label><label><input type="radio" name="m" value="after"><span><b>إضافة خطوات بعد الخطوة ${cur}</b><span>مثل خطوة ناقصة في الوسط.</span></span></label><label><input type="radio" name="m" value="end" checked><span><b>إضافة خطوات في النهاية</b><span>بعد الخطوة ${n}.</span></span></label></div>` : ''}
    <div class="pair">${fld('size', 'مقاس اللقطة', '<select class="in" id="f-size"><option value="1600x900">1600×900 (موصى به)</option><option value="1366x768">1366×768</option><option value="">مقاس شاشتي</option></select>')}${fld('hide', 'إخفاء عنصر من اللقطات', inp('hide', '', '.user-email', 'ltr'), 'محدد CSS، اختياري.')}</div>
    <div class="prob w">${ic('warn', 16)}<span>استخدم حسابًا تجريبيًا: كل نقرة تُنفَّذ فعليًا في سفير.</span></div><p class="err" role="alert"></p></div><footer><button class="b pri">فتح سفير</button><button type="button" class="b" data-x>إلغاء</button></footer>`, {
    onOk: async (d) => {
      await save();
      const m = n ? $('[name=m]:checked', d).value : 'end';
      await api('POST', 'capture', { id: S.sc.id, mode: m === 'step' ? 'step' : 'after', n: m === 'end' ? n : cur, size: $('#f-size', d).value, hide: $('#f-hide', d).value.trim() });
      setTimeout(watchCapture, 0);
    },
  });
}
function watchCapture() {
  const d = dialog(`<header><h2>التقاط السيناريو</h2></header><div class="bd"><p class="live">نافذة سفير مفتوحة. اضغط «إنهاء وحفظ» فيها عند الانتهاء.</p><pre class="log" aria-live="polite"></pre></div><footer><button type="button" class="b red" data-kill>إلغاء الالتقاط</button></footer>`);
  d.addEventListener('cancel', (e) => e.preventDefault());
  $('[data-kill]', d).onclick = () => api('DELETE', 'capture').catch(oops);
  const id = S.sc.id;
  const tick = async () => {
    let r; try { r = await api('GET', 'capture'); } catch (e) { d.close(); return oops(e); }
    const l = $('.log', d); l.textContent = r.log.trim(); l.scrollTop = 1e6;
    if (r.running) return setTimeout(tick, 700);
    d.close();
    const before = r.before;
    await openEditor(id, r.mode === 'step' ? r.n - 1 : r.n);
    if (S.sc.steps.length > before || (r.mode === 'step' && r.code === 0 && /حُفظت/.test(r.log))) { S.tab = 'step'; render(); toast('أُضيف الالتقاط. راجع كل خطوة قبل النشر.'); }
    else toast(r.code ? (/خطأ: (.*)/.exec(r.log) || [0, 'توقف الالتقاط دون حفظ'])[1] : 'انتهى الالتقاط دون تسجيل', { bad: true });
  };
  tick();
}

/* ------------------------------------------------------------ لوحة المفاتيح والنافذة */
addEventListener('keydown', (e) => {
  if (!S.sc || $('dialog[open]')) return;
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName), mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyS') { e.preventDefault(); save(true).then(() => toast('حُفظ')).catch(() => {}); return; }
  if (mod && (e.code === 'KeyZ' || e.code === 'KeyY')) { e.preventDefault(); if (e.code === 'KeyY' || e.shiftKey) travel('redo', 'undo'); else travel('undo', 'redo'); return; }
  if (inField || mod || e.altKey) return;
  const t = { KeyV: 'select', KeyW: 'wand', KeyR: 'draw', KeyB: 'redact' }[e.code];
  if (t) return setTool(t);
  if (e.code === 'Digit0') return zoomBy(0);
  if (e.key === 'Escape') return setTool('select');
  if (e.key === 'Delete') return delAction();
  if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); return go(clamp(S.si + (e.key === 'PageDown' ? 1 : -1), 0, S.sc.steps.length - 1)); }
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], a = act();
  if (d && a && a.hotspot && shown && !e.target.closest('.film')) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; loadImg(shown).then((m) => setSpot({ x: clamp(a.hotspot.x + d[0] * k / m.w * 100, 0, 100 - a.hotspot.w), y: clamp(a.hotspot.y + d[1] * k / m.h * 100, 0, 100 - a.hotspot.h), w: a.hotspot.w, h: a.hotspot.h }, 'nudge')); }
});
addEventListener('paste', (e) => { if (!S.sc || $('dialog[open]')) return; const f = Array.from(e.clipboardData.files); if (f.length) { e.preventDefault(); addShots(f); } });
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => e.preventDefault());
addEventListener('beforeunload', (e) => { if (S.dirty || S.saving) e.preventDefault(); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(sizeFrame, 60); });

const first = decodeURIComponent(location.hash.slice(1));
if (/^[A-Za-z0-9-]+$/.test(first)) openEditor(first).then(() => { if (!S.sc) openLibrary(); }); else openLibrary();
})();
