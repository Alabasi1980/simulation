/* ==========================================================================
   مشغّل سيناريوهات سفير — app.js
   Vanilla JS · RTL · يعمل من file:// بلا أي طلب شبكة خارجي
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 0) البيانات والأدوات                                                 */
  /* ------------------------------------------------------------------ */
  var SCENARIOS = Array.isArray(window.SAFEER_SCENARIOS) ? window.SAFEER_SCENARIOS : [];
  var byId = new Map(SCENARIOS.map(function (s) { return [s.id, s]; }));
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function formatDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? (m[3] + '-' + m[2] + '-' + m[1]) : String(iso || '');
  }
  function fmtTime(sec) {
    var m = String(Math.floor(sec / 60)).padStart(2, '0');
    var s = String(sec % 60).padStart(2, '0');
    return m + ':' + s;
  }
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  function normalize(v) {
    var s = String(v == null ? '' : v);
    s = s.replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); })
         .replace(/[۰-۹]/g, function (d) { return String(FA_DIGITS.indexOf(d)); })
         .replace(/[إأآٱ]/g, 'ا')
         .replace(/ة/g, 'ه')
         .replace(/ى/g, 'ي')
         .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
         .replace(/\s+/g, ' ')
         .trim()
         .toLowerCase();
    return s;
  }

  /* تاريخ مكتوب بأي ترتيب شائع (21/12/2026 أو 2026-12-21) ← yyyy-mm-dd، وإلا نص فارغ */
  function normalizeDate(v) {
    var p = normalize(v).split(/[\s\/.\-]+/).filter(Boolean);
    if (p.length !== 3 || !p.every(function (x) { return /^\d+$/.test(x); })) return '';
    if (p[0].length === 4) p.reverse();
    if (p[2].length !== 4 || +p[0] < 1 || +p[0] > 31 || +p[1] < 1 || +p[1] > 12) return '';
    return p[2] + '-' + p[1].padStart(2, '0') + '-' + p[0].padStart(2, '0');
  }

  /* الأفعال: خطوة safeer-sim/2 تحمل actions[]؛ وخطوة safeer-sim/1 تُعامل كفعل واحد */
  function actionCount(step) {
    return Array.isArray(step.actions) && step.actions.length ? step.actions.length : 1;
  }
  function actionView(step, k) {
    if (!Array.isArray(step.actions) || !step.actions.length) return step;
    var a = step.actions[k];
    return Object.assign({}, step, {
      action: a.type,
      value: a.value || '',
      accept: a.accept,
      options: a.options,
      hint: a.hint,
      hotspot: a.hotspot,
      selector: a.selector || '',
      image: a.image || step.image,
      label: a.label,
      actionText: a.instruction || a.label
    });
  }
  function isInput(step) {
    return step.action === 'type' || step.action === 'select' || step.action === 'date';
  }
  function valueMatches(step, val) {
    var v = normalize(val);
    if (!v) return false;
    if (step.accept === 'any') return true;
    var list = [step.value].concat(Array.isArray(step.accept) ? step.accept : []);
    if (step.action === 'date') {
      var d = normalizeDate(val);
      return !!d && list.some(function (x) { return normalizeDate(x) === d; });
    }
    return list.some(function (x) { return normalize(x) === v; });
  }
  function actionChip(step) {
    var m = {
      type: ['chip-type', 'keyboard', 'كتابة'],
      select: ['chip-type', 'listChecks', 'اختيار'],
      date: ['chip-type', 'keyboard', 'تاريخ']
    }[step.action] || ['chip-click', 'pointer', 'نقر'];
    return '<span class="chip ' + m[0] + '">' + icon(m[1], 12) + m[2] + '</span>';
  }

  /* ------------------------------------------------------------------ */
  /* 1) الأيقونات (SVG مضمّنة محليًا)                                     */
  /* ------------------------------------------------------------------ */
  var ICONS = {
    play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
    restart: '<path d="M3 12a9 9 0 1 0 2.64-6.36"/><path d="M3 3v6h6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    listChecks: '<path d="M11 6h10"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="m3 6 1.5 1.5L7 5"/><path d="m3 12 1.5 1.5L7 11"/><path d="m3 18 1.5 1.5L7 17"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    bulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.1 14a4.6 4.6 0 0 0 1.4-2.5A4.65 4.65 0 0 0 18 8a6 6 0 0 0-12 0c0 1.2.3 2.3 1.5 3.5A4.6 4.6 0 0 0 8.9 14"/>',
    pointer: '<path d="M9 9l5 12 1.8-5.2L21 14 9 9z"/><path d="M7.2 2.2 8 5.1"/><path d="M5.1 8 2.2 7.2"/><path d="M2.2 2.2l2.9 2.9"/>',
    keyboard: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/>',
    enter: '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>',
    warning: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    circleDashed: '<circle cx="12" cy="12" r="10" stroke-dasharray="3 3"/>',
    circleX: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    imageOff: '<path d="M2 2l20 20"/><path d="M4 4h13a2 2 0 0 1 2 2v10"/><path d="M4 6v12a2 2 0 0 0 2 2h12"/><path d="m7 15 3-3 2 2 3-4 3 5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    library: '<path d="M4 19.5V5a2 2 0 0 1 2-2h3"/><path d="M9 3v18"/><path d="M14 3v18"/><path d="m16 6 4 14"/><path d="M2 21h20"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    skip: '<path d="M5 4l10 8-10 8V4z" fill="currentColor" stroke="none"/><path d="M19 5v14"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    sidebar: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    minus: '<path d="M5 12h14"/>'
  };

  function icon(name, size) {
    size = size || 16;
    return '<svg class="icon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* 2) الحالة                                                           */
  /* ------------------------------------------------------------------ */
  var app = {
    view: 'library',
    scenario: null,
    mode: 'auto',
    index: 0,
    speed: 1,
    playing: false,
    paused: false,
    loopActive: false,
    actionIndex: 0,
    attempts: 0,        // محاولات الفعل الحالي
    stepAttempts: 0,    // محاولات الخطوة كلها
    stepAssisted: false,
    hintOffered: false,
    results: new Map(),
    revealed: false,
    stepResolved: false,
    sessionDone: false,
    startedAt: 0,
    endedAt: 0,
    currentStep: null,
    tab: 'all',
    autoContinue: true,
    sideHidden: false,
    focusMode: false,
    inlineOpen: false,
    nativeFullscreen: false,
    fsEnteredAt: 0
  };

  function steps() { return app.scenario ? app.scenario.steps : []; }
  function countableSteps() {
    return steps().filter(function (s) { return s.flag !== 'pending-dev'; });
  }
  function isStepDone(step) {
    var r = app.results.get(step.n);
    return !!(r && r.done);
  }
  function trainStats() {
    var countable = countableSteps();
    var completed = 0, firstTry = 0, attempted = 0;
    countable.forEach(function (s) {
      var r = app.results.get(s.n);
      var current = app.currentStep && app.currentStep.n === s.n;
      if ((r && (r.done || r.passed)) || (current && (app.stepAttempts > 0 || app.stepAssisted))) attempted++;
      if (r && r.done) {
        completed++;
        if (r.firstTry) firstTry++;
      }
    });
    // المقام = ما حاوله المتدرّب فعلًا؛ وعند الإكمال يساوي كل الخطوات القابلة للاحتساب
    var accuracy = attempted ? Math.round((firstTry / attempted) * 100) : 0;
    return { total: countable.length, attempted: attempted, completed: completed, firstTry: firstTry, accuracy: accuracy };
  }
  function elapsedSeconds() {
    var end = app.endedAt || Date.now();
    return Math.max(0, Math.floor((end - app.startedAt) / 1000));
  }

  /* ------------------------------------------------------------------ */
  /* 3) الساعة القابلة للإيقاف والسرعة                                    */
  /* ------------------------------------------------------------------ */
  function createClock() {
    var speed = 1;
    var suspended = false;
    var job = null;

    function arm() {
      if (!job || suspended || job.timer) return;
      var own = job;   // كل مؤقت يُنهي انتظاره هو فقط
      own.startedAt = performance.now();
      own.timer = setTimeout(function () {
        if (job === own) job = null;
        own.resolve('done');
      }, Math.max(0, own.remaining));
    }

    return {
      wait: function (ms) {
        return new Promise(function (resolve) {
          job = { resolve: resolve, remaining: Math.max(0, ms / speed), timer: null, startedAt: 0 };
          arm();
        });
      },
      suspend: function () {
        suspended = true;
        if (job && job.timer) {
          clearTimeout(job.timer);
          job.remaining -= performance.now() - job.startedAt;
          job.timer = null;
        }
      },
      resume: function () {
        suspended = false;
        arm();
      },
      setSpeed: function (v) { speed = v; },
      get suspended() { return suspended; },
      cancel: function () {
        suspended = false;
        if (job) {
          clearTimeout(job.timer);
          job.resolve('cancelled');
          job = null;
        }
      }
    };
  }
  var clock = createClock();
  var runId = 0;

  function cancelRun() {
    runId++;
    clock.cancel();
  }

  /* ------------------------------------------------------------------ */
  /* 4) التوستات والإعلانات                                             */
  /* ------------------------------------------------------------------ */
  var toastTimer = null;
  function toast(kind, message) {
    var host = $('#toasts');
    if (!host) return;
    host.innerHTML = '';
    var node = document.createElement('div');
    node.className = 'toast toast-' + kind;
    node.setAttribute('role', kind === 'warn' || kind === 'danger' ? 'alert' : 'status');
    var ic = kind === 'success' ? 'circleCheck' : kind === 'danger' ? 'circleX' : kind === 'warn' ? 'warning' : 'info';
    node.innerHTML = icon(ic) + '<span>' + esc(message) + '</span>';
    host.appendChild(node);
    clearTimeout(toastTimer);
    var durations = { success: 2200, info: 2600, warn: 3200, danger: 4000 };
    toastTimer = setTimeout(function () {
      node.classList.add('is-leaving');
      setTimeout(function () { node.remove(); }, 160);
    }, durations[kind] || 2600);
  }
  function announce(msg) {
    var live = $('#live');
    if (live) live.textContent = msg;
  }

  /* ------------------------------------------------------------------ */
  /* 5) المكتبة                                                          */
  /* ------------------------------------------------------------------ */
  function statusMeta(status) {
    if (status === 'done') return { label: 'مكتمل', cls: 'chip-success', ic: 'circleCheck' };
    if (status === 'partial') return { label: 'جزئي', cls: 'chip-warn', ic: 'circleDashed' };
    return { label: 'قيد التطوير', cls: 'chip-info', ic: 'warning' };
  }
  function pendingSteps(sc) {
    return sc.steps.filter(function (s) { return s.flag === 'pending-dev'; });
  }
  function pendingNote(sc) {
    var ns = pendingSteps(sc).map(function (s) { return s.n; });
    if (!ns.length) return '';
    var label = ns.length === 1 ? 'خطوة واحدة قيد التطوير' : ns.length === 2 ? 'خطوتان قيد التطوير' : ns.length + ' خطوات قيد التطوير';
    var verb = ns.length === 1 ? 'لا تُحتسب' : ns.length === 2 ? 'لا تُحتسبان' : 'لا تُحتسب';
    return label + ' (' + ns.join('، ') + ') — ' + verb + ' في دقة التدريب';
  }
  function pendingCountNote(n) {
    if (!n) return '';
    if (n === 1) return 'خطوة واحدة قيد التطوير لم تُحتسب في الدقة.';
    if (n === 2) return 'خطوتان قيد التطوير لم تُحتسبا في الدقة.';
    return n + ' خطوات قيد التطوير لم تُحتسب في الدقة.';
  }

  function libraryAppbar() {
    return '<header class="appbar">' +
      '<span class="brand-mark" aria-hidden="true">س</span>' +
      '<span class="appbar-title">مشغّل سيناريوهات سفير</span>' +
      '<span class="appbar-sub">تدريب تفاعلي على نظام سفير ERP</span>' +
      '</header>';
  }

  function cardHTML(sc) {
    var meta = statusMeta(sc.status);
    var prereq = sc.prerequisites || [];
    var prereqShort = prereq.slice(0, 3).join(' · ') + (prereq.length > 3 ? ' و' + (prereq.length - 3) + ' أخرى' : '');
    var captured = formatDate(sc.capture && sc.capture.capturedAt);
    var pending = pendingSteps(sc).length;
    return '<article class="scenario-card" aria-labelledby="card-' + esc(sc.id) + '">' +
      '<div class="card-top">' +
        '<span class="chip chip-stage">' + esc(sc.subsystem) + '</span>' +
        '<span class="chip ' + meta.cls + '">' + icon(meta.ic, 12) + meta.label + '</span>' +
        '<span class="card-code">' + esc(sc.id) + '</span>' +
      '</div>' +
      '<h2 class="card-title" id="card-' + esc(sc.id) + '">' + esc(sc.title) + '</h2>' +
      '<p class="card-summary">' + esc(sc.summary || '') + '</p>' +
      '<div class="card-meta">' +
        '<span>' + icon('listChecks') + '<b>' + sc.steps.length + '</b> خطوات</span>' +
        '<span>' + icon('clock') + '≈ <b>' + esc(sc.durationMin) + '</b> دقائق</span>' +
        '<span>' + icon('users') + '<b>' + sc.roles.length + '</b> أدوار</span>' +
        '<span>' + icon('camera') + 'آخر التقاط: <b dir="ltr">' + esc(captured) + '</b></span>' +
      '</div>' +
      '<div class="card-roles" title="الأدوار: ' + esc(sc.roles.join(' · ')) + '">الأدوار: ' + esc(sc.roles.join(' · ')) + '</div>' +
      '<div class="card-prereq" title="المتطلبات المسبقة: ' + esc(prereq.join(' · ')) + '">المتطلبات المسبقة: ' + esc(prereqShort) + '</div>' +
      (pending ? '<div class="card-note">' + icon('warning', 14) + '<span>' + esc(pendingNote(sc)) + '</span></div>' : '') +
      '<div class="card-actions">' +
        '<button class="btn btn-primary" type="button" data-start="auto" data-scenario="' + esc(sc.id) + '">ابدأ العرض ' + icon('play', 14) + '</button>' +
        '<button class="btn btn-secondary" type="button" data-start="train" data-scenario="' + esc(sc.id) + '">ابدأ التدريب</button>' +
        (sc.baseUrl ? '<a class="btn btn-link spacer" href="' + esc(sc.baseUrl + '/ar') + '" target="_blank" rel="noopener noreferrer">افتح في سفير ' + icon('external', 14) + '</a>' : '') +
      '</div>' +
      '</article>';
  }

  function renderLibrary() {
    app.view = 'library';
    var lib = $('#library');
    var player = $('#player');
    if (player) player.hidden = true;
    if (lib) lib.hidden = false;
    if (!lib) return;

    var subsystems = [];
    SCENARIOS.forEach(function (s) { if (subsystems.indexOf(s.subsystem) === -1) subsystems.push(s.subsystem); });
    var tabs = [{ id: 'all', label: 'الكل', count: SCENARIOS.length }].concat(subsystems.map(function (sm) {
      return { id: sm, label: sm, count: SCENARIOS.filter(function (s) { return s.subsystem === sm; }).length };
    }));
    var visible = app.tab === 'all' ? SCENARIOS : SCENARIOS.filter(function (s) { return s.subsystem === app.tab; });

    lib.innerHTML = libraryAppbar() +
      '<div class="library">' +
        '<div class="library-inner">' +
          '<div class="library-hero">' +
            '<h1>مكتبة السيناريوهات</h1>' +
            '<p>اختر سيناريو لتشاهده خطوة بخطوة، أو تتدرّب عليه على شاشات سفير الحقيقية.</p>' +
          '</div>' +
          '<div class="lib-tabs" role="tablist" aria-label="تصفية السيناريوهات">' +
            tabs.map(function (t) {
              return '<button class="tab' + (t.id === app.tab ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (t.id === app.tab) + '" data-tab="' + esc(t.id) + '">' +
                esc(t.label) + ' <span class="count">' + t.count + '</span></button>';
            }).join('') +
            '<span class="lib-count">سيناريو متاح: ' + SCENARIOS.length + '</span>' +
          '</div>' +
          '<div class="cards">' +
            (visible.length
              ? visible.map(cardHTML).join('')
              : '<div class="empty-state">' + icon('library', 24) + '<strong>لا توجد سيناريوهات مطابقة</strong><span>جرّب اختيار «الكل».</span></div>') +
          '</div>' +
        '</div>' +
      '</div>';

    $$('[data-tab]', lib).forEach(function (btn) {
      btn.addEventListener('click', function () { app.tab = btn.dataset.tab; renderLibrary(); });
    });
    $$('[data-start]', lib).forEach(function (btn) {
      btn.addEventListener('click', function () { startScenario(btn.dataset.scenario, btn.dataset.start); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* 6) الدخول إلى المشغّل                                               */
  /* ------------------------------------------------------------------ */
  function showView(v) {
    app.view = v;
    var lib = $('#library'), player = $('#player');
    if (lib) lib.hidden = v !== 'library';
    if (player) player.hidden = v !== 'player';
  }

  function startScenario(id, mode) {
    var sc = byId.get(id);
    if (!sc) return;
    cancelRun();
    hideCompletion();
    app.scenario = sc;
    app.mode = mode === 'train' ? 'train' : 'auto';
    app.index = 0;
    app.speed = 1;
    clock.setSpeed(1);
    app.results = new Map();
    app.revealed = false;
    app.stepResolved = false;
    app.sessionDone = false;
    app.paused = false;
    app.playing = app.mode === 'auto';
    app.loopActive = false;
    app.startedAt = Date.now();
    app.endedAt = 0;
    app.currentStep = null;

    showView('player');
    renderPlayer();

    if (app.mode === 'train') {
      toast('info', 'اختر العنصر الصحيح على الشاشة لتنفيذ الخطوة.');
      showTrainingStep(0);
      focusTrainingTarget();
    } else {
      runAutoFrom(0);
    }
  }

  function goLibrary() {
    cancelRun();
    hideCompletion();
    if (app.focusMode) exitFocusMode();
    app.sessionDone = false;
    app.paused = false;
    app.loopActive = false;
    app.scenario = null;
    app.currentStep = null;
    showView('library');
    renderLibrary();
    var first = $('#library [data-start]');
    if (first) first.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ */
  /* 7) هيكل المشغّل                                                     */
  /* ------------------------------------------------------------------ */
  function playerAppbar() {
    var sc = app.scenario;
    return '<header class="appbar">' +
      '<button class="btn btn-on-deep icon-btn" type="button" id="backBtn" aria-label="العودة إلى المكتبة" title="العودة (Esc)">' + icon('arrowRight', 18) + '</button>' +
      '<span class="chip chip-info" dir="ltr">' + esc(sc.id) + '</span>' +
      '<span class="appbar-title player-title" title="' + esc(sc.title) + '">' + esc(sc.title) + '</span>' +
      '<div class="mode-switch" role="tablist" aria-label="وضع التشغيل">' +
        '<button type="button" role="tab" aria-selected="' + (app.mode === 'auto') + '" data-mode="auto" title="عرض تلقائي">' + icon('play', 14) + '<span class="mode-label">عرض تلقائي</span></button>' +
        '<button type="button" role="tab" aria-selected="' + (app.mode === 'train') + '" data-mode="train" title="تدريب">' + icon('target', 14) + '<span class="mode-label">تدريب</span></button>' +
      '</div>' +
      (sc.baseUrl ? '<a class="btn btn-on-deep btn-sm" href="' + esc(sc.baseUrl + '/ar') + '" target="_blank" rel="noopener noreferrer">' + icon('external', 16) + '<span class="btn-label">افتح في سفير</span></a>' : '') +
      '</header>';
  }

  function renderPlayer() {
    var sc = app.scenario;
    var player = $('#player');
    if (!player || !sc) return;
    player.innerHTML = playerAppbar() +
      (sc.notes ? '<div class="player-note">' + icon('warning', 14) + '<span>' + esc(sc.notes) + '</span></div>' : '') +
      '<div class="player-body">' +
        '<aside class="player-side">' +
          '<section class="timeline" aria-label="خطوات السيناريو">' +
            '<div class="timeline-head"><span>خطوات السيناريو</span><span class="timeline-count" id="timelineCount"></span></div>' +
            '<ol class="timeline-list" id="timelineList"></ol>' +
          '</section>' +
          '<section class="panel" id="panel" aria-label="شرح الخطوة"></section>' +
        '</aside>' +
        '<main class="player-main">' +
          '<div class="stage-well" id="stageWell" aria-label="مسرح السيناريو">' +
            '<div class="stage-frame" id="stageFrame" tabindex="0" role="group" aria-label="مسرح السيناريو">' +
              '<img class="stage-shot" id="stageShot" alt="" draggable="false">' +
              '<div class="stage-overlay" id="stageOverlay"></div>' +
              '<div class="stage-loading" id="stageLoading">' +
                '<div class="skeleton" aria-hidden="true"></div>' +
                '<span>جارٍ تحميل الشاشة…</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="controls" id="controls"></div>' +
          '<div class="inline-panel" id="inlinePanel" hidden>' +
            '<div class="panel inline-panel-body" id="inlinePanelBody"></div>' +
          '</div>' +
        '</main>' +
      '</div>';

    var player = $('#player');
    if (player) {
      player.classList.toggle('is-side-hidden', app.sideHidden);
      player.classList.toggle('is-focus', app.focusMode);
    }

    bindPlayerEvents();
    renderControls();
    sizeStage();
  }

  function bindPlayerEvents() {
    var back = $('#backBtn');
    if (back) back.addEventListener('click', goLibrary);

    $$('#player [data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = btn.dataset.mode;
        if (m === app.mode) return;
        startScenario(app.scenario.id, m);
      });
    });

    var frame = $('#stageFrame');
    if (frame) {
      frame.addEventListener('click', onStageClick);
      frame.addEventListener('keydown', onStageKeydown);
    }

    var inlineToggle = $('#inlinePanelToggle');
    if (inlineToggle) inlineToggle.addEventListener('click', toggleInlinePanel);

    var img = $('#stageShot');
    if (img) {
      img.addEventListener('load', function () {
        var loading = $('#stageLoading');
        if (loading) loading.hidden = true;
        var err = $('#stageError');
        if (err) err.remove();
        sizeStage();
        var step = app.currentStep;
        if (step) {
          if ($('#stageOverlay .tooltip')) positionTooltip(step);
          if ($('#stageOverlay .type-overlay')) positionTypeOverlay(step);
        }
      });
      img.addEventListener('error', function () {
        var loading = $('#stageLoading');
        if (loading) loading.hidden = true;
        showStageError();
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 8) المسرح والهندسة                                                  */
  /* ------------------------------------------------------------------ */
  function sizeStage() {
    var well = $('#stageWell'), frame = $('#stageFrame'), img = $('#stageShot');
    if (!well || !frame || !img) return;
    var iw = img.naturalWidth || 1600;
    var ih = img.naturalHeight || 900;
    var cs = getComputedStyle(well);
    var availW = well.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    var availH = well.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0);
    if (availW <= 0 || availH <= 0) return;
    // لا تكبير فوق الحجم الطبيعي للصورة (يفادي البكسلة)
    var scale = Math.min(availW / iw, availH / ih, 1);
    frame.style.width = Math.max(1, Math.floor(iw * scale)) + 'px';
    frame.style.height = Math.max(1, Math.floor(ih * scale)) + 'px';
    syncOverlay();
  }

  function syncOverlay() {
    var frame = $('#stageFrame'), img = $('#stageShot'), overlay = $('#stageOverlay');
    if (!frame || !img || !overlay) return;
    var fw = frame.clientWidth, fh = frame.clientHeight;
    var iw = img.naturalWidth || fw;
    var ih = img.naturalHeight || fh;
    if (!fw || !fh) return;
    var scale = Math.min(fw / iw, fh / ih);
    var dw = iw * scale, dh = ih * scale;
    overlay.style.inset = 'auto';
    overlay.style.left = ((fw - dw) / 2) + 'px';
    overlay.style.top = ((fh - dh) / 2) + 'px';
    overlay.style.width = dw + 'px';
    overlay.style.height = dh + 'px';
    overlay.style.setProperty('--fill-size', Math.max(8, dh * 0.0125) + 'px');
  }

  function hotspotRect(step) {
    var ov = $('#stageOverlay');
    var ow = ov ? ov.clientWidth : 0;
    var oh = ov ? ov.clientHeight : 0;
    var h = (step && step.hotspot) || { x: 0, y: 0, w: 0, h: 0 };
    return { x: h.x / 100 * ow, y: h.y / 100 * oh, w: h.w / 100 * ow, h: h.h / 100 * oh, ow: ow, oh: oh };
  }

  function stageLoaded() {
    var img = $('#stageShot');
    if (!img || img.complete) return Promise.resolve();
    return new Promise(function (resolve) {
      function done() {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      }
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });
  }

  function showStageError() {
    var frame = $('#stageFrame');
    if (!frame || $('#stageError')) return;
    var box = document.createElement('div');
    box.className = 'stage-error';
    box.id = 'stageError';
    box.innerHTML = icon('imageOff', 24) + '<span>تعذّر تحميل لقطة الشاشة</span>' +
      '<button class="btn btn-secondary btn-sm" type="button" id="retryImage">' + icon('refresh', 14) + 'إعادة المحاولة</button>';
    frame.appendChild(box);
    var retry = box.querySelector('#retryImage');
    if (retry) {
      retry.addEventListener('click', function () {
        box.remove();
        var img = $('#stageShot');
        if (!img) return;
        var src = img.getAttribute('src');
        img.removeAttribute('src');
        requestAnimationFrame(function () { img.src = src; });
      });
    }
  }

  function renderStageImage(step) {
    var img = $('#stageShot');
    if (!img) return;
    var loading = $('#stageLoading');
    var err = $('#stageError');
    if (err) err.remove();
    img.alt = 'سفير ERP — ' + step.screen;
    var abs = new URL(step.image, location.href).href;
    if (img.src !== abs) {
      if (loading) loading.hidden = false;
      img.src = step.image;
    } else if (img.complete && img.naturalWidth) {
      if (loading) loading.hidden = true;
    }
    sizeStage();
  }

  /* ------------------------------------------------------------------ */
  /* 9) عناصر المسرح (هدف · تلميح · مؤشر · موجة · كتابة)                   */
  /* ------------------------------------------------------------------ */
  function clearStageFx() {
    var ov = $('#stageOverlay');
    if (ov) ov.innerHTML = '';
  }

  /* يزيل المؤشرات ويُبقي القيم التي أُدخلت في الحقول */
  function clearActionFx() {
    $$('#stageOverlay > :not(.filled)').forEach(function (el) { el.remove(); });
  }

  /* قيمة مُدخلة تبقى ظاهرة داخل حقلها حتى نهاية الخطوة */
  function showFilled(step, text) {
    var ov = $('#stageOverlay'), h = step.hotspot;
    if (!ov || !h || !text) return;
    var el = document.createElement('div');
    el.className = 'filled';
    el.dir = 'auto';
    el.textContent = text;
    // يُترك الطرف الأيسر مكشوفًا لسهم القائمة، والحواف لحدود الحقل
    el.style.left = (h.x + h.w * 0.16) + '%';
    el.style.top = (h.y + h.h * 0.12) + '%';
    el.style.width = (h.w * 0.82) + '%';
    el.style.height = (h.h * 0.76) + '%';
    ov.insertBefore(el, ov.firstChild);
  }

  /* الانتقال إلى فعل داخل الخطوة الحالية */
  function setAction(k) {
    var base = steps()[app.index];
    var prevImage = app.currentStep && app.currentStep.image;
    app.actionIndex = k;
    app.currentStep = actionView(base, k);
    app.attempts = 0;
    app.revealed = false;
    app.stepResolved = false;
    app.hintOffered = false;
    clearActionFx();
    if (app.currentStep.image !== prevImage) {
      clearStageFx();
      renderStageImage(app.currentStep);
    }
    renderPanel();
    updateControls();
  }

  function showHotspot(step, kind) {
    var ov = $('#stageOverlay');
    if (!ov || !step.hotspot) return null;
    var old = ov.querySelector('.hotspot');
    if (old) old.remove();
    var h = step.hotspot;
    var hs = document.createElement('div');
    hs.className = 'hotspot is-' + kind + (isInput(step) ? ' is-type-action' : '');
    hs.style.left = h.x + '%';
    hs.style.top = h.y + '%';
    hs.style.width = h.w + '%';
    hs.style.height = h.h + '%';
    if (kind === 'active' || kind === 'revealed' || kind === 'success') {
      hs.setAttribute('tabindex', '0');
      hs.setAttribute('role', 'button');
      hs.setAttribute('aria-label', 'الخطوة ' + step.n + ': ' + step.title + ' — تنفيذ');
      if (app.mode === 'train') hs.classList.add('is-focusable');
      hs.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onHotspotActivate();
        }
      });
    }
    ov.appendChild(hs);
    return hs;
  }

  function showTooltip(step, opts) {
    opts = opts || {};
    var ov = $('#stageOverlay');
    if (!ov) return;
    var old = ov.querySelector('.tooltip');
    if (old) old.remove();
    var pending = step.flag === 'pending-dev';
    var tip = document.createElement('div');
    tip.className = 'tooltip' + (pending ? ' is-warning' : '');
    tip.id = 'stepTooltip';
    tip.setAttribute('role', 'tooltip');
    tip.innerHTML =
      '<div class="tt-chips">' +
        '<span class="chip chip-stage">' + esc(step.stage) + '</span>' +
        actionChip(step) +
        (pending ? '<span class="chip chip-warn">' + icon('warning', 12) + 'قيد التطوير</span>' : '') +
        (opts.revealed ? '<span class="chip chip-info">الإجابة</span>' : '') +
      '</div>' +
      '<div class="tt-title">' + esc(step.title) + '</div>' +
      '<div class="tt-text">' + esc(step.actionText || step.instruction) + '</div>' +
      '<div class="tt-arrow" aria-hidden="true"></div>';
    ov.appendChild(tip);
    var hs = ov.querySelector('.hotspot');
    if (hs) hs.setAttribute('aria-describedby', 'stepTooltip');
    positionTooltip(step);
  }

  function positionTooltip(step) {
    var tip = $('#stageOverlay .tooltip');
    var ov = $('#stageOverlay');
    if (!tip || !ov) return;
    var arrow = tip.querySelector('.tt-arrow');
    var ow = ov.clientWidth, oh = ov.clientHeight;
    var M = 12, GAP = 12;

    if (!step.hotspot) {
      tip.style.left = '50%';
      tip.style.top = 'auto';
      tip.style.bottom = '12px';
      tip.style.transform = 'translateX(-50%)';
      if (arrow) arrow.style.display = 'none';
      return;
    }
    if (arrow) arrow.style.display = '';

    var r = hotspotRect(step);
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var place = 'below';
    var top = r.y + r.h + GAP;

    if (top + th > oh - M) {
      place = 'above';
      top = r.y - th - GAP;
    }
    var left = clamp(r.x + r.w - tw, M, Math.max(M, ow - tw - M));

    if (top < M) {
      place = 'side';
      top = clamp(r.y + r.h / 2 - th / 2, M, Math.max(M, oh - th - M));
      left = r.x + r.w + GAP;
      if (left + tw > ow - M) left = r.x - tw - GAP;
      left = clamp(left, M, Math.max(M, ow - tw - M));
    }

    tip.style.top = top + 'px';
    tip.style.left = left + 'px';
    tip.style.bottom = 'auto';
    tip.style.transform = 'none';

    if (arrow) {
      if (place === 'below') {
        arrow.style.top = '-4px';
        arrow.style.bottom = 'auto';
        arrow.style.left = clamp(r.x + r.w / 2 - left - 4, 12, Math.max(12, tw - 20)) + 'px';
      } else if (place === 'above') {
        arrow.style.top = 'auto';
        arrow.style.bottom = '-4px';
        arrow.style.left = clamp(r.x + r.w / 2 - left - 4, 12, Math.max(12, tw - 20)) + 'px';
      } else {
        arrow.style.top = clamp(r.y + r.h / 2 - top - 4, 12, Math.max(12, th - 20)) + 'px';
        arrow.style.bottom = 'auto';
        arrow.style.left = (left > r.x ? '-4px' : 'auto');
        arrow.style.right = (left > r.x ? 'auto' : '-4px');
      }
    }
  }

  function showCursor() {
    var ov = $('#stageOverlay');
    if (!ov) return;
    var c = document.createElement('div');
    c.className = 'cursor';
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M2 2 L2 20 L7.5 15 L11 22 L14.5 20.5 L11 13.5 L18 13 Z" fill="#fff" stroke="#113564" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    ov.appendChild(c);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { c.classList.add('is-visible'); });
    });
  }

  function placeCursorAtTarget(step) {
    var c = $('#stageOverlay .cursor');
    if (!c || !step.hotspot) return;
    c.style.transition = 'none';
    c.style.left = (step.hotspot.x + step.hotspot.w / 2) + '%';
    c.style.top = (step.hotspot.y + step.hotspot.h / 2) + '%';
    c.classList.add('is-visible');
  }

  function moveCursorToTarget(step) {
    var c = $('#stageOverlay .cursor');
    if (!c || !step.hotspot) return;
    var d = 700 / app.speed;
    c.style.transitionDuration = d + 'ms, ' + d + 'ms, 200ms, 90ms';
    c.style.left = (step.hotspot.x + step.hotspot.w / 2) + '%';
    c.style.top = (step.hotspot.y + step.hotspot.h / 2) + '%';
  }

  function pressCursor() {
    var c = $('#stageOverlay .cursor');
    if (!c) return;
    c.classList.add('is-pressing');
    setTimeout(function () { c.classList.remove('is-pressing'); }, 110);
  }

  function rippleAt(x, y, kind) {
    var ov = $('#stageOverlay');
    if (!ov) return;
    var r = document.createElement('span');
    r.className = 'ripple' + (kind ? ' is-' + kind : '');
    r.style.left = x + 'px';
    r.style.top = y + 'px';
    ov.appendChild(r);
    setTimeout(function () { r.remove(); }, 750);
  }

  function rippleAtTarget(kind) {
    if (!app.currentStep) return;
    var r = hotspotRect(app.currentStep);
    rippleAt(r.x + r.w / 2, r.y + r.h / 2, kind);
  }

  function showTypeOverlay(step, opts) {
    opts = opts || {};
    var ov = $('#stageOverlay');
    if (!ov) return null;
    var old = ov.querySelector('.type-overlay');
    if (old) old.remove();
    var box = document.createElement('div');
    box.className = 'type-overlay' + (opts.interactive ? ' is-interactive' : '');
    if (opts.interactive) {
      box.innerHTML =
        (step.action === 'select'
          ? '<select id="trainInput" aria-label="اختر القيمة المطلوبة"><option value="">اختر…</option>' +
              (step.options || []).map(function (o) { return '<option>' + esc(o) + '</option>'; }).join('') + '</select>'
          : '<input id="trainInput" type="text" dir="auto" autocomplete="off" spellcheck="false" placeholder="' +
              (step.action === 'date' ? 'يوم/شهر/سنة' : 'اكتب هنا…') + '" aria-label="اكتب القيمة المطلوبة">') +
        '<button type="button" class="type-confirm" id="typeConfirm" aria-label="تأكيد">' + icon('enter', 16) + '</button>';
    } else {
      box.innerHTML = '<span class="typed" id="typedText"></span><span class="caret" aria-hidden="true"></span>';
    }
    ov.appendChild(box);
    positionTypeOverlay(step);

    if (opts.interactive) {
      var input = box.querySelector('#trainInput');
      var confirm = box.querySelector('#typeConfirm');
      box.addEventListener('click', function (e) { e.stopPropagation(); });
      input.addEventListener('click', function (e) { e.stopPropagation(); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          submitTypedValue();
          return;
        }
        e.stopPropagation();
      });
      confirm.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        submitTypedValue();
      });
      setTimeout(function () { input.focus(); }, 60);
    }
    return box;
  }

  function positionTypeOverlay(step) {
    var box = $('#stageOverlay .type-overlay');
    if (!box || !step) return;
    var r = hotspotRect(step);
    var bigEnough = r.w >= 160 && r.h >= 32;
    if (bigEnough) {
      box.style.left = r.x + 'px';
      box.style.top = r.y + 'px';
      box.style.width = r.w + 'px';
      box.style.height = r.h + 'px';
      return;
    }
    var w = clamp(r.w + 80, 200, 260);
    var left = clamp(r.x + r.w / 2 - w / 2, 12, Math.max(12, r.ow - w - 12));
    var top = r.y - 36 - 12;
    if (top < 12) top = r.y + r.h + 12;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.width = w + 'px';
    box.style.height = '36px';
  }

  /* ------------------------------------------------------------------ */
  /* 10) التلميح والخط الزمني واللوحة                                      */
  /* ------------------------------------------------------------------ */
  function renderTimeline() {
    var list = $('#timelineList');
    if (!list || !app.scenario) return;
    list.innerHTML = app.scenario.steps.map(function (s, i) {
      var r = app.results.get(s.n);
      var skipped = !!(r && r.skipped);
      var passed = !!(r && r.passed);
      var done = !!(r && r.done) && !skipped;
      var assisted = done && r.assisted;
      var isCurrent = i === app.index;
      var pending = s.flag === 'pending-dev';
      var cls = 'tl-row';
      if (isCurrent) cls += ' is-current';
      if (done && !assisted) cls += ' is-done';
      if (assisted) cls += ' is-assisted';
      if (passed) cls += ' is-passed';
      if (pending && !done) cls += ' is-pending';
      var num = done ? icon(assisted ? 'check' : 'circleCheck', 14)
        : pending ? icon('warning', 14)
        : String(s.n);
      var title = esc(s.title);
      var stateIcon = pending ? '<span class="tl-state" title="قيد التطوير">' + icon('warning', 14) + '</span>' : '';
      if (app.mode === 'auto') {
        return '<li><button type="button" class="' + cls + '" data-step-index="' + i + '" ' +
          'aria-label="الانتقال إلى الخطوة ' + s.n + ': ' + title + '" ' +
          (isCurrent ? 'aria-current="step" ' : '') + '>' +
          '<span class="tl-num" aria-hidden="true">' + num + '</span>' +
          '<span class="tl-title">' + title + '</span>' + stateIcon + '</button></li>';
      }
      return '<li class="' + cls + '" ' + (isCurrent ? 'aria-current="step"' : '') + '>' +
        '<span class="tl-num" aria-hidden="true">' + num + '</span>' +
        '<span class="tl-title">' + title + '</span>' + stateIcon + '</li>';
    }).join('');

    var count = $('#timelineCount');
    if (count) count.textContent = (app.index + 1) + ' من ' + app.scenario.steps.length;

    $$('[data-step-index]', list).forEach(function (btn) {
      btn.addEventListener('click', function () { goTo(Number(btn.dataset.stepIndex)); });
    });
  }

  function renderPanel() {
    var step = app.currentStep;
    if (!step) return;
    renderPanelInto($('#panel'), step);
    renderPanelInto($('#inlinePanelBody'), step);
  }

  function renderPanelInto(panel, step) {
    if (!panel) return;
    var pending = step.flag === 'pending-dev';
    var base = steps()[app.index];
    var many = actionCount(base) > 1;
    var checklist = many
      ? '<ol class="action-list">' + base.actions.map(function (a, k) {
          var cls = k < app.actionIndex ? 'is-done' : k === app.actionIndex ? 'is-current' : '';
          return '<li class="' + cls + '"' + (k === app.actionIndex ? ' aria-current="true"' : '') + '>' +
            '<span class="al-num">' + (k < app.actionIndex ? icon('check', 12) : (k + 1)) + '</span>' + esc(a.label) + '</li>';
        }).join('') + '</ol>'
      : '';
    var needed = (app.mode === 'train' && !pending)
      ? '<div class="needed"><div class="needed-label">المطلوب الآن</div><div class="needed-text">' + esc(step.actionText || step.instruction) + '</div>' + checklist + '</div>'
      : checklist;
    panel.innerHTML =
      '<div class="panel-head">' + icon('bulb', 16) + '<span>لماذا هذه الخطوة؟ وأثرها</span>' +
        (pending ? '<span class="chip chip-warn">' + icon('warning', 12) + 'قيد التطوير</span>' : '') +
      '</div>' +
      '<div class="panel-chips">' +
        '<span class="chip chip-stage">' + esc(step.stage) + '</span>' +
        actionChip(step) +
        (step.role ? '<span class="chip chip-role">' + icon('users', 12) + esc(step.role) + '</span>' : '') +
        (app.scenario.baseUrl ? '<button class="btn btn-link panel-open" type="button" data-open-step>' + icon('external', 12) + 'افتح في سفير</button>' : '') +
      '</div>' +
      needed +
      '<div class="panel-section"><div class="label">لماذا هذه الخطوة؟</div><div class="text">' + esc(step.why || '—') + '</div></div>' +
      (step.impact ? '<div class="panel-divider"></div><div class="panel-section impact"><div class="label">الأثر في النظام</div><div class="text">' + esc(step.impact) + '</div></div>' : '') +
      (pending ? '<div class="pending-block">هذه الخطوة قيد التطوير في سفير — تُعرض للتوضيح ولا تُحتسب في دقة التدريب.</div>' : '');
    var open = panel.querySelector('[data-open-step]');
    if (open) open.addEventListener('click', function () { openInSafeer(step); });
  }

  function openInSafeer(step) {
    if (!app.scenario || !step) return;
    var a = document.createElement('a');
    a.href = app.scenario.baseUrl + step.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function renderStepBase(i) {
    if (!app.scenario) return;
    i = clamp(i, 0, app.scenario.steps.length - 1);
    app.index = i;
    var step = actionView(app.scenario.steps[i], 0);
    app.currentStep = step;
    app.actionIndex = 0;
    app.revealed = false;
    app.stepResolved = false;
    app.attempts = 0;
    app.stepAttempts = 0;
    app.stepAssisted = false;
    app.hintOffered = false;
    clearStageFx();
    renderTimeline();
    renderPanel();
    renderStageImage(step);
    updateControls();
    announce('الخطوة ' + (i + 1) + ' من ' + app.scenario.steps.length + ': ' + step.title + '. المطلوب: ' + step.instruction + '.');
  }

  /* ------------------------------------------------------------------ */
  /* 11) شريط التحكم                                                     */
  /* ------------------------------------------------------------------ */
  function renderControls() {
    var box = $('#controls');
    if (!box || !app.scenario) return;
    var N = app.scenario.steps.length;

    if (app.mode === 'auto') {
      box.innerHTML =
        '<div class="progress-row">' +
          '<span id="progressText"></span>' +
          '<div class="progress-track" id="progressTrack" role="progressbar" aria-valuemin="1" aria-valuemax="' + N + '" aria-label="تقدّم العرض">' +
            '<div class="progress-fill" id="progressFill"></div>' +
            '<button class="progress-hit" type="button" id="progressHit" aria-label="التنقل عبر شريط التقدّم"></button>' +
            '<div id="progressMarkers"></div>' +
          '</div>' +
          '<span class="progress-pct" id="progressPct"></span>' +
        '</div>' +
        '<div class="controls-row">' +
          '<span class="focus-step" id="focusStep"></span>' +
          '<button class="btn btn-ghost" type="button" id="prevBtn">' + icon('chevronRight') + 'السابق</button>' +
          '<button class="btn btn-primary" type="button" id="playBtn" style="min-width:116px"></button>' +
          '<button class="btn btn-ghost" type="button" id="nextBtn">التالي' + icon('chevronLeft') + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="restartBtn" aria-label="إعادة من البداية" title="إعادة من البداية (Home)">' + icon('restart', 18) + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="sidebarBtn" aria-pressed="false" title="إخفاء الخطوات">' + icon('sidebar', 18) + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="focusBtn" aria-pressed="false" title="ملء الشاشة">' + icon('maximize', 18) + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="explainBtn" hidden title="لماذا هذه الخطوة؟" aria-expanded="false">' + icon('bulb', 18) + '</button>' +
          '<button class="toggle" type="button" id="autoContinueBtn" aria-pressed="true" title="متابعة الانتقال بين الخطوات تلقائياً">' +
            '<span>متابعة تلقائية</span><span class="state">مفعّلة</span>' +
          '</button>' +
          '<div class="speed"><span>السرعة</span><div class="seg" id="speedSeg">' +
            [0.75, 1, 1.5].map(function (s) {
              return '<button type="button" data-speed="' + s + '" class="' + (app.speed === s ? 'is-active' : '') + '" aria-pressed="' + (app.speed === s) + '">' + s + '×</button>';
            }).join('') +
          '</div></div>' +
        '</div>';

      $('#prevBtn').addEventListener('click', prevStep);
      $('#nextBtn').addEventListener('click', nextStep);
      $('#playBtn').addEventListener('click', togglePlay);
      $('#restartBtn').addEventListener('click', function () { goTo(0, { forcePlay: true }); });
      $('#sidebarBtn').addEventListener('click', toggleSidebar);
      $('#focusBtn').addEventListener('click', toggleFocusMode);
      $('#autoContinueBtn').addEventListener('click', toggleAutoContinue);
      $('#progressHit').addEventListener('click', onProgressClick);
      $$('#speedSeg [data-speed]').forEach(function (b) {
        b.addEventListener('click', function () { setSpeed(Number(b.dataset.speed)); });
      });
    } else {
      box.innerHTML =
        '<div class="progress-row">' +
          '<span id="progressText"></span>' +
          '<div class="progress-segments" id="progressSegments" role="progressbar" aria-valuemin="1" aria-valuemax="' + N + '" aria-label="تقدّم التدريب"></div>' +
        '</div>' +
        '<div class="controls-row">' +
          '<span class="focus-step" id="focusStep"></span>' +
          '<button class="btn btn-ghost" type="button" id="resetTrainBtn">' + icon('restart') + 'إعادة التدريب</button>' +
          '<button class="btn btn-warn" type="button" id="revealBtn" hidden>' + icon('eye') + 'أظهر الإجابة</button>' +
          '<button class="btn btn-primary" type="button" id="skipBtn" hidden>' + icon('skip') + 'تخطَّ الخطوة</button>' +
          '<button class="btn btn-ghost" type="button" id="nextTrainBtn">التالي' + icon('chevronLeft') + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="sidebarBtn" aria-pressed="false" title="إخفاء الخطوات">' + icon('sidebar', 18) + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="focusBtn" aria-pressed="false" title="ملء الشاشة">' + icon('maximize', 18) + '</button>' +
          '<button class="btn btn-ghost icon-btn" type="button" id="explainBtn" hidden title="لماذا هذه الخطوة؟" aria-expanded="false">' + icon('bulb', 18) + '</button>' +
          '<div class="stats">' +
            '<span class="stat-chip">الدقة <b id="accVal">—</b></span>' +
            '<span class="stat-chip">المكتمل <b id="compVal">0/0</b></span>' +
          '</div>' +
        '</div>';

      $('#resetTrainBtn').addEventListener('click', function () { startScenario(app.scenario.id, 'train'); });
      $('#revealBtn').addEventListener('click', revealAnswer);
      $('#skipBtn').addEventListener('click', skipPending);
      $('#nextTrainBtn').addEventListener('click', nextStep);
      $('#sidebarBtn').addEventListener('click', toggleSidebar);
      $('#focusBtn').addEventListener('click', toggleFocusMode);
    }
    var explainBtn = $('#explainBtn');
    if (explainBtn) explainBtn.addEventListener('click', toggleInlinePanel);
    updateControls();
  }

  function updateControls() {
    if (!app.scenario) return;
    var N = app.scenario.steps.length;
    var n = app.index + 1;
    var pt = $('#progressText');
    if (pt) pt.textContent = 'الخطوة ' + n + ' من ' + N;
    var fstep = $('#focusStep');
    if (fstep) fstep.textContent = 'الخطوة ' + n + ' من ' + N;
    var root = $('#player');
    if (root) root.classList.toggle('is-paused', !!app.paused);

    var sideBtn = $('#sidebarBtn');
    if (sideBtn) {
      sideBtn.setAttribute('aria-pressed', String(app.sideHidden));
      sideBtn.setAttribute('aria-label', app.sideHidden ? 'إظهار الخطوات' : 'إخفاء الخطوات');
      sideBtn.title = app.sideHidden ? 'إظهار الخطوات' : 'إخفاء الخطوات';
    }
    var focusBtn = $('#focusBtn');
    if (focusBtn) {
      focusBtn.setAttribute('aria-pressed', String(app.focusMode));
      focusBtn.setAttribute('aria-label', app.focusMode ? 'الخروج من ملء الشاشة' : 'ملء الشاشة');
      focusBtn.title = app.focusMode ? 'الخروج من ملء الشاشة (Esc)' : 'ملء الشاشة';
    }
    var acBtn = $('#autoContinueBtn');
    if (acBtn) {
      acBtn.setAttribute('aria-pressed', String(app.autoContinue));
      var acState = acBtn.querySelector('.state');
      if (acState) acState.textContent = app.autoContinue ? 'مفعّلة' : 'موقوفة';
    }
    var inline = $('#inlinePanel');
    if (inline) inline.hidden = !(app.sideHidden && app.inlineOpen);
    var explain = $('#explainBtn');
    if (explain) {
      explain.hidden = !app.sideHidden;
      explain.setAttribute('aria-expanded', String(app.inlineOpen));
    }

    if (app.mode === 'auto') {
      var pct = N ? Math.round((n / N) * 100) : 0;
      var fill = $('#progressFill');
      if (fill) fill.style.width = pct + '%';
      var pctEl = $('#progressPct');
      if (pctEl) pctEl.textContent = pct + '%';
      var track = $('#progressTrack');
      if (track) {
        track.setAttribute('aria-valuenow', String(n));
        track.setAttribute('aria-valuetext', 'الخطوة ' + n + ' من ' + N);
      }
      var markers = $('#progressMarkers');
      if (markers) {
        var mhtml = '';
        for (var i = 1; i < N; i++) {
          mhtml += '<span class="progress-marker" style="inset-inline-start:' + ((i / N) * 100) + '%"></span>';
        }
        markers.innerHTML = mhtml;
      }
      var prev = $('#prevBtn'), next = $('#nextBtn'), pb = $('#playBtn');
      if (prev) prev.disabled = app.index === 0;
      if (next) next.disabled = app.index === N - 1;
      if (pb) {
        pb.innerHTML = app.paused
          ? icon('play') + '<span>تشغيل</span>'
          : icon('pause') + '<span>إيقاف مؤقت</span>';
        pb.setAttribute('aria-pressed', String(!app.paused));
      }
    } else {
      var seg = $('#progressSegments');
      if (seg) {
        seg.innerHTML = app.scenario.steps.map(function (s, i) {
          var r = app.results.get(s.n);
          var skipped = !!(r && r.skipped);
          var done = !!(r && r.done) && !skipped;
          var pending = s.flag === 'pending-dev';
          var cls = 'seg-step';
          if (done && r.assisted) cls += ' is-assisted';
          else if (done) cls += ' is-done';
          else if (r && r.passed) cls += ' is-passed';
          else if (i === app.index) cls += ' is-current';
          else if (pending) cls += ' is-pending';
          return '<span class="' + cls + '" style="width:' + (100 / N) + '%" title="الخطوة ' + s.n + ': ' + esc(s.title) + '"></span>';
        }).join('');
        seg.setAttribute('aria-valuenow', String(n));
        seg.setAttribute('aria-valuetext', 'الخطوة ' + n + ' من ' + N);
      }
      var stats = trainStats();
      var acc = $('#accVal');
      if (acc) acc.textContent = stats.attempted === 0 ? '—' : stats.accuracy + '%';
      var chip = acc ? acc.closest('.stat-chip') : null;
      if (chip) chip.classList.toggle('is-perfect', stats.accuracy === 100 && stats.completed > 0);
      var comp = $('#compVal');
      if (comp) comp.textContent = stats.completed + '/' + stats.total;

      var reveal = $('#revealBtn');
      if (reveal) {
        var show = (app.attempts >= 2 || app.hintOffered) && !app.revealed && !app.stepResolved &&
          app.currentStep && app.currentStep.flag !== 'pending-dev';
        reveal.hidden = !show;
      }
      var skip = $('#skipBtn');
      if (skip) skip.hidden = !(app.currentStep && app.currentStep.flag === 'pending-dev' && !app.stepResolved);
      var nextTrain = $('#nextTrainBtn');
      if (nextTrain) nextTrain.disabled = app.index === N - 1;
    }
  }

  function onProgressClick(e) {
    if (app.mode !== 'auto') return;
    var track = $('#progressTrack');
    if (!track) return;
    var rect = track.getBoundingClientRect();
    var fraction = clamp((rect.right - e.clientX) / rect.width, 0, 1);
    var N = app.scenario.steps.length;
    goTo(clamp(Math.floor(fraction * N), 0, N - 1), { forcePlay: true });
  }

  function setSpeed(s) {
    app.speed = s;
    clock.setSpeed(s);
    $$('#speedSeg [data-speed]').forEach(function (b) {
      var on = Number(b.dataset.speed) === s;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  /* ------------------------------------------------------------------ */
  /* 12) العرض التلقائي                                                  */
  /* ------------------------------------------------------------------ */
  async function runAutoFrom(start) {
    if (!app.scenario) return;
    var id = ++runId;
    clock.resume();
    app.mode = 'auto';
    app.paused = false;
    app.playing = true;
    app.loopActive = true;
    app.sessionDone = false;
    updateControls();

    var list = app.scenario.steps;
    for (var i = start; i < list.length; i++) {
      if (id !== runId) return;
      renderStepBase(i);
      await stageLoaded();
      if (id !== runId) return;
      sizeStage();
      await playStepVisuals(list[i], id);
      if (id !== runId) return;
      // مفتاح «متابعة تلقائية»: يوقف الانتقال بين الخطوات فقط، لا حركة داخل الخطوة
      if (i < list.length - 1) {
        while (!app.autoContinue) {
          if (id !== runId) return;
          await clock.wait(200);
        }
      }
    }
    if (id !== runId) return;
    await clock.wait(600);
    if (id !== runId) return;
    app.loopActive = false;
    finish(true);
  }

  async function playStepVisuals(step, id) {
    var ov = $('#stageOverlay');
    if (!ov) return;

    if (step.flag === 'pending-dev') {
      showHotspot(step, 'pending');
      showTooltip(step);
      // مدة أقصر للخطوة غير الجاهزة ثم انتقال تلقائي
      await clock.wait(1200);
      return;
    }

    var total = actionCount(step);
    for (var k = 0; k < total; k++) {
      if (k > 0) {
        setAction(k);
        await stageLoaded();
        if (id !== runId) return;
      }
      await playAction(app.currentStep, id, k === total - 1);
      if (id !== runId) return;
    }
  }

  async function playAction(step, id, isLast) {
    showCursor();
    await clock.wait(200);
    if (id !== runId) return;
    moveCursorToTarget(step);
    await clock.wait(700);
    if (id !== runId) return;
    await clock.wait(150);
    if (id !== runId) return;

    showHotspot(step, 'active');
    showTooltip(step);

    if (!isInput(step)) {
      pressCursor();
      await clock.wait(90);
      if (id !== runId) return;
      rippleAtTarget('click');
      await clock.wait(600);
      if (id !== runId) return;
    } else {
      await typeValue(step, id);
      if (id !== runId) return;
    }

    await clock.wait(isLast ? 2200 : 900);
    if (id === runId && !isLast && isInput(step)) showFilled(step, step.value);
  }

  async function typeValue(step, id) {
    var box = showTypeOverlay(step, { interactive: false });
    var typed = box ? box.querySelector('#typedText') : null;
    if (!typed) return;
    var text = step.value || '';
    if (reducedMotion.matches) {
      typed.textContent = text;
      await clock.wait(300);
      return;
    }
    var per = Math.min(70, 1600 / Math.max(1, text.length));
    for (var i = 1; i <= text.length; i++) {
      typed.textContent = text.slice(0, i);
      await clock.wait(per);
      if (id !== runId) return;
    }
    await clock.wait(300);
  }

  function togglePlay() {
    if (app.mode !== 'auto' || !app.scenario) return;
    if (app.sessionDone) { runAutoFrom(0); return; }
    if (app.paused) {
      app.paused = false;
      if (app.loopActive) clock.resume();
      else runAutoFrom(app.index);
    } else {
      app.paused = true;
      clock.suspend();
    }
    updateControls();
  }

  function toggleAutoContinue() {
    app.autoContinue = !app.autoContinue;
    updateControls();
    announce(app.autoContinue
      ? 'تم تشغيل المتابعة التلقائية بين الخطوات.'
      : 'تم إيقاف المتابعة التلقائية بين الخطوات — استخدم «التالي» للمتابعة.');
  }

  function toggleSidebar() {
    app.sideHidden = !app.sideHidden;
    var p = $('#player');
    if (p) p.classList.toggle('is-side-hidden', app.sideHidden);
    if (!app.sideHidden) app.inlineOpen = false;
    updateControls();
    setTimeout(sizeStage, 60);
  }

  function toggleInlinePanel() {
    app.inlineOpen = !app.inlineOpen;
    updateControls();
    setTimeout(sizeStage, 60);
  }

  function toggleFocusMode() {
    if (app.focusMode) { exitFocusMode(); return; }
    enterFocusMode();
  }

  function enterFocusMode() {
    // وضع التركيز (CSS) فعّال فورًا ومستقل عن نجاح Fullscreen API
    app.focusMode = true;
    var p = $('#player');
    if (p) p.classList.add('is-focus');
    updateControls();
    setTimeout(sizeStage, 40);

    // Fullscreen تحسينٌ اختياري: إن رُفض أو فشل يبقى وضع التركيز هو البديل
    var target = $('#app');
    if (!target || typeof target.requestFullscreen !== 'function') return;
    try {
      var pr = target.requestFullscreen();
      if (pr && typeof pr.then === 'function') {
        pr.then(function () {
          app.nativeFullscreen = true;
          app.fsEnteredAt = Date.now();
        }).catch(function () {
          app.nativeFullscreen = false;
        });
      } else {
        app.nativeFullscreen = true;
        app.fsEnteredAt = Date.now();
      }
    } catch (err) {
      app.nativeFullscreen = false;
    }
  }

  function exitFocusMode() {
    app.focusMode = false;
    app.nativeFullscreen = false;
    var p = $('#player');
    if (p) p.classList.remove('is-focus');
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        var ex = document.exitFullscreen();
        if (ex && ex.catch) ex.catch(function () {});
      } catch (err) { /* تجاهل */ }
    }
    updateControls();
    setTimeout(sizeStage, 40);
  }

  function goTo(i, opts) {
    opts = opts || {};
    if (app.mode !== 'auto' || !app.scenario) return;
    i = clamp(i, 0, app.scenario.steps.length - 1);
    var wasPaused = app.paused && !opts.forcePlay;
    cancelRun();
    app.paused = false;
    if (wasPaused) {
      app.paused = true;
      app.loopActive = false;
      renderStepBase(i);
      showStaticAutoStep();
      clock.suspend();
      updateControls();
    } else {
      runAutoFrom(i);
    }
  }

  function showStaticAutoStep() {
    var step = app.currentStep;
    if (!step) return;
    clearStageFx();
    if (step.flag === 'pending-dev') {
      showHotspot(step, 'pending');
      showTooltip(step);
      return;
    }
    showHotspot(step, 'active');
    showTooltip(step);
    showCursor();
    placeCursorAtTarget(step);
    if (isInput(step)) {
      var box = showTypeOverlay(step, { interactive: false });
      var typed = box ? box.querySelector('#typedText') : null;
      if (typed) typed.textContent = step.value;
    }
  }

  function prevStep() { if (app.mode === 'auto') goTo(app.index - 1); }
  function nextStep() {
    if (app.mode === 'auto') {
      if (app.index >= steps().length - 1) return;
      goTo(app.index + 1);
      return;
    }
    var step = app.currentStep;
    if (!step) return;
    if (step.flag === 'pending-dev' && !app.stepResolved) { skipPending(); return; }
    if (app.stepResolved) return;   // الانتقال جارٍ بالفعل
    if (app.revealed) { completeTrainingStep({ assisted: true }); return; }
    app.results.set(step.n, { done: false, passed: true, firstTry: false, assisted: false });
    toast('info', 'تم تمرير الخطوة دون إكمال.');
    renderTimeline();
    advanceTraining();
  }

  function advanceAutoNow() {
    if (app.mode !== 'auto' || !app.scenario) return;
    var next = app.index + 1;
    if (next < app.scenario.steps.length) goTo(next, { forcePlay: true });
    else { cancelRun(); finish(true); }
  }

  /* ------------------------------------------------------------------ */
  /* 13) التدريب                                                        */
  /* ------------------------------------------------------------------ */
  function showTrainingStep(i) {
    if (!app.scenario) return;
    renderStepBase(i);
    var step = app.currentStep;
    if (!step) return;
    if (step.flag === 'pending-dev') {
      updateControls();
      return;
    }
    if (isInput(step)) {
      showTypeOverlay(step, { interactive: true });
    }
    updateControls();
  }

  function focusTrainingTarget() {
    var input = $('#trainInput');
    if (input) { input.focus({ preventScroll: true }); return; }
    var frame = $('#stageFrame');
    if (frame) frame.focus({ preventScroll: true });
  }

  function onStageClick(e) {
    if (app.mode !== 'train' || app.sessionDone) return;
    var step = app.currentStep;
    if (!step || step.flag === 'pending-dev') return;

    var overlay = $('#stageOverlay');
    if (!overlay) return;
    var rect = overlay.getBoundingClientRect();
    var px = e.clientX - rect.left;
    var py = e.clientY - rect.top;
    var r = hotspotRect(step);
    var pad = 6;
    var inside = !!step.hotspot &&
      px >= r.x - pad && px <= r.x + r.w + pad &&
      py >= r.y - pad && py <= r.y + r.h + pad;

    if (app.revealed) {
      if (inside) completeTrainingStep({ assisted: true });
      return;
    }
    if (app.stepResolved) return;

    if (inside) {
      if (isInput(step)) {
        var input = $('#trainInput');
        if (input) input.focus();
        return;
      }
      completeTrainingStep({});
    } else {
      wrongAttempt({ x: px, y: py });
    }
  }

  function onStageKeydown(e) {
    if (e.key !== 'Enter') return;
    var step = app.currentStep;
    if (!step) return;
    var target = e.target;
    if (target && target.closest && target.closest('.hotspot')) return;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

    if (app.mode === 'auto') {
      e.preventDefault();
      advanceAutoNow();
      return;
    }
    if (app.sessionDone) return;
    if (step.flag === 'pending-dev') {
      e.preventDefault();
      skipPending();
      return;
    }
    if (app.revealed) {
      e.preventDefault();
      completeTrainingStep({ assisted: true });
      return;
    }
    if (!app.stepResolved) {
      // Enter لا يحدد موضعًا: لا يُحتسب خطأً ولا يكشف الهدف، بل يتيح «أظهر الإجابة» لمستخدم لوحة المفاتيح
      e.preventDefault();
      app.hintOffered = true;
      toast('info', 'انقر العنصر المطلوب على الشاشة، أو استخدم «أظهر الإجابة».');
      updateControls();
    }
  }

  function onHotspotActivate() {
    if (app.mode === 'auto') {
      advanceAutoNow();
      return;
    }
    if (app.mode === 'train' && app.revealed && !app.stepResolved) {
      completeTrainingStep({ assisted: true });
    }
  }

  function wrongAttempt(opts) {
    opts = opts || {};
    var step = app.currentStep;
    if (!step || step.flag === 'pending-dev' || app.stepResolved) return;
    app.attempts++;
    app.stepAttempts++;

    var overlay = $('#stageOverlay');
    if (overlay) {
      var r = hotspotRect(step);
      var px = typeof opts.x === 'number' ? opts.x : r.x + r.w / 2;
      var py = typeof opts.y === 'number' ? opts.y : r.y + r.h / 2;
      rippleAt(px, py, 'error');
      var mark = document.createElement('span');
      mark.className = 'error-mark';
      mark.textContent = '×';
      mark.style.left = px + 'px';
      mark.style.top = py + 'px';
      overlay.appendChild(mark);
      setTimeout(function () { mark.remove(); }, 900);
    }

    var msg = isInput(step)
      ? step.accept === 'any' ? 'هذا الحقل إلزامي — اكتب قيمة.' : 'القيمة غير مطابقة — المطلوب: «' + step.value + '».'
      : 'ليست النقطة الصحيحة — ابحث عن ' + describeTarget(step) + '.';
    if (step.hint) msg += ' تلميح: ' + step.hint;
    toast('warn', msg);
    announce(msg);
    updateControls();
  }

  function describeTarget(step) {
    if (step.label) return '«' + step.label + '»';
    var sel = step.selector || '';
    var parts = sel.split('›').map(function (p) { return p.trim(); });
    var last = parts[parts.length - 1] || '';
    var m = /^(\w+)\((.+)\)$/.exec(last);
    if (m) {
      var map = { row: 'الصف', cell: 'الخلية', button: 'زر', dialog: 'الحوار', field: 'حقل', chip: 'شريحة', interviewForm: 'نموذج المقابلة', cardHeader: 'ترويسة البطاقة' };
      return (map[m[1]] || 'العنصر') + ' «' + m[2] + '»';
    }
    if (last.charAt(0) === '#') return 'حقل الإدخال';
    if (last === 'cardHeader') return 'ترويسة البطاقة';
    return 'العنصر المميز';
  }

  function submitTypedValue() {
    var step = app.currentStep;
    if (!step || app.mode !== 'train' || app.stepResolved) return;
    var input = $('#trainInput');
    if (!input) return;
    var val = input.value;
    var box = input.closest('.type-overlay');
    if (valueMatches(step, val)) {
      if (box) box.classList.add('is-success');
      input.setAttribute('aria-invalid', 'false');
      completeTrainingStep({ assisted: app.revealed, value: val.trim() });
    } else {
      if (box) {
        box.classList.add('is-error');
        setTimeout(function () { box.classList.remove('is-error'); }, 600);
      }
      input.setAttribute('aria-invalid', 'true');
      wrongAttempt({});
      input.focus();
    }
  }

  function revealAnswer() {
    var step = app.currentStep;
    if (!step || step.flag === 'pending-dev' || app.revealed) return;
    app.revealed = true;
    app.stepAssisted = true;
    showHotspot(step, 'revealed');
    showTooltip(step, { revealed: true });
    if (isInput(step)) {
      var input = $('#trainInput');
      if (input) input.value = step.value;
    }
    toast('info', 'ظهرت الإجابة — نفّذ الخطوة لإكمالها.');
    announce('ظهرت الإجابة.');
    renderTimeline();
    updateControls();
    if (isInput(step)) {
      var field = $('#trainInput');
      if (field) field.focus({ preventScroll: true });
    }
  }

  function completeTrainingStep(opts) {
    opts = opts || {};
    var step = app.currentStep;
    if (!step || app.stepResolved) return;
    app.stepResolved = true;
    if (opts.assisted) app.stepAssisted = true;
    var more = app.actionIndex < actionCount(steps()[app.index]) - 1;
    if (!more) {
      var assisted = app.stepAssisted;
      app.results.set(step.n, { done: true, assisted: assisted, firstTry: !assisted && app.stepAttempts === 0 });
    }

    var hs = showHotspot(step, 'success');
    if (hs) {
      hs.removeAttribute('tabindex');
      hs.classList.remove('is-focusable');
    }
    var r = hotspotRect(step);
    rippleAt(r.x + r.w / 2, r.y + r.h / 2, 'success');
    toast('success', (isInput(step) ? 'إجابة صحيحة' : 'أحسنت') + (more ? ' — تابع بقية الخطوة.' : ' — إلى الخطوة التالية.'));
    announce('إجابة صحيحة.');
    renderTimeline();
    updateControls();

    var done = step;
    setTimeout(function () {
      if (app.currentStep !== done) return;
      if (!more) { advanceTraining(); return; }
      setAction(app.actionIndex + 1);
      if (isInput(done)) showFilled(done, opts.value || done.value);
      if (isInput(app.currentStep)) showTypeOverlay(app.currentStep, { interactive: true });
      focusTrainingTarget();
    }, 320);
  }

  function skipPending() {
    var step = app.currentStep;
    if (!step || step.flag !== 'pending-dev') return;
    app.results.set(step.n, { done: true, assisted: false, firstTry: false, skipped: true });
    toast('info', 'هذه الخطوة قيد التطوير — تم تخطيها.');
    renderTimeline();
    advanceTraining();
  }

  function advanceTraining() {
    if (app.mode !== 'train') return;
    var list = steps();
    for (var i = app.index + 1; i < list.length; i++) {
      if (!isStepHandled(list[i])) {
        showTrainingStep(i);
        focusTrainingTarget();
        return;
      }
    }
    finish(false);
  }

  function isStepHandled(step) {
    var r = app.results.get(step.n);
    return !!(r && (r.done || r.passed));
  }

  /* ------------------------------------------------------------------ */
  /* 14) الإكمال                                                        */
  /* ------------------------------------------------------------------ */
  function finish(isAuto) {
    if (app.sessionDone) return;
    app.sessionDone = true;
    app.playing = false;
    app.endedAt = Date.now();
    cancelRun();
    updateControls();
    showCompletion(isAuto);
  }

  function showCompletion(isAuto) {
    var overlay = $('#completion');
    var sc = app.scenario;
    if (!overlay || !sc) return;
    var stats = trainStats();
    var time = fmtTime(elapsedSeconds());
    var pending = pendingSteps(sc).length;
    var perfect = !isAuto && stats.accuracy === 100 && stats.completed === stats.total && stats.total > 0;
    var title = isAuto ? 'اكتمل العرض' : (perfect ? 'إتقان كامل!' : 'أتممت التدريب');

    var cells = isAuto
      ? '<div class="stat-cell"><div class="lbl">الخطوات</div><div class="val">' + sc.steps.length + '/' + sc.steps.length + '</div></div>' +
        '<div class="stat-cell"><div class="lbl">الزمن</div><div class="val">' + time + '</div></div>'
      : '<div class="stat-cell"><div class="lbl">الدقة</div><div class="val">' + stats.accuracy + '%</div></div>' +
        '<div class="stat-cell"><div class="lbl">الخطوات</div><div class="val">' + stats.completed + '/' + stats.total + '</div></div>' +
        '<div class="stat-cell"><div class="lbl">الزمن</div><div class="val">' + time + '</div></div>';

    overlay.innerHTML =
      '<div class="completion-card" role="dialog" aria-modal="true" aria-labelledby="completeTitle" aria-describedby="completeSub">' +
        '<div class="medal">' + icon('circleCheck', 24) + '</div>' +
        '<h2 id="completeTitle">' + title + '</h2>' +
        '<p class="sub" id="completeSub">' + esc(sc.title) + '</p>' +
        '<div class="stat-grid' + (isAuto ? ' is-two' : '') + '">' + cells + '</div>' +
        (!isAuto ? '<p class="completion-hint">الدقة = نسبة الخطوات المنجزة من أول محاولة.</p>' : '') +
        (!isAuto && pending ? '<div class="completion-note">' + icon('warning', 14) + '<span>' + esc(pendingCountNote(pending)) + '</span></div>' : '') +
        '<div class="completion-actions">' +
          '<button class="btn btn-primary" type="button" id="completePrimary">' + icon('restart') + (isAuto ? 'أعد العرض' : 'إعادة المحاولة') + '</button>' +
          '<button class="btn btn-secondary" type="button" id="completeSecondary">' + (isAuto ? 'جرّب التدريب' : 'العودة إلى المكتبة') + '</button>' +
        '</div>' +
        '<div class="completion-links">' +
          (isAuto
            ? '<button class="btn btn-link" type="button" id="completeLibrary">العودة إلى المكتبة</button>'
            : '<button class="btn btn-link" type="button" id="completeAuto">شاهد العرض التلقائي</button>') +
          (sc.baseUrl ? '<a class="btn btn-link" href="' + esc(sc.baseUrl + '/ar') + '" target="_blank" rel="noopener noreferrer">افتح في سفير ' + icon('external', 12) + '</a>' : '') +
        '</div>' +
      '</div>';
    overlay.hidden = false;
    overlay.onclick = function (e) { if (e.target === overlay) hideCompletion(); };
    overlay.onkeydown = trapFocus;

    $('#completePrimary').addEventListener('click', function () {
      hideCompletion();
      startScenario(sc.id, isAuto ? 'auto' : 'train');
    });
    $('#completeSecondary').addEventListener('click', function () {
      if (isAuto) { hideCompletion(); startScenario(sc.id, 'train'); }
      else goLibrary();
    });
    var libBtn = $('#completeLibrary');
    if (libBtn) libBtn.addEventListener('click', goLibrary);
    var autoBtn = $('#completeAuto');
    if (autoBtn) autoBtn.addEventListener('click', function () { hideCompletion(); startScenario(sc.id, 'auto'); });

    setTimeout(function () { var p = $('#completePrimary'); if (p) p.focus(); }, 30);
  }

  function hideCompletion() {
    var overlay = $('#completion');
    if (!overlay) return;
    overlay.hidden = true;
    overlay.innerHTML = '';
    overlay.onclick = null;
    overlay.onkeydown = null;
  }

  function trapFocus(e) {
    if (e.key !== 'Tab') return;
    var overlay = $('#completion');
    if (!overlay) return;
    var focusables = $$('button, a[href], [tabindex]:not([tabindex="-1"])', overlay).filter(function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 15) لوحة المفاتيح والتحجيم                                          */
  /* ------------------------------------------------------------------ */
  document.addEventListener('keydown', function (e) {
    if (app.view !== 'player') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      var comp = $('#completion');
      if (comp && !comp.hidden) { goLibrary(); return; }
      if (app.focusMode) { exitFocusMode(); return; }
      goLibrary();
      return;
    }
    if (app.sessionDone) return;
    var tag = (e.target.tagName || '').toLowerCase();
    var inField = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (app.mode !== 'auto' || inField) return;

    var onControl = e.target.closest && e.target.closest('button, a, input, [role="button"]');
    if (e.key === ' ') {
      if (onControl) return;
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(app.index + 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(app.index - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goTo(0, { forcePlay: true });
    }
  });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (app.view !== 'player') return;
      sizeStage();
      var step = app.currentStep;
      if (!step) return;
      if ($('#stageOverlay .tooltip')) positionTooltip(step);
      if ($('#stageOverlay .type-overlay')) positionTypeOverlay(step);
    }, 80);
  });

  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement) {
      app.nativeFullscreen = true;
      if (!app.fsEnteredAt) app.fsEnteredAt = Date.now();
      return;
    }
    if (!app.nativeFullscreen) return;
    app.nativeFullscreen = false;
    // خروج فوري بعد الدخول = رفض فعلي من المتصفح: لا نكسر وضع التركيز البديل
    if (Date.now() - (app.fsEnteredAt || 0) < 400) return;
    // خروج المستخدم من Fullscreen (Esc في المتصفح) → الخروج من وضع التركيز أيضًا
    app.focusMode = false;
    var p = $('#player');
    if (p) p.classList.remove('is-focus');
    updateControls();
    setTimeout(sizeStage, 40);
  });

  /* ------------------------------------------------------------------ */
  /* 16) الإقلاع                                                        */
  /* ------------------------------------------------------------------ */
  renderLibrary();

  /* رابط مباشر إلى خطوة: index.html#play=SC-HR-01&mode=train&step=3 (يستخدمه الاستوديو للمعاينة) */
  var link = new URLSearchParams(location.hash.slice(1));
  if (byId.has(link.get('play'))) {
    var mode = link.get('mode') === 'train' ? 'train' : 'auto';
    var at = clamp((parseInt(link.get('step'), 10) || 1) - 1, 0, byId.get(link.get('play')).steps.length - 1);
    startScenario(link.get('play'), mode);
    if (at > 0 && mode === 'train') { showTrainingStep(at); focusTrainingTarget(); }
    else if (at > 0) goTo(at, { forcePlay: true });
  }
})();
