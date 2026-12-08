// ============================================================
// GameVault — صفحة إدارة المستخدمين (للأدمن فقط)
// بتظهر من زرار 🛡️ (بيضيفه permissions.js للأدمن بس)
// ============================================================
(function () {
  'use strict';

  var DOMAIN = '@gamevault.local'; // نفس صيغة auth-gate.js
  var ORDER = ['edit', 'delete', 'backup', 'dates'];
  var LABELS = {
    edit: 'إضافة وتعديل الألعاب',
    'delete': 'حذف الألعاب',
    backup: 'الباك أب والاسترجاع',
    dates: 'تواريخ اللعب والتقارير'
  };
  var overlay = null;
  var users = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function db() { return firebase.firestore(); }
  function myUid() { return firebase.auth().currentUser && firebase.auth().currentUser.uid; }
  function q(sel) { return overlay.querySelector(sel); }

  function msg(text, kind) {
    var el = q('#gvu-msg');
    el.textContent = text || '';
    el.style.color = kind === 'err' ? '#e25555' : (kind === 'ok' ? '#2e9e5b' : 'inherit');
  }

  function permBoxes(cls, perms, checkedAll, disabled) {
    return ORDER.map(function (k) {
      var on = checkedAll || (perms && perms[k] === true);
      return '<label style="display:flex;gap:6px;align-items:center;cursor:pointer;margin:2px 0">' +
        '<input type="checkbox" class="' + cls + '" data-perm="' + k + '"' + (on ? ' checked' : '') + (disabled ? ' disabled' : '') + '> ' +
        esc(LABELS[k]) + '</label>';
    }).join('');
  }

  // ---------- العرض ----------
  function build() {
    overlay = document.createElement('div');
    overlay.id = 'gvu-overlay';
    overlay.setAttribute('dir', 'rtl');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:12px';
    overlay.innerHTML =
      '<div role="dialog" aria-modal="true" style="width:min(680px,100%);max-height:90vh;overflow:auto;box-sizing:border-box;' +
      'background:var(--panel,#20241A);color:var(--parchment,#E8E0C7);border:1px solid var(--line-strong,rgba(232,224,199,.28));' +
      'border-radius:14px;padding:18px;font-family:var(--font-body,Tahoma,Arial,sans-serif);line-height:1.7;font-size:14px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<h3 style="margin:0;font-size:17px">🛡️ إدارة المستخدمين والصلاحيات</h3>' +
      '<button type="button" id="gvu-close" aria-label="إغلاق" style="cursor:pointer;background:none;border:0;color:inherit;font-size:22px;line-height:1">×</button></div>' +

      '<h4 style="margin:12px 0 6px">إضافة يوزر جديد</h4>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px">' +
      '<input id="gvu-name" placeholder="اسم المستخدم (إنجليزي)" autocomplete="off" style="flex:1;min-width:160px;padding:8px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:rgba(0,0,0,.2);color:inherit">' +
      '<input id="gvu-pass" type="password" placeholder="الباسورد (6 حروف على الأقل)" autocomplete="new-password" style="flex:1;min-width:160px;padding:8px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:rgba(0,0,0,.2);color:inherit">' +
      '</div>' +
      '<div style="margin:8px 0 2px;opacity:.8;font-size:13px">الصلاحيات (لو ما علّمتش حاجة = عرض فقط: يشوف كل حاجة بدون أي تعديل):</div>' +
      permBoxes('gvu-new-perm', null, false, false) +
      '<label style="display:flex;gap:6px;align-items:center;cursor:pointer;margin:6px 0;color:#f1c84b"><input type="checkbox" id="gvu-new-admin"> أدمن (كل الصلاحيات + إدارة المستخدمين)</label>' +
      '<button type="button" id="gvu-create" style="cursor:pointer;padding:8px 16px;border-radius:10px;border:0;background:var(--brass,#C9963F);color:#14170F;font-weight:700">إنشاء اليوزر</button>' +
      '<div id="gvu-msg" role="status" style="min-height:22px;font-size:13px;margin-top:8px"></div>' +

      '<div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 6px">' +
      '<h4 style="margin:0">المستخدمين</h4>' +
      '<button type="button" id="gvu-refresh" style="cursor:pointer;padding:4px 12px;border-radius:8px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit">تحديث</button></div>' +
      '<div id="gvu-list">جاري التحميل...</div>' +
      '<div style="opacity:.7;font-size:12px;margin-top:12px;line-height:1.7">' +
      'تغيير الباسورد أو مسح حساب نهائيًا بيتم من Firebase Console ← Authentication. ' +
      'عشان إنشاء يوزر جديد يشتغل لازم خيار Enable create (sign-up) يكون مفعّل هناك؛ اقفله تاني بعد ما تخلّص.</div>' +
      '</div>';
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    q('#gvu-close').onclick = close;
    q('#gvu-refresh').onclick = loadUsers;
    q('#gvu-create').onclick = createUser;
    q('#gvu-new-admin').addEventListener('change', function (e) {
      overlay.querySelectorAll('.gvu-new-perm').forEach(function (c) { c.checked = e.target.checked; c.disabled = e.target.checked; });
    });
    q('#gvu-list').addEventListener('click', onListClick);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && overlay.style.display !== 'none') close(); });
  }

  function badge(u) {
    if (u.disabled === true) return '<span style="color:#e25555">معطّل</span>';
    if (u.approved !== true) return '<span style="color:#f1c84b">في انتظار الموافقة</span>';
    if (u.role === 'admin') return '<span style="color:#f1c84b">أدمن</span>';
    var any = ORDER.some(function (k) { return u.perms && u.perms[k] === true; });
    return '<span style="color:#2e9e5b">' + (any ? 'مفعّل' : 'عرض فقط') + '</span>';
  }

  function renderList() {
    var me = myUid();
    users.sort(function (a, b) {
      var pa = a.approved === true ? 1 : 0, pb = b.approved === true ? 1 : 0;
      if (pa !== pb) return pa - pb; // اللي مستني موافقة الأول
      return String(a.username || '').localeCompare(String(b.username || ''));
    });
    if (!users.length) { q('#gvu-list').textContent = 'مفيش مستخدمين لسه.'; return; }
    q('#gvu-list').innerHTML = users.map(function (u) {
      var self = u.uid === me;
      var pending = u.approved !== true;
      return '<div class="gvu-row" data-uid="' + esc(u.uid) + '" style="border:1px solid rgba(128,128,128,.3);border-radius:10px;padding:10px;margin:8px 0">' +
        '<div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(u.username || u.uid) + (self ? ' (أنت)' : '') + '</b>' + badge(u) + '</div>' +
        '<div style="margin:6px 0">' + permBoxes('gvu-r-perm', u.perms, u.role === 'admin', u.role === 'admin') + '</div>' +
        (self ? '' : '<label style="display:flex;gap:6px;align-items:center;cursor:pointer;color:#f1c84b"><input type="checkbox" class="gvu-r-admin"' + (u.role === 'admin' ? ' checked' : '') + '> أدمن</label>') +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">' +
        (pending ? '<button type="button" data-act="approve" class="gvu-btn">موافقة</button>' : '<button type="button" data-act="save" class="gvu-btn">حفظ الصلاحيات</button>') +
        (self ? '' : '<button type="button" data-act="toggle" class="gvu-btn">' + (u.disabled === true ? 'تفعيل' : 'تعطيل') + '</button>') +
        '</div></div>';
    }).join('');
    overlay.querySelectorAll('.gvu-btn').forEach(function (b) {
      b.style.cssText = 'cursor:pointer;padding:6px 14px;border-radius:8px;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit';
    });
    overlay.querySelectorAll('.gvu-r-admin').forEach(function (c) {
      c.addEventListener('change', function () {
        var row = c.closest('.gvu-row');
        row.querySelectorAll('.gvu-r-perm').forEach(function (p) { p.checked = c.checked || p.checked; p.disabled = c.checked; });
      });
    });
  }

  function loadUsers() {
    q('#gvu-list').textContent = 'جاري التحميل...';
    db().collection('gv_users').get().then(function (snap) {
      users = snap.docs.map(function (d) { var x = d.data(); x.uid = d.id; return x; });
      renderList();
    }).catch(function (e) {
      q('#gvu-list').textContent = 'تعذر تحميل المستخدمين: ' + (e && e.message ? e.message : e);
    });
  }

  function readRow(row) {
    var perms = {};
    row.querySelectorAll('.gvu-r-perm').forEach(function (c) { perms[c.getAttribute('data-perm')] = c.checked; });
    var ac = row.querySelector('.gvu-r-admin');
    var isAdmin = ac ? ac.checked : null; // null = صف الأدمن نفسه (مايتغيرش دوره)
    if (isAdmin) ORDER.forEach(function (k) { perms[k] = true; });
    return { perms: perms, role: isAdmin === null ? null : (isAdmin ? 'admin' : 'user') };
  }

  function onListClick(e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var row = btn.closest('.gvu-row');
    var uid = row.getAttribute('data-uid');
    var u = users.filter(function (x) { return x.uid === uid; })[0];
    var act = btn.getAttribute('data-act');
    var patch;
    if (act === 'toggle') {
      patch = { disabled: !(u && u.disabled === true) };
    } else {
      var r = readRow(row);
      patch = { perms: r.perms };
      if (r.role) patch.role = r.role;
      if (act === 'approve') { patch.approved = true; patch.disabled = false; }
    }
    btn.disabled = true;
    db().collection('gv_users').doc(uid).update(patch).then(function () {
      msg('تم الحفظ ✔', 'ok');
      loadUsers();
    }).catch(function (err) {
      btn.disabled = false;
      msg('تعذر الحفظ: ' + (err && err.message ? err.message : err), 'err');
    });
  }

  function authErrorText(e) {
    var c = e && e.code;
    if (c === 'auth/email-already-in-use') return 'اسم المستخدم ده موجود بالفعل.';
    if (c === 'auth/weak-password') return 'الباسورد ضعيف، اكتب 6 حروف على الأقل.';
    if (c === 'auth/operation-not-allowed' || c === 'auth/admin-restricted-operation') {
      return 'إنشاء الحسابات مقفول في Firebase. افتح Firebase Console ← Authentication ← Settings ← User actions وفعّل Enable create (sign-up)، وبعدين جرّب تاني.';
    }
    if (c === 'auth/network-request-failed') return 'مشكلة في الإنترنت، جرّب تاني.';
    return (e && e.message) ? e.message : String(e);
  }

  async function createUser() {
    var name = q('#gvu-name').value.trim().toLowerCase().replace(/\s+/g, '');
    var pass = q('#gvu-pass').value;
    if (!/^[a-z0-9._-]{3,30}$/.test(name)) return msg('اسم المستخدم: حروف إنجليزية وأرقام فقط (من 3 لـ 30)، بدون مسافات.', 'err');
    if (pass.length < 6) return msg('الباسورد لازم يكون 6 حروف على الأقل.', 'err');

    var isAdmin = q('#gvu-new-admin').checked;
    var perms = {};
    overlay.querySelectorAll('.gvu-new-perm').forEach(function (c) { perms[c.getAttribute('data-perm')] = isAdmin || c.checked; });

    var btn = q('#gvu-create');
    btn.disabled = true;
    msg('جاري إنشاء اليوزر...');
    var app2 = null;
    var authDone = false;
    try {
      // تطبيق Firebase تاني منفصل، عشان إنشاء الحساب ما يطلّعش الأدمن من حسابه
      app2 = firebase.initializeApp(firebaseConfig, 'gv-creator-' + Date.now());
      var cred = await app2.auth().createUserWithEmailAndPassword(name + DOMAIN, pass);
      authDone = true;
      await db().collection('gv_users').doc(cred.user.uid).set({
        username: name, role: isAdmin ? 'admin' : 'user', perms: perms,
        approved: true, disabled: false, createdAt: Date.now(), createdBy: myUid()
      });
      msg('تم إنشاء اليوزر "' + name + '" ✔  (الباسورد اللي كتبته)', 'ok');
      q('#gvu-name').value = ''; q('#gvu-pass').value = '';
      loadUsers();
    } catch (e) {
      console.error(e);
      if (authDone) {
        msg('الحساب اتعمل لكن صلاحياته ما اتسجلتش (' + (e && e.message ? e.message : e) + '). أول ما يسجّل دخول هيظهر عندك "في انتظار الموافقة" وتوافق عليه.', 'err');
        loadUsers();
      } else {
        msg(authErrorText(e), 'err');
      }
    } finally {
      try { if (app2) { await app2.auth().signOut(); await app2.delete(); } } catch (_) {}
      btn.disabled = false;
    }
  }

  function open() {
    if (!window.GVPerms || !window.GVPerms.isAdmin()) return;
    if (!overlay) build();
    overlay.style.display = 'flex';
    msg('');
    loadUsers();
  }
  function close() { if (overlay) overlay.style.display = 'none'; }

  window.GVUserAdmin = { open: open, close: close };
})();
