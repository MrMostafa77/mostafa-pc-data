// ============================================================
// GameVault — نظام الصلاحيات
// ------------------------------------------------------------
// بيتحمّل بعد auth-gate.js وقبل cloud-sync.js.
// - بيقرأ بروفايل اليوزر من Firestore (gv_users/{uid})
// - بيمنع تحميل البيانات لحد ما اليوزر يبقى موافَق عليه
// - بيخفي الأزرار اللي اليوزر مالوش صلاحية عليها
// - GVPerms.canWriteKey() بتستخدمها cloud-sync كشبكة أمان
// الحماية الحقيقية في firestore.rules؛ الإخفاء هنا للشكل بس.
// ============================================================
(function () {
  'use strict';

  var DATES_KEYS = ['gameVault_dateRecords_v4', 'mostafa_pc_date_options_v1', 'gameVault_bestYearGaming_v1'];
  var DELETE_KEY = 'mostafa_pc_deleted_games_v1';

  var state = {
    mode: 'local',   // local = بدون Firebase/قواعد قديمة | rules = نظام الصلاحيات شغال
    admin: true,
    perms: { edit: true, delete: true, backup: true, dates: true },
    uid: null
  };
  var resolveReady;
  window.GameVaultPermsReady = new Promise(function (res) { resolveReady = res; });

  function t(ar, en) { return (localStorage.getItem('gameVault_lang_v1') || 'en') === 'ar' ? ar : en; }

  var lastToast = 0;
  function toast(text) {
    var now = Date.now();
    if (now - lastToast < 2500) return;
    lastToast = now;
    var d = document.createElement('div');
    d.textContent = text;
    d.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#7a1f1f;color:#fff;' +
      'padding:10px 16px;border-radius:10px;z-index:2147483001;font:14px Tahoma,Arial,sans-serif;direction:rtl;max-width:90vw;text-align:center';
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 3200);
  }

  var GVPerms = window.GVPerms = {
    state: state,
    can: function (p) { return state.admin === true || state.perms[p] === true; },
    isAdmin: function () { return state.admin === true; },
    canWriteKey: function (key) {
      var c = GVPerms.can;
      if (key === 'gameVault_dateRecords_v4') return c('dates') || c('delete');
      if (DATES_KEYS.indexOf(key) !== -1) return c('dates');
      if (key === DELETE_KEY) return c('delete');
      if (key === 'gameVault_fieldOverrides_v1') return c('edit') || c('dates') || c('delete');
      if (key === 'gameVault_userGames_v1') return c('edit') || c('delete');
      return c('edit');
    },
    denied: function () {
      toast(t('ليس لديك صلاحية لهذا الإجراء', 'You do not have permission for this action'));
    }
  };

  // ---------- إخفاء الأزرار حسب الصلاحية ----------
  var HIDE = {
    edit: [
      '#library-add-game-btn', '.edit-game', '.save-game', '.cancel-edit', '.save-edit', '.add-field-value-btn', '.cover-remove',
      '#add-drive-btn', '#drives-edit-all', '#drives-save-all', '#drives-cancel-all', '.drive-remove',
      '.size-edit', '.size-save', '.size-delete', '#sizes-import-btn',
      '.game-quick-btn', '.game-quick-inline', '.tool-save-btn',
      '.goty-plus', '.goty-chip-x', '.goty-remove', '.goty-addcard',
      '.upcoming-change', '.upcoming-remove', '.btn[data-a]',
      '[data-context-action="row-edit"]', '[data-context-action="game-edit"]', '[data-context-action="edit-rating"]',
      '[data-context-action="add"]', '[data-context-action="add-upcoming"]'
    ],
    'delete': ['.delete-game', '[data-context-action="delete-game"]'],
    dates: [
      '#date-add-btn', '.dt-add-game-btn', '.dt-edit-btn', '.dt-delete', '.dt-save', '#dt-bulk-edit', '#dt-bulk-save', '#dt-bulk-cancel',
      '.dt-now-btn', '.dt-postponed-btn', '.dt-option-add', '#new-date-save', '[data-context-action="add-play-date"]'
    ],
    backup: ['#backup-project-btn', '#gvbk-dl'],
    restore: ['#gvbk-restore']
  };
  function css() {
    var out = '';
    Object.keys(HIDE).forEach(function (k) {
      var sel = HIDE[k].map(function (s) { return 'html.gv-no-' + k + ' ' + s; }).join(',');
      out += sel + '{display:none!important}';
    });
    out += 'html.gv-no-dates [data-act="best-check"]{pointer-events:none!important;opacity:.45!important}';
    var st = document.createElement('style');
    st.id = 'gv-perms-css';
    st.textContent = out;
    document.head.appendChild(st);
  }
  function applyClasses() {
    var h = document.documentElement;
    h.classList.toggle('gv-no-edit', !GVPerms.can('edit'));
    h.classList.toggle('gv-no-delete', !GVPerms.can('delete'));
    h.classList.toggle('gv-no-dates', !GVPerms.can('dates'));
    h.classList.toggle('gv-no-backup', !GVPerms.can('backup'));
    // الاسترجاع بيكتب في كل المجموعات، فلازم كل صلاحيات الكتابة
    h.classList.toggle('gv-no-restore', !(GVPerms.can('backup') && GVPerms.can('edit') && GVPerms.can('delete') && GVPerms.can('dates')));
    h.classList.toggle('gv-viewonly', !GVPerms.can('edit') && !GVPerms.can('delete') && !GVPerms.can('dates'));
  }

  // ---------- شاشات الانتظار ----------
  function screen(title, text, actions) {
    var o = document.getElementById('gvperm-screen');
    if (!o) {
      o = document.createElement('div');
      o.id = 'gvperm-screen';
      o.setAttribute('dir', 'rtl');
      o.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
        'background:#0b1220;color:#e8eefc;font-family:Tahoma,Arial,sans-serif;padding:16px';
      document.body.appendChild(o);
    }
    o.innerHTML = '<div style="max-width:440px;text-align:center;line-height:1.9"><h2 style="margin:0 0 10px"></h2><p style="margin:0 0 16px;opacity:.9"></p><div></div></div>';
    o.querySelector('h2').textContent = title;
    o.querySelector('p').textContent = text;
    var box = o.querySelector('div > div');
    (actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = a.label;
      b.style.cssText = 'cursor:pointer;margin:4px;padding:10px 18px;border-radius:10px;border:0;background:#3b82f6;color:#fff;font-weight:700;font-size:15px';
      b.onclick = a.fn;
      box.appendChild(b);
    });
  }
  function logout() {
    firebase.auth().signOut().then(function () { location.reload(); }, function () { location.reload(); });
  }

  // ---------- التحميل ----------
  function init() {
    var cfgOk = typeof firebaseConfig !== 'undefined' && firebaseConfig.apiKey && firebaseConfig.apiKey.indexOf('ضع_هنا') === -1;
    if (!cfgOk || typeof firebase === 'undefined' || !firebase.auth || !firebase.firestore) { resolveReady(); return; }
    var user = firebase.auth().currentUser;
    if (!user) { resolveReady(); return; }

    var db = firebase.firestore();
    // نفس إعداد cloud-sync (لازم يتحدد قبل أول استخدام لـ Firestore)
    try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}

    var ref = db.collection('gv_users').doc(user.uid);
    var uname = (user.email || 'user').split('@')[0];

    function legacyMode() {
      // القواعد القديمة لسه منشورة (اليوزر مش قادر يقرأ gv_users): نشتغل زي الأول من غير قيود
      state.mode = 'local'; state.admin = true;
      applyClasses();
      setTimeout(function () {
        toast(t('نظام الصلاحيات غير مفعّل: انشر ملف firestore.rules الجديد في Firebase', 'Permissions inactive: publish the new firestore.rules in Firebase'));
      }, 1500);
      resolveReady();
    }
    function fail(err) {
      if (err && err.code === 'permission-denied') return legacyMode();
      screen('تعذر الاتصال بنظام الصلاحيات', (err && err.message) ? err.message : 'خطأ غير معروف', [
        { label: 'إعادة المحاولة', fn: function () { location.reload(); } },
        { label: 'تسجيل الخروج', fn: logout }
      ]);
    }

    function waitApproval() {
      screen('حسابك في انتظار موافقة الأدمن', 'بعد ما الأدمن يوافق ويحدد صلاحياتك هتدخل تلقائيًا.', [
        { label: 'تسجيل الخروج', fn: logout }
      ]);
      ref.onSnapshot(function (s) {
        var p = s.exists ? s.data() : null;
        if (p && p.approved === true && p.disabled !== true) location.reload();
      }, function () {});
    }

    function claimAdmin() {
      screen('أول تشغيل لنظام الصلاحيات', 'مفيش أدمن متسجل لسه. لو انت صاحب المشروع اضغط الزرار عشان تبقى الأدمن.', [
        {
          label: 'اجعلني الأدمن',
          fn: function () {
            var batch = db.batch();
            batch.set(db.collection('gv_meta').doc('admin'), { uid: user.uid, at: Date.now() });
            batch.set(ref, {
              username: uname, role: 'admin', perms: { edit: true, delete: true, backup: true, dates: true },
              approved: true, disabled: false, createdAt: Date.now()
            });
            batch.commit().then(function () { location.reload(); }).catch(fail);
          }
        },
        { label: 'تسجيل الخروج', fn: logout }
      ]);
    }

    function createPending() {
      ref.set({ username: uname, role: 'user', perms: {}, approved: false, disabled: false, createdAt: Date.now() })
        .then(waitApproval).catch(fail);
    }

    function enter(p) {
      if (p.disabled === true) {
        return screen('الحساب معطّل', 'تواصل مع الأدمن لإعادة تفعيله.', [{ label: 'تسجيل الخروج', fn: logout }]);
      }
      if (p.approved !== true) return waitApproval();

      state.mode = 'rules';
      state.uid = user.uid;
      state.admin = p.role === 'admin';
      state.perms = p.perms || {};
      applyClasses();
      resolveReady();
      if (state.admin) addAdminButton();

      // متابعة تغييرات صلاحياتي لحظيًا
      var firstAdmin = state.admin;
      ref.onSnapshot(function (s) {
        if (!s.exists) return;
        var np = s.data();
        if (np.disabled === true || np.approved !== true || (np.role === 'admin') !== firstAdmin) { location.reload(); return; }
        state.perms = np.perms || {};
        applyClasses();
      }, function () {});

      // لو اتسجّل دخول بيوزر تاني من غير ريفرش، نعمل ريلود عشان بياناته ما تتخلطش
      firebase.auth().onAuthStateChanged(function (u) {
        if (!u || u.uid !== state.uid) location.reload();
      });
    }

    ref.get().then(function (snap) {
      if (snap.exists) return enter(snap.data());
      return db.collection('gv_meta').doc('admin').get().then(function (meta) {
        if (!meta.exists) return claimAdmin();
        return createPending();
      });
    }).catch(fail);
  }

  function addAdminButton() {
    function add() {
      if (document.getElementById('gvusr-fab')) return;
      var b = document.createElement('button');
      b.id = 'gvusr-fab';
      b.type = 'button';
      b.title = 'إدارة المستخدمين والصلاحيات';
      b.setAttribute('aria-label', 'إدارة المستخدمين والصلاحيات');
      b.textContent = '🛡️';
      b.style.cssText = 'position:fixed;left:14px;bottom:66px;z-index:99990;width:44px;height:44px;border-radius:50%;cursor:pointer;' +
        'font-size:20px;line-height:1;border:1px solid var(--line-strong,rgba(232,224,199,.28));' +
        'background:var(--panel,#20241A);color:var(--parchment,#E8E0C7);box-shadow:0 4px 14px rgba(0,0,0,.35);opacity:.85';
      b.onclick = function () { if (window.GVUserAdmin) window.GVUserAdmin.open(); };
      document.body.appendChild(b);
    }
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
  }

  if (document.head) css(); else document.addEventListener('DOMContentLoaded', css);
  if (window.GameVaultAuthReady && typeof window.GameVaultAuthReady.then === 'function') {
    window.GameVaultAuthReady.then(init).catch(function () { resolveReady(); });
  } else {
    resolveReady();
  }
})();
