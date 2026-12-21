/* ============================================================
   GameVault — Insights
   Reports:
   1) Game Play Report
   2) Most Played Games
   3) Best Year Gaming
   ============================================================ */
(function () {
  'use strict';
  if (window.__gvInsightsLoaded) return;
  window.__gvInsightsLoaded = true;

  var LS = window.localStorage;
  var K = {
    user: 'gameVault_userGames_v1',
    ov: 'gameVault_fieldOverrides_v1',
    del: 'mostafa_pc_deleted_games_v1',
    dates: 'gameVault_dateRecords_v4',
    lang: 'gameVault_lang_v1',
    bestYear: 'gameVault_bestYearGaming_v1'
  };
  function lj(k, f) { try { var v = JSON.parse(LS.getItem(k)); return v == null ? f : v; } catch (e) { return f; } }
  function L() { return LS.getItem(K.lang) === 'ar' ? 'ar' : 'en'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function dig(s) { return L() === 'ar' ? String(s).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; }) : String(s); }
  function norm(s) { return String(s || '').replace(/[\u00A0\u2000-\u200B]/g, ' ').replace(/[ًٌٍَُِّْـ]/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('ar'); }
  var ISO = /^\d{4}-\d{2}-\d{2}/;
  function validDate(v) { return typeof v === 'string' && ISO.test(v) ? v.slice(0, 10) : null; }

  var T = {
    tab: ['Insights', 'التحليلات'],
    playReport: ['Game Play Report', 'تقرير اللعب'],
    playSub: ['Search the library, pick a game, and see its series, play count and last play.', 'ابحث في المكتبة، اختر لعبة وشاهد السلسلة وعدد مرات اللعب وآخر لعب.'],
    mostPlayed: ['Most Played Games', 'أكثر الألعاب لعبًا'],
    bestYear: ['Best Year Gaming', 'أفضل سنة لعب'],
    bestYearSub: ['Select the games you actually played. The year with the highest number of selected games wins.', 'حدد الألعاب التي لعبتها فعليًا. السنة التي تحتوي على أكبر عدد من الألعاب المحددة تفوز.'],
    ph: ['Search by game name...', 'ابحث باسم اللعبة...'],
    game: ['Game', 'اللعبة'], series: ['Series', 'السلسلة'], plays: ['Times played', 'عدد مرات اللعب'],
    last: ['Last played (end date)', 'آخر مرة لُعبت (تاريخ النهاية)'],
    solo: ['Standalone (no series)', 'بدون سلسلة (مستقلة)'],
    never: ['Never played', 'لم تُلعب بعد'],
    now: ['Playing now', 'قيد اللعب حاليًا'], since: ['started', 'بدأت في'],
    noend: ['No end date recorded', 'لا يوجد تاريخ نهاية مسجّل'],
    today: ['today', 'اليوم'], ago: ['ago', 'مضت'], day: ['day', 'يوم'], days: ['days', 'يوم'],
    order: ['Order', 'الترتيب'], desc: ['Most played first', 'الأكثر لعبًا أولًا (تنازلي)'], asc: ['Least played first', 'الأقل لعبًا أولًا (تصاعدي)'],
    played_n: ['Games played', 'ألعاب تم لعبها'], total_plays: ['Total plays', 'إجمالي مرات اللعب'],
    col_game: ['Game', 'اللعبة'], col_plays: ['Times played', 'عدد مرات اللعب'], col_last: ['Last played', 'آخر لعب'],
    more: ['Show more', 'عرض المزيد'], shown: ['Showing', 'المعروض'], of: ['of', 'من'],
    top_note: ['Only games with at least one play record are listed. Ties are ordered by most recent play.', 'تظهر الألعاب التي لها سجل لعب واحد على الأقل. عند التعادل يتم الترتيب حسب أحدث لعب.'],
    hint: ['Start typing a game name to see matches.', 'اكتب اسم لعبة لتظهر لك الألعاب المشابهة.'],
    selected: ['Selected', 'المحدد'],
    games: ['games', 'ألعاب'],
    best: ['Best Year', 'أفضل سنة'],
    tied: ['Tie', 'تعادل'],
    noSelection: ['Select games from the years below to calculate your Best Year.', 'حدد الألعاب من السنوات بالأسفل لحساب أفضل سنة.'],
    reset: ['Reset selections', 'إلغاء كل التحديدات'],
    allGames: ['games in this year', 'ألعاب في هذه السنة'],
    checkHint: ['Check each game you played. You can collapse or expand any year.', 'ضع علامة أمام كل لعبة لعبتها. يمكنك طي أو فتح أي سنة.'],
    gameRating: ['Game Rating', 'تقييم الألعاب'],
    ratingSub: ['By default only games you finished at least once in Game Dates are listed, grouped by release year. Press Edit, score each aspect out of 5, then Save: the Total (out of 10) sets the rating label in the Library and Reports. Pick the Game of the Year with the trophy.', 'افتراضيًا تظهر فقط الألعاب التي أنهيتها مرة واحدة على الأقل في تبويب التواريخ، مقسمة حسب سنة الإصدار. اضغط تعديل وقيّم كل جانب من 5 ثم احفظ: المجموع (من 10) يحدد التصنيف في المكتبة والتقارير. اختر لعبة السنة بالكأس.'],
    inspireNote: ['Total = average of the 7 aspects × 2, plus the Inspire number added in full (max 10).', 'المجموع = متوسط الجوانب السبعة × 2، ثم يُضاف رقم Inspire كاملًا (بحد أقصى 10).'],
    inspireTip: ['Added in full to the Total', 'يُضاف كاملًا إلى المجموع'],
    includeNP: ['Include games not played yet', 'تضمين الألعاب التي لم تُلعب بعد'],
    notPlayed: ['Not played yet', 'لم تُلعب بعد'],
    ratingNoApi: ['Rating tools are not ready yet. Reload the page.', 'أدوات التقييم غير جاهزة بعد. أعد تحميل الصفحة.'],
    ratingNone: ['No played games found.', 'لا توجد ألعاب تم لعبها.'],
    nothingMatch: ['No games match your search.', 'لا توجد ألعاب مطابقة للبحث.'],
    colNostalgic: ['Nostalgic', 'حنين'], colGoty: ['Game of the Year', 'لعبة السنة'],
    pickGoty: ['Pick as Game of the Year', 'اختيار لعبة السنة'],
    rated: ['rated', 'مقيّمة'], games: ['games', 'لعبة'],
    search: ['Search a game…', 'ابحث عن لعبة…'],
    sortBy: ['Sort', 'ترتيب'], sDate: ['Release date', 'تاريخ الإصدار'], sName: ['Name', 'الاسم'], sRating: ['Rating', 'التقييم'],
    includeNC: ['Include Not Completed / Postponed games', 'تضمين الألعاب غير المكتملة / المؤجلة'],
    notCompleted: ['Not completed', 'غير مكتملة'], playingNow: ['Playing now', 'قيد اللعب'],
    expandAll: ['Expand all', 'فتح الكل'], collapseAll: ['Collapse all', 'طي الكل'],
    edit: ['Edit', 'تعديل'], save: ['Save', 'حفظ'], cancel: ['Cancel', 'إلغاء'],
    editing: ['Editing…', 'وضع التعديل…'], unsaved: ['{n} unsaved change(s)', '{n} تغيير غير محفوظ'],
    saved: ['Saved ✓ ({n})', 'تم الحفظ ✓ ({n})'], nothingToSave: ['Nothing changed.', 'لا يوجد تغيير.'],
    confirmCancel: ['Discard all unsaved changes?', 'تجاهل كل التغييرات غير المحفوظة؟']
  };
  var V_NAMES = {
    'Legendary': ['Legendary', 'أسطورية'], 'Epic-9': ['Epic', 'ملحمية'], 'NOSTALGIC': ['Nostalgic', 'حنين للماضي'],
    'Great': ['Great', 'رائعة'], 'Very-Good': ['Very Good', 'جيدة جدًا'], 'Good': ['Good', 'جيدة'],
    'Not-Bad': ['Not Bad', 'مقبولة'], 'Bad': ['Bad', 'سيئة']
  };
  var V_CLASS = { 'Legendary': 'legendary', 'Epic-9': 'epic', 'NOSTALGIC': 'nostalgic', 'Great': 'great', 'Very-Good': 'very-good', 'Good': 'good', 'Not-Bad': 'not-bad', 'Bad': 'bad' };
  var TROPHY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>';
  function vBadge(v) {
    if (!v || !V_NAMES[v]) return '<span class="gvi-v gvi-v-none">—</span>';
    return '<span class="gvi-v gvi-v-' + V_CLASS[v] + '">' + esc(V_NAMES[v][L() === 'ar' ? 1 : 0]) + '</span>';
  }
  function t(k) { var v = T[k]; return v ? v[L() === 'ar' ? 1 : 0] : k; }

  function build() {
    var GD = window.GameVaultData || {};
    var del = {}; lj(K.del, []).forEach(function (i) { del[Number(i)] = 1; });
    var ov = lj(K.ov, {});
    var games = (GD.games || []).concat(lj(K.user, [])).filter(function (g) {
      return !del[Number(g.id)];
    }).map(function (g) { return Object.assign({}, g, ov[g.id] || {}); });
    var recs = lj(K.dates, null);
    if (!Array.isArray(recs)) recs = GD.playLogs || [];
    return { games: games, recs: recs };
  }

  function stats(g, D) {
    var key = norm(g.name), rows = D.recs.filter(function (r) {
      return r && ((r.gameId != null && Number(r.gameId) === Number(g.id)) || (key && norm(r.name) === key));
    });
    var last = null, open = null;
    rows.forEach(function (r) {
      var e = validDate(r.end);
      if (e && (!last || e > last)) last = e;
      if (!e && r.start && String(r.end || '') !== 'Postponed') {
        var s = validDate(r.start);
        if (s && (!open || s > open)) open = s;
      }
    });
    var ge = validDate(g.endDate);
    if (ge && (!last || ge > last)) last = ge;
    return { count: rows.length, last: last, open: open };
  }

  function daysAgo(iso) {
    var d = new Date(iso + 'T00:00:00'); if (isNaN(d)) return null;
    var n = new Date();
    return Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - d) / 864e5);
  }

  var D = { games: [], recs: [] }, root = null, navBtn = null;
  var input = null, sugg = null, out = null, current = [], active = -1;
  var topDir = 'desc', topLimit = 25, reportTab = 'top';

  function labelNav() {
    if (!navBtn) return;
    var l = navBtn.querySelector('.tab-label'); if (l) l.textContent = t('tab');
  }
  function isActive() { return root && root.classList.contains('active'); }

  function splitQuery(raw) {
    var i = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('،'));
    return { prefix: i >= 0 ? raw.slice(0, i + 1) + ' ' : '', q: (i >= 0 ? raw.slice(i + 1) : raw).replace(/^\s+/, '').toLowerCase() };
  }
  function matches(q) {
    var m = D.games.filter(function (g) { return (g.name || '').toLowerCase().indexOf(q) === 0; });
    if (!m.length) m = D.games.filter(function (g) { return (g.name || '').toLowerCase().indexOf(q) >= 0; });
    var seen = {}, out = [];
    m.forEach(function (g) { if (!seen[g.name]) { seen[g.name] = 1; out.push(g); } });
    return out;
  }

  function showSugg() {
    D = build(); active = -1;
    var sq = splitQuery(input.value);
    if (!sq.q) { current = []; sugg.classList.remove('open'); return; }
    current = matches(sq.q);
    if (!current.length) { sugg.classList.remove('open'); return; }
    sugg.innerHTML = current.map(function (g, i) {
      var label = String(g.name), idx = label.toLowerCase().indexOf(sq.q);
      var hl = idx >= 0 ? esc(label.slice(0, idx)) + '<b>' + esc(label.slice(idx, idx + sq.q.length)) + '</b>' + esc(label.slice(idx + sq.q.length)) : esc(label);
      return '<div class="sugg-item" data-i="' + i + '"><img class="sugg-thumb" src="assets/covers/' + esc(g.id) + '.jpg" onerror="this.style.visibility=\'hidden\'" alt=""><span style="flex:1">' + hl + '</span><span class="s-meta">' + esc(g.year || '') + ' · ' + esc(g.hdd || '') + '</span></div>';
    }).join('');
    sugg.classList.add('open');
  }

  function lastText(s) {
    if (s.last) {
      var a = daysAgo(s.last), rel = a == null ? '' : (a <= 0 ? t('today') : (L() === 'ar' ? t('ago') + ' ' + dig(a) + ' ' + (a === 1 ? t('day') : t('days')) : dig(a) + ' ' + (a === 1 ? t('day') : t('days')) + ' ' + t('ago')));
      return esc(dig(s.last)) + (rel ? '<small class="gvi-rel">' + esc(rel) + '</small>' : '');
    }
    if (s.open) return esc(t('now')) + '<small class="gvi-rel">' + esc(t('since')) + ' ' + esc(dig(s.open)) + '</small>';
    return esc(s.count ? t('noend') : t('never'));
  }

  function row(k, v) {
    return '<div class="gvi-kpi"><span>' + esc(t(k)) + '</span><b>' + v + '</b></div>';
  }

  function pick(g) {
    if (!g) return;
    var sq = splitQuery(input.value); input.value = sq.prefix + g.name; sugg.classList.remove('open');
    D = build();
    var fresh = D.games.filter(function (x) { return Number(x.id) === Number(g.id); })[0] || g;
    var s = stats(fresh, D);
    var series = (!fresh.series || fresh.series === 'SOLO') ? t('solo') : fresh.series;
    out.innerHTML = '<div class="gvi-card"><img class="gvi-cover" src="assets/covers/' + esc(fresh.id) + '.jpg" onerror="this.style.display=\'none\'" alt="">' +
      '<div class="gvi-card-body"><h3 class="gvi-gname">' + esc(fresh.name) + '</h3><div class="gvi-kpis">' +
      row('series', esc(series)) + row('plays', esc(dig(s.count))) + row('last', lastText(s)) + '</div></div></div>';
  }

  function renderTop() {
    var el = root && root.querySelector('#gvi-top'); if (!el) return;
    D = build();
    var seen = {}, rows = [];
    D.games.forEach(function (g) {
      var k = norm(g.name); if (seen[k]) return; seen[k] = 1;
      var st = stats(g, D); if (st.count > 0) rows.push({ g: g, s: st });
    });
    rows.sort(function (a, b) {
      var d = topDir === 'asc' ? a.s.count - b.s.count : b.s.count - a.s.count;
      if (d) return d;
      var la = a.s.last || '', lb = b.s.last || '';
      if (la !== lb) return la < lb ? 1 : -1;
      return String(a.g.name).localeCompare(String(b.g.name));
    });
    var maxC = rows.reduce(function (m, r) { return Math.max(m, r.s.count); }, 1);
    var total = rows.reduce(function (m, r) { return m + r.s.count; }, 0);
    var shown = rows.slice(0, topLimit);
    var body = shown.map(function (r, i) {
      var series = (!r.g.series || r.g.series === 'SOLO') ? '' : '<small class="gvi-rel">' + esc(r.g.series) + '</small>';
      return '<tr><td>' + dig(i + 1) + '</td><td class="gvi-tg"><span class="gvi-name">' + esc(r.g.name) + '</span>' + series + '</td>' +
        '<td><div class="gvi-cnt"><b>' + esc(dig(r.s.count)) + '</b><span class="gvi-bt"><i style="width:' + Math.max(3, r.s.count / maxC * 100).toFixed(1) + '%"></i></span></div></td>' +
        '<td>' + lastText(r.s) + '</td></tr>';
    }).join('');
    el.innerHTML = '<div class="gvi-section-title"><h3>' + esc(t('mostPlayed')) + '</h3></div>' +
      '<div class="gvi-kpis gvi-kpis-s"><div class="gvi-kpi"><span>' + esc(t('played_n')) + '</span><b>' + esc(dig(rows.length)) + '</b></div><div class="gvi-kpi"><span>' + esc(t('total_plays')) + '</span><b>' + esc(dig(total)) + '</b></div></div>' +
      '<div class="gvi-tool">' + esc(t('order')) + ' <select class="gvi-sel" data-act="dir"><option value="desc"' + (topDir === 'desc' ? ' selected' : '') + '>' + esc(t('desc')) + '</option><option value="asc"' + (topDir === 'asc' ? ' selected' : '') + '>' + esc(t('asc')) + '</option></select></div>' +
      (rows.length ? '<div class="gvi-scroll"><table class="gvi-table"><thead><tr><th>#</th><th>' + esc(t('col_game')) + '</th><th>' + esc(t('col_plays')) + '</th><th>' + esc(t('col_last')) + '</th></tr></thead><tbody>' + body + '</tbody></table></div>' : '<div class="gvi-empty">' + esc(t('never')) + '</div>') +
      '<p class="gvi-note">' + esc(t('shown')) + ' ' + esc(dig(shown.length)) + ' ' + esc(t('of')) + ' ' + esc(dig(rows.length)) + ' — ' + esc(t('top_note')) + '</p>' +
      (rows.length > shown.length ? '<button type="button" class="gvi-more" data-act="more">' + esc(t('more')) + '</button>' : '');
  }

  function getBestState() {
    var saved = lj(K.bestYear, {});
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
    return saved;
  }
  function saveBestState(s) {
    try { LS.setItem(K.bestYear, JSON.stringify(s)); } catch (e) {}
  }
  function yearGroups() {
    D = build();
    var map = {};
    D.games.forEach(function (g) {
      var y = Number(g.year);
      if (!y && g.releaseDate) y = Number(String(g.releaseDate).slice(0, 4));
      if (!y || y < 1900 || y > 2100) return;
      if (!map[y]) map[y] = [];
      map[y].push(g);
    });
    Object.keys(map).forEach(function (y) {
      var seen = {};
      map[y] = map[y].filter(function (g) {
        var key = String(g.id) + '|' + norm(g.name);
        if (seen[key]) return false; seen[key] = 1; return true;
      }).sort(function (a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    });
    return map;
  }
  function renderBestYear() {
    var el = root && root.querySelector('#gvi-best-year'); if (!el) return;

    // Preserve the user's position when a checkbox is changed.
    // Rebuilding the report used to move the page back to the top.
    var scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    var openYears = {};
    el.querySelectorAll('.gvi-year[open]').forEach(function (d) {
      openYears[d.getAttribute('data-year')] = true;
    });

    var map = yearGroups(), state = getBestState(), years = Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
    var counts = {}, totalSelected = 0;
    years.forEach(function (y) {
      counts[y] = map[y].reduce(function (n, g) {
        var key = String(g.id);
        if (state[key]) { totalSelected++; return n + 1; }
        return n;
      }, 0);
    });
    var max = years.reduce(function (m, y) { return Math.max(m, counts[y] || 0); }, 0);
    var winners = max ? years.filter(function (y) { return counts[y] === max; }) : [];
    var summary = winners.length
      ? winners.map(function (y) { return dig(y) + ' (' + dig(counts[y]) + ')'; }).join(' · ')
      : t('noSelection');

    var details = years.map(function (y) {
      var open = openYears[String(y)] || winners.indexOf(y) >= 0;
      var rows = map[y].map(function (g) {
        var key = String(g.id), checked = !!state[key];
        return '<label class="gvi-year-game' + (checked ? ' checked' : '') + '">' +
          '<input type="checkbox" data-act="best-check" data-game-id="' + esc(key) + '"' + (checked ? ' checked' : '') + '>' +
          '<span class="gvi-check-box" aria-hidden="true"></span>' +
          '<span class="gvi-year-game-name">' + esc(g.name) + '</span>' +
          '<span class="gvi-year-game-series">' + esc((g.series && g.series !== 'SOLO') ? g.series : '') + '</span>' +
          '</label>';
      }).join('');
      return '<details class="gvi-year" data-year="' + y + '"' + (open ? ' open' : '') + '>' +
        '<summary><span class="gvi-year-main"><b>' + dig(y) + '</b><small>' + dig(map[y].length) + ' ' + esc(t('allGames')) + '</small></span>' +
        '<span class="gvi-year-count">' + dig(counts[y]) + '</span></summary>' +
        '<div class="gvi-year-body">' + rows + '</div></details>';
    }).join('');

    el.innerHTML =
      '<div class="gvi-best-head"><div><h3>' + esc(t('bestYear')) + '</h3><p>' + esc(t('bestYearSub')) + '</p></div>' +
      '<button type="button" class="gvi-reset" data-act="best-reset">' + esc(t('reset')) + '</button></div>' +
      '<div class="gvi-best-winner"><span>' + esc(t('best')) + '</span><strong>' + summary + '</strong><small>' + esc(t('selected')) + ': ' + dig(totalSelected) + '</small></div>' +
      '<div class="gvi-check-hint">' + esc(t('checkHint')) + '</div>' +
      '<div class="gvi-years">' + details + '</div>';

    // Restore the exact page position after the DOM is rebuilt.
    requestAnimationFrame(function () {
      window.scrollTo(0, scrollY);
    });
  }

  function updateBestYearSummary() {
    var el = root && root.querySelector('#gvi-best-year'); if (!el) return;
    var map = yearGroups(), state = getBestState();
    var years = Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
    var counts = {}, totalSelected = 0;
    years.forEach(function (y) {
      counts[y] = map[y].reduce(function (n, g) {
        if (state[String(g.id)]) { totalSelected++; return n + 1; }
        return n;
      }, 0);
    });
    var max = years.reduce(function (m, y) { return Math.max(m, counts[y] || 0); }, 0);
    var winners = max ? years.filter(function (y) { return counts[y] === max; }) : [];
    var summary = winners.length
      ? winners.map(function (y) { return dig(y) + ' (' + dig(counts[y]) + ')'; }).join(' · ')
      : t('noSelection');
    var winner = el.querySelector('.gvi-best-winner strong');
    var selected = el.querySelector('.gvi-best-winner small');
    if (winner) winner.textContent = summary;
    if (selected) selected.textContent = t('selected') + ': ' + dig(totalSelected);
  }

  /* ===================== GAME RATING TAB =====================
     Cards per played game, grouped by release year. Read-only until "Edit" is pressed;
     changes are kept as a draft and written (with the Library label + Reports card) on "Save". */
  var RUI_KEY = 'gameVault_ratingUi_v1';
  var rui = (function () { var d = lj(RUI_KEY, {}); return { sort: ({ date: 1, name: 1, rating: 1 })[d.sort] ? d.sort : 'date', dir: d.dir === 'asc' ? 'asc' : 'desc', nc: !!d.nc, np: !!d.np, q: '' }; })();
  var rEdit = false, rDraft = {}, rNos = {}, rWin = {}, rMsgT = null, rFirst = true;
  var rYears = {}, rSaved = {}, rGoty = {};
  function ruiSave() { try { LS.setItem(RUI_KEY, JSON.stringify({ sort: rui.sort, dir: rui.dir, nc: rui.nc, np: rui.np })); } catch (e) {} }
  function ratingApi() { return window.GameVaultRating || null; }
  function releaseYear(g) {
    var y = Number(g.year);
    if (!y && g.releaseDate) y = Number(String(g.releaseDate).slice(0, 4));
    return (y && y >= 1900 && y <= 2100) ? y : null;
  }
  function gameRows(g) {
    var key = norm(g.name);
    return D.recs.filter(function (r) {
      return r && ((r.gameId != null && Number(r.gameId) === Number(g.id)) || (key && norm(r.name) === key));
    });
  }
  // Classification comes ONLY from the Game Dates records (not from the start date typed on the game itself):
  //   done = at least one finished play (valid End Date)             -> listed by default
  //   nc   = no finished play, but a Postponed / Not-Completed play, or a play still in progress
  //   np   = no play records at all (never played)
  // A game with no records at all falls back to its Library state (Done / Not-Completed), else it is "not played".
  function gameKind(g, rows) {
    var hasDone = false, hasPost = false, hasOpen = false;
    rows.forEach(function (r) {
      var e = String(r.end == null ? '' : r.end).trim();
      if (validDate(e)) hasDone = true;
      else if (e.toLowerCase() === 'postponed') hasPost = true;
      else if (r.start) hasOpen = true;
    });
    if (!rows.length) {
      var st = String(g.playingState || '');
      return { kind: st === 'Done' ? 'done' : (st === 'Not-Completed' ? 'nc' : 'np'), playing: false };
    }
    if (hasDone) return { kind: 'done', playing: false };
    if (hasPost) return { kind: 'nc', playing: false };
    if (hasOpen) return { kind: 'nc', playing: true };
    return { kind: 'np', playing: false };
  }
  // Every game grouped by release year, tagged with its kind (done / nc / np).
  function playedGroups() {
    D = build();
    var map = {}, seen = {};
    D.games.forEach(function (g) {
      var y = releaseYear(g); if (!y) return;
      var key = String(g.id) + '|' + norm(g.name); if (seen[key]) return; seen[key] = 1;
      var k = gameKind(g, gameRows(g));
      g._kind = k.kind; g._playing = k.playing;
      (map[y] = map[y] || []).push(g);
    });
    return map;
  }
  function cleanVerdict(v) { return v === 'Epic' ? '' : (v || ''); }
  function effScores(id) {
    var sc = Object.assign({}, rSaved[String(id)] || {}), d = rDraft[String(id)];
    if (d) Object.keys(d).forEach(function (c) { if (d[c] == null) delete sc[c]; else sc[c] = d[c]; });
    return sc;
  }
  function effState(g) {
    var api = ratingApi(), id = String(g.id), sc = effScores(id), tot = api.totals(sc);
    var stored = cleanVerdict(g.verdict);
    var nos = (id in rNos) ? rNos[id] : stored === 'NOSTALGIC';
    var v = stored;
    if (nos) v = 'NOSTALGIC';
    else if (rDraft[id] && tot) v = api.verdictFromRating(tot.rating10) || '';
    else if (id in rNos) v = api.verdictFromRating(tot ? tot.rating10 : g.rating) || '';
    var n = tot ? tot.rating10 : (g.rating != null && !isNaN(Number(g.rating)) ? Number(g.rating) : null);
    if (!nos && n != null) v = api.verdictFromRating(n) || '';
    return { sc: sc, tot: tot, total: n, verdict: v, nos: nos };
  }
  function effWinner(y) {
    if (String(y) in rWin) return rWin[String(y)] == null ? '' : String(rWin[String(y)]);
    var w = rGoty[y] && rGoty[y].winner != null ? String(rGoty[y].winner) : '';
    return w;
  }
  function dirtyCount() {
    var ids = {}; Object.keys(rDraft).forEach(function (k) { ids[k] = 1; }); Object.keys(rNos).forEach(function (k) { ids[k] = 1; });
    return Object.keys(ids).length + Object.keys(rWin).length;
  }
  function coverHtml(g) {
    var src = g.image || g.imageUrl || g.cover || '';
    var ini = esc(String(g.name || '?').charAt(0).toUpperCase());
    return '<span class="gvr-cover"><span class="gvr-ini">' + ini + '</span>' +
      (src ? '<img loading="lazy" decoding="async" src="' + esc(src) + '" alt="" onerror="this.remove()">' : '') + '</span>';
  }
  function fmtN(n) { return dig(Math.round(n * 10) / 10); }
  function totalCell(n) { return n == null ? '<span class="gvr-total-n none">—</span>' : '<span class="gvr-total-n">' + esc(fmtN(n)) + '</span><span class="gvr-total-of">/10</span>'; }

  function cardHtml(g, y, api) {
    var st = effState(g), id = String(g.id), isWin = effWinner(y) === id;
    var crits = api.criteria.map(function (c) {
      var v = st.sc[c];
      var bonus = c === 'Inspire';
      return '<label class="gvr-crit' + (v != null ? ' has' : '') + (bonus ? ' bonus' : '') + '"' + (bonus ? ' title="' + esc(t('inspireTip')) + '"' : '') + '><span class="gvr-crit-l">' + (bonus ? '+ ' : '') + esc(c) + '</span>' +
        (rEdit
          ? '<input class="gvr-in" type="number" min="0" max="5" step="' + (bonus ? '0.1' : '0.5') + '" inputmode="decimal" placeholder="–" data-crit="' + esc(c) + '" value="' + (v != null ? esc(v) : '') + '">'
          : '<b class="gvr-crit-v">' + (v != null ? esc(dig(v)) : '–') + '</b>') + '</label>';
    }).join('');
    return '<article class="gvr-card ' + (V_CLASS[st.verdict] ? 'v-' + V_CLASS[st.verdict] : '') + (st.total != null ? ' rated' : '') + (isWin ? ' is-winner' : '') + '" data-id="' + esc(id) + '" data-year="' + y + '">' +
      '<div class="gvr-top">' + coverHtml(g) +
        '<div class="gvr-title"><div class="gvr-name" title="' + esc(g.name) + '">' + esc(g.name) + '</div>' +
          '<div class="gvr-meta"><span>' + esc(g.releaseDate || '') + '</span>' + (g._kind === 'nc' ? '<span class="gvr-tag">' + esc(t(g._playing ? 'playingNow' : 'notCompleted')) + '</span>' : '') + (g._kind === 'np' ? '<span class="gvr-tag np">' + esc(t('notPlayed')) + '</span>' : '') + '</div></div>' +
        '<div class="gvr-score"><div class="gvr-total">' + totalCell(st.total) + '</div><div class="gvr-verdict">' + vBadge(st.verdict) + '</div></div>' +
      '</div>' +
      '<div class="gvr-crits">' + crits + '</div>' +
      '<div class="gvr-foot">' +
        '<label class="gvr-nos' + (rEdit ? '' : ' off') + '"><input type="checkbox" data-ract="nos"' + (st.nos ? ' checked' : '') + (rEdit ? '' : ' disabled') + '><span>' + esc(t('colNostalgic')) + '</span></label>' +
        '<button type="button" class="gvr-goty' + (isWin ? ' on' : '') + '" data-ract="winner"' + (rEdit ? '' : ' disabled') + ' title="' + esc(t('pickGoty')) + '">' + TROPHY + '<span>' + esc(t('colGoty')) + '</span></button>' +
      '</div></article>';
  }

  function sortGames(list) {
    var api = ratingApi(), m = rui.dir === 'asc' ? 1 : -1;
    return list.slice().sort(function (a, b) {
      if (rui.sort === 'name') return m * String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
      if (rui.sort === 'rating') {
        var ra = effState(a).total, rb = effState(b).total;
        if (ra == null && rb == null) return String(a.name || '').localeCompare(String(b.name || ''));
        if (ra == null) return 1; if (rb == null) return -1;
        return (ra - rb) * m || String(a.name || '').localeCompare(String(b.name || ''));
      }
      return m * (String(a.releaseDate || '').localeCompare(String(b.releaseDate || '')) || String(a.name || '').localeCompare(String(b.name || '')));
    });
  }

  function renderRatingList() {
    var host = root && root.querySelector('#gvr-list'); if (!host) return;
    var api = ratingApi();
    var scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    var open = {};
    host.querySelectorAll('.gvr-year[open]').forEach(function (d) { open[d.getAttribute('data-year')] = 1; });
    var hadYears = host.querySelectorAll('.gvr-year').length > 0;
    var map = playedGroups();
    rSaved = lj('gameVault_scores_v1', {}); rGoty = lj('gameVault_goty_v1', {});
    var q = norm(rui.q), years = Object.keys(map).map(Number);
    years.sort(function (a, b) { return rui.sort === 'date' && rui.dir === 'asc' ? a - b : b - a; });
    var shown = 0, rated = 0, html = '', first = true;
    years.forEach(function (y) {
      var all = map[y].filter(function (g) { return g._kind === 'done' || (g._kind === 'nc' && rui.nc) || (g._kind === 'np' && rui.np); });
      var list = q ? all.filter(function (g) { return norm(g.name).indexOf(q) >= 0; }) : all;
      if (!list.length) return;
      var sorted = sortGames(list);
      var wid = effWinner(y), wg = all.filter(function (g) { return String(g.id) === wid; })[0];
      var yRated = all.filter(function (g) { return effState(g).total != null; }).length;
      shown += list.length; rated += list.filter(function (g) { return effState(g).total != null; }).length;
      var isOpen = q ? true : (hadYears ? !!open[y] : (rFirst && first));
      first = false;
      var pct = all.length ? Math.round(yRated * 100 / all.length) : 0;
      html += '<details class="gvr-year" data-year="' + y + '"' + (isOpen ? ' open' : '') + '>' +
        '<summary><span class="gvr-y-num">' + dig(y) + '</span>' +
        '<span class="gvr-y-win">' + (wg ? TROPHY + '<span>' + esc(wg.name) + '</span>' : '') + '</span>' +
        '<span class="gvr-y-prog"><span class="gvr-y-bar"><i style="width:' + pct + '%"></i></span><span class="gvr-y-cnt">' + dig(yRated) + '/' + dig(all.length) + '</span></span></summary>' +
        '<div class="gvr-grid">' + sorted.map(function (g) { return cardHtml(g, y, api); }).join('') + '</div></details>';
    });
    host.innerHTML = html || '<div class="gvi-empty">' + esc(t(q ? 'nothingMatch' : 'ratingNone')) + '</div>';
    rFirst = false;
    var stat = root.querySelector('#gvr-stats');
    if (stat) stat.innerHTML = '<span><b>' + dig(shown) + '</b> ' + esc(t('games')) + '</span><span><b>' + dig(rated) + '</b> ' + esc(t('rated')) + '</span>';
    requestAnimationFrame(function () { window.scrollTo(0, scrollY); });
  }

  function syncRatingBar() {
    var el = root && root.querySelector('#gvi-rating'); if (!el) return;
    el.classList.toggle('is-editing', rEdit);
    var n = dirtyCount();
    el.querySelectorAll('.gvr-dirty').forEach(function (d) { d.textContent = rEdit ? (n ? t('unsaved').replace('{n}', dig(n)) : t('editing')) : ''; d.classList.toggle('on', rEdit && n > 0); });
    el.querySelectorAll('[data-ract="sort"]').forEach(function (b) {
      var on = b.getAttribute('data-key') === rui.sort;
      b.classList.toggle('on', on);
      var a = b.querySelector('.gvr-arrow'); if (a) a.textContent = on ? (rui.dir === 'asc' ? '▲' : '▼') : '';
    });
    var nc = el.querySelector('[data-ract="nc"]'); if (nc) nc.checked = rui.nc;
    var np = el.querySelector('[data-ract="np"]'); if (np) np.checked = rui.np;
  }
  function flashMsg(text) {
    var m = root.querySelector('#gvr-msg'); if (!m) return;
    m.textContent = text; m.classList.add('on'); clearTimeout(rMsgT);
    rMsgT = setTimeout(function () { m.classList.remove('on'); }, 3200);
  }

  function renderRating() {
    var el = root && root.querySelector('#gvi-rating'); if (!el) return;
    var api = ratingApi();
    if (!api) { el.innerHTML = '<div class="gvi-empty">' + esc(t('ratingNoApi')) + '</div>'; return; }
    var scale = [['Bad', '1–5'], ['Not-Bad', '5.1–6.4'], ['Good', '6.5–7.4'], ['Very-Good', '7.5–8.4'], ['Great', '8.5–8.9'], ['Epic-9', '9–9.7'], ['Legendary', '9.8–10']].map(function (x) {
      return '<span class="gvi-v gvi-v-' + V_CLASS[x[0]] + '">' + esc(V_NAMES[x[0]][L() === 'ar' ? 1 : 0]) + ' · ' + dig(x[1]) + '</span>';
    }).join('');
    el.innerHTML =
      '<div class="gvr-head"><h3>' + esc(t('gameRating')) + '</h3><p>' + esc(t('ratingSub')) + '</p><p class="gvr-note">' + esc(t('inspireNote')) + '</p><div class="gvr-scale">' + scale + '</div></div>' +
      '<div class="gvr-toolbar">' +
        '<div class="gvr-row">' +
          '<div class="gvr-search"><input id="gvr-q" type="search" placeholder="' + esc(t('search')) + '" value="' + esc(rui.q) + '" autocomplete="off"></div>' +
          '<div class="gvr-sort" role="group" aria-label="' + esc(t('sortBy')) + '"><span class="gvr-lbl">' + esc(t('sortBy')) + '</span>' +
            [['date', 'sDate'], ['name', 'sName'], ['rating', 'sRating']].map(function (x) {
              return '<button type="button" class="gvr-btn" data-ract="sort" data-key="' + x[0] + '">' + esc(t(x[1])) + ' <span class="gvr-arrow"></span></button>';
            }).join('') + '</div>' +
          '<label class="gvr-check"><input type="checkbox" data-ract="nc"><span>' + esc(t('includeNC')) + '</span></label>' +
          '<label class="gvr-check"><input type="checkbox" data-ract="np"><span>' + esc(t('includeNP')) + '</span></label>' +
        '</div>' +
        '<div class="gvr-row">' +
          '<div class="gvr-stats" id="gvr-stats"></div>' +
          '<div class="gvr-spacer"></div>' +
          '<button type="button" class="gvr-btn ghost" data-ract="expand">' + esc(t('expandAll')) + '</button>' +
          '<button type="button" class="gvr-btn ghost" data-ract="collapse">' + esc(t('collapseAll')) + '</button>' +
          '<span class="gvr-msg" id="gvr-msg"></span><span class="gvr-dirty"></span>' +
          '<button type="button" class="gvr-btn primary only-view" data-ract="edit">✎ ' + esc(t('edit')) + '</button>' +
          '<button type="button" class="gvr-btn success only-edit" data-ract="save">✓ ' + esc(t('save')) + '</button>' +
          '<button type="button" class="gvr-btn danger only-edit" data-ract="cancel">✕ ' + esc(t('cancel')) + '</button>' +
        '</div>' +
      '</div>' +
      '<div id="gvr-list"></div>' +
      '<div class="gvr-savebar only-edit"><span class="gvr-dirty"></span><span class="gvr-spacer"></span>' +
        '<button type="button" class="gvr-btn danger" data-ract="cancel">✕ ' + esc(t('cancel')) + '</button>' +
        '<button type="button" class="gvr-btn success" data-ract="save">✓ ' + esc(t('save')) + '</button></div>';
    rFirst = true;
    renderRatingList();
    syncRatingBar();
  }

  function refreshCard(card) {
    var api = ratingApi(), id = card.getAttribute('data-id');
    var g = D.games.filter(function (x) { return String(x.id) === id; })[0]; if (!g) return;
    var st = effState(g);
    card.querySelector('.gvr-total').innerHTML = totalCell(st.total);
    card.querySelector('.gvr-verdict').innerHTML = vBadge(st.verdict);
    card.classList.toggle('rated', st.total != null);
    Object.keys(V_CLASS).forEach(function (k) { card.classList.remove('v-' + V_CLASS[k]); });
    if (V_CLASS[st.verdict]) card.classList.add('v-' + V_CLASS[st.verdict]);
    var nos = card.querySelector('[data-ract="nos"]'); if (nos) nos.checked = st.nos;
    card.querySelectorAll('.gvr-crit').forEach(function (c) { var i = c.querySelector('.gvr-in'); c.classList.toggle('has', !!(i && i.value !== '')); });
    updateYearHead(card.closest('.gvr-year'));
  }
  function updateYearHead(det) {
    if (!det) return;
    var y = det.getAttribute('data-year'), cards = det.querySelectorAll('.gvr-card');
    var rated = det.querySelectorAll('.gvr-card.rated').length;
    var cnt = det.querySelector('.gvr-y-cnt'), bar = det.querySelector('.gvr-y-bar i');
    if (cnt) cnt.textContent = dig(rated) + '/' + dig(cards.length);
    if (bar) bar.style.width = (cards.length ? Math.round(rated * 100 / cards.length) : 0) + '%';
    var wid = effWinner(y), w = det.querySelector('.gvr-y-win'), name = '';
    cards.forEach(function (c) {
      var on = c.getAttribute('data-id') === wid;
      c.classList.toggle('is-winner', on);
      var b = c.querySelector('.gvr-goty'); if (b) b.classList.toggle('on', on);
      if (on) name = c.querySelector('.gvr-name').textContent;
    });
    if (w) w.innerHTML = name ? TROPHY + '<span>' + esc(name) + '</span>' : '';
  }
  function normScore(raw, crit) {
    if (raw === '' || raw == null) return null;
    var n = Number(raw); if (!isFinite(n)) return null;
    var k = crit === 'Inspire' ? 10 : 2; // Inspire keeps .1 steps
    return Math.round(Math.min(5, Math.max(0, n)) * k) / k;
  }

  function onRatingInput(e) {
    var el = e.target;
    if (el.id === 'gvr-q') { rui.q = el.value; renderRatingList(); return; }
    if (!rEdit || !el.classList || !el.classList.contains('gvr-in')) return;
    var card = el.closest('.gvr-card'), id = card.getAttribute('data-id');
    (rDraft[id] = rDraft[id] || {})[el.getAttribute('data-crit')] = normScore(el.value, el.getAttribute('data-crit'));
    refreshCard(card); syncRatingBar();
  }
  function onRatingChange(e) {
    var el = e.target, act = el.getAttribute && el.getAttribute('data-ract');
    if (el.classList && el.classList.contains('gvr-in') && rEdit) {
      var v = normScore(el.value, el.getAttribute('data-crit')); el.value = v == null ? '' : v;
      var card = el.closest('.gvr-card'), id = card.getAttribute('data-id');
      (rDraft[id] = rDraft[id] || {})[el.getAttribute('data-crit')] = v;
      refreshCard(card); syncRatingBar(); return;
    }
    if (act === 'nc') { rui.nc = el.checked; ruiSave(); renderRatingList(); syncRatingBar(); return; }
    if (act === 'np') { rui.np = el.checked; ruiSave(); renderRatingList(); syncRatingBar(); return; }
    if (act === 'nos' && rEdit) {
      var c2 = el.closest('.gvr-card'); rNos[c2.getAttribute('data-id')] = el.checked;
      refreshCard(c2); syncRatingBar();
    }
  }
  function ratingSave() {
    var api = ratingApi(); if (!api) return;
    var n = dirtyCount(), ids = {};
    Object.keys(rDraft).forEach(function (k) { ids[k] = 1; }); Object.keys(rNos).forEach(function (k) { ids[k] = 1; });
    var items = Object.keys(ids).map(function (id) {
      var it = { id: id };
      if (rDraft[id]) it.scores = rDraft[id];
      if (id in rNos) it.nostalgic = rNos[id];
      return it;
    });
    if (items.length) api.saveMany(items);
    Object.keys(rWin).forEach(function (y) { api.setWinnerExact(y, rWin[y]); });
    rDraft = {}; rNos = {}; rWin = {}; rEdit = false;
    renderRatingList(); syncRatingBar();
    flashMsg(n ? t('saved').replace('{n}', dig(n)) : t('nothingToSave'));
  }
  function ratingCancel() {
    if (dirtyCount() && !window.confirm(t('confirmCancel'))) return;
    rDraft = {}; rNos = {}; rWin = {}; rEdit = false;
    renderRatingList(); syncRatingBar();
  }
  function onRatingClick(e) {
    var b = e.target.closest && e.target.closest('[data-ract]'); if (!b || b.tagName === 'INPUT') return;
    var act = b.getAttribute('data-ract');
    if (act === 'sort') {
      var k = b.getAttribute('data-key');
      if (rui.sort === k) rui.dir = rui.dir === 'asc' ? 'desc' : 'asc'; else { rui.sort = k; rui.dir = k === 'name' ? 'asc' : 'desc'; }
      ruiSave(); renderRatingList(); syncRatingBar();
    } else if (act === 'edit') { rEdit = true; renderRatingList(); syncRatingBar(); }
    else if (act === 'save') ratingSave();
    else if (act === 'cancel') ratingCancel();
    else if (act === 'expand' || act === 'collapse') {
      root.querySelectorAll('#gvr-list .gvr-year').forEach(function (d) { d.open = act === 'expand'; });
    } else if (act === 'winner' && rEdit) {
      var card = b.closest('.gvr-card'), y = card.getAttribute('data-year'), id = card.getAttribute('data-id');
      rWin[y] = effWinner(y) === id ? null : id;
      updateYearHead(card.closest('.gvr-year')); syncRatingBar();
    }
  }

  function drawFrame() {

    root.setAttribute('dir', L() === 'ar' ? 'rtl' : 'ltr');
    root.innerHTML =
      '<div class="gvi-head"><h2>' + esc(t('tab')) + '</h2><p>' + esc(t('playSub')) + '</p></div>' +
      '<div class="gvi-report-tabs" role="tablist">' +
        '<button type="button" class="gvi-report-tab" data-report="top">' + esc(t('mostPlayed')) + '</button>' +
        '<button type="button" class="gvi-report-tab" data-report="play">' + esc(t('playReport')) + '</button>' +
        '<button type="button" class="gvi-report-tab" data-report="best">' + esc(t('bestYear')) + '</button>' +
        '<button type="button" class="gvi-report-tab" data-report="rating">' + esc(t('gameRating')) + '</button>' +
        '<button type="button" class="gvi-report-tab" data-report="ranking">Ranking</button>' +
      '</div>' +
      '<div class="gvi-report-panel" data-panel="play"><div class="gvi-panel-inner">' +
        '<div class="gvi-panel-title"><h3>' + esc(t('playReport')) + '</h3><p>' + esc(t('playSub')) + '</p></div>' +
        '<div class="gvi-search"><input autocomplete="off" class="search-input" id="gvi-q" type="text" placeholder="' + esc(t('ph')) + '"/><div class="search-sugg" id="gvi-sugg"></div></div>' +
        '<div id="gvi-out"><div class="gvi-empty">' + esc(t('hint')) + '</div></div>' +
      '</div></div>' +
      '<div class="gvi-report-panel" data-panel="top"><div class="gvi-panel-inner"><div id="gvi-top"></div></div></div>' +
      '<div class="gvi-report-panel" data-panel="best"><div class="gvi-panel-inner"><div id="gvi-best-year"></div></div></div>' +
      '<div class="gvi-report-panel" data-panel="rating"><div class="gvi-panel-inner"><div id="gvi-rating"></div></div></div>' +
      '<div class="gvi-report-panel" data-panel="ranking"><div class="gvi-panel-inner"><div id="gvi-ranking"></div></div></div>';

    root.querySelectorAll('.gvi-report-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-report') === reportTab);
      b.addEventListener('click', function () { reportTab = b.getAttribute('data-report'); renderReportTabs(); });
    });
    input = root.querySelector('#gvi-q'); sugg = root.querySelector('#gvi-sugg'); out = root.querySelector('#gvi-out');
    input.addEventListener('input', showSugg);
    input.addEventListener('focus', showSugg);
    input.addEventListener('keydown', function (e) {
      var items = sugg.querySelectorAll('.sugg-item');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!items.length) return; e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach(function (it, i) { it.classList.toggle('active', i === active); });
      } else if (e.key === 'Enter') {
        e.preventDefault(); if (current.length) pick(current[active >= 0 ? active : 0]);
      } else if (e.key === 'Escape') sugg.classList.remove('open');
    });
    sugg.addEventListener('mousedown', function (e) {
      var it = e.target.closest && e.target.closest('.sugg-item'); if (!it) return;
      e.preventDefault(); pick(current[+it.getAttribute('data-i')]);
    });
    root.querySelectorAll('.gvi-report-panel').forEach(function (p) { p.style.display = 'none'; });
    renderReportTabs();
    renderTop();
    renderBestYear();
    renderRating();
    if (reportTab == 'ranking') renderRanking();
  }

  /* ============ Ranking: فلاتر ذكية + إعادة تقييم سريعة ============ */
  var RK_KEY = 'gameVault_rankFilters_v1';
  var RK_DEF = { year: 'all', verdict: 'all', genre: 'all', min: '', max: '', flag: 'all', sort: 'score', dir: 'desc' };
  var rank = Object.assign({}, RK_DEF, lj(RK_KEY, {}), { q: '' });
  var rkExp = {}, rkDraft = {}, rkNos = {}, rkMsg = '', rkSel = [];
  var RK_COLORS = ['#e3b15c', '#5a93e6', '#3cb46e', '#e15555'], RK_MAXCMP = 4;
  var RK_THRESH = [5.1, 6.5, 7.5, 8.5, 9, 9.8];
  var RANK_ORDER = ['Legendary', 'Epic-9', 'NOSTALGIC', 'Great', 'Very-Good', 'Good', 'Not-Bad', 'Bad'];
  function rkSave() { try { var o = {}; Object.keys(RK_DEF).forEach(function (k) { o[k] = rank[k]; }); LS.setItem(RK_KEY, JSON.stringify(o)); } catch (e) {} }
  /* ترتيب يدوي للألعاب المتعادلة (نفس الدرجة): { gameId: رقم } — الأصغر يظهر أولًا. بيتزامن مع السحابة. */
  var RK_MANUAL_KEY = 'gameVault_rankManual_v1';
  var rkManual = lj(RK_MANUAL_KEY, {});
  function rkMN(x) { return x.n == null ? -1 : Math.round(x.n * 10); }
  function rkCmp(a, b) {
    var d = rkMN(b) - rkMN(a) || a.pos - b.pos; if (d) return d;
    var ma = a.id != null ? rkManual[String(a.id)] : undefined, mb = b.id != null ? rkManual[String(b.id)] : undefined;
    var ha = typeof ma === 'number', hb = typeof mb === 'number';
    if (ha && hb && ma !== mb) return ma - mb;
    if (ha !== hb) return ha ? -1 : 1;
    return String(a.name).localeCompare(String(b.name));
  }
  function rkManualSave() { try { LS.setItem(RK_MANUAL_KEY, JSON.stringify(rkManual)); } catch (e) {} }

  // ترتيب كل لعبة وسط كل الألعاب (نفس منطق تبويب Ranking بدون أي فلتر) — بتستخدمه المكتبة
  function globalRanks() {
    var out = {};
    try {
      if (!ratingApi()) return out;
      var sd = rDraft, sn = rNos; rDraft = {}; rNos = {};
      try {
        D = build(); rSaved = lj('gameVault_scores_v1', {}); rkManual = lj(RK_MANUAL_KEY, {});
        D.games.map(function (g) {
          var st = effState(g);
          return { g: g, id: String(g.id), n: st.total, name: g.name, pos: RANK_ORDER.indexOf(st.verdict) };
        }).filter(function (x) { return x.pos >= 0; }).sort(rkCmp).forEach(function (x, i) { if (!(String(x.g.id) in out)) out[String(x.g.id)] = i + 1; });
      } finally { rDraft = sd; rNos = sn; }
    } catch (e) { console.error('Insights rank:', e); }
    return out;
  }
  window.GameVaultRank = { all: globalRanks };

  function rkCss() {
    if (document.getElementById('gvi-rank-css')) return;
    var s = document.createElement('style'); s.id = 'gvi-rank-css';
    s.textContent =
      '#insights-section .gvk-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;padding:12px;border:1px solid rgba(128,128,128,.28);border-radius:12px;margin:6px 0 10px}' +
      '#insights-section .gvk-bar label{display:flex;flex-direction:column;gap:3px;font-size:12px;opacity:.9}' +
      '#insights-section .gvk-bar input[type=text],#insights-section .gvk-bar input[type=number]{padding:6px 9px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font:inherit;font-size:13px}' +
      '#insights-section .gvk-bar input[type=number]{width:74px}#insights-section .gvk-bar input[type=text]{width:190px}' +
      '#insights-section .gvk-bar .gvi-sel{margin:0}' +
      '#insights-section .gvk-btn{appearance:none;border:1px solid rgba(128,128,128,.45);background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 12px;border-radius:8px;cursor:pointer}' +
      '#insights-section .gvk-btn:hover{border-color:var(--brass,#c9963f)}#insights-section .gvk-btn.pri{background:var(--brass,#c9963f);color:#111;border-color:transparent;font-weight:700}' +
      '#insights-section .gvk-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}' +
      '#insights-section .gvk-chip{appearance:none;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font:inherit;font-size:12.5px;padding:5px 11px;border-radius:999px;cursor:pointer}' +
      '#insights-section .gvk-chip b{margin-inline-start:5px;opacity:.75}#insights-section .gvk-chip.on{background:var(--brass,#c9963f);color:#111;border-color:transparent}#insights-section .gvk-chip.on b{opacity:1}' +
      '#insights-section .gvk-dist{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}' +
      '#insights-section .gvk-d{flex:1 1 90px;min-width:90px;border:1px solid rgba(128,128,128,.3);border-radius:10px;padding:6px 8px;cursor:pointer;background:transparent;color:inherit;font:inherit;text-align:center}' +
      '#insights-section .gvk-d.on{outline:2px solid var(--brass,#c9963f)}#insights-section .gvk-d i{display:block;height:5px;border-radius:3px;background:var(--brass,#c9963f);margin:5px 0 3px;opacity:.8}#insights-section .gvk-d small{display:block;font-size:11.5px;opacity:.8}' +
      '#insights-section .gvk-sum{margin:2px 0 8px;font-size:13px;opacity:.9}#insights-section .gvk-sum b{margin-inline-end:4px}' +
      '#insights-section .gvk-mv{white-space:nowrap;text-align:center}#insights-section .gvk-mvb{appearance:none;border:1px solid rgba(128,128,128,.45);background:transparent;color:inherit;font-size:12px;line-height:1;width:28px;height:28px;border-radius:7px;cursor:pointer;margin:0 2px}#insights-section .gvk-mvb:hover:not(:disabled){border-color:var(--brass,#c9963f);color:var(--brass,#c9963f)}#insights-section .gvk-mvb:disabled{opacity:.25;cursor:default}' +
      '#insights-section .gvk-name{appearance:none;background:none;border:0;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:0;text-align:start}#insights-section .gvk-name:hover{text-decoration:underline}' +
      '#insights-section .gvk-crit{display:flex;gap:3px;flex-wrap:nowrap}#insights-section .gvk-c{min-width:30px;text-align:center;font-size:11px;padding:2px 3px;border-radius:5px;border:1px solid rgba(128,128,128,.3);line-height:1.25}' +
      '#insights-section .gvk-c small{display:block;font-size:9px;opacity:.65}#insights-section .gvk-c.hi{background:rgba(60,180,110,.22)}#insights-section .gvk-c.lo{background:rgba(225,85,85,.22)}#insights-section .gvk-c.na{opacity:.45}' +
      '#insights-section .gvk-fl{display:inline-block;font-size:11px;padding:2px 7px;border-radius:999px;border:1px solid rgba(128,128,128,.4);margin:1px 2px;white-space:nowrap}' +
      '#insights-section .gvk-fl.w{border-color:rgba(217,130,43,.7);color:#d9822b}#insights-section .gvk-fl.t{border-color:rgba(80,140,230,.7);color:#5a93e6}' +
      '#insights-section .gvk-edit td{background:rgba(128,128,128,.07);padding:12px}' +
      '#insights-section .gvk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:10px}' +
      '#insights-section .gvk-grid label{display:flex;flex-direction:column;gap:3px;font-size:12px}' +
      '#insights-section .gvk-grid input{padding:6px 8px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font:inherit}' +
      '#insights-section .gvk-prev{display:flex;gap:10px 18px;flex-wrap:wrap;align-items:center;font-size:13px}#insights-section .gvk-prev b{font-size:15px}' +
      '#insights-section .gvk-pick{width:18px;height:18px;cursor:pointer}' +
      '#insights-section .gvk-cmp{border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:12px;margin:0 0 12px}' +
      '#insights-section .gvk-cmp h4{margin:0 0 10px;font-size:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}' +
      '#insights-section .gvk-cmp-wrap{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}' +
      '#insights-section .gvk-cmp-tbl{border-collapse:collapse;font-size:13px;width:100%;min-width:300px}' +
      '#insights-section .gvk-cmp-tbl th,#insights-section .gvk-cmp-tbl td{padding:6px 8px;border-bottom:1px solid rgba(128,128,128,.2);text-align:center;vertical-align:middle}' +
      '#insights-section .gvk-cmp-tbl th:first-child,#insights-section .gvk-cmp-tbl td:first-child{text-align:start;white-space:nowrap;opacity:.8}' +
      '#insights-section .gvk-cmp-tbl thead th{font-weight:700;border-top:4px solid transparent}' +
      '#insights-section .gvk-cmp-x{appearance:none;border:0;background:none;color:inherit;opacity:.6;cursor:pointer;font-size:15px;margin-inline-start:4px}' +
      '#insights-section .gvk-cv{position:relative;display:block;min-width:56px;padding:3px 6px;border-radius:6px;overflow:hidden}' +
      '#insights-section .gvk-cv i{position:absolute;inset-block:0;inset-inline-start:0;opacity:.2;background:currentColor}#insights-section .gvk-cv b{position:relative;font-weight:600}' +
      '#insights-section .gvk-cv.hi{outline:2px solid rgba(60,180,110,.8);background:rgba(60,180,110,.14)}#insights-section .gvk-cv.lo{outline:2px solid rgba(225,85,85,.7);background:rgba(225,85,85,.1)}' +
      '#insights-section .gvk-radar{flex:0 0 300px;max-width:100%}#insights-section .gvk-radar svg{width:300px;max-width:100%;height:auto}' +
      '#insights-section .gvk-leg{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-top:4px}#insights-section .gvk-leg span{display:inline-flex;align-items:center;gap:5px}#insights-section .gvk-leg u{width:12px;height:12px;border-radius:3px;display:inline-block}' +
      '#insights-section .gvk-msg{margin:6px 0;padding:8px 12px;border-radius:10px;border:1px solid rgba(60,180,110,.6);background:rgba(60,180,110,.12);font-size:13px}';
    document.head.appendChild(s);
  }

  function rkRows() {
    var api = ratingApi();
    D = build(); rSaved = lj('gameVault_scores_v1', {}); rkManual = lj(RK_MANUAL_KEY, {});
    var base = api.criteria.filter(function (c) { return c !== 'Inspire'; });
    var rows = D.games.map(function (g) {
      var st = effState(g), sc = st.sc || {};
      var cnt = base.filter(function (c) { return typeof sc[c] === 'number'; }).length;
      var s = stats(g, D);
      return { g: g, id: String(g.id), name: g.name, v: st.verdict, n: st.total, nos: st.nos, y: releaseYear(g), pos: RANK_ORDER.indexOf(st.verdict), sc: sc, cnt: cnt, baseN: base.length,
        genre: g.genre || '', plays: s.count, last: s.last, goty: String(g.goty || '') === 'Y' };
    }).filter(function (x) { return x.pos >= 0; });
    rows.sort(rkCmp);
    var seen = {}; rows = rows.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; });
    var byScore = {}, grpCount = {}, grpSeen = {};
    rows.forEach(function (x) { if (x.n != null) { var gk = rkMN(x) + '|' + x.pos; grpCount[gk] = (grpCount[gk] || 0) + 1; } });
    rows.forEach(function (x, i) {
      x.rank = i + 1;
      if (x.n != null) { var gk = rkMN(x) + '|' + x.pos; x.gKey = gk; x.gN = grpCount[gk]; x.gI = grpSeen[gk] || 0; grpSeen[gk] = x.gI + 1; }
      if (x.n != null) { var k = String(Math.round(x.n * 10)); byScore[k] = (byScore[k] || 0) + 1; }
    });
    rows.forEach(function (x) {
      x.tieN = x.n != null ? byScore[String(Math.round(x.n * 10))] : 0;
      x.tie = x.tieN > 1;
      x.border = null;
      if (x.n != null && !x.nos) {
        RK_THRESH.forEach(function (th) {
          var d = Math.round((x.n - th) * 10) / 10;
          if (d >= -0.2 && d <= 0.2 && !x.border) x.border = { th: th, d: d, v: api.verdictFromRating(th) };
        });
      }
      x.noCrit = x.cnt === 0; x.partial = x.cnt > 0 && x.cnt < x.baseN;
    });
    return rows;
  }

  function rkFilter(rows) {
    var q = norm(rank.q), mn = rank.min === '' ? null : Number(rank.min), mx = rank.max === '' ? null : Number(rank.max);
    var list = rows.filter(function (x) {
      if (q && norm(x.name).indexOf(q) < 0) return false;
      if (rank.year !== 'all' && String(x.y) !== rank.year) return false;
      if (rank.verdict !== 'all' && x.v !== rank.verdict) return false;
      if (rank.genre !== 'all' && x.genre !== rank.genre) return false;
      if (mn != null && !isNaN(mn) && (x.n == null || x.n < mn)) return false;
      if (mx != null && !isNaN(mx) && (x.n == null || x.n > mx)) return false;
      switch (rank.flag) {
        case 'tie': return x.tie;
        case 'border': return !!x.border;
        case 'partial': return x.partial || x.noCrit;
        case 'nocrit': return x.noCrit;
        case 'nos': return x.nos;
        case 'goty': return x.goty;
        case 'noplay': return x.plays === 0;
      }
      return true;
    });
    var s = rank.sort, sign = rank.dir === 'asc' ? 1 : -1;
    list.sort(function (a, b) {
      var r;
      if (s === 'name') r = String(a.name).localeCompare(String(b.name)) * (sign === 1 ? 1 : -1);
      else if (s === 'year') r = ((a.y || 0) - (b.y || 0)) * sign;
      else if (s === 'plays') r = (a.plays - b.plays) * sign;
      else if (s === 'last') r = (String(a.last || '') < String(b.last || '') ? -1 : (String(a.last || '') > String(b.last || '') ? 1 : 0)) * sign;
      else if (s === 'cnt') r = (a.cnt - b.cnt) * sign;
      else if (s.indexOf('c:') === 0) { var c = s.slice(2); r = ((typeof a.sc[c] === 'number' ? a.sc[c] : -1) - (typeof b.sc[c] === 'number' ? b.sc[c] : -1)) * sign; }
      else r = 0;
      return r || rkCmp(a, b);
    });
    if (s === 'score' && rank.dir === 'asc') list.reverse();
    return list;
  }

  // تحريك لعبة لأعلى/لأسفل وسط الألعاب اللي ليها نفس الدرجة بالظبط
  function rkMove(id, dir, el) {
    var all = el._all || [], me = null;
    all.forEach(function (x) { if (x.id === id) me = x; });
    if (!me || !me.gKey || me.gN < 2) return;
    var grp = all.filter(function (x) { return x.gKey === me.gKey; });
    var i = grp.indexOf(me), j = i + dir;
    if (i < 0 || j < 0 || j >= grp.length) return;
    var t = grp[i]; grp[i] = grp[j]; grp[j] = t;
    rkManual = lj(RK_MANUAL_KEY, {});
    grp.forEach(function (x, k) { rkManual[x.id] = k; });
    rkManualSave();
    el._all = rkRows();
    renderRankBody(el);
  }

  function rkOpt(value, label, cur) { return '<option value="' + esc(value) + '"' + (String(value) === String(cur) ? ' selected' : '') + '>' + esc(label) + '</option>'; }

  function rkEditor(x, ar, all) {
    var api = ratingApi(), dr = rkDraft[x.id] || {};
    var cells = api.criteria.map(function (c) {
      var v = (c in dr) ? dr[c] : (typeof x.sc[c] === 'number' ? x.sc[c] : '');
      return '<label>' + esc(c) + (c === 'Inspire' ? ' (+)' : '') + '<input type="number" min="0" max="5" step="' + (c === 'Inspire' ? '0.1' : '0.5') + '" inputmode="decimal" data-rk-in="' + esc(c) + '" data-id="' + esc(x.id) + '" value="' + esc(v) + '"></label>';
    }).join('');
    var nos = (x.id in rkNos) ? rkNos[x.id] : x.nos;
    return '<tr class="gvk-edit" data-edit="' + esc(x.id) + '"><td colspan="8"><div class="gvk-grid">' + cells + '</div>' +
      '<div class="gvk-prev"><label style="flex-direction:row;display:flex;gap:6px;align-items:center"><input type="checkbox" data-rk-nos="' + esc(x.id) + '"' + (nos ? ' checked' : '') + '> ' + (ar ? 'حنين للماضي' : 'Nostalgic') + '</label>' +
      '<span data-rk-prev="' + esc(x.id) + '"></span>' +
      '<button type="button" class="gvk-btn pri" data-rk-save="' + esc(x.id) + '">' + (ar ? 'حفظ التقييم' : 'Save rating') + '</button>' +
      '<button type="button" class="gvk-btn" data-rk-close="' + esc(x.id) + '">' + (ar ? 'إغلاق' : 'Close') + '</button></div></td></tr>';
  }

  function rkPreview(id, el) {
    var api = ratingApi(), all = el._all || [], me = null;
    all.forEach(function (x) { if (x.id === id) me = x; });
    var span = el.querySelector('[data-rk-prev="' + id + '"]'); if (!me || !span) return;
    var ar = L() === 'ar', sc = {};
    Array.prototype.forEach.call(el.querySelectorAll('[data-rk-in][data-id="' + id + '"]'), function (inp) {
      var c = inp.getAttribute('data-rk-in'), raw = inp.value;
      if (raw === '' || isNaN(Number(raw))) return;
      var v = Math.min(5, Math.max(0, Number(raw)));
      sc[c] = c === 'Inspire' ? Math.round(v * 10) / 10 : Math.round(v * 2) / 2;
    });
    var tot = api.totals(sc), nosBox = el.querySelector('[data-rk-nos="' + id + '"]');
    var nos = nosBox ? nosBox.checked : me.nos;
    var n = tot ? tot.rating10 : me.n;
    var v = nos ? 'NOSTALGIC' : (api.verdictFromRating(n) || me.v);
    var item = { id: id, n: n, pos: RANK_ORDER.indexOf(v), name: me.name }, newRank = 1;
    all.forEach(function (o) { if (o.id !== id && rkCmp(o, item) < 0) newRank++; });
    var diff = me.rank - newRank, arrow = diff > 0 ? '▲ ' + dig(diff) : (diff < 0 ? '▼ ' + dig(-diff) : '＝');
    span.innerHTML = (ar ? 'الدرجة: ' : 'Score: ') + '<b>' + esc(n == null ? '—' : fmtN(n)) + '</b> ' + vBadge(v) +
      ' &nbsp; ' + (ar ? 'الترتيب: ' : 'Rank: ') + '#' + dig(me.rank) + ' → <b>#' + dig(newRank) + '</b> ' + arrow;
  }

  function rkSaveOne(id, el) {
    var api = ratingApi(), ar = L() === 'ar', me = null;
    (el._all || []).forEach(function (x) { if (x.id === id) me = x; });
    if (!me) return;
    var scores = {};
    Array.prototype.forEach.call(el.querySelectorAll('[data-rk-in][data-id="' + id + '"]'), function (inp) {
      scores[inp.getAttribute('data-rk-in')] = inp.value === '' ? null : Number(inp.value);
    });
    var nosBox = el.querySelector('[data-rk-nos="' + id + '"]'), item = { id: id, scores: scores };
    if (nosBox && nosBox.checked !== !!me.nos) item.nostalgic = nosBox.checked;
    var res = api.saveMany([item]) || {}, r = res[Number(id)] || {};
    delete rkDraft[id]; delete rkNos[id]; delete rkExp[id];
    rkMsg = (ar ? 'تم حفظ «' : 'Saved “') + me.name + (ar ? '» — الدرجة ' : '” — score ') + (me.n == null ? '—' : fmtN(me.n)) + ' → ' + (r.total == null ? '—' : fmtN(r.total));
    setTimeout(function () { renderRanking(); }, 450);
  }

  function rkRadar(items, crits) {
    var cx = 150, cy = 150, R = 100, n = crits.length;
    function pt(i, v) { var a = (-90 + i * 360 / n) * Math.PI / 180; return [cx + Math.cos(a) * R * v / 5, cy + Math.sin(a) * R * v / 5]; }
    var g = '';
    for (var r = 1; r <= 5; r++) {
      g += '<polygon points="' + crits.map(function (c, i) { return pt(i, r).join(','); }).join(' ') + '" fill="none" stroke="currentColor" stroke-opacity="' + (r === 5 ? .35 : .15) + '"/>';
    }
    crits.forEach(function (c, i) {
      var e = pt(i, 5), l = pt(i, 5.9), anc = l[0] < cx - 8 ? 'end' : (l[0] > cx + 8 ? 'start' : 'middle');
      g += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="currentColor" stroke-opacity=".2"/>' +
        '<text x="' + l[0] + '" y="' + (l[1] + 4) + '" text-anchor="' + anc + '" font-size="11" fill="currentColor">' + esc(c) + '</text>';
    });
    items.forEach(function (x, k) {
      var pts = crits.map(function (c, i) { return pt(i, typeof x.sc[c] === 'number' ? Math.min(5, Math.max(0, x.sc[c])) : 0).join(','); }).join(' ');
      g += '<polygon points="' + pts + '" fill="' + RK_COLORS[k] + '" fill-opacity=".14" stroke="' + RK_COLORS[k] + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    return '<svg viewBox="0 0 300 300" role="img" aria-label="radar">' + g + '</svg>';
  }

  function rkCompare(all, ar) {
    var items = rkSel.map(function (id) { return all.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
    if (!items.length) return '';
    var head = '<h4>' + (ar ? 'مقارنة الألعاب' : 'Compare games') + ' <span style="opacity:.7;font-weight:400;font-size:13px">' + dig(items.length) + '/' + dig(RK_MAXCMP) + '</span>' +
      '<button type="button" class="gvk-btn" data-rk-clearcmp>' + (ar ? 'مسح المقارنة' : 'Clear') + '</button></h4>';
    if (items.length < 2) return '<div class="gvk-cmp">' + head + '<div class="gvi-empty">' + (ar ? 'اختر لعبة أخرى على الأقل (حتى ' + RK_MAXCMP + ') بالعلامة بجانب اسمها.' : 'Pick at least one more game (up to ' + RK_MAXCMP + ') with the checkbox.') + '</div></div>';
    var crits = ratingApi().criteria;
    function cellsFor(vals, fmt, scale) {
      var nums = vals.filter(function (v) { return typeof v === 'number'; }), mx = Math.max.apply(null, nums), mn = Math.min.apply(null, nums);
      var mark = nums.length >= 2 && mx !== mn;
      return vals.map(function (v) {
        if (typeof v !== 'number') return '<td><span class="gvk-cv" style="opacity:.45"><b>—</b></span></td>';
        var cls = mark ? (v === mx ? ' hi' : (v === mn ? ' lo' : '')) : '';
        return '<td><span class="gvk-cv' + cls + '"><i style="width:' + Math.round(Math.min(v / scale, 1) * 100) + '%"></i><b>' + esc(fmt(v)) + '</b></span></td>';
      }).join('');
    }
    var wins = items.map(function () { return 0; });
    var rows = '';
    rows += '<tr><td>' + (ar ? 'الدرجة (من 10)' : 'Score (of 10)') + '</td>' + cellsFor(items.map(function (x) { return x.n; }), fmtN, 10) + '</tr>';
    rows += '<tr><td>' + (ar ? 'التقييم' : 'Rating') + '</td>' + items.map(function (x) { return '<td>' + vBadge(x.v) + '</td>'; }).join('') + '</tr>';
    rows += '<tr><td>' + (ar ? 'الترتيب العام' : 'Overall rank') + '</td>' + items.map(function (x) { return '<td>#' + dig(x.rank) + '</td>'; }).join('') + '</tr>';
    crits.forEach(function (c) {
      var vals = items.map(function (x) { return typeof x.sc[c] === 'number' ? x.sc[c] : null; });
      var nums = vals.filter(function (v) { return v != null; });
      if (nums.length >= 2) { var mx = Math.max.apply(null, nums); if (mx !== Math.min.apply(null, nums)) vals.forEach(function (v, i) { if (v === mx) wins[i]++; }); }
      rows += '<tr><td>' + esc(c) + '</td>' + cellsFor(vals, function (v) { return dig(v); }, 5) + '</tr>';
    });
    rows += '<tr><td>' + (ar ? 'عدد المعايير المتفوقة' : 'Criteria won') + '</td>' + items.map(function (x, i) { return '<td><b>' + dig(wins[i]) + '</b></td>'; }).join('') + '</tr>';
    rows += '<tr><td>' + (ar ? 'سنة الإصدار' : 'Year') + '</td>' + items.map(function (x) { return '<td>' + (x.y || '—') + '</td>'; }).join('') + '</tr>';
    rows += '<tr><td>' + (ar ? 'النوع' : 'Genre') + '</td>' + items.map(function (x) { return '<td>' + esc(x.genre || '—') + '</td>'; }).join('') + '</tr>';
    rows += '<tr><td>' + (ar ? 'مرات اللعب' : 'Plays') + '</td>' + items.map(function (x) { return '<td>' + (x.plays ? dig(x.plays) + '×' : '—') + '</td>'; }).join('') + '</tr>';
    var th = items.map(function (x, k) {
      return '<th style="border-top-color:' + RK_COLORS[k] + '">' + esc(x.name) + '<button type="button" class="gvk-cmp-x" data-rk-unpick="' + esc(x.id) + '" title="' + esc(ar ? 'إزالة' : 'Remove') + '">✕</button></th>';
    }).join('');
    var legend = items.map(function (x, k) { return '<span><u style="background:' + RK_COLORS[k] + '"></u>' + esc(x.name) + '</span>'; }).join('');
    return '<div class="gvk-cmp">' + head + '<div class="gvk-cmp-wrap"><div class="gvi-scroll" style="flex:1 1 420px"><table class="gvk-cmp-tbl"><thead><tr><th></th>' + th + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="gvk-radar">' + rkRadar(items, crits) + '<div class="gvk-leg">' + legend + '</div></div></div>' +
      '<div class="gvi-empty" style="margin-top:6px">' + (ar ? 'الأخضر = الأعلى في المعيار، الأحمر = الأقل (لما يكون في فرق بين الألعاب).' : 'Green = highest in that criterion, red = lowest (when games differ).') + '</div></div>';
  }

  function renderRankBody(el) {
    var ar = L() === 'ar', api = ratingApi();
    var all = el._all, list = rkFilter(all);
    var nums = list.filter(function (x) { return x.n != null; }).map(function (x) { return x.n; }).sort(function (a, b) { return a - b; });
    var avg = nums.length ? nums.reduce(function (a, b) { return a + b; }, 0) / nums.length : null;
    var med = nums.length ? (nums.length % 2 ? nums[(nums.length - 1) / 2] : (nums[nums.length / 2 - 1] + nums[nums.length / 2]) / 2) : null;
    var shortC = { Gameplay: 'Gam', Soundtracks: 'Sou', Graphic: 'Gra', Missions: 'Mis', Story: 'Sto', Performance: 'Per', Characters: 'Cha', Inspire: 'Ins' };
    var body = list.map(function (x) {
      var chips = api.criteria.map(function (c) {
        var v = x.sc[c], has = typeof v === 'number', cls = !has ? ' na' : (v >= 4.5 ? ' hi' : (v <= 2 ? ' lo' : ''));
        return '<span class="gvk-c' + cls + '" title="' + esc(c) + '">' + (has ? esc(dig(v)) : '·') + '<small>' + esc(shortC[c] || c.slice(0, 3)) + '</small></span>';
      }).join('');
      var fl = '';
      if (x.tie) fl += '<span class="gvk-fl t" title="' + esc(ar ? 'ألعاب لها نفس الدرجة: ' + x.tieN : 'Games with the same score: ' + x.tieN) + '">= ' + dig(x.tieN) + '</span>';
      if (x.border) fl += '<span class="gvk-fl w" title="' + esc(x.border.d < 0 ? (ar ? 'ينقصها ' + dig(Math.abs(x.border.d)) + ' لتدخل «' : 'Needs ' + Math.abs(x.border.d) + ' more for “') + V_NAMES[x.border.v][ar ? 1 : 0] + (ar ? '»' : '”') : (ar ? 'تتخطى حد «' : 'Just over “') + V_NAMES[x.border.v][ar ? 1 : 0] + (ar ? '» بـ ' + dig(x.border.d) : '” by ' + x.border.d)) + '">' + (ar ? 'على الحافة' : 'Edge') + '</span>';
      if (x.noCrit) fl += '<span class="gvk-fl w">' + (ar ? 'بدون معايير' : 'No criteria') + '</span>';
      else if (x.partial) fl += '<span class="gvk-fl w">' + dig(x.cnt) + '/' + dig(x.baseN) + '</span>';
      if (x.goty) fl += '<span class="gvk-fl">GOTY</span>';
      var picked = rkSel.indexOf(x.id) >= 0;
      var mv = '<td class="gvk-mv">';
      if (x.gN > 1) {
        mv += '<button type="button" class="gvk-mvb" data-rk-move="' + esc(x.id) + '" data-dir="-1"' + (x.gI === 0 ? ' disabled' : '') + ' title="' + esc(ar ? 'ارفع اللعبة (وسط المتعادلين)' : 'Move up (among tied games)') + '">▲</button>' +
          '<button type="button" class="gvk-mvb" data-rk-move="' + esc(x.id) + '" data-dir="1"' + (x.gI === x.gN - 1 ? ' disabled' : '') + ' title="' + esc(ar ? 'نزّل اللعبة (وسط المتعادلين)' : 'Move down (among tied games)') + '">▼</button>';
      }
      mv += '</td>';
      var row = '<tr data-id="' + esc(x.id) + '"><td><input type="checkbox" class="gvk-pick" data-rk-pick="' + esc(x.id) + '"' + (picked ? ' checked' : '') + ' title="' + esc(ar ? 'أضف للمقارنة' : 'Add to compare') + '"></td><td>' + dig(x.rank) + '</td><td class="gvi-tg"><button type="button" class="gvk-name" data-rk-open="' + esc(x.id) + '" title="' + esc(ar ? 'اضغط لإعادة التقييم' : 'Click to re-rate') + '">' + esc(x.name) + '</button></td><td>' + (x.y || '—') + '</td><td>' + esc(x.genre || '—') + '</td><td>' + totalCell(x.n) + '</td><td>' + vBadge(x.v) + '</td><td><div class="gvk-crit">' + chips + '</div></td><td>' + (fl || '') + '</td><td>' + (x.plays ? dig(x.plays) + '×' + (x.last ? ' · ' + esc(x.last) : '') : '—') + '</td>' + mv + '</tr>';
      return row + (rkExp[x.id] ? rkEditor(x, ar, all).replace('colspan="8"', 'colspan="11"') : '');
    }).join('');
    var host = el.querySelector('#gvk-body');
    host.innerHTML = rkCompare(all, ar) +
      '<div class="gvk-sum"><b>' + dig(list.length) + (ar ? ' لعبة' : ' games') + '</b>' +
      (avg != null ? (ar ? ' · المتوسط ' : ' · Avg ') + dig(Math.round(avg * 10) / 10) + (ar ? ' · الوسيط ' : ' · Median ') + dig(Math.round(med * 10) / 10) : '') +
      ' <span style="opacity:.65">' + (ar ? '(# = الترتيب بين كل الألعاب — الأسهم ▲▼ لترتيب الألعاب المتعادلة يدويًا)' : '(# = rank among all games — use ▲▼ to order tied games manually)') + '</span>' +
      (Object.keys(rkManual).length ? ' <button type="button" class="gvk-btn" data-rk-clearmanual style="padding:2px 8px;font-size:12px">' + (ar ? 'مسح الترتيب اليدوي' : 'Clear manual order') + '</button>' : '') + '</div>' +
      (list.length ? '<div class="gvi-scroll"><table class="gvi-table"><thead><tr><th>' + (ar ? 'قارن' : 'Cmp') + '</th><th>#</th><th>' + (ar ? 'اللعبة' : 'Game') + '</th><th>' + (ar ? 'السنة' : 'Year') + '</th><th>' + (ar ? 'النوع' : 'Genre') + '</th><th>' + (ar ? 'الدرجة' : 'Score') + '</th><th>' + (ar ? 'التقييم' : 'Rating') + '</th><th>' + (ar ? 'المعايير (من 5)' : 'Criteria (of 5)') + '</th><th>' + (ar ? 'تنبيهات' : 'Flags') + '</th><th>' + (ar ? 'اللعب' : 'Plays') + '</th><th>' + (ar ? 'تحريك' : 'Move') + '</th></tr></thead><tbody>' + body + '</tbody></table></div>'
        : '<div class="gvi-empty">' + (ar ? 'لا توجد ألعاب مطابقة للفلاتر.' : 'No games match the filters.') + '</div>');
    Array.prototype.forEach.call(host.querySelectorAll('.gvk-edit'), function (tr) { rkPreview(tr.getAttribute('data-edit'), el); });
  }

  function renderRanking() {
    var el = root && root.querySelector('#gvi-ranking'); if (!el) return;
    if (!ratingApi()) { el.innerHTML = '<div class="gvi-empty">' + esc(t('ratingNoApi')) + '</div>'; return; }
    rkCss();
    var ar = L() === 'ar', api = ratingApi(), all = rkRows();
    el._all = all;
    var years = [], genres = [];
    all.forEach(function (x) { if (x.y && years.indexOf(x.y) < 0) years.push(x.y); if (x.genre && genres.indexOf(x.genre) < 0) genres.push(x.genre); });
    years.sort(function (a, b) { return b - a; }); genres.sort();
    var cnt = { tie: 0, border: 0, partial: 0, nocrit: 0, nos: 0, goty: 0, noplay: 0 };
    all.forEach(function (x) { if (x.tie) cnt.tie++; if (x.border) cnt.border++; if (x.partial || x.noCrit) cnt.partial++; if (x.noCrit) cnt.nocrit++; if (x.nos) cnt.nos++; if (x.goty) cnt.goty++; if (x.plays === 0) cnt.noplay++; });
    var chips = [['all', ar ? 'الكل' : 'All', all.length], ['tie', ar ? 'تعادل في الدرجة' : 'Tied scores', cnt.tie], ['border', ar ? 'على حافة تصنيف' : 'On a tier edge', cnt.border],
      ['partial', ar ? 'تقييم ناقص' : 'Incomplete', cnt.partial], ['nocrit', ar ? 'بدون معايير (درجة فقط)' : 'Score only', cnt.nocrit], ['nos', ar ? 'حنين' : 'Nostalgic', cnt.nos],
      ['goty', ar ? 'لعبة السنة' : 'GOTY', cnt.goty], ['noplay', ar ? 'بدون سجل لعب' : 'No play log', cnt.noplay]];
    var tiers = {}; all.forEach(function (x) { tiers[x.v] = (tiers[x.v] || 0) + 1; });
    var maxT = Math.max.apply(null, RANK_ORDER.map(function (v) { return tiers[v] || 0; }).concat([1]));
    var sortOpts = [['score', ar ? 'الدرجة' : 'Score'], ['name', ar ? 'الاسم' : 'Name'], ['year', ar ? 'سنة الإصدار' : 'Release year'], ['plays', ar ? 'عدد مرات اللعب' : 'Times played'], ['last', ar ? 'آخر لعب' : 'Last played'], ['cnt', ar ? 'اكتمال المعايير' : 'Criteria completeness']]
      .concat(api.criteria.map(function (c) { return ['c:' + c, (ar ? 'معيار: ' : 'Criterion: ') + c]; }));
    el.innerHTML =
      (rkMsg ? '<div class="gvk-msg">' + esc(rkMsg) + '</div>' : '') +
      '<div class="gvk-dist">' + RANK_ORDER.map(function (v) {
        var n = tiers[v] || 0;
        return '<button type="button" class="gvk-d' + (rank.verdict === v ? ' on' : '') + '" data-rk-tier="' + esc(v) + '">' + vBadge(v) + '<i style="width:' + Math.round(n / maxT * 100) + '%"></i><small>' + dig(n) + (ar ? ' لعبة' : '') + '</small></button>';
      }).join('') + '</div>' +
      '<div class="gvk-chips">' + chips.map(function (c) { return '<button type="button" class="gvk-chip' + (rank.flag === c[0] ? ' on' : '') + '" data-rk-flag="' + c[0] + '">' + esc(c[1]) + '<b>' + dig(c[2]) + '</b></button>'; }).join('') + '</div>' +
      '<div class="gvk-bar">' +
        '<label>' + (ar ? 'بحث' : 'Search') + '<input type="text" data-rk-q value="' + esc(rank.q) + '" placeholder="' + esc(ar ? 'اسم اللعبة…' : 'Game name…') + '"></label>' +
        '<label>' + (ar ? 'سنة الإصدار' : 'Release year') + '<select class="gvi-sel" data-rank="year">' + rkOpt('all', ar ? 'الكل' : 'All', rank.year) + years.map(function (y) { return rkOpt(y, y, rank.year); }).join('') + '</select></label>' +
        '<label>' + (ar ? 'التقييم' : 'Rating') + '<select class="gvi-sel" data-rank="verdict">' + rkOpt('all', ar ? 'الكل' : 'All', rank.verdict) + RANK_ORDER.map(function (v) { return rkOpt(v, V_NAMES[v][ar ? 1 : 0], rank.verdict); }).join('') + '</select></label>' +
        '<label>' + (ar ? 'النوع' : 'Genre') + '<select class="gvi-sel" data-rank="genre">' + rkOpt('all', ar ? 'الكل' : 'All', rank.genre) + genres.map(function (g) { return rkOpt(g, g, rank.genre); }).join('') + '</select></label>' +
        '<label>' + (ar ? 'الدرجة من' : 'Score from') + '<input type="number" min="0" max="10" step="0.1" data-rank="min" value="' + esc(rank.min) + '"></label>' +
        '<label>' + (ar ? 'إلى' : 'to') + '<input type="number" min="0" max="10" step="0.1" data-rank="max" value="' + esc(rank.max) + '"></label>' +
        '<label>' + (ar ? 'ترتيب حسب' : 'Sort by') + '<select class="gvi-sel" data-rank="sort">' + sortOpts.map(function (o) { return rkOpt(o[0], o[1], rank.sort); }).join('') + '</select></label>' +
        '<label>' + (ar ? 'الاتجاه' : 'Direction') + '<select class="gvi-sel" data-rank="dir">' + rkOpt('desc', ar ? 'من الأعلى للأقل' : 'High → low', rank.dir) + rkOpt('asc', ar ? 'من الأقل للأعلى' : 'Low → high', rank.dir) + '</select></label>' +
        '<button type="button" class="gvk-btn" data-rk-reset>' + (ar ? 'مسح الفلاتر' : 'Reset') + '</button>' +
      '</div><div id="gvk-body"></div>';
    renderRankBody(el);
    if (el._bound) return; el._bound = true;
    el.addEventListener('change', function (e) {
      var s = e.target.closest('[data-rank]'); if (s) { e.stopPropagation(); rank[s.getAttribute('data-rank')] = s.value; if (s.getAttribute('data-rank') === 'sort') rank.dir = s.value === 'name' ? 'asc' : 'desc'; rkSave(); rkMsg = ''; renderRanking(); return; }
      var pk = e.target.closest('[data-rk-pick]');
      if (pk) {
        var pid = pk.getAttribute('data-rk-pick'), ix = rkSel.indexOf(pid);
        if (pk.checked) {
          if (ix < 0) {
            if (rkSel.length >= RK_MAXCMP) { pk.checked = false; var sm = el.querySelector('.gvk-sum'); if (sm && !sm.querySelector('.gvk-lim')) sm.insertAdjacentHTML('afterbegin', '<span class="gvk-fl w gvk-lim">' + (L() === 'ar' ? 'الحد الأقصى ' + dig(RK_MAXCMP) + ' ألعاب للمقارنة' : 'Max ' + RK_MAXCMP + ' games') + '</span> '); return; }
            rkSel.push(pid);
          }
        } else if (ix >= 0) rkSel.splice(ix, 1);
        renderRankBody(el); return;
      }
      var n = e.target.closest('[data-rk-nos]'); if (n) { rkNos[n.getAttribute('data-rk-nos')] = n.checked; rkPreview(n.getAttribute('data-rk-nos'), el); }
    });
    el.addEventListener('input', function (e) {
      if (e.target.matches('[data-rk-q]')) { rank.q = e.target.value; renderRankBody(el); return; }
      var i = e.target.closest('[data-rk-in]'); if (i) { var id = i.getAttribute('data-id'); (rkDraft[id] = rkDraft[id] || {})[i.getAttribute('data-rk-in')] = i.value; rkPreview(id, el); }
    });
    el.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('[data-rk-move]'))) { if (!b.disabled) rkMove(b.getAttribute('data-rk-move'), Number(b.getAttribute('data-dir')), el); return; }
      if (e.target.closest('[data-rk-clearmanual]')) { rkManual = {}; rkManualSave(); el._all = rkRows(); renderRankBody(el); return; }
      if ((b = e.target.closest('[data-rk-unpick]'))) { var u = rkSel.indexOf(b.getAttribute('data-rk-unpick')); if (u >= 0) rkSel.splice(u, 1); renderRankBody(el); return; }
      if (e.target.closest('[data-rk-clearcmp]')) { rkSel = []; renderRankBody(el); return; }
      if ((b = e.target.closest('[data-rk-tier]'))) { var v = b.getAttribute('data-rk-tier'); rank.verdict = rank.verdict === v ? 'all' : v; rkSave(); renderRanking(); return; }
      if ((b = e.target.closest('[data-rk-flag]'))) { rank.flag = b.getAttribute('data-rk-flag'); rkSave(); renderRanking(); return; }
      if (e.target.closest('[data-rk-reset]')) { rank = Object.assign({}, RK_DEF, { q: '' }); rkSave(); rkMsg = ''; renderRanking(); return; }
      if ((b = e.target.closest('[data-rk-open]'))) { var id = b.getAttribute('data-rk-open'); if (rkExp[id]) delete rkExp[id]; else rkExp[id] = true; renderRankBody(el); return; }
      if ((b = e.target.closest('[data-rk-close]'))) { var c = b.getAttribute('data-rk-close'); delete rkExp[c]; delete rkDraft[c]; delete rkNos[c]; renderRankBody(el); return; }
      if ((b = e.target.closest('[data-rk-save]'))) { rkSaveOne(b.getAttribute('data-rk-save'), el); }
    });
  }

  function renderReportTabs() {
    if (!root) return;
    if (reportTab === 'ranking') renderRanking();
    root.querySelectorAll('.gvi-report-tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-report') === reportTab);
    });
    root.querySelectorAll('.gvi-report-panel').forEach(function (p) {
      p.style.display = p.getAttribute('data-panel') === reportTab ? 'block' : 'none';
    });
  }

  var CSS =
    '#insights-section .gvi-head h2{margin:0 0 4px}' +
    '#insights-section .gvi-head p{margin:0 0 14px;opacity:.7;font-size:13px}' +
    '#insights-section .gvi-report-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 14px;border-bottom:1px solid var(--line,rgba(255,255,255,.12));padding-bottom:10px}' +
    '#insights-section .gvi-report-tab{appearance:none;border:1px solid var(--line-strong,rgba(255,255,255,.2));background:var(--panel-2,rgba(255,255,255,.05));color:inherit;padding:9px 15px;border-radius:6px;cursor:pointer;font-weight:600;transition:.15s}' +
    '#insights-section .gvi-report-tab:hover,#insights-section .gvi-report-tab.active{border-color:var(--brass,#c9963f);background:rgba(201,150,63,.12);color:var(--brass-bright,#e3b15c)}' +
    '#insights-section .gvi-report-panel{background:var(--panel,rgba(255,255,255,.035));border:1px solid var(--line,rgba(255,255,255,.12));border-radius:8px;overflow:visible;position:relative}' +
    '#insights-section .gvi-panel-inner{padding:16px 18px;min-height:220px}' +
    '#insights-section .gvi-panel-title h3{margin:0 0 4px;font-size:18px}' +
    '#insights-section .gvi-panel-title p{margin:0 0 14px;opacity:.65;font-size:12px}' +
    '#insights-section .gvi-search{position:relative;max-width:560px;margin:8px 0 16px;z-index:1000}' +
    '#insights-section .gvi-search .search-sugg{z-index:10001;max-height:520px;overflow:auto}' +
    '#insights-section .gvi-empty{opacity:.6;padding:8px 0;font-size:13px}' +
    '#insights-section .gvi-card{display:flex;gap:16px;align-items:flex-start;background:var(--panel-2,rgba(255,255,255,.04));border:1px solid var(--line,rgba(255,255,255,.12));border-radius:6px;padding:14px}' +
    '#insights-section .gvi-cover{width:90px;height:120px;object-fit:cover;border-radius:4px;border:1px solid var(--line-strong,rgba(255,255,255,.2));flex:0 0 90px}' +
    '#insights-section .gvi-card-body{flex:1;min-width:0}.gvi-gname{margin:0 0 10px;font-size:20px}' +
    '#insights-section .gvi-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}' +
    '#insights-section .gvi-kpi{background:var(--panel-2,rgba(255,255,255,.05));border:1px solid var(--line,rgba(255,255,255,.12));padding:10px 12px;border-radius:6px}' +
    '#insights-section .gvi-kpi b{display:block;font-size:17px;color:var(--brass-bright,#e3b15c);margin-top:4px}.gvi-kpi span{font-size:12px;opacity:.75}' +
    '#insights-section .gvi-rel{display:block;font-size:12px;font-weight:400;opacity:.7;color:inherit;margin-top:2px}' +
    '#insights-section .gvi-section-title h3{margin:0 0 10px;font-size:18px}' +
    '#insights-section .gvi-kpis-s{margin-bottom:10px}.gvi-tool{margin:8px 0;font-size:13px}' +
    '#insights-section .gvi-sel{background:var(--panel-2,#262b1d);color:inherit;border:1px solid var(--line,rgba(255,255,255,.2));border-radius:4px;padding:4px 8px;margin-inline-start:6px}' +
    '#insights-section .gvi-scroll{overflow-x:auto}.gvi-table{width:100%;border-collapse:collapse;font-size:13px}.gvi-table th,.gvi-table td{padding:7px 8px;text-align:start;border-bottom:1px solid var(--line,rgba(255,255,255,.1));vertical-align:middle}.gvi-table th{opacity:.7;font-weight:600;white-space:nowrap}.gvi-tg{min-width:180px}.gvi-name{font-weight:600}' +
    '#insights-section .gvi-cnt{display:flex;align-items:center;gap:10px;min-width:130px}.gvi-cnt b{min-width:26px;color:var(--brass-bright,#e3b15c)}.gvi-bt{flex:1;height:8px;background:rgba(127,127,127,.18);border-radius:4px;overflow:hidden;display:block}.gvi-bt i{display:block;height:100%;background:var(--brass,#c9963f);border-radius:4px}' +
    '#insights-section .gvi-note{font-size:12px;opacity:.65;margin:10px 0 0}.gvi-more{margin-top:8px;padding:7px 18px;background:var(--panel-2,rgba(255,255,255,.06));color:inherit;border:1px solid var(--line-strong,rgba(255,255,255,.25));border-radius:4px;cursor:pointer}.gvi-more:hover{border-color:var(--brass,#c9963f)}' +
    '#insights-section .gvi-best-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:14px}.gvi-best-head h3{margin:0 0 4px;font-size:18px}.gvi-best-head p{margin:0;opacity:.65;font-size:12px}' +
    '#insights-section .gvi-reset{border:1px solid var(--line-strong,rgba(255,255,255,.2));background:var(--panel-2,rgba(255,255,255,.05));color:inherit;border-radius:5px;padding:7px 11px;cursor:pointer;white-space:nowrap}.gvi-reset:hover{border-color:var(--brass,#c9963f)}' +
    '#insights-section .gvi-best-winner{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:14px;background:linear-gradient(90deg,rgba(201,150,63,.16),rgba(255,255,255,.025));border:1px solid var(--brass,#c9963f);border-radius:7px;padding:13px 15px;margin-bottom:12px}' +
    '#insights-section .gvi-best-winner span{font-size:12px;opacity:.7}.gvi-best-winner strong{font-size:20px;color:var(--brass-bright,#e3b15c)}.gvi-best-winner small{opacity:.65}' +
    '#insights-section .gvi-check-hint{font-size:12px;opacity:.6;margin:0 0 10px}' +
    '#insights-section .gvi-years{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px}' +
    '#insights-section .gvi-year{border:1px solid var(--line,rgba(255,255,255,.12));background:var(--panel-2,rgba(255,255,255,.025));border-radius:6px;overflow:hidden}' +
    '#insights-section .gvi-year summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:11px 13px}.gvi-year summary::-webkit-details-marker{display:none}' +
    '#insights-section .gvi-year summary:hover{background:rgba(255,255,255,.035)}.gvi-year-main{display:flex;align-items:center;gap:9px}.gvi-year-main b{font-size:16px;color:var(--parchment,#e8ddc8)}.gvi-year-main small{font-size:11px;opacity:.55}.gvi-year-count{min-width:30px;text-align:center;font-family:var(--font-mono,monospace);font-weight:700;color:var(--brass-bright,#e3b15c);background:rgba(201,150,63,.12);border-radius:12px;padding:3px 7px}' +
    '#insights-section .gvi-year-body{border-top:1px solid var(--line,rgba(255,255,255,.1));padding:6px 10px 9px;max-height:390px;overflow:auto}' +
    '#insights-section .gvi-year-game{display:grid;grid-template-columns:20px 1fr auto;align-items:center;gap:8px;padding:7px 5px;border-bottom:1px solid rgba(255,255,255,.055);cursor:pointer}.gvi-year-game:last-child{border-bottom:0}.gvi-year-game:hover{background:rgba(255,255,255,.03)}' +
    '#insights-section .gvi-year-game{position:relative}#insights-section .gvi-year-game input{position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none}.gvi-check-box{width:15px;height:15px;border:1px solid var(--line-strong,rgba(255,255,255,.3));border-radius:3px;display:block;position:relative}.gvi-year-game.checked .gvi-check-box{background:var(--brass,#c9963f);border-color:var(--brass-bright,#e3b15c)}.gvi-year-game.checked .gvi-check-box:after{content:"✓";position:absolute;inset:0;display:grid;place-items:center;font-size:11px;color:#111;font-weight:900}' +
    '#insights-section .gvi-year-game-name{font-size:12.5px;line-height:1.3}.gvi-year-game-series{font-size:10.5px;opacity:.45;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '/* ===== Theme match: navy glass (same as Reports / main tabs) ===== */' +
    '#insights-section .gvi-head p{color:var(--parchment-dim);opacity:.9}' +
    '#insights-section .gvi-report-tabs{border-bottom:1px dashed rgba(130,170,210,.22)}' +
    '#insights-section .gvi-report-tab{background:linear-gradient(145deg,#122945,#0b1b31);border:1px solid rgba(130,170,210,.18);color:#d9e7f5;border-radius:12px;padding:10px 18px;box-shadow:inset 0 1px rgba(255,255,255,.05),0 5px 14px rgba(0,0,0,.2)}' +
    '#insights-section .gvi-report-tab:hover,#insights-section .gvi-report-tab.active{background:linear-gradient(145deg,#19395f,#0d2746);border-color:rgba(227,177,92,.65);color:var(--brass-bright,#e3b15c);transform:translateY(-1px);box-shadow:0 8px 22px rgba(0,0,0,.3),0 0 0 1px rgba(227,177,92,.12)}' +
    '#insights-section .gvi-report-panel{background:linear-gradient(145deg,rgba(9,22,38,.82),rgba(5,14,26,.78));border:1px solid rgba(130,170,210,.16);border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.2);backdrop-filter:blur(7px)}' +
    '#insights-section .gvi-panel-title h3,#insights-section .gvi-section-title h3,#insights-section .gvi-best-head h3{color:var(--parchment-dim);font-size:15px;font-weight:600}' +
    '#insights-section .gvi-card,#insights-section .gvi-kpi,#insights-section .gvi-year{background:rgba(7,19,34,.7);border-color:rgba(130,170,210,.16);border-radius:10px}' +
    '#insights-section .gvi-cover{border-color:rgba(130,170,210,.28)}' +
    '#insights-section .gvi-kpi span{color:var(--muted);opacity:1}' +
    '#insights-section .gvi-table th{color:var(--parchment-dim);background:rgba(255,255,255,.025);opacity:1}' +
    '#insights-section .gvi-table th,#insights-section .gvi-table td{border-bottom-color:rgba(130,170,210,.14)}' +
    '#insights-section .gvi-bt{background:rgba(4,12,22,.75)}' +
    '#insights-section .gvi-bt i{background:linear-gradient(90deg,var(--brass,#c9963f),var(--brass-bright,#e3b15c))}' +
    '#insights-section .gvi-sel{background:#0b1b31;color:#d9e7f5;border-color:rgba(130,170,210,.28);border-radius:8px}' +
    '#insights-section .gvi-more,#insights-section .gvi-reset{background:linear-gradient(145deg,#122945,#0b1b31);color:#d9e7f5;border:1px solid rgba(130,170,210,.22);border-radius:10px;transition:.18s}' +
    '#insights-section .gvi-more:hover,#insights-section .gvi-reset:hover{border-color:rgba(227,177,92,.65);color:var(--brass-bright,#e3b15c);background:linear-gradient(145deg,#19395f,#0d2746)}' +
    '#insights-section .gvi-best-winner{background:linear-gradient(90deg,rgba(227,177,92,.16),rgba(18,48,79,.35));border-color:rgba(227,177,92,.55);border-radius:12px}' +
    '#insights-section .gvi-best-winner span,#insights-section .gvi-best-winner small,#insights-section .gvi-check-hint,#insights-section .gvi-year-main small{color:var(--parchment-dim);opacity:.85}' +
    '#insights-section .gvi-year summary:hover{background:rgba(130,170,210,.08)}' +
    '#insights-section .gvi-year-body{border-top-color:rgba(130,170,210,.16)}' +
    '#insights-section .gvi-year-game{border-bottom-color:rgba(130,170,210,.10)}' +
    '#insights-section .gvi-year-game:hover{background:rgba(130,170,210,.09)}' +
    '#insights-section .gvi-year-game.checked{background:rgba(227,177,92,.08)}' +
    '#insights-section .gvi-check-box{border-color:rgba(130,170,210,.45)}' +
    '/* ----- light theme ----- */' +
    'body.light #insights-section .gvi-head p,body.light #insights-section .gvi-best-winner span,body.light #insights-section .gvi-best-winner small,body.light #insights-section .gvi-check-hint,body.light #insights-section .gvi-year-main small,body.light #insights-section .gvi-kpi span,body.light #insights-section .gvi-table th{color:var(--lt-text-soft,#2a5aa3)}' +
    'body.light #insights-section .gvi-report-tabs{border-bottom-color:var(--lt-silver-2,#b3d4f5)}' +
    'body.light #insights-section .gvi-report-tab,body.light #insights-section .gvi-more,body.light #insights-section .gvi-reset{background:linear-gradient(180deg,#ffffff,#e9eef5);color:var(--lt-text,#0a3a82);border-color:var(--lt-silver-2,#b3d4f5);box-shadow:0 2px 8px rgba(20,60,120,.08)}' +
    'body.light #insights-section .gvi-report-tab:hover,body.light #insights-section .gvi-report-tab.active,body.light #insights-section .gvi-more:hover,body.light #insights-section .gvi-reset:hover{background:linear-gradient(180deg,#ffffff,#e8f0fb);color:var(--lt-blue,#0b4fb3);border-color:var(--lt-blue-2,#1565d8);box-shadow:0 4px 14px rgba(20,60,120,.14)}' +
    'body.light #insights-section .gvi-report-panel{background:linear-gradient(180deg,#ffffff,#f3f6fb);border-color:var(--lt-silver-2,#b3d4f5);box-shadow:0 4px 14px rgba(20,60,120,.08);backdrop-filter:none}' +
    'body.light #insights-section .gvi-panel-title h3,body.light #insights-section .gvi-section-title h3,body.light #insights-section .gvi-best-head h3{color:var(--lt-blue-3,#0a2f6b)}' +
    'body.light #insights-section .gvi-card,body.light #insights-section .gvi-kpi,body.light #insights-section .gvi-year{background:var(--lt-tint,#e8f0fb);border-color:var(--lt-silver-2,#b3d4f5)}' +
    'body.light #insights-section .gvi-table th{background:var(--lt-tint,#e8f0fb)}' +
    'body.light #insights-section .gvi-table th,body.light #insights-section .gvi-table td{border-bottom-color:var(--lt-silver,#dfe5ec)}' +
    'body.light #insights-section .gvi-bt{background:var(--lt-silver,#dfe5ec)}' +
    'body.light #insights-section .gvi-bt i{background:linear-gradient(90deg,var(--lt-blue-2,#1565d8),var(--lt-blue,#0b4fb3))}' +
    'body.light #insights-section .gvi-sel{background:#fff;color:var(--lt-text,#0a3a82);border-color:var(--lt-silver-2,#b3d4f5)}' +
    'body.light #insights-section .gvi-best-winner{background:linear-gradient(90deg,rgba(21,101,216,.12),var(--lt-tint,#e8f0fb));border-color:var(--lt-blue-2,#1565d8)}' +
    'body.light #insights-section .gvi-best-winner strong,body.light #insights-section .gvi-kpi b,body.light #insights-section .gvi-cnt b{color:var(--lt-blue,#0b4fb3)}' +
    'body.light #insights-section .gvi-year-main b{color:var(--lt-blue-3,#0a2f6b)}' +
    'body.light #insights-section .gvi-year-count{background:rgba(21,101,216,.12);color:var(--lt-blue,#0b4fb3)}' +
    'body.light #insights-section .gvi-year summary:hover,body.light #insights-section .gvi-year-game:hover{background:rgba(21,101,216,.07)}' +
    'body.light #insights-section .gvi-year-body{border-top-color:var(--lt-silver-2,#b3d4f5)}' +
    'body.light #insights-section .gvi-year-game{border-bottom-color:var(--lt-silver,#dfe5ec)}' +
    'body.light #insights-section .gvi-year-game.checked{background:rgba(21,101,216,.09)}' +
    'body.light #insights-section .gvi-check-box{border-color:var(--lt-blue-2,#1565d8);background:#fff}' +
    'body.light #insights-section .gvi-year-game.checked .gvi-check-box{background:var(--lt-blue-2,#1565d8);border-color:var(--lt-blue,#0b4fb3)}' +
    'body.light #insights-section .gvi-year-game.checked .gvi-check-box:after{color:#fff}' +
    '#insights-section .gvr-head h3{margin:0 0 4px;font-size:20px}' +
    '#insights-section .gvr-head p{margin:0 0 10px;opacity:.75;font-size:13px;line-height:1.6}' +
    '#insights-section .gvr-scale{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}' +
    '#insights-section .gvr-toolbar{display:grid;gap:10px;padding:12px;border:1px solid var(--line-strong,rgba(255,255,255,.14));border-radius:12px;background:var(--panel-2,rgba(255,255,255,.04));margin-bottom:14px}' +
    '#insights-section .gvr-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}' +
    '#insights-section .gvr-spacer{flex:1}' +
    '#insights-section .gvr-search input{width:230px;max-width:100%;box-sizing:border-box;padding:8px 12px;border-radius:8px;border:1px solid var(--line-strong,rgba(255,255,255,.2));background:transparent;color:inherit;font:inherit;font-size:13px}' +
    '#insights-section .gvr-search input:focus,#insights-section .gvr-in:focus{outline:none;border-color:var(--brass,#c9963f);box-shadow:0 0 0 2px rgba(201,150,63,.25)}' +
    '#insights-section .gvr-sort{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}' +
    '#insights-section .gvr-lbl{opacity:.7;font-size:12px}' +
    '#insights-section .gvr-btn{appearance:none;border:1px solid var(--line-strong,rgba(255,255,255,.22));background:transparent;color:inherit;font:inherit;font-size:13px;padding:7px 13px;border-radius:8px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:.15s}' +
    '#insights-section .gvr-btn:hover{border-color:var(--brass,#c9963f)}' +
    '#insights-section .gvr-btn.on{border-color:var(--brass,#c9963f);background:rgba(201,150,63,.18);color:var(--brass-bright,#e3b15c);font-weight:700}' +
    '#insights-section .gvr-btn.ghost{opacity:.8}' +
    '#insights-section .gvr-btn.primary{background:var(--brass,#c9963f);border-color:var(--brass,#c9963f);color:#1a1305;font-weight:700}' +
    '#insights-section .gvr-btn.success{background:#1f9d5c;border-color:#1f9d5c;color:#fff;font-weight:700}' +
    '#insights-section .gvr-btn.danger{border-color:#c0504d;color:#ff8d8a}' +
    '#insights-section .gvr-arrow{font-size:10px}' +
    '#insights-section .gvr-check{display:inline-flex;gap:7px;align-items:center;font-size:13px;cursor:pointer}' +
    '#insights-section .gvr-stats span{margin-inline-end:14px;font-size:13px;opacity:.9}' +
    '#insights-section .gvr-stats b{color:var(--brass-bright,#e3b15c)}' +
    '#insights-section .gvr-dirty{font-size:12px;opacity:.75}' +
    '#insights-section .gvr-dirty.on{color:#ffb454;opacity:1;font-weight:700}' +
    '#insights-section .gvr-msg{font-size:12.5px;color:#45d483;font-weight:700;opacity:0;transition:opacity .3s}' +
    '#insights-section .gvr-msg.on{opacity:1}' +
    '#insights-section .only-edit{display:none}' +
    '#insights-section .is-editing .only-edit{display:inline-flex}' +
    '#insights-section .is-editing .only-view{display:none}' +
    '#insights-section .is-editing .gvr-savebar.only-edit{display:flex}' +
    '#insights-section .gvr-savebar{position:sticky;bottom:10px;z-index:6;align-items:center;gap:10px;padding:10px 14px;margin-top:14px;border-radius:12px;background:rgba(20,24,34,.97);border:1px solid var(--brass,#c9963f);box-shadow:0 8px 26px rgba(0,0,0,.45)}' +
    '#insights-section .gvr-year{border:1px solid var(--line-strong,rgba(255,255,255,.14));border-radius:12px;margin-bottom:12px;background:var(--panel,rgba(255,255,255,.03));overflow:hidden}' +
    '#insights-section .gvr-year>summary{display:flex;align-items:center;gap:14px;padding:12px 16px;cursor:pointer;list-style:none}' +
    '#insights-section .gvr-year>summary::-webkit-details-marker{display:none}' +
    '#insights-section .gvr-year>summary::before{content:\'\\25B8\';opacity:.6;transition:transform .15s}' +
    '#insights-section .gvr-year[open]>summary::before{transform:rotate(90deg)}' +
    '#insights-section .gvr-y-num{font-size:24px;font-weight:800;color:var(--brass-bright,#e3b15c);min-width:64px}' +
    '#insights-section .gvr-y-win{display:inline-flex;gap:6px;align-items:center;color:#ffd24d;font-weight:600;font-size:13px;min-width:0}' +
    '#insights-section .gvr-y-win svg{width:16px;height:16px;flex:none}' +
    '#insights-section .gvr-y-prog{margin-inline-start:auto;display:flex;align-items:center;gap:8px;font-size:12px}' +
    '#insights-section .gvr-y-bar{width:90px;height:6px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}' +
    '#insights-section .gvr-y-bar i{display:block;height:100%;background:linear-gradient(90deg,#1f9d5c,#45d483)}' +
    '#insights-section .gvr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px;padding:6px 14px 16px}' +
    '#insights-section .gvr-card{--vc:rgba(255,255,255,.22);display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;border:1px solid var(--line-strong,rgba(255,255,255,.14));border-inline-start:4px solid var(--vc);background:var(--panel-2,rgba(255,255,255,.04))}' +
    '#insights-section .gvr-card.is-winner{box-shadow:0 0 0 1px #d4af37,0 6px 20px rgba(212,175,55,.18)}' +
    '#insights-section .gvr-card.v-legendary{--vc:#ffd700}' +
    '#insights-section .gvr-card.v-epic{--vc:#c58bff}' +
    '#insights-section .gvr-card.v-great{--vc:#ffe44d}' +
    '#insights-section .gvr-card.v-very-good{--vc:#45d483}' +
    '#insights-section .gvr-card.v-good{--vc:#e6e6e6}' +
    '#insights-section .gvr-card.v-not-bad{--vc:#ff6b6b}' +
    '#insights-section .gvr-card.v-bad{--vc:#ff4d4d}' +
    '#insights-section .gvr-card.v-nostalgic{--vc:#d9a21b}' +
    '#insights-section .gvr-top{display:flex;gap:10px;align-items:center}' +
    '#insights-section .gvr-cover{position:relative;width:46px;height:62px;border-radius:7px;overflow:hidden;flex:none;background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center}' +
    '#insights-section .gvr-ini{font-weight:800;opacity:.45;font-size:20px}' +
    '#insights-section .gvr-cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    '#insights-section .gvr-title{flex:1;min-width:0}' +
    '#insights-section .gvr-name{font-weight:700;font-size:14.5px;line-height:1.35;white-space:normal;overflow-wrap:anywhere;word-break:break-word}' +
    '#insights-section .gvr-note{margin:0 0 10px;font-size:12.5px;color:var(--brass-bright,#e3b15c);opacity:.95}' +
    '#insights-section .gvr-crit.bonus{border:1px dashed #c58bff;background:rgba(168,85,247,.10)}' +
    '#insights-section .gvr-crit.bonus .gvr-crit-l{color:#c58bff;opacity:1;font-weight:700}' +
    '#insights-section .gvr-tag.np{border-color:#7c8aa5;color:#9fb0cc}' +
    'body.light #insights-section .gvr-note{color:#1565d8}' +
    'body.light #insights-section .gvr-crit.bonus{background:#f4ecff;border-color:#a56be0}body.light #insights-section .gvr-crit.bonus .gvr-crit-l{color:#7a2fc4}' +
    'body.light #insights-section .gvr-tag.np{color:#4d6a96;border-color:#9db3d3}' +
    '#insights-section .gvr-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11.5px;opacity:.8;margin-top:3px}' +
    '#insights-section .gvr-tag{padding:1px 8px;border-radius:99px;border:1px solid #e0a43a;color:#e0a43a;font-size:10.5px;font-weight:700}' +
    '#insights-section .gvr-score{display:flex;flex-direction:column;align-items:center;gap:4px;flex:none;min-width:76px}' +
    '#insights-section .gvr-total{display:flex;align-items:baseline;gap:2px}' +
    '#insights-section .gvr-total-n{font-size:25px;font-weight:800;line-height:1;color:var(--vc,#e3b15c)}' +
    '#insights-section .gvr-total-n.none{opacity:.35}' +
    '#insights-section .gvr-total-of{font-size:11px;opacity:.6}' +
    '#insights-section .gvr-crits{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}' +
    '#insights-section .gvr-crit{display:flex;flex-direction:column;gap:3px;padding:5px 5px 6px;border-radius:8px;background:rgba(255,255,255,.04);text-align:center;min-width:0;border:1px solid transparent}' +
    '#insights-section .gvr-crit.has{background:rgba(255,255,255,.08)}' +
    '#insights-section .gvr-crit-l{font-size:10px;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#insights-section .gvr-crit-v{font-size:15px}' +
    '#insights-section .is-editing .gvr-crit{border-color:rgba(255,255,255,.12)}' +
    '#insights-section .gvr-in{width:100%;box-sizing:border-box;text-align:center;padding:4px 2px;border-radius:6px;border:1px solid var(--line-strong,rgba(255,255,255,.2));background:transparent;color:inherit;font:inherit;font-size:14px;-moz-appearance:textfield}' +
    '#insights-section .gvr-in::-webkit-outer-spin-button,#insights-section .gvr-in::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}' +
    '#insights-section .gvr-foot{display:flex;align-items:center;justify-content:space-between;gap:8px}' +
    '#insights-section .gvr-nos{display:inline-flex;gap:6px;align-items:center;font-size:12.5px;cursor:pointer}' +
    '#insights-section .gvr-nos.off{opacity:.55;cursor:default}' +
    '#insights-section .gvr-goty{display:inline-flex;gap:6px;align-items:center;border:1px solid var(--line-strong,rgba(255,255,255,.2));background:transparent;color:inherit;font:inherit;font-size:12px;padding:5px 10px;border-radius:8px;cursor:pointer}' +
    '#insights-section .gvr-goty svg{width:15px;height:15px}' +
    '#insights-section .gvr-goty:disabled{cursor:default;opacity:.4}' +
    '#insights-section .gvr-goty.on,#insights-section .gvr-goty.on:disabled{opacity:1;color:#ffd24d;border-color:#d4af37;background:rgba(255,210,77,.14)}' +
    '#insights-section .gvi-v{display:inline-block;padding:3px 9px;border-radius:12px;border:1px solid currentColor;font-weight:700;font-size:12px;white-space:nowrap}' +
    '#insights-section .gvi-v-legendary{color:#ffd700;background:rgba(255,215,0,.12)}' +
    '#insights-section .gvi-v-epic{color:#c58bff;background:rgba(168,85,247,.14)}' +
    '#insights-section .gvi-v-nostalgic{color:#d9a21b;background:rgba(184,134,11,.14)}' +
    '#insights-section .gvi-v-great{color:#ffe44d;background:rgba(255,228,77,.1)}' +
    '#insights-section .gvi-v-very-good{color:#45d483;background:rgba(69,212,131,.1)}' +
    '#insights-section .gvi-v-good{color:#fff;background:rgba(255,255,255,.08)}' +
    '#insights-section .gvi-v-not-bad{color:#ff6b6b;background:rgba(255,82,82,.1)}' +
    '#insights-section .gvi-v-bad{color:#ff4d4d;background:rgba(139,0,0,.25)}' +
    '#insights-section .gvi-v-none{opacity:.35}' +
    '@media(max-width:560px){#insights-section .gvr-grid{grid-template-columns:1fr;padding:6px 10px 14px}#insights-section .gvr-search{flex:1 1 100%}#insights-section .gvr-search input{width:100%}#insights-section .gvr-y-bar{display:none}#insights-section .gvr-year>summary{gap:10px;padding:11px 12px}#insights-section .gvr-y-win span{max-width:130px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}' +
    'body.light #insights-section .gvr-toolbar,body.light #insights-section .gvr-card,body.light #insights-section .gvr-year{background:#fff;border-color:#cfe0f5}' +
    'body.light #insights-section .gvr-card{border-inline-start-color:var(--vc)}' +
    'body.light #insights-section .gvr-crit{background:#eef4fc}' +
    'body.light #insights-section .gvr-crit.has{background:#e1edfb}' +
    'body.light #insights-section .gvr-in,body.light #insights-section .gvr-search input{background:#fff;border-color:#b3d4f5;color:#10233f}' +
    'body.light #insights-section .gvr-btn{border-color:#b3d4f5;color:#10233f}' +
    'body.light #insights-section .gvr-btn.on{background:#e7f1ff;color:#1565d8;border-color:#1565d8}' +
    'body.light #insights-section .gvr-btn.primary{background:#1565d8;border-color:#1565d8;color:#fff}' +
    'body.light #insights-section .gvr-btn.success{background:#1f9d5c;color:#fff}' +
    'body.light #insights-section .gvr-btn.danger{color:#c22b2b;border-color:#e6a4a4}' +
    'body.light #insights-section .gvr-y-num,body.light #insights-section .gvr-stats b{color:#1565d8}' +
    'body.light #insights-section .gvr-y-bar{background:#dbe8f8}' +
    'body.light #insights-section .gvr-savebar{background:#fff;border-color:#1565d8;box-shadow:0 8px 26px rgba(21,101,216,.2)}' +
    'body.light #insights-section .gvr-card.v-good{--vc:#7f98b8}' +
    'body.light #insights-section .gvr-card.v-great{--vc:#d4b400}' +
    'body.light #insights-section .gvr-card.v-legendary{--vc:#d29a00}' +
    'body.light #insights-section .gvr-card.v-epic{--vc:#8a3fd6}' +
    'body.light #insights-section .gvr-card.v-very-good{--vc:#16a05a}' +
    'body.light #insights-section .gvr-y-win,body.light #insights-section .gvr-goty.on,body.light #insights-section .gvr-goty.on:disabled{color:#b87800}' +
    'body.light #insights-section .gvr-goty.on,body.light #insights-section .gvr-goty.on:disabled{background:#fff4cf;border-color:#d2a72e}' +
    'body.light #insights-section .gvr-goty{border-color:#b3d4f5}' +
    'body.light #insights-section .gvr-tag{color:#b87800;border-color:#d2a72e}' +
    'body.light #insights-section .gvi-v-legendary{color:#8a5d00;background:#fff4cf}' +
    'body.light #insights-section .gvi-v-epic{color:#7a2fc4;background:#f1e6ff}' +
    'body.light #insights-section .gvi-v-nostalgic{color:#7a5806;background:#f8edd2}' +
    'body.light #insights-section .gvi-v-great{color:#7a6a00;background:#fffadb}' +
    'body.light #insights-section .gvi-v-very-good{color:#0d7a45;background:#e6f6ee}' +
    'body.light #insights-section .gvi-v-good{color:#0a3a82;background:#eaf1fb}' +
    'body.light #insights-section .gvi-v-not-bad{color:#c22b2b;background:#fdeaea}' +
    'body.light #insights-section .gvi-v-bad{color:#8b0000;background:#fbe4e4}' +
    '@media(min-width:1001px){.tabnav{grid-template-columns:repeat(7,minmax(0,1fr)) !important}}@media(max-width:640px){.gvi-card{flex-direction:column}.gvi-best-winner{grid-template-columns:1fr}.gvi-years{grid-template-columns:1fr}}';

  function inject() {
    var nav = document.getElementById('tabnav');
    var after = document.getElementById('reports-section') || document.querySelector('.tab-page:last-of-type');
    if (!nav || !after || document.getElementById('insights-section')) return false;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

    navBtn = document.createElement('button');
    navBtn.type = 'button'; navBtn.className = 'tabnav-btn';
    navBtn.setAttribute('data-tab', 'insights-section');
    navBtn.innerHTML = '<span aria-hidden="true" class="tab-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h16"/><path d="M6 16l4-5 3 3 5-7"/><circle cx="6" cy="16" r="1"/><circle cx="10" cy="11" r="1"/><circle cx="13" cy="14" r="1"/><circle cx="18" cy="7" r="1"/></svg></span><span class="tab-label">' + esc(t('tab')) + '</span>';
    nav.appendChild(navBtn);

    root = document.createElement('section');
    root.className = 'section tab-page'; root.id = 'insights-section';
    after.parentNode.insertBefore(root, after.nextSibling);

    navBtn.addEventListener('click', function (ev) {
      document.querySelectorAll('.tabnav-btn').forEach(function (b) { b.classList.toggle('active', b === navBtn); });
      document.querySelectorAll('.tab-page').forEach(function (p) { p.classList.toggle('active', p === root); });
      [document.body, document.documentElement].forEach(function (el) { el.classList.remove('tab-home-mode'); el.classList.add('tab-fullscreen-mode'); });
      drawFrame(); window.scrollTo({ top: 0, behavior: 'auto' });
    });

    document.querySelectorAll('.tabnav-btn').forEach(function (b) {
      if (b === navBtn) return;
      b.addEventListener('click', function () { navBtn.classList.remove('active'); root.classList.remove('active'); });
    });

    root.addEventListener('change', function (e) {
      if (e.target && e.target.getAttribute('data-act') === 'dir') {
        topDir = e.target.value === 'asc' ? 'asc' : 'desc'; topLimit = 25; renderTop();
      }
      if (e.target && e.target.getAttribute('data-act') === 'best-check') {
        var state = getBestState(), id = String(e.target.getAttribute('data-game-id'));
        if (e.target.checked) state[id] = 1; else delete state[id];
        saveBestState(state);

        // Update only the affected row/counters instead of rebuilding the whole
        // Best Year report. Rebuilding the DOM causes the browser to move the
        // focused checkbox/anchor back to the top of the page.
        var row = e.target.closest('.gvi-year-game');
        if (row) row.classList.toggle('checked', !!e.target.checked);
        var details = e.target.closest('.gvi-year');
        if (details) {
          var year = Number(details.getAttribute('data-year'));
          var count = details.querySelectorAll('input[data-act=\"best-check\"]:checked').length;
          var badge = details.querySelector('.gvi-year-count');
          if (badge) badge.textContent = dig(count);
        }
        updateBestYearSummary();
      }
    });

    root.addEventListener('input', onRatingInput);
    root.addEventListener('change', onRatingChange);
    root.addEventListener('click', onRatingClick);

    root.addEventListener('mousedown', function (e) {
      var lab = e.target.closest && e.target.closest('.gvi-year-game');
      if (lab) e.preventDefault();
    });

    root.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-act="more"]');
      if (b) { topLimit += 25; renderTop(); }
      var reset = e.target.closest && e.target.closest('[data-act="best-reset"]');
      if (reset) { saveBestState({}); renderBestYear(); }
    });

    document.addEventListener('click', function (e) {
      if (sugg && !(e.target.closest && e.target.closest('.gvi-search'))) sugg.classList.remove('open');
    });

    var lt = document.getElementById('lang-toggle');
    if (lt) lt.addEventListener('click', function () { labelNav(); if (isActive()) drawFrame(); });
    return true;
  }

  var tries = 0, timer = setInterval(function () {
    tries++;
    if (window.GameVaultData && document.getElementById('lang-toggle')) {
      clearInterval(timer);
      try { inject(); } catch (e) { console.error('Insights:', e); }
    } else if (tries > 7200) clearInterval(timer);
  }, 500);
})();
