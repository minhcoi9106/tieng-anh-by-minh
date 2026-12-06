/* js/theme.js — Giao diện: Sáng / Tối / Tự theo máy, và cỡ chữ Vừa / Lớn.
   Chạy SỚM trong <head> (trước khi vẽ trang) để không bị nháy trắng khi dùng chế độ tối.
   Không phụ thuộc file nào khác (không dùng U, Store lúc nạp).
   - Lưu nhanh trên máy: localStorage 'tabm.theme' ('auto'|'light'|'dark') và 'tabm.size' ('md'|'lg').
   - Lưu theo tài khoản (đồng bộ giữa máy): Store.P().settings.theme / settings.fontSize.
     Khi Store đã nạp (hoặc vừa đồng bộ xong), A.Theme.sync() lấy giá trị trong Store áp lên máy này.
   API: A.Theme.apply(mode), A.Theme.current(), A.Theme.resolved(), A.Theme.setSize(size), A.Theme.size(),
        A.Theme.sync(), A.Theme.settingsHTML(s), A.Theme.bindSettings(root, s, saved). */
window.App = window.App || {};
(function (A) {
  'use strict';
  const MODES = ['auto', 'light', 'dark'], SIZES = ['md', 'lg'];
  const BAR = { light: '#f8f3e9', dark: '#1c1814' }; // trùng --bg trong css/app.css
  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const read = (k, ok, def) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : def; } catch (e) { return def; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* bản xem trước bị chặn bộ nhớ: bỏ qua */ } };

  let mode = read('tabm.theme', MODES, 'auto');
  let size = read('tabm.size', SIZES, 'md');

  const resolved = () => (mode === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : mode);

  function paint() {
    const r = resolved();
    root.setAttribute('data-theme', r);
    if (size === 'lg') root.setAttribute('data-size', 'lg'); else root.removeAttribute('data-size');
    let metas = document.querySelectorAll('meta[name="theme-color"]');
    if (!metas.length && document.head) {
      const m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); metas = [m];
    }
    metas.forEach(m => { m.removeAttribute('media'); m.setAttribute('content', BAR[r]); });
  }

  /* Ghi vào hồ sơ (Store) nếu đã nạp, để máy khác cũng theo. */
  function saveToStore() {
    const S = A.Store;
    const P = S && S.S && S.S.profile;
    if (!P || !P.settings) return false;
    if (P.settings.theme === mode && P.settings.fontSize === size) return true;
    P.settings.theme = mode; P.settings.fontSize = size;
    try { S.saveProfile(); } catch (e) { /* lưu lỗi thì lần sau lưu lại */ }
    return true;
  }

  const Theme = A.Theme = {
    MODES, SIZES,
    current: () => mode,
    resolved,
    size: () => size,
    apply(m, opts) {
      if (!MODES.includes(m)) m = 'auto';
      mode = m; write('tabm.theme', m); paint();
      if (!(opts && opts.noStore)) saveToStore();
      return m;
    },
    setSize(z, opts) {
      if (!SIZES.includes(z)) z = 'md';
      size = z; write('tabm.size', z); paint();
      if (!(opts && opts.noStore)) saveToStore();
      return z;
    },
    /* Lấy lựa chọn đã lưu trong hồ sơ (vd. vừa đồng bộ từ máy khác) và áp lên máy này. */
    sync() {
      const S = A.Store;
      const set = S && S.S && S.S.profile && S.S.profile.settings;
      if (!set) return false;
      let changed = false;
      if (MODES.includes(set.theme) && set.theme !== mode) { mode = set.theme; write('tabm.theme', mode); changed = true; }
      if (SIZES.includes(set.fontSize) && set.fontSize !== size) { size = set.fontSize; write('tabm.size', size); changed = true; }
      if (changed) paint();
      return true;
    },

    /* Mục "Giao diện" trong Cài đặt (options.js gọi). */
    settingsHTML(s) {
      const m = (s && MODES.includes(s.theme)) ? s.theme : mode;
      const z = (s && SIZES.includes(s.fontSize)) ? s.fontSize : size;
      const seg = (key, cur, opts) => `<div class="seg" role="group" data-theme-seg="${key}">${opts.map(([v, label]) =>
        `<button type="button" data-v="${v}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}">${label}</button>`).join('')}</div>`;
      return `<section class="section card" data-theme-sec><h2>Giao diện</h2>
        <div class="field"><label>Màu nền</label>
          ${seg('theme', m, [['auto', 'Tự theo máy'], ['light', 'Sáng'], ['dark', 'Tối']])}
          <p class="muted small">Tối: nền nâu trầm, đỡ chói khi học buổi tối. Tự theo máy: điện thoại/máy tính đang tối thì app tối theo.</p></div>
        <div class="field"><label>Cỡ chữ</label>
          ${seg('fontSize', z, [['md', 'Vừa'], ['lg', 'Lớn']])}</div>
      </section>`;
    },
    bindSettings(rootEl, s, saved) {
      const sec = rootEl.querySelector('[data-theme-sec]'); if (!sec) return;
      sec.querySelectorAll('[data-theme-seg]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]'); if (!b) return;
        const key = g.dataset.themeSeg, v = b.dataset.v;
        g.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
        if (key === 'theme') Theme.apply(v); else Theme.setSize(v); // ghi cả vào hồ sơ (settings.theme / fontSize)
        if (s && s[key] !== v) s[key] = v;
        if (typeof saved === 'function') saved();
      }));
    }
  };

  paint();
  if (mq) {
    const onSys = () => { if (mode === 'auto') paint(); };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }
  /* Khi Store nạp xong (lần đầu) hoặc khi chuyển màn / quay lại app: lấy lựa chọn trong hồ sơ. */
  let tries = 0;
  const poll = setInterval(() => { if (Theme.sync() || ++tries > 120) clearInterval(poll); }, 500);
  window.addEventListener('hashchange', () => Theme.sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Theme.sync(); });
  window.addEventListener('storage', e => {
    if (e.key === 'tabm.theme' && MODES.includes(e.newValue)) { mode = e.newValue; paint(); }
    if (e.key === 'tabm.size' && SIZES.includes(e.newValue)) { size = e.newValue; paint(); }
  });
})(window.App);
