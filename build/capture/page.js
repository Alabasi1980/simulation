/* يُحقن داخل صفحات سفير أثناء الالتقاط فقط. لا يغيّر شيئًا في النظام. */
(function () {
  'use strict';
  if (window !== window.top || window.__safeerRec || location.protocol === 'file:') return;
  window.__safeerRec = true;

  var HOST = 'safeer-recorder';
  var INTERACTIVE = 'input,textarea,select,button,a[href],label,summary,[contenteditable="true"],[role=button],[role=combobox],[role=option],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=spinbutton],[role=link],[role=gridcell],td,[role=cell]';
  var TEXTY = /^(text|search|email|tel|url|number|)$/;
  var state = { recording: false, count: 0, step: 1, last: '', warn: '' };
  var last = null;        // آخر فعل مُسجَّل في هذه الصفحة: {id, kind, el, before, options, chosen}
  var busy = false;       // حجب نقرة المستخدم الأصلية ريثما تؤخذ اللقطة
  var replaying = false;  // النقرة المُعادة من الأداة: تمر كما هي
  var releasePointer = null;
  var focusShot = null;   // لقطة محضّرة عند الوصول إلى حقل بمفتاح Tab

  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function visible(el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function attr(el, n) { return el.getAttribute ? el.getAttribute(n) : null; }
  function own(e) { return e.composedPath().some(function (n) { return n.localName === HOST; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function frame() { return new Promise(function (r) { requestAnimationFrame(r); }); }

  /* ---------- وصف العنصر ---------- */
  function dateGroup(el) {
    var spin = el.closest('[role=spinbutton]');
    if (el.matches('input[type=date]')) return el;
    var n = spin ? spin.parentElement : el.parentElement;
    for (var i = 0; n && i < 4; i++, n = n.parentElement) {
      if (n.getBoundingClientRect().height > 70) return null;
      if (n.querySelectorAll('[role=spinbutton]').length >= 3) return n;
    }
    return null;
  }
  function kindOf(el) {
    if (dateGroup(el)) return 'date';
    if (el.matches('select,[role=combobox],[aria-haspopup=listbox]')) return 'select';
    if (el.matches('textarea,[contenteditable="true"]')) return 'type';
    if (el.matches('input') && TEXTY.test(attr(el, 'type') || '')) return 'type';
    return 'click';
  }
  /* الحقل المرئي كاملًا: يصعد إلى الإطار ذي الحدود الذي يضم النص وسهم القائمة */
  function box(el, kind) {
    if (kind === 'click') return el;
    var best = kind === 'date' ? (dateGroup(el) || el) : el;
    var r0 = best.getBoundingClientRect();
    for (var n = best, i = 0; n && i < 4; i++, n = n.parentElement) {
      var r = n.getBoundingClientRect(), cs = getComputedStyle(n);
      if (r.height > r0.height + 20 || r.width > r0.width + 110) break;
      if (parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0) best = n;
    }
    return best;
  }
  function byIds(ids) {
    return clean(String(ids || '').split(/\s+/).map(function (i) { var n = i && document.getElementById(i); return n ? n.innerText : ''; }).join(' '));
  }
  function labelOf(el, kind) {
    var t = '';
    if (kind !== 'click' || el.matches('input,select,textarea')) {
      var g = kind === 'date' ? dateGroup(el) : null;
      t = (el.labels && el.labels[0] && el.labels[0].innerText) || byIds(attr(el, 'aria-labelledby')) ||
        (g && (attr(g, 'aria-label') || byIds(attr(g, 'aria-labelledby')))) || '';
      // تسمية مكتوبة فوق الحقل دون ربط برمجي
      for (var n = box(el, kind), i = 0; !clean(t) && n && i < 4; i++, n = n.parentElement) {
        var p = n.parentElement && n.parentElement.querySelectorAll('label');
        if (p && p.length === 1) t = p[0].innerText;
      }
      return clean(t || (kind === 'date' ? '' : attr(el, 'aria-label')) || attr(el, 'placeholder') || attr(el, 'name') || el.id);
    }
    var cell = el.matches('td,[role=cell],[role=gridcell]') ? el : null;
    if (cell) {
      var table = cell.closest('table'), head = table && table.querySelectorAll('thead th')[cell.cellIndex];
      if (head && clean(head.innerText)) return clean(head.innerText);
    }
    return clean(attr(el, 'aria-label') || byIds(attr(el, 'aria-labelledby')) || el.innerText || attr(el, 'title') || el.value).replace(/^[+＋]\s*/, '').slice(0, 60);
  }
  function selectorOf(el, kind, label) {
    if (el.id && !/[:«»\d]{3,}|^radix|^react/.test(el.id)) return '#' + el.id;
    var role = attr(el, 'role') || (kind === 'click' ? el.localName : 'field');
    return role + '(' + label + ')';
  }
  function screenName() {
    var c = document.querySelectorAll('nav[aria-label*="crumb" i] li, nav[aria-label*="crumb" i] a, [class*=breadcrumb i] li');
    var h = document.querySelector('h1,h2');
    for (var i = c.length - 1; i >= 0; i--) if (clean(c[i].innerText).length > 1) return clean(c[i].innerText);
    return clean(h && h.innerText) || clean(document.title);
  }
  function rectOf(el) {
    var r = el.getBoundingClientRect(), W = document.documentElement.clientWidth && window.innerWidth, H = window.innerHeight;
    var x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(W, r.right), y1 = Math.min(H, r.bottom);
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    var p = function (v, t) { return Math.round(v / t * 10000) / 100; };
    return { x: p(x0, W), y: p(y0, H), w: p(x1 - x0, W), h: p(y1 - y0, H) };
  }
  function same(a, b) { return a && b && ['x', 'y', 'w', 'h'].every(function (k) { return Math.abs(a[k] - b[k]) < 0.06; }); }

  /* ينتظر ثبات العنصر ثم يصوّر، ويقارن موضعه قبل اللقطة وبعدها */
  async function shoot(el) {
    for (var t = 0; t < 4; t++) {
      var a = rectOf(el), still = 0;
      for (var i = 0; i < 60 && still < 4; i++) { await frame(); var b = rectOf(el); still = same(a, b) ? still + 1 : 0; a = b; }
      var file = await window.__recShot();
      if (a && same(a, rectOf(el))) return { file: file, hotspot: a, stable: true };
      await sleep(150);
    }
    return { file: file, hotspot: rectOf(el) || a, stable: false };
  }

  /* ---------- قيمة الحقل ---------- */
  function readDate(el) {
    if (el.matches('input[type=date]')) return el.value ? el.value.split('-').reverse().join('/') : '';
    var g = dateGroup(el); if (!g) return '';
    var d = {}, rest = [];
    Array.prototype.forEach.call(g.querySelectorAll('[role=spinbutton]'), function (s) {
      var v = parseInt(attr(s, 'aria-valuenow') || s.innerText || s.value, 10), n = (attr(s, 'aria-label') || '') + ' ' + (attr(s, 'data-type') || attr(s, 'data-segment') || '');
      if (!(v > 0)) return;
      if (v > 31 || /year|سنة/i.test(n)) d.y = v; else if (/month|شهر/i.test(n)) d.m = v; else if (/day|يوم/i.test(n)) d.d = v; else rest.push(v);
    });
    if (!d.d) d.d = rest.shift(); if (!d.m) d.m = rest.shift();
    return d.y > 999 && d.m && d.d ? String(d.d).padStart(2, '0') + '/' + String(d.m).padStart(2, '0') + '/' + d.y : '';
  }
  function readValue(a) {
    var el = a.el;
    if (a.kind === 'date') return readDate(el);
    if (el.matches('select')) return clean(el.selectedOptions[0] && el.selectedOptions[0].text);
    if (a.kind === 'select' && a.chosen) return a.chosen;
    return clean('value' in el && el.localName !== 'button' ? el.value : el.innerText);
  }
  function seeOptions(chosenEl) {
    if (!last || last.kind !== 'select') return;
    var list = Array.prototype.filter.call(document.querySelectorAll('[role=option]'), visible).map(function (o) { return clean(o.innerText); }).filter(Boolean);
    if (list.length > last.options.length) last.options = list;
    if (chosenEl) last.chosen = clean(chosenEl.innerText);
  }
  function finalValue() {
    if (!last) return null;
    var v = last.el.isConnected ? readValue(last) : last.seen;
    if (last.el.matches('select')) last.options = Array.prototype.map.call(last.el.options, function (o) { return clean(o.text); }).filter(Boolean);
    return { id: last.id, value: v || last.seen || '', before: last.before, options: last.options };
  }
  function track() {
    if (!last || !last.el.isConnected || last.kind === 'click') return;
    last.seen = readValue(last);
    window.__recValue(finalValue());
  }

  /* ---------- تسجيل فعل ---------- */
  async function record(el, prepared) {
    var kind = kindOf(el), label = labelOf(el, kind);
    var prev = finalValue();
    var before = kind === 'click' ? '' : readValue({ el: el, kind: kind });
    var meta = { kind: kind, label: label, selector: selectorOf(el, kind, label), screen: screenName(), url: location.pathname };
    var shot = prepared || await shoot(box(el, kind));
    var id = await window.__recAction(Object.assign(meta, shot, { prev: prev }));
    last = { id: id, kind: kind, el: el, before: before, seen: '', options: [], chosen: '' };
  }
  function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }

  function target(e) {
    var t = e.composedPath()[0]; if (!(t instanceof Element)) t = t.parentElement;
    var el = t && t.closest(INTERACTIVE);
    if (!el) { for (var n = t, i = 0; n && i < 3; i++, n = n.parentElement) if (getComputedStyle(n).cursor === 'pointer') el = n; }
    if (!el) return null;
    if (el.localName === 'label' && el.control) el = el.control;
    var wrap = !el.matches('input,select,textarea') && kindOf(el) === 'click' && el.closest('td') ? null : el;
    return wrap || el;
  }

  window.addEventListener('pointerdown', async function (e) {
    if (replaying || own(e) || !state.recording) return;
    if (busy) { stop(e); return; }
    if (e.button !== 0) return;
    var el = target(e);
    if (!el || el.matches('input[type=password]')) return;
    var opt = el.closest('[role=option]');
    if (opt) { seeOptions(opt); setTimeout(track, 250); return; }           // جزء من فعل الاختيار السابق
    if (last && last.kind === 'date' && el.closest('[role=grid],[role=gridcell]')) { setTimeout(track, 250); return; }
    if (last && last.kind !== 'click' && (el === last.el || box(el, kindOf(el)) === box(last.el, last.kind) || (last.kind === 'date' && dateGroup(el) && dateGroup(el) === dateGroup(last.el)))) return;

    stop(e);
    busy = true; paint();
    var hit = e.composedPath()[0], r0 = hit.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
    var released = new Promise(function (r) { releasePointer = r; });
    try { await record(el); } catch (err) { console.error('recorder', err); state.warn = 'تعذّر التقاط آخر نقرة'; }
    await Promise.race([released, sleep(3000)]);
    await sleep(40);
    busy = false; replaying = true; paint();
    var r1 = hit.isConnected ? hit.getBoundingClientRect() : r0;   // ربما تحرّك العنصر أثناء الالتقاط
    try { await window.__recReplay(r1.left + dx, r1.top + dy); } catch (err) { /* انتقلت الصفحة */ }
    replaying = false;
    seeOptions(); setTimeout(function () { seeOptions(); }, 400);
  }, true);

  ['pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (!busy || replaying || own(e)) return;
      stop(e);
      if (type === 'click' && releasePointer) releasePointer();
      if (type === 'pointerup') setTimeout(function () { if (releasePointer) releasePointer(); }, 60);
    }, { capture: true, passive: false });
  });

  window.addEventListener('keydown', function (e) {
    if (own(e)) return;
    if (busy) { stop(e); return; }
    if (state.recording && e.key === 'Enter' && last && last.kind === 'select') {
      var act = document.activeElement, id = act && attr(act, 'aria-activedescendant');
      var o = (id && document.getElementById(id)) || document.querySelector('[role=option][data-highlighted],[role=option][data-active=true]');
      if (o) seeOptions(o);
    }
  }, true);

  // الوصول إلى الحقل بمفتاح Tab: تُؤخذ اللقطة فورًا، ولا تُسجَّل إلا إن تغيّرت القيمة
  window.addEventListener('focusin', function (e) {
    if (busy || replaying || own(e) || !state.recording) return;
    var el = e.target;
    if (!(el instanceof Element) || el.matches('input[type=password]') || (last && last.el === el) || kindOf(el) !== 'type' || !el.matches(':focus-visible')) return;
    var f = focusShot = { el: el, value: readValue({ el: el, kind: 'type' }) };
    f.shot = shoot(box(el, 'type'));
  }, true);
  window.addEventListener('input', function (e) {
    if (own(e) || !state.recording) return;
    var f = focusShot;
    if (f && f.el === e.target && !(last && last.el === f.el)) {
      focusShot = null;
      f.shot.then(function (s) { return record(f.el, s); }).then(function () { last.before = f.value; track(); });
      return;
    }
    setTimeout(track, 0);
  }, true);
  window.addEventListener('change', function (e) { if (!own(e) && state.recording) setTimeout(track, 0); }, true);

  /* ---------- شريط التحكم ---------- */
  var root;
  function paint() {
    if (!root) return;
    var q = function (s) { return root.querySelector(s); };
    q('.bar').className = 'bar' + (state.recording ? ' on' : '') + (busy ? ' busy' : '');
    q('#rec').textContent = state.recording ? 'إيقاف مؤقت' : (state.count ? 'متابعة التسجيل' : 'ابدأ التسجيل');
    q('#info').textContent = busy ? 'لحظة… ألتقط الشاشة' : 'الخطوة ' + state.step + ' · ' + state.count + ' فعل' + (state.last ? ' · آخرها: ' + state.last : '');
    q('#warn').textContent = state.warn || '';
    q('#undo').disabled = !state.count;
    q('#next').disabled = !state.stepCount;
    q('#done').disabled = !state.count;
  }
  window.__recState = function (s) { Object.assign(state, s); paint(); };
  function mount() {
    if (document.querySelector(HOST)) return;
    var host = document.createElement(HOST);
    host.style.cssText = 'position:fixed;z-index:2147483647;left:50%;bottom:10px;transform:translateX(-50%);pointer-events:auto';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>*{box-sizing:border-box;font:600 13px/1.4 "IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif}' +
      '.bar{direction:rtl;background:#113564;color:#fff;border-radius:6px;padding:8px 10px;box-shadow:0 8px 28px #0006;border:2px solid #7f93ad;max-width:92vw}' +
      '.bar.on{border-color:#e5484d}.bar.busy{border-color:#f2b65e}.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}' +
      'button{border:0;border-radius:4px;padding:6px 10px;background:#fff;color:#113564;cursor:pointer}button:disabled{opacity:.45;cursor:default}' +
      '#rec{background:#e5484d;color:#fff}#done{background:#08785e;color:#fff}#info{padding:0 6px}#warn{color:#f2b65e}#warn:empty{display:none}' +
      'input{border:0;border-radius:4px;padding:6px 8px;width:230px;font-weight:400}#f{display:none;margin-top:8px}#f.open{display:flex}</style>' +
      '<div class="bar"><div class="row"><button id="rec"></button><span id="info"></span><button id="next">أنهِ الخطوة</button><button id="undo">تراجع</button><button id="done">إنهاء وحفظ</button><button id="move" title="نقل الشريط">⇅</button></div>' +
      '<div id="warn"></div><form class="row" id="f"><input id="title" placeholder="عنوان الخطوة"><input id="why" placeholder="لماذا هذه الخطوة؟"><button id="ok">حفظ</button></form></div>';
    document.documentElement.appendChild(host);
    var q = function (s) { return root.querySelector(s); }, finishing = false;
    // أحداث الشريط لا تصل إلى سفير كي لا تُغلق حواراته
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup', 'input', 'focusin'].forEach(function (t) { host.addEventListener(t, function (e) { e.stopPropagation(); }); });
    q('#rec').onclick = function () { window.__recToggle(finalValue()); last = null; };
    q('#undo').onclick = function () { last = null; focusShot = null; window.__recUndo(); };
    q('#move').onclick = function () { var top = host.style.top === '10px'; host.style.top = top ? '' : '10px'; host.style.bottom = top ? '10px' : ''; };
    function ask(fin) { finishing = fin; q('#f').classList.add('open'); q('#title').focus(); }
    q('#next').onclick = function () { ask(false); };
    q('#done').onclick = function () { if (state.stepCount) ask(true); else window.__recFinish(); };
    q('#f').onsubmit = async function (e) {
      e.preventDefault();
      var info = { title: clean(q('#title').value), why: clean(q('#why').value), prev: finalValue() };
      q('#title').value = q('#why').value = ''; q('#f').classList.remove('open'); last = null;
      await window.__recStep(info);
      if (finishing) window.__recFinish();
    };
    paint();
    window.__recInit().then(window.__recState);
  }
  if (document.documentElement && document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
