/* main.js — Khung app: điều hướng theo #hash, thanh menu, trạng thái lưu, khởi động. */
window.App = window.App || {};
(function (A) {
  const { U, Store, Speech } = A;
  A.Views = A.Views || {};
  const VIEW_TITLES = {
    today: 'Hôm nay', review: 'Ôn tập', learn: 'Học từ mới', words: 'Từ vựng', word: 'Từ vựng', mistakes: 'Sổ lỗi',
    grammar: 'Ngữ pháp', unit: 'Ngữ pháp', listen: 'Nghe', lesson: 'Nghe', stats: 'Tiến độ', options: 'Cài đặt',
    connect: 'Khoá AI', login: 'Đăng nhập', quick: 'Ôn nhanh', level: 'Kiểm tra trình độ'
  };
  /* Mục menu sáng lên cho từng màn. */
  const NAV_OF = { review: 'today', learn: 'words', word: 'words', unit: 'grammar', lesson: 'listen', connect: 'options', login: 'options', quick: 'today', level: 'options' };

  const viewEl = () => document.getElementById('view');
  let current = { name: '', param: '' };
  let ready = false;

  A.go = hash => {
    const h = hash.startsWith('#') ? hash : '#' + hash;
    if (location.hash === h) route(); else location.hash = h;
  };
  A.refresh = () => render(current.name, current.param, false);
  A.focusMode = on => { document.body.classList.toggle('focus', !!on); };

  function parse() {
    const raw = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    const names = Object.keys(VIEW_TITLES).concat(Object.keys(A.Views)).filter((v, i, a) => a.indexOf(v) === i)
      .sort((a, b) => b.length - a.length);
    if (!raw) return { name: 'today', param: '' };
    if (names.includes(raw)) return { name: raw, param: '' };
    for (const n of names) if (raw.startsWith(n + '-')) return { name: n, param: raw.slice(n.length + 1) };
    return { name: 'today', param: '' };
  }

  function route() {
    if (!ready) return;
    const { name, param } = parse();
    closeSheet();
    A.focusMode(false);
    try { Speech.stop(); } catch (e) { /* */ }
    render(name, param, true);
  }

  function render(name, param, scroll) {
    current = { name, param };
    const el = viewEl();
    const navName = NAV_OF[name] || name;
    U.$$('[data-nav]').forEach(a => {
      const on = a.dataset.nav === navName;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const more = U.$('[data-more]');
    if (more) more.classList.toggle('on', ['mistakes', 'stats', 'options'].includes(navName));
    document.title = (VIEW_TITLES[name] || 'Tiếng Anh by Minh') + ' · Tiếng Anh by Minh';
    el.innerHTML = '';
    if (scroll) window.scrollTo(0, 0);
    const v = A.Views[name];
    if (!v || typeof v.render !== 'function') {
      el.innerHTML = `<div class="page"><div class="empty"><h2 class="hand">Phần này chưa mở được</h2>
        <p>Mục <b>${U.esc(VIEW_TITLES[name] || name)}</b> chưa tải xong hoặc đang được làm. Thử tải lại trang, hoặc quay về Hôm nay.</p>
        <p><a class="btn primary" href="#today">Về Hôm nay</a></p></div></div>`;
      return;
    }
    try {
      const r = v.render(el, param);
      if (r && typeof r.catch === 'function') r.catch(err => showError(el, err));
    } catch (err) { showError(el, err); }
  }

  function showError(el, err) {
    console.error(err);
    const msg = (err && (err.message || err.code)) || String(err);
    el.innerHTML = `<div class="page"><div class="card err-card"><h2 class="hand">Có lỗi khi mở màn này</h2>
      <p class="small muted">${U.esc(msg)}</p>
      <div class="row"><button class="btn primary" data-retry>Thử lại</button><a class="btn ghost" href="#today">Về Hôm nay</a></div></div></div>`;
    const b = el.querySelector('[data-retry]'); if (b) b.onclick = () => A.refresh();
  }

  /* ---------- menu "Thêm" trên điện thoại ---------- */
  function closeSheet() {
    const s = U.$('#more-sheet'), b = U.$('[data-more]');
    if (s) s.hidden = true; if (b) b.setAttribute('aria-expanded', 'false');
  }
  function bindShell() {
    const b = U.$('[data-more]'), s = U.$('#more-sheet');
    if (b && s) {
      b.onclick = () => { const open = s.hidden; s.hidden = !open; b.setAttribute('aria-expanded', String(open)); };
      s.addEventListener('click', e => { if (e.target === s || e.target.closest('a')) closeSheet(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
    }
  }

  /* ---------- trạng thái lưu ---------- */
  const SAVE_TEXT = { ok: 'Đã lưu', saving: 'Đang lưu…', dirty: 'Chưa lưu', error: 'Lỗi lưu, đang thử lại', loading: 'Đang tải…', idle: 'Đã lưu' };
  /* Bản web đã đăng nhập: trạng thái đồng bộ của Firestore (A.Cloud.status). */
  const SYNC_TEXT = { synced: 'Đã đồng bộ', syncing: 'Đang đồng bộ…', offline: 'Mất mạng · đã lưu trên máy, có mạng sẽ tự đồng bộ', error: 'Lỗi đồng bộ', 'signed-out': 'Đã đăng xuất' };
  function showSave() {
    let s = Store.status, t = SAVE_TEXT[s] || '';
    if (Store.mode === 'local' && (s === 'ok' || s === 'idle')) t = 'Lưu trên máy này';
    if (Store.backend === 'firebase' && A.Cloud) {
      const c = A.Cloud.status;
      if (c === 'offline' || c === 'error' || c === 'signed-out') { s = c; t = SYNC_TEXT[c]; if (c === 'error' && A.Cloud.error) t += ': ' + A.Cloud.error; }
      else if (s === 'ok' || s === 'idle') { s = c === 'syncing' ? 'saving' : 'ok'; t = SYNC_TEXT[c] || t; }
    }
    U.$$('[data-save]').forEach(el => { el.textContent = t; el.dataset.state = s; });
    /* Điện thoại không thấy dòng trạng thái ở menu bên: hiện một nhãn nhỏ khi mất mạng hoặc lỗi. */
    const pill = U.$('#sync-pill');
    if (pill) {
      const bad = Store.backend === 'firebase' && A.Cloud && ['offline', 'error'].includes(A.Cloud.status);
      pill.hidden = !bad;
      if (bad) { pill.dataset.state = A.Cloud.status; pill.querySelector('span').textContent = A.Cloud.status === 'offline' ? 'Mất mạng · vẫn lưu trên máy' : 'Lỗi đồng bộ'; pill.title = t; }
    }
  }
  function addSyncPill() {
    if (U.$('#sync-pill')) return;
    const a = document.createElement('a');
    a.id = 'sync-pill'; a.className = 'sync-pill'; a.href = '#options'; a.hidden = true;
    a.setAttribute('role', 'status');
    a.innerHTML = '<i aria-hidden="true"></i><span></span>';
    document.body.appendChild(a);
  }

  /* ---------- bản web: chạy offline + báo có bản mới ---------- */
  function registerSW() {
    const build = document.querySelector('meta[name="app-build"]');
    if (!build || !('serviceWorker' in navigator) || !(A.Cloud && A.Cloud.supported())) return;
    if (location.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
    /* Chỉ tải lại khi THAY bản cũ (đã có SW điều khiển trang). Lần đầu cài SW thì không tải lại giữa chừng. */
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; reloading = true; location.reload(); });
    navigator.serviceWorker.register('sw.js').then(reg => {
      const offer = w => {
        if (!w || !navigator.serviceWorker.controller || U.$('.update-bar')) return;
        const bar = document.createElement('div');
        bar.className = 'update-bar'; bar.setAttribute('role', 'status');
        bar.innerHTML = '<span>Có bản mới của app.</span><button class="btn small primary" type="button">Tải lại</button>';
        bar.querySelector('button').onclick = async () => {
          bar.querySelector('button').disabled = true;
          try { await Store.flush(); } catch (e) { /* */ }
          w.postMessage({ type: 'skip-waiting' });
        };
        document.body.appendChild(bar);
      };
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
      });
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - last > 30 * 60000) { last = Date.now(); reg.update().catch(() => { }); }
      });
      A._swReg = reg;
    }).catch(e => console.warn('sw', e));
  }

  /* ---------- nhắc sao lưu mỗi tuần (gói Firebase miễn phí không tự sao lưu) ---------- */
  function backupNudge() {
    if (Store.backend !== 'firebase' || typeof A.downloadBackup !== 'function') return;
    const P = Store.P(), now = Date.now(), WEEK = 7 * 864e5;
    const since = P.lastBackup || P.created || now;
    let snooze = 0; try { snooze = +localStorage.getItem('tabm.backupSnooze') || 0; } catch (e) { /* */ }
    if (now - since < WEEK || now < snooze || U.$('.backup-nudge') || document.body.classList.contains('focus')) return;
    const days = Math.floor((now - since) / 864e5);
    const bar = document.createElement('div');
    bar.className = 'backup-nudge'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<p>${P.lastBackup ? `Đã ${days} ngày chưa tải file sao lưu.` : 'Chưa có file sao lưu nào.'} Mỗi tuần tải một lần cho chắc, cất vào Google Drive.</p>
      <div class="row"><button class="btn small primary" type="button" data-dl>Tải file sao lưu</button><button class="btn small ghost" type="button" data-later>Để sau</button></div>`;
    bar.querySelector('[data-dl]').onclick = async () => { await A.downloadBackup(); bar.remove(); };
    bar.querySelector('[data-later]').onclick = () => { try { localStorage.setItem('tabm.backupSnooze', String(now + 3 * 864e5)); } catch (e) { /* */ } bar.remove(); };
    document.body.appendChild(bar);
  }

  /* ---------- bản 1 file: mở sai chỗ ---------- */
  /* Khung xem trước (iframe sandbox) thường chặn lưu dữ liệu và chặn nút gửi form. */
  function storageOK() {
    try { const k = 'vo.t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; }
  }
  const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  const OPEN_STEPS = `<ol class="open-steps">
      <li>Bấm <b>Tải xuống</b> (Download) để lưu file <b>vo-tieng-anh.html</b> về máy tính.</li>
      <li>Mở thư mục <b>Tải xuống</b> (Downloads) trên máy.</li>
      <li>Chuột phải vào file → <b>Mở bằng</b> (Open with) → <b>Google Chrome</b>.</li></ol>
    <p class="small muted">Lần sau cứ mở lại đúng file đó bằng Chrome, tiến độ vẫn còn.</p>`;
  /* Trình duyệt chặn gửi form (sandbox thiếu allow-forms): tự phát sự kiện submit thay cho trình duyệt.
     Mọi form trong app đều tự xử lý submit (preventDefault), nên làm vậy không đổi cách app chạy. */
  function installSubmitShim() {
    document.addEventListener('click', e => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b || !b.form || b.disabled) return;
      if ((b.getAttribute('type') || 'submit').toLowerCase() !== 'submit') return;
      e.preventDefault();
      b.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }, true);
  }
  if (A.STANDALONE) installSubmitShim();

  /* ---------- khởi động ---------- */
  async function boot() {
    const boot = U.$('#boot'), shell = U.$('#shell');
    if (A.STANDALONE && !storageOK()) {
      boot.innerHTML = `<div class="boot-mark hand">Tiếng Anh by Minh</div>
        <div class="card err-card open-card"><h2 class="hand">Chưa mở đúng cách</h2>
        <p>Bạn đang xem file trong <b>khung xem trước</b>, ở đây app không lưu được khoá và tiến độ, nút bấm cũng bị chặn.</p>
        <p><b>Cách mở đúng</b> (chỉ làm một lần):</p>${OPEN_STEPS}</div>`;
      return;
    }
    /* Bản web (có Firebase): biết đã đăng nhập chưa; chưa thì mở màn đăng nhập trước khi vào app. */
    let db = null;
    if (A.Cloud && A.Cloud.configured()) {
      let u = null, cErr = null;
      try { u = await A.Cloud.init(); } catch (e) { cErr = e; console.error('cloud init', e); }
      if (u) { db = A.Cloud.db; try { await A.Cloud.attachKeys(); } catch (e) { console.warn(e); } }
      else if (!A.Cloud.localChosen()) {
        const again = () => { boot.innerHTML = '<div class="boot-mark hand">Tiếng Anh by Minh</div><p class="muted">Đang mở…</p>'; boot_(); };
        A.Login.signin(boot, { error: cErr ? A.Cloud.errorVi(cErr) : '', onDone: again, onLocal: again });
        return;
      }
    }
    try {
      await Store.init({ db });
      /* Tài khoản mới (Firestore trống): hỏi lấy dữ liệu từ đâu. */
      if (db && Store.fresh) await new Promise(res => A.Login.setup(boot, { onDone: res }));
    } catch (err) {
      console.error('init', err);
      boot.innerHTML = `<div class="boot-mark hand">Tiếng Anh by Minh</div>
        <div class="card err-card"><h2 class="hand">Chưa tải được dữ liệu</h2>
        <p>Mạng hoặc máy chủ đang chậm. Dữ liệu của Minh vẫn an toàn, chỉ là chưa mở ra được.</p>
        <p class="small muted">${U.esc((err && (err.message || err.code)) || '')}</p>
        <button class="btn primary" data-retry>Thử lại</button></div>`;
      boot.querySelector('[data-retry]').onclick = () => {
        boot.innerHTML = '<div class="boot-mark hand">Tiếng Anh by Minh</div><p class="muted">Đang mở…</p>';
        boot.hidden = false; boot_();
      };
      return;
    }
    Store.onStatus(showSave);
    if (A.Cloud && A.Cloud.onStatus) A.Cloud.onStatus(showSave);
    syncTheme();
    if (Store.backend === 'firebase') addSyncPill();
    showSave();
    boot.hidden = true; shell.hidden = false;
    ready = true;
    /* Đăng xuất ở thẻ khác → tải lại. */
    if (Store.backend === 'firebase' && A.Cloud) A.Cloud.onUser(u => { if (!u) location.reload(); });
    registerSW();
    setTimeout(backupNudge, 2500);
    if (A.STANDALONE && inFrame) {
      const bar = document.createElement('div');
      bar.className = 'frame-warn';
      bar.innerHTML = `<p><b>Bạn đang mở app trong khung xem trước.</b> Tiến độ có thể mất khi đóng khung này. Nên mở bằng Chrome:</p>${OPEN_STEPS}
        <button class="btn ghost small" type="button" data-close-warn>Đã hiểu</button>`;
      bar.querySelector('[data-close-warn]').onclick = () => bar.remove();
      document.body.insertBefore(bar, document.body.firstChild);
    }
    /* Bản riêng (Gemini) lần đầu mở mà chưa có khoá: vào màn Kết nối. */
    if (A.STANDALONE && A.Gemini && !A.Gemini.hasKey() && !location.hash) {
      try { history.replaceState(null, '', '#connect'); } catch (e) { location.hash = '#connect'; }
    }
    route();
    Speech.init().catch(() => { });
  }
  const boot_ = () => { boot(); };
  /* Giao diện (sáng/tối, cỡ chữ) lưu trong hồ sơ: áp lại sau khi tải dữ liệu từ tài khoản. */
  function syncTheme() { try { if (A.Theme && typeof A.Theme.sync === 'function') A.Theme.sync(); } catch (e) { /* */ } }

  window.addEventListener('hashchange', route);
  /* Quay lại app: đổi thẻ (visibilitychange), hoặc chỉ bấm lại vào cửa sổ máy tính (focus: thẻ vẫn "visible" nên
     không có sự kiện kia) → máy khác vừa học thì tải lại, để không ghi đè số liệu hôm nay của máy kia. */
  async function comeBack() {
    if (!ready || document.visibilityState === 'hidden' || document.body.classList.contains('focus')) return;
    if (await Store.refreshIfIdle()) { syncTheme(); A.refresh(); }
  }
  document.addEventListener('visibilitychange', () => {
    if (!ready) return;
    if (document.visibilityState === 'hidden') { Store.flush(); return; }
    comeBack();
  });
  window.addEventListener('focus', comeBack);
  window.addEventListener('beforeunload', () => { if (ready) Store.flush(); });

  bindShell();
  boot();
})(window.App);
