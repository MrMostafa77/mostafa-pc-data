/* GameVault — Reports ▸ Collection Summary (لوحة ملخصات: KPIs + ملخصات ذكية + رسوم + اقتراحات) */
(function () {
  'use strict';
  var KEY = 'gameVault_collectionView_v1';
  var MONTHS = [], SLAB = {};
  function labels() {
  MONTHS = [T('يناير', 'Jan'), T('فبراير', 'Feb'), T('مارس', 'Mar'), T('أبريل', 'Apr'), T('مايو', 'May'), T('يونيو', 'Jun'), T('يوليو', 'Jul'), T('أغسطس', 'Aug'), T('سبتمبر', 'Sep'), T('أكتوبر', 'Oct'), T('نوفمبر', 'Nov'), T('ديسمبر', 'Dec')];
  SLAB = { 'Done': T('مكتملة', 'Completed'), 'Playing Now': T('قيد اللعب', 'Playing'), 'Installed': T('مثبّتة', 'Installed'), 'Brand-New': T('لم تُلعب بعد', 'Not played yet'), 'Not-Completed': T('غير مكتملة', 'Not completed'), 'Not-Rankable': T('غير قابلة للتقييم', 'Not rankable') };
  }
  var PAL = ['#e3b15c', '#5a93e6', '#3cb46e', '#e15555', '#9b6fd8', '#2fb8b0', '#e08a3c', '#c25a8a', '#8a99a8'];
  var SCOL = { 'Done': '#3cb46e', 'Playing Now': '#e3b15c', 'Installed': '#5a93e6', 'Brand-New': '#9b6fd8', 'Not-Completed': '#e08a3c', 'Not-Rankable': '#8a99a8' };
  var VORDER = ['Legendary', 'Epic-9', 'NOSTALGIC', 'Great', 'Very-Good', 'Good', 'Not-Bad', 'Bad'];
  var VLAB = { 'Legendary': 'Legendary', 'Epic-9': 'Epic', 'NOSTALGIC': 'Nostalgic', 'Great': 'Great', 'Very-Good': 'Very Good', 'Good': 'Good', 'Not-Bad': 'Not Bad', 'Bad': 'Bad' };
  var VCOL = { 'Legendary': '#f2c14e', 'Epic-9': '#c084fc', 'NOSTALGIC': '#5eead4', 'Great': '#4ade80', 'Very-Good': '#60a5fa', 'Good': '#a3b18a', 'Not-Bad': '#f59e0b', 'Bad': '#ef4444' };
  var TOP = ['Legendary', 'Epic-9', 'Great'];
  var BACKLOG = ['Brand-New', 'Installed', 'Not-Completed', 'Playing Now'];

  function isAr() { try { return localStorage.getItem('gameVault_lang_v1') === 'ar'; } catch (e) { return false; } }
  function T(ar, en) { return isAr() ? ar : en; }
  var st = { scope: 'all' };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  var ctxRef = null, hostRef = null;

  function save() { try { localStorage.setItem(KEY, JSON.stringify({ scope: st.scope })); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function num(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function r1(n) { return Math.round(n * 10) / 10; }
  function gb(n) { return n >= 1024 ? r1(n / 1024) + ' TB' : r1(n) + ' GB'; }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function nv(v) { v = String(v || '').trim(); return v === 'Epic' ? 'Epic-9' : v; }
  function ymd(v) { return String(v || '').slice(0, 10); }
  function dayDiff(a, b) { var x = Date.parse(a), y = Date.parse(b); return isFinite(x) && isFinite(y) ? Math.round((y - x) / 864e5) : null; }
  function tally(list, fn) {
    var m = {};
    list.forEach(function (g) { var k = fn(g); if (k == null || k === '' || k === 'None') return; m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1] || String(a[0]).localeCompare(String(b[0])); });
  }

  /* ---------- مكوّنات الرسم ---------- */
  function donut(items, centerTop, centerSub) {
    var tot = items.reduce(function (a, x) { return a + x.value; }, 0);
    if (!tot) return T('<div class="gvc-empty">لا توجد بيانات</div>', '<div class="gvc-empty">No data</div>');
    var R = 54, C = 2 * Math.PI * R, off = 0, arcs = '';
    items.forEach(function (x) {
      var len = x.value / tot * C;
      arcs += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + x.color + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(x.label) + ': ' + num(x.value) + ' (' + pct(x.value, tot) + '%)</title></circle>';
      off += len;
    });
    var legend = items.map(function (x) {
      return '<li><i style="background:' + x.color + '"></i><span>' + esc(x.label) + '</span><b>' + num(x.value) + '</b><em>' + pct(x.value, tot) + '%</em></li>';
    }).join('');
    return '<div class="gvc-donut"><svg viewBox="0 0 140 140" role="img"><circle cx="70" cy="70" r="' + R + '" fill="none" stroke="rgba(128,128,128,.15)" stroke-width="22"/>' + arcs +
      '<text x="70" y="68" text-anchor="middle" class="gvc-dt">' + esc(centerTop) + '</text><text x="70" y="84" text-anchor="middle" class="gvc-ds">' + esc(centerSub) + '</text></svg><ul class="gvc-leg">' + legend + '</ul></div>';
  }

  // أعمدة أفقية؛ rows: {label, a, b} حيث a=المكتمل و b=الباقي (اختياري) — تُعرض مكدّسة
  function hbars(rows, opt) {
    opt = opt || {};
    if (!rows.length) return T('<div class="gvc-empty">لا توجد بيانات</div>', '<div class="gvc-empty">No data</div>');
    var max = Math.max.apply(null, rows.map(function (r) { return r.a + (r.b || 0); })) || 1;
    return '<div class="gvc-hb">' + rows.map(function (r) {
      var t = r.a + (r.b || 0), wa = r.a / max * 100, wb = (r.b || 0) / max * 100;
      var val = opt.fmt ? opt.fmt(t) : num(t);
      var tip = r.b != null && opt.stack ? T('مكتملة ', 'Completed ') + num(r.a) + T(' • غير مكتملة ', ' • Not completed ') + num(r.b) : val;
      return '<div class="gvc-hr" title="' + esc(r.label + ' — ' + tip) + '"><span class="n">' + esc(r.label) + '</span><span class="b"><i class="a" style="width:' + wa.toFixed(1) + '%;background:' + (r.color || 'var(--brass-bright,#e3b15c)') + '"></i>' +
        (r.b ? '<i class="c" style="width:' + wb.toFixed(1) + '%"></i>' : '') + '</span><span class="v">' + esc(val) + '</span></div>';
    }).join('') + '</div>';
  }

  function columns(rows, opt) {
    opt = opt || {};
    if (!rows.length) return T('<div class="gvc-empty">لا توجد بيانات</div>', '<div class="gvc-empty">No data</div>');
    var max = Math.max.apply(null, rows.map(function (r) { return r.v; })) || 1;
    return '<div class="gvc-cols">' + rows.map(function (r) {
      return '<div class="gvc-col" title="' + esc(r.label + ': ' + num(r.v)) + '"><em>' + num(r.v) + '</em><span style="height:' + Math.max(3, r.v / max * 100).toFixed(1) + '%;background:' + (r.color || 'var(--brass-bright,#e3b15c)') + '"></span><small>' + esc(r.label) + '</small></div>';
    }).join('') + '</div>';
  }

  function lineChart(pts) {
    if (pts.length < 2) return '';
    var W = 360, H = 120, P = 18, max = Math.max.apply(null, pts.map(function (p) { return p.v; })) || 1;
    var xs = function (i) { return P + i * (W - 2 * P) / (pts.length - 1); }, ys = function (v) { return H - P - v / max * (H - 2 * P); };
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + xs(i).toFixed(1) + ' ' + ys(p.v).toFixed(1); }).join(' ');
    var area = d + ' L' + xs(pts.length - 1).toFixed(1) + ' ' + (H - P) + ' L' + xs(0).toFixed(1) + ' ' + (H - P) + ' Z';
    var dots = pts.map(function (p, i) { return '<circle cx="' + xs(i).toFixed(1) + '" cy="' + ys(p.v).toFixed(1) + '" r="3" fill="var(--brass-bright,#e3b15c)"><title>' + esc(p.label) + ': ' + num(p.v) + '</title></circle>'; }).join('');
    var step = Math.ceil(pts.length / 8), lbl = pts.map(function (p, i) { return i % step === 0 || i === pts.length - 1 ? '<text x="' + xs(i).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle" class="gvc-ax">' + esc(p.label) + '</text>' : ''; }).join('');
    return '<svg class="gvc-line" viewBox="0 0 ' + W + ' ' + H + '" role="img"><path d="' + area + '" fill="rgba(227,177,92,.14)"/><path d="' + d + '" fill="none" stroke="var(--brass-bright,#e3b15c)" stroke-width="2.2" stroke-linejoin="round"/>' + dots + lbl + '</svg>';
  }

  function heat(map, years) {
    if (!years.length) return T('<div class="gvc-empty">لا توجد بيانات</div>', '<div class="gvc-empty">No data</div>');
    var max = 1; years.forEach(function (y) { for (var m = 0; m < 12; m++) max = Math.max(max, map[y + '-' + m] || 0); });
    var head = '<tr><th></th>' + MONTHS.map(function (m) { return '<th>' + m.slice(0, 3) + '</th>'; }).join('') + '<th>∑</th></tr>';
    var body = years.map(function (y) {
      var tot = 0, cells = '';
      for (var m = 0; m < 12; m++) {
        var v = map[y + '-' + m] || 0; tot += v;
        cells += '<td title="' + MONTHS[m] + ' ' + y + ': ' + v + '" style="' + (v ? 'background:rgba(227,177,92,' + (0.15 + 0.85 * v / max).toFixed(2) + ');color:#1a1a12;font-weight:700' : 'opacity:.35') + '">' + (v || '·') + '</td>';
      }
      return '<tr><th>' + y + '</th>' + cells + '<td class="s">' + tot + '</td></tr>';
    }).join('');
    return '<div class="gvc-scroll"><table class="gvc-heat"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  /* ---------- الحساب ---------- */
  function compute(ctx) {
    var all = ctx.games, doneIds = new Set(ctx.completed.map(function (g) { return Number(g.id); }));
    var isDone = function (g) { return doneIds.has(Number(g.id)); };
    var stateOf = function (g) { return isDone(g) ? 'Done' : (g.playingState || ''); };
    var deleted = function (g) { return String(g.hdd || '') === 'Deleted'; };
    var sizeOf = function (g) { return Number(ctx.sizeOf ? ctx.sizeOf(g) : g.sizeGB) || 0; };
    var scoped = all.filter(function (g) {
      if (st.scope === 'done') return isDone(g);
      if (st.scope === 'backlog') return !isDone(g) && BACKLOG.indexOf(g.playingState) >= 0;
      return true;
    });

    // الإنهاء حسب السنة/الشهر من سجلات اللعب (لعبة واحدة لكل سنة)
    var seen = {}, perYear = {}, heatMap = {}, lastFin = null;
    (ctx.records || []).forEach(function (r) {
      if (r.playingState !== 'Done' || !r.end) return;
      var d = ymd(r.end), y = d.slice(0, 4), m = Number(d.slice(5, 7)) - 1;
      if (!/^\d{4}$/.test(y)) return;
      var k = y + '|' + (r.gameId != null ? r.gameId : r.name);
      if (!seen[k]) { seen[k] = 1; perYear[y] = (perYear[y] || 0) + 1; if (m >= 0) heatMap[y + '-' + m] = (heatMap[y + '-' + m] || 0) + 1; }
      if (!lastFin || d > lastFin.d) lastFin = { d: d, name: r.name, id: r.gameId };
    });
    var yearKeys = Object.keys(perYear).sort();

    // أيام الختمة
    var daysList = ctx.completed.map(function (g) {
      var n = Number(g.days); if (!(n > 0)) { var dd = dayDiff(g.startDate, g.endDate); n = dd; }
      return n > 0 ? { n: n, g: g } : null;
    }).filter(Boolean);
    daysList.sort(function (a, b) { return a.n - b.n; });
    var avgDays = daysList.length ? daysList.reduce(function (a, x) { return a + x.n; }, 0) / daysList.length : null;
    var medDays = daysList.length ? daysList[Math.floor(daysList.length / 2)].n : null;

    var rated = ctx.completed.filter(function (g) { return VORDER.indexOf(nv(g.verdict)) >= 0; });
    var topRated = rated.filter(function (g) { return TOP.indexOf(nv(g.verdict)) >= 0; });

    var backlog = all.filter(function (g) { return !isDone(g) && ['Brand-New', 'Installed', 'Not-Completed'].indexOf(g.playingState) >= 0; });
    var installed = all.filter(function (g) { return !deleted(g) && ['Downloading'].indexOf(String(g.hdd)) < 0; });
    var usedGB = installed.reduce(function (a, g) { return a + sizeOf(g); }, 0);
    var backlogGB = backlog.filter(function (g) { return !deleted(g); }).reduce(function (a, g) { return a + sizeOf(g); }, 0);

    // وتيرة الإنجاز: متوسط آخر 3 سنوات كاملة
    var curY = String(new Date().getFullYear()), full = yearKeys.filter(function (y) { return y < curY; }).slice(-3);
    var pace = full.length ? full.reduce(function (a, y) { return a + perYear[y]; }, 0) / full.length : null;

    return { all: all, scoped: scoped, isDone: isDone, stateOf: stateOf, deleted: deleted, sizeOf: sizeOf, perYear: perYear, yearKeys: yearKeys, heatMap: heatMap, lastFin: lastFin,
      daysList: daysList, avgDays: avgDays, medDays: medDays, rated: rated, topRated: topRated, backlog: backlog, usedGB: usedGB, backlogGB: backlogGB, pace: pace, curY: curY };
  }

  /* ---------- اقتراحات الباكلوج ---------- */
  function suggestions(ctx, c) {
    var realSeries = function (g) { return g.series && g.series !== 'SOLO' ? g.series : null; };
    var seriesTop = {}, seriesDone = {}, genreTop = {}, topN = c.topRated.length || 1;
    c.topRated.forEach(function (g) { if (realSeries(g)) seriesTop[g.series] = (seriesTop[g.series] || 0) + 1; if (g.genre) genreTop[g.genre] = (genreTop[g.genre] || 0) + 1; });
    ctx.completed.forEach(function (g) { if (realSeries(g)) seriesDone[g.series] = (seriesDone[g.series] || 0) + 1; });
    var cands = c.backlog.filter(function (g) { return !c.deleted(g) && g.playingState !== 'Not-Completed'; });
    var list = cands.map(function (g) {
      var s = 0, why = '';
      var st1 = realSeries(g) ? (seriesTop[g.series] || 0) : 0, sd = realSeries(g) ? (seriesDone[g.series] || 0) : 0, gt = genreTop[g.genre] || 0;
      if (st1) { s += st1 * 3; why = T('خلّصت ', 'Finished ') + num(sd) + T(' من سلسلة «', ' from the series “') + g.series + T('» وقيّمت ', '” and rated ') + num(st1) + T(' منها Great فأعلى', ' of them Great or higher'); }
      else if (sd) { s += sd; why = T('خلّصت ', 'Finished ') + num(sd) + T(' من نفس السلسلة', ' from the same series'); }
      if (gt) { s += gt / topN * 6; if (!why) why = T('نوع «', 'Genre “') + g.genre + T('» من أكتر الأنواع اللي قيّمتها عالي', '” is among your top-rated genres'); }
      if (String(g.goty) === 'Y') { s += 1; if (!why) why = T('لعبة العام (GOTY)', 'Game of the Year (GOTY)'); }
      return { g: g, s: s, why: why };
    }).sort(function (a, b) { return b.s - a.s || (a.g.sizeGB || 0) - (b.g.sizeGB || 0); });
    return list;
  }

  /* ---------- البناء ---------- */
  function card(title, body, cls, note) {
    return '<section class="gvc-card ' + (cls || '') + '"><h4>' + title + (note ? '<small>' + note + '</small>' : '') + '</h4>' + body + '</section>';
  }
  function kpi(icon, value, label, sub, bar) {
    return '<div class="gvc-kpi"><div class="ic">' + icon + '</div><div class="tx"><b>' + value + '</b><span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '') +
      (bar != null ? '<div class="pb"><i style="width:' + bar + '%"></i></div>' : '') + '</div></div>';
  }
  function gl(ctx, name) { return '<button type="button" class="gvc-link" data-gvc-open="' + esc(name) + '">' + esc(name) + '</button>'; }

  function build(ctx) {
    var c = compute(ctx), all = c.all, total = all.length, done = ctx.completed.length;
    var states = tally(c.scoped, function (g) { return c.stateOf(g); });
    var order = ['Done', 'Playing Now', 'Installed', 'Not-Completed', 'Brand-New', 'Not-Rankable'];
    var stateItems = order.map(function (k) { var f = states.filter(function (x) { return x[0] === k; })[0]; return f ? { label: SLAB[k], value: f[1], color: SCOL[k] } : null; }).filter(Boolean);
    var vCounts = {}; c.scoped.forEach(function (g) { var v = nv(g.verdict); if (VORDER.indexOf(v) >= 0) vCounts[v] = (vCounts[v] || 0) + 1; });
    var vItems = VORDER.filter(function (v) { return vCounts[v]; }).map(function (v) { return { label: VLAB[v], value: vCounts[v], color: VCOL[v] }; });
    var vTot = vItems.reduce(function (a, x) { return a + x.value; }, 0);

    function stacked(fn, limit) {
      var m = {};
      c.scoped.forEach(function (g) { var k = fn(g); if (k == null || k === '' || k === 'None') return; var o = m[k] || (m[k] = { a: 0, b: 0 }); if (c.isDone(g)) o.a++; else o.b++; });
      return Object.keys(m).map(function (k) { return { label: k, a: m[k].a, b: m[k].b }; }).sort(function (x, y) { return (y.a + y.b) - (x.a + x.b) || x.label.localeCompare(y.label); }).slice(0, limit);
    }
    var genres = stacked(function (g) { return g.genre; }, 10), series = stacked(function (g) { return g.series && g.series !== 'SOLO' ? g.series : null; }, 10), devs = stacked(function (g) { return g.developer; }, 10);
    var decades = {}; c.scoped.forEach(function (g) { var y = Number(g.year); if (y > 1900) { var d = Math.floor(y / 10) * 10; decades[d] = (decades[d] || 0) + 1; } });
    var decRows = Object.keys(decades).sort().map(function (d) { return { label: d + 's', v: decades[d] }; });

    // التخزين لكل هارد (غير المحذوف)
    var drives = {}; c.scoped.forEach(function (g) { var h = String(g.hdd || '').trim(); if (!h || h === 'None') return; var o = drives[h] || (drives[h] = { gb: 0, n: 0 }); o.gb += c.sizeOf(g); o.n++; });
    var driveRows = Object.keys(drives).filter(function (h) { return h !== 'Deleted'; }).map(function (h) { return { label: h, a: drives[h].gb, color: PAL[1], n: drives[h].n }; }).sort(function (a, b) { return b.a - a.a; });
    var delInfo = drives['Deleted'];

    var persp = tally(c.scoped, function (g) { return g.perspective; }).slice(0, 6).map(function (x, i) { return { label: x[0], value: x[1], color: PAL[i % PAL.length] }; });
    var resol = tally(c.scoped, function (g) { return g.resolution; }).map(function (x) { return { label: x[0], a: x[1] }; });

    var yearCols = c.yearKeys.map(function (y) { return { label: y, v: c.perYear[y] }; });
    var cum = 0, cumPts = c.yearKeys.map(function (y) { cum += c.perYear[y]; return { label: y, v: cum }; });
    var heatYears = c.yearKeys.slice(-10).reverse();

    // KPIs
    var kpis = '';
    kpis += kpi('🎮', num(total), T('إجمالي الألعاب', 'Total games'), T('منها ', 'of which ') + num(all.length - c.all.filter(c.deleted).length) + T(' على الأجهزة الآن', ' on drives now'));
    kpis += kpi('✅', num(done), T('ألعاب مكتملة', 'Completed games'), pct(done, total) + T('% من المكتبة', '% of library'), pct(done, total));
    kpis += kpi('📚', num(c.backlog.length), T('الباكلوج (لم تُكتمل)', 'Backlog (unfinished)'), c.pace ? T('بوتيرتك الحالية ≈ ', 'At your pace ≈ ') + r1(c.backlog.length / c.pace) + T(' سنة', ' years') : '');
    kpis += kpi('💾', gb(c.usedGB), T('المساحة المستخدمة الآن', 'Space in use now'), T('الباكلوج المثبّت: ', 'Installed backlog: ') + gb(c.backlogGB));
    kpis += kpi('⏱', c.avgDays != null ? Math.round(c.avgDays) + T(' يوم', ' days') : '—', T('متوسط مدة الختمة', 'Avg. time to finish'), c.medDays != null ? T('الوسيط ', 'Median ') + c.medDays + T(' يوم', ' days') : '');
    kpis += kpi('📈', c.pace != null ? r1(c.pace) : '—', T('ألعاب/سنة (آخر ٣ سنوات)', 'Games/year (last 3 yrs)'), T('هذه السنة: ', 'This year: ') + num(c.perYear[c.curY] || 0));
    kpis += kpi('⭐', c.rated.length ? pct(c.topRated.length, c.rated.length) + '%' : '—', T('مقيّم Great فأعلى', 'Rated Great or higher'), num(c.topRated.length) + T(' من ', ' of ') + num(c.rated.length) + T(' لعبة مقيّمة', ' rated games'));
    kpis += kpi('🏁', c.lastFin ? esc(c.lastFin.name) : '—', T('آخر لعبة خلّصتها', 'Last game finished'), c.lastFin ? c.lastFin.d + ' • ' + Math.max(0, Math.round((Date.now() - Date.parse(c.lastFin.d)) / 864e5)) + T(' يوم مضت', ' days ago') : '');

    // ملخصات ذكية
    var hi = [];
    var tg = tally(ctx.completed, function (g) { return g.genre; })[0], ts = tally(ctx.completed.filter(function (g) { return g.series && g.series !== 'SOLO'; }), function (g) { return g.series; })[0], td = tally(ctx.completed, function (g) { return g.developer; })[0];
    if (tg) hi.push(T('أكتر نوع خلّصته: <b>', 'Most-finished genre: <b>') + esc(tg[0]) + '</b> (' + num(tg[1]) + T(' لعبة).', ' games).'));
    if (ts) hi.push(T('أكتر سلسلة خلّصتها: <b>', 'Most-finished series: <b>') + esc(ts[0]) + '</b> (' + num(ts[1]) + T(' لعبة).', ' games).'));
    if (td) hi.push(T('أكتر مطوّر عندك مكتمل: <b>', 'Developer with most finished games: <b>') + esc(td[0]) + '</b> (' + num(td[1]) + ').');
    if (c.yearKeys.length) { var by = c.yearKeys.slice().sort(function (a, b) { return c.perYear[b] - c.perYear[a] || b.localeCompare(a); })[0]; hi.push(T('أنشط سنة: <b>', 'Busiest year: <b>') + by + T('</b> بـ ', '</b> with ') + num(c.perYear[by]) + T(' لعبة منتهية.', ' finished games.')); }
    if (c.daysList.length) { var sh = c.daysList[0], lo = c.daysList[c.daysList.length - 1]; hi.push(T('أسرع ختمة: ', 'Fastest finish: ') + gl(ctx, sh.g.name) + ' (' + sh.n + T(' يوم) — وأطولها: ', ' days) — longest: ') + gl(ctx, lo.g.name) + ' (' + num(lo.n) + T(' يوم).', ' days).')); }
    if (c.backlog.length) {
      var bd = c.backlog.filter(function (g) { return c.deleted(g); }).length;
      hi.push(T('الباكلوج ', 'Backlog: ') + num(c.backlog.length) + T(' لعبة', ' games') + (bd ? T(' — منها ', ' — of which ') + num(bd) + T(' محذوفة من الهارد', ' deleted from disk') : '') + T('، والمثبّت منها يشغل ', '; the installed ones take ') + gb(c.backlogGB) + '.');
    }
    var nc = all.filter(function (g) { return g.playingState === 'Not-Completed' && !c.isDone(g); }).length;
    if (nc) hi.push(T('عندك <b>', 'You have <b>') + num(nc) + T('</b> لعبة بدأتها ولم تكملها — تحت في «ريّحني» قايمة بيها.', '</b> games you started but never finished — see the list below.'));
    var goty = all.filter(function (g) { return String(g.goty) === 'Y'; }), gotyDone = goty.filter(c.isDone).length;
    if (goty.length) hi.push(T('ألعاب GOTY: خلّصت ', 'GOTY games: finished ') + num(gotyDone) + T(' من ', ' of ') + num(goty.length) + ' (' + pct(gotyDone, goty.length) + '%).');
    var arabic = all.filter(function (g) { return g.arabic === 'Ar' || g.arabic === 'S'; }).length;
    if (arabic) hi.push(T('ألعاب بدعم عربي: ', 'Games with Arabic support: ') + num(arabic) + ' (' + pct(arabic, total) + T('% من المكتبة).', '% of library).'));

    // اقتراحات + ريّحني
    var sug = suggestions(ctx, c), picks = sug.slice(0, 6);
    var picksHtml = picks.length ? '<ol class="gvc-picks">' + picks.map(function (p) {
      return '<li>' + gl(ctx, p.g.name) + '<span>' + esc([p.g.genre, p.g.year, p.g.sizeGB ? gb(c.sizeOf(p.g)) : ''].filter(Boolean).join(' • ')) + '</span>' + (p.why ? '<small>' + esc(p.why) + '</small>' : '') + '</li>';
    }).join('') + '</ol>' : T('<div class="gvc-empty">لا توجد ألعاب جاهزة في الباكلوج.</div>', '<div class="gvc-empty">No ready-to-play games in the backlog.</div>');

    var hogs = c.backlog.filter(function (g) { return !c.deleted(g) && c.sizeOf(g) > 0; }).sort(function (a, b) { return c.sizeOf(b) - c.sizeOf(a); }).slice(0, 6);
    var hogsHtml = hogs.length ? '<ol class="gvc-picks">' + hogs.map(function (g) { return '<li>' + gl(ctx, g.name) + '<span>' + gb(c.sizeOf(g)) + ' • ' + esc(g.hdd || '') + '</span></li>'; }).join('') + '</ol>' +
      T('<div class="gvc-note">لو مش هتلعبها قريب، مسحها يوفّر ', '<div class="gvc-note">If you won\'t play them soon, deleting them frees ') + gb(hogs.reduce(function (a, g) { return a + c.sizeOf(g); }, 0)) + '.</div>' : T('<div class="gvc-empty">لا شيء يستحق الذكر.</div>', '<div class="gvc-empty">Nothing worth mentioning.</div>');

    var ncList = all.filter(function (g) { return g.playingState === 'Not-Completed' && !c.isDone(g); }).sort(function (a, b) { return String(b.startDate || '').localeCompare(String(a.startDate || '')); }).slice(0, 8);
    var ncHtml = ncList.length ? '<ol class="gvc-picks">' + ncList.map(function (g) { return '<li>' + gl(ctx, g.name) + '<span>' + esc(g.startDate ? T('بدأتها ', 'Started ') + ymd(g.startDate) : T('بدون تاريخ بداية', 'No start date')) + '</span></li>'; }).join('') + '</ol>' : T('<div class="gvc-empty">ممتاز — مفيش ألعاب متروكة.</div>', '<div class="gvc-empty">Great — no abandoned games.</div>');

    var now = all.filter(function (g) { return g.playingState === 'Playing Now'; });
    var nowHtml = now.length ? '<ol class="gvc-picks">' + now.map(function (g) { var d = dayDiff(g.startDate, new Date().toISOString().slice(0, 10)); return '<li>' + gl(ctx, g.name) + '<span>' + (g.startDate ? T('من ', 'Since ') + ymd(g.startDate) + (d != null && d >= 0 ? ' • ' + num(d) + T(' يوم', ' days') : '') : '') + '</span></li>'; }).join('') + '</ol>' : T('<div class="gvc-empty">مفيش لعبة قيد اللعب دلوقتي.</div>', '<div class="gvc-empty">Nothing is being played right now.</div>');

    var scopeBar = T('<div class="gvc-scope"><span>الرسوم الخاصة بـ:</span>', '<div class="gvc-scope"><span>Charts below cover:</span>') + [['all', T('كل المكتبة', 'Whole library')], ['done', T('المكتملة فقط', 'Completed only')], ['backlog', T('الباكلوج فقط', 'Backlog only')]].map(function (o) {
      return '<button type="button" class="' + (st.scope === o[0] ? 'on' : '') + '" data-gvc-scope="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '<em>' + num(c.scoped.length) + T(' لعبة</em></div>', ' games</em></div>');

    var stackNote = st.scope === 'all' ? T('الأخضر/الذهبي = مكتملة • الباهت = غير مكتملة', 'Green = completed • Grey = not completed') : '';
    var bars = function (rows) { return hbars(rows.map(function (r) { return { label: r.label, a: r.a, b: r.b, color: '#3cb46e' }; }), { stack: true }); };

    return '<div class="gvc" dir="' + (isAr() ? 'rtl' : 'ltr') + '">' +
      '<div class="gvc-kpis">' + kpis + '</div>' +
      card(T('ملخصات سريعة تفيدك', 'Quick insights'), '<ul class="gvc-hi">' + hi.map(function (h) { return '<li>' + h + '</li>'; }).join('') + '</ul>', 'wide') +
      '<div class="gvc-grid">' +
        card(T('الألعاب المنتهية بالسنة', 'Games finished per year'), columns(yearCols) + T('<div class="gvc-sub">التراكم عبر السنين</div>', '<div class="gvc-sub">Cumulative over the years</div>') + lineChart(cumPts), 'w2') +
        card(T('خريطة الإنجاز (شهر × سنة)', 'Finish heatmap (month × year)'), heat(c.heatMap, heatYears), 'w2', T('آخر ', 'Last ') + num(heatYears.length) + T(' سنوات', ' years')) +
      '</div>' +
      scopeBar +
      '<div class="gvc-grid">' +
        card(T('حالة اللعب', 'Playing state'), donut(stateItems, num(c.scoped.length), T('لعبة', 'games'))) +
        card(T('التقييم النهائي', 'Final rating'), donut(vItems, num(vTot), T('مقيّمة', 'rated'))) +
        card(T('زاوية اللعب', 'Perspective'), donut(persp, num(persp.reduce(function (a, x) { return a + x.value; }, 0)), T('لعبة', 'games'))) +
        card(T('أكتر الأنواع', 'Top genres'), bars(genres), '', stackNote) +
        card(T('أكتر السلاسل', 'Top series'), bars(series), '', stackNote) +
        card(T('أكتر المطوّرين', 'Top developers'), bars(devs), '', stackNote) +
        card(T('عقود الإصدار', 'Release decades'), columns(decRows)) +
        card(T('المساحة على كل هارد', 'Space per drive'), hbars(driveRows.map(function (r) { return { label: r.label + ' (' + num(r.n) + ')', a: r.a }; }), { fmt: gb }) + (delInfo ? T('<div class="gvc-note">محذوفة من الهارد: ', '<div class="gvc-note">Deleted from disk: ') + num(delInfo.n) + T(' لعبة (', ' games (') + gb(delInfo.gb) + T(' كانت تشغل مساحة).</div>', ' of space they used).</div>') : '')) +
        card(T('الدقة', 'Resolution'), hbars(resol.map(function (r) { return { label: r.label, a: r.a }; }))) +
      '</div>' +
      T('<h3 class="gvc-h">ريّحني — اقتراحات من مكتبتك</h3>', '<h3 class="gvc-h">Make it easy — suggestions from your library</h3>') +
      '<div class="gvc-grid">' +
        card(T('اختارلي لعبة 🎲', 'Pick a game for me 🎲'), T('<button type="button" class="gvc-btn" data-gvc-random>اختار لي لعبة من الباكلوج</button><div id="gvc-random" class="gvc-rand">اضغط وأنا أرشّح لك لعبة مثبّتة عندك على حسب اللي بتحبه.</div>', '<button type="button" class="gvc-btn" data-gvc-random>Pick a backlog game for me</button><div id="gvc-random" class="gvc-rand">Press the button and I will suggest an installed game based on what you like.</div>')) +
        card(T('أنسب ٦ ألعاب تلعبها بعد كده', 'Best 6 games to play next'), picksHtml, '', T('مثبّتة وغير مكتملة', 'installed, unfinished')) +
        card(T('قيد اللعب الآن', 'Playing now'), nowHtml) +
        card(T('بدأتها ولم تكملها', 'Started but unfinished'), ncHtml) +
        card(T('ألعاب بتاخد مساحة كبيرة ولسه ما لعبتهاش', 'Big games you have not played yet'), hogsHtml) +
      '</div></div>';
  }

  function css() {
    if (document.getElementById('gvc-css')) return;
    var s = document.createElement('style'); s.id = 'gvc-css';
    s.textContent =
      '.gvc{display:flex;flex-direction:column;gap:14px}' +
      '.gvc-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}' +
      '.gvc-kpi{display:flex;gap:12px;align-items:center;padding:14px;border:1px solid var(--line,rgba(232,224,199,.14));border-radius:12px;background:linear-gradient(180deg,var(--panel,#20241a),var(--panel-2,#262b1d))}' +
      '.gvc-kpi .ic{font-size:26px;width:46px;height:46px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:rgba(201,150,63,.14);flex:0 0 46px}' +
      '.gvc-kpi .tx{display:flex;flex-direction:column;min-width:0;flex:1}.gvc-kpi b{font:700 22px var(--font-mono,monospace);color:var(--brass-bright,#e3b15c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.gvc-kpi span{font-size:13px;color:var(--parchment,#e8e0c7)}.gvc-kpi small{font-size:11.5px;color:var(--muted,#8a8b76);margin-top:2px}' +
      '.gvc-kpi .pb{height:5px;border-radius:3px;background:rgba(128,128,128,.25);margin-top:6px;overflow:hidden}.gvc-kpi .pb i{display:block;height:100%;background:var(--brass-bright,#e3b15c)}' +
      '.gvc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}' +
      '.gvc-card{border:1px solid var(--line,rgba(232,224,199,.14));border-radius:12px;padding:14px;background:rgba(7,19,34,.35);min-width:0}' +
      '.gvc-card.w2{grid-column:span 2}.gvc-card.wide{width:100%}' +
      '@media(max-width:760px){.gvc-card.w2{grid-column:span 1}}' +
      '.gvc-card h4{margin:0 0 10px;font-size:15px;color:var(--brass-bright,#e3b15c);display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}.gvc-card h4 small{font-size:11px;color:var(--muted,#8a8b76);font-weight:400}' +
      '.gvc-h{margin:8px 0 0;font-size:18px;color:var(--parchment,#e8e0c7)}' +
      '.gvc-hi{margin:0;padding:0 18px 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:6px 22px;line-height:1.8;font-size:13.5px}.gvc-hi b{color:var(--brass-bright,#e3b15c)}' +
      '.gvc-empty{color:var(--muted,#8a8b76);font-size:12.5px;padding:6px 0}.gvc-note{margin-top:8px;font-size:12px;color:var(--muted,#8a8b76)}.gvc-sub{margin:12px 0 4px;font-size:12px;color:var(--muted,#8a8b76)}' +
      '.gvc-scope{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border:1px dashed var(--line-strong,rgba(232,224,199,.28));border-radius:12px;font-size:13px}' +
      '.gvc-scope button,.gvc-btn{appearance:none;border:1px solid var(--line-strong,rgba(232,224,199,.28));background:transparent;color:inherit;font:inherit;font-size:13px;padding:6px 14px;border-radius:999px;cursor:pointer}' +
      '.gvc-scope button.on,.gvc-btn{background:var(--brass,#c9963f);color:#14170f;border-color:transparent;font-weight:700}.gvc-scope em{margin-inline-start:auto;font-style:normal;color:var(--muted,#8a8b76)}' +
      '.gvc-donut{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.gvc-donut svg{width:150px;height:150px;flex:0 0 150px}.gvc-dt{font:700 20px var(--font-mono,monospace);fill:var(--parchment,#e8e0c7)}.gvc-ds{font-size:10px;fill:var(--muted,#8a8b76)}' +
      '.gvc-leg{list-style:none;margin:0;padding:0;flex:1;min-width:150px;display:grid;gap:4px;font-size:12.5px}.gvc-leg li{display:grid;grid-template-columns:12px 1fr auto 42px;gap:8px;align-items:center}.gvc-leg i{width:11px;height:11px;border-radius:3px}.gvc-leg em{font-style:normal;color:var(--muted,#8a8b76);text-align:end}' +
      '.gvc-hb{display:grid;gap:7px}.gvc-hr{display:grid;grid-template-columns:minmax(80px,32%) 1fr auto;gap:8px;align-items:center;font-size:12.5px}.gvc-hr .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.gvc-hr .b{display:flex;height:12px;border-radius:6px;background:rgba(128,128,128,.14);overflow:hidden}.gvc-hr .b i{display:block;height:100%}.gvc-hr .b i.c{background:rgba(128,128,128,.45)}.gvc-hr .v{font-family:var(--font-mono,monospace);min-width:34px;text-align:end;color:var(--brass-bright,#e3b15c)}' +
      '.gvc-cols{display:flex;gap:6px;align-items:flex-end;height:170px;overflow-x:auto;padding:4px 2px 0}.gvc-col{flex:1 0 34px;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px}' +
      '.gvc-col span{width:100%;max-width:34px;border-radius:5px 5px 0 0;display:block}.gvc-col em{font-style:normal;font-size:11px;font-family:var(--font-mono,monospace)}.gvc-col small{font-size:10.5px;color:var(--muted,#8a8b76)}' +
      '.gvc-line{width:100%;height:auto;max-height:150px}.gvc-ax{font-size:9px;fill:var(--muted,#8a8b76)}' +
      '.gvc-scroll{overflow-x:auto}.gvc-heat{border-collapse:separate;border-spacing:3px;width:100%;font-size:11.5px;direction:ltr}.gvc-heat th{font-weight:600;color:var(--muted,#8a8b76);padding:2px 4px}.gvc-heat td{text-align:center;border-radius:5px;padding:5px 0;min-width:26px}.gvc-heat td.s{font-weight:700;color:var(--brass-bright,#e3b15c)}' +
      '.gvc-picks{margin:0;padding:0 20px 0 0;display:grid;gap:8px;font-size:13px}.gvc-picks li>span{display:block;font-size:11.5px;color:var(--muted,#8a8b76)}.gvc-picks li>small{display:block;font-size:11.5px;color:var(--verdigris-bright,#7baf97)}' +
      '.gvc-link{appearance:none;background:none;border:0;color:var(--parchment,#e8e0c7);font:inherit;font-weight:700;cursor:pointer;padding:0;text-align:start;text-decoration:underline dotted}.gvc-link:hover{color:var(--brass-bright,#e3b15c)}' +
      '.gvc-rand{margin-top:10px;padding:12px;border-radius:10px;background:rgba(201,150,63,.1);font-size:13px;line-height:1.7}' +
      '#reports-section > .dash-grid{display:none!important}';
    document.head.appendChild(s);
  }

  function bind(host, ctx) {
    if (host._gvcBound) { return; } host._gvcBound = true;
    host.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gvc-scope]');
      if (b) { st.scope = b.getAttribute('data-gvc-scope'); save(); if (hostRef && ctxRef) render(hostRef, ctxRef); return; }
      b = e.target.closest('[data-gvc-open]');
      if (b && ctxRef && ctxRef.openGame) { ctxRef.openGame(b.getAttribute('data-gvc-open')); return; }
      if (e.target.closest('[data-gvc-random]') && ctxRef) {
        var c = compute(ctxRef), list = suggestions(ctxRef, c).slice(0, 15), out = host.querySelector('#gvc-random');
        if (!list.length) { out.textContent = T('لا توجد ألعاب مثبّتة في الباكلوج.', 'No installed games in the backlog.'); return; }
        var p = list[Math.floor(Math.random() * list.length)];
        out.innerHTML = '🎲 <b>' + esc(p.g.name) + '</b>' + (p.g.year ? ' (' + esc(p.g.year) + ')' : '') + (p.g.genre ? ' — ' + esc(p.g.genre) : '') + (p.why ? '<br><small>' + esc(p.why) + '</small>' : '') + '<br>' + gl(ctxRef, p.g.name).replace('>' + esc(p.g.name) + '<', T('>افتحها في المكتبة<', '>Open in library<'));
      }
    });
  }

  function render(host, ctx) {
    ctxRef = ctx; hostRef = host; labels();
    css();
    try { host.innerHTML = build(ctx); }
    catch (e) { console.error('Collection summary:', e); host.innerHTML = T('<div class="report-empty">تعذّر بناء الملخص: ', '<div class="report-empty">Could not build the summary: ') + esc(e.message) + '</div>'; }
    bind(host, ctx);
  }

  window.GVCollection = { render: render };
})();
