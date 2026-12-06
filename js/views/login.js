/* views/login.js — Đăng nhập (bản web) và đưa dữ liệu vào tài khoản lần đầu.
   A.Login.signin(el, {error, onDone})  màn đăng nhập lúc mở app (trước khi vào app)
   A.Login.setup(el, {onDone})          tài khoản mới, Firestore trống: chọn nguồn dữ liệu
   A.Views.login                        màn #login trong app (đang dùng thử trên máy → đăng nhập để đồng bộ) */
window.App = window.App || {};
(function (A) {
  const { U, Store } = A;
  A.Views = A.Views || {};
  const Login = A.Login = {};

  const SAFE = `<details class="login-safe"><summary>Có an toàn không?</summary>
      <ul>
        <li>Bạn đăng nhập ngay trên trang của Google. App không bao giờ thấy mật khẩu Google của bạn.</li>
        <li>Dữ liệu học nằm trong kho riêng của bạn trên máy chủ Google. Quy tắc khoá chỉ cho đúng tài khoản của bạn đọc và ghi.</li>
        <li>Mã của app để công khai trên GitHub nhưng không chứa dữ liệu, email hay khoá AI nào.</li>
        <li>Máy lạ hoặc máy mượn: dùng xong vào Cài đặt → Đăng xuất. App sẽ xoá bản sao tạm trên máy đó.</li>
      </ul></details>`;

  /* Nút đăng nhập: gọi Cloud.signIn() ngay trong sự kiện bấm để trình duyệt không chặn cửa sổ đăng nhập. */
  function bindSignin(root, onDone) {
    const btn = root.querySelector('[data-signin]'), err = root.querySelector('[data-err]');
    btn.onclick = () => {
      err.textContent = '';
      if (!A.Cloud.ready()) {
        btn.disabled = true; btn.textContent = 'Đang tải phần đăng nhập…';
        A.Cloud.init().then(() => { btn.textContent = 'Bấm lại để đăng nhập bằng Google'; },
          e => { err.textContent = A.Cloud.errorVi(e); btn.textContent = 'Đăng nhập bằng Google'; })
          .finally(() => { btn.disabled = false; });
        return;
      }
      btn.disabled = true;
      const p = A.Cloud.signIn();
      btn.textContent = 'Đang chờ Google…';
      p.then(u => onDone(u), e => {
        err.textContent = (e && e.message) || A.Cloud.errorVi(e);
        btn.disabled = false; btn.textContent = 'Đăng nhập bằng Google';
      });
    };
  }

  Login.signin = (el, { error = '', onDone, onLocal } = {}) => {
    el.innerHTML = `<div class="login-wrap">
      <div class="boot-mark hand">Tiếng Anh by Minh</div>
      <div class="card login-card">
        <h1 class="hand">Đăng nhập để học tiếp</h1>
        <p>Đăng nhập bằng tài khoản Google để tiến độ tự đồng bộ giữa điện thoại và máy tính, không phải sao chép gì.</p>
        <button class="btn primary block" type="button" data-signin>Đăng nhập bằng Google</button>
        <p class="err small" data-err role="alert">${U.esc(error)}</p>
        ${SAFE}
        <div class="login-or"><span>hoặc</span></div>
        <button class="btn ghost block" type="button" data-local>Dùng thử trên máy này (không đồng bộ)</button>
        <p class="muted small">Dữ liệu chỉ nằm trong trình duyệt này. Sau này đăng nhập vẫn chuyển được vào tài khoản.</p>
      </div></div>`;
    bindSignin(el, onDone);
    el.querySelector('[data-local]').onclick = () => { A.Cloud.chooseLocal(true); if (onLocal) onLocal(); };
  };

  /* ---------- tài khoản mới: chọn nguồn dữ liệu ---------- */
  function countDocs(docs) {
    let w = 0, m = 0, lib = 0, days = 0;
    for (const [p, d] of Object.entries(docs || {})) {
      if (/^cards\//.test(p)) for (const c of Object.values((d && d.items) || {})) { if (!c || c.del) continue; if (c.t === 'v') w++; else if (c.t === 'm') m++; }
      else if (/^lib\//.test(p)) lib += Object.keys((d && d.items) || {}).length;
      else if (/^logs\//.test(p)) days += Object.values((d && d.days) || {}).filter(x => x && x.n > 0).length;
    }
    return { w, m, lib, days };
  }
  const sumText = c => `${c.w} từ, ${c.m} câu trong Sổ lỗi, ${c.lib} bài nghe, ${c.days} ngày đã học`;
  function validBackup(data) {
    return data && data.app === 'vo-tieng-anh' && data.docs && typeof data.docs === 'object' && data.docs['app/profile'];
  }

  Login.setup = (el, { onDone } = {}) => {
    const local = Store.localSnapshot ? Store.localSnapshot() : null;
    const seed = window.__SEED_DOCS__ && window.__SEED_DOCS__['app/profile'] ? { app: 'vo-tieng-anh', v: 1, docs: window.__SEED_DOCS__ } : null;
    const u = A.Cloud.user() || {};
    el.innerHTML = `<div class="login-wrap">
      <div class="boot-mark hand">Tiếng Anh by Minh</div>
      <div class="card login-card setup-card">
        <h1 class="hand">Đưa dữ liệu vào tài khoản</h1>
        <p>Tài khoản <b>${U.esc(u.email || u.name || '')}</b> chưa có dữ liệu học. Chọn nơi lấy dữ liệu (chỉ làm một lần):</p>
        <div class="setup-opts">
          <section class="setup-opt">
            <h2>Từ file sao lưu</h2>
            <p class="small">Mở bản cũ (file <b>vo-tieng-anh.html</b> trên máy tính) → <b>Cài đặt</b> → <b>Tải file sao lưu</b>. Rồi chọn file .json vừa tải ở đây.</p>
            <label class="btn block file-btn"><input type="file" accept=".json,application/json" data-file> Chọn file sao lưu…</label>
            <p class="small" data-file-out aria-live="polite"></p>
            <button class="btn primary block" type="button" data-import-file hidden>Nhập dữ liệu từ file này</button>
          </section>
          ${local ? `<section class="setup-opt">
            <h2>Dữ liệu đang có trên máy này</h2>
            <p class="small">Lúc dùng thử trên trình duyệt này: ${U.esc(sumText(countDocs(local.docs)))}.</p>
            <button class="btn block" type="button" data-import-local>Dùng dữ liệu trên máy này</button>
          </section>` : ''}
          ${seed ? `<section class="setup-opt">
            <h2>Dữ liệu có sẵn</h2>
            <p class="small">${U.esc(sumText(countDocs(seed.docs)))}.</p>
            <button class="btn block" type="button" data-import-seed>Dùng dữ liệu có sẵn</button>
          </section>` : ''}
          <section class="setup-opt">
            <h2>Bắt đầu mới</h2>
            <p class="small">Tài khoản trống, học lại từ đầu. Sau này vẫn nhập được file sao lưu trong Cài đặt.</p>
            <button class="btn ghost block" type="button" data-fresh>Bắt đầu mới</button>
          </section>
        </div>
        <p class="err small" data-err role="alert"></p>
      </div></div>`;
    const err = el.querySelector('[data-err]');
    const busy = on => el.querySelectorAll('button, input').forEach(b => { b.disabled = on; });
    const run = async (data, label) => {
      err.textContent = ''; busy(true);
      try {
        await Store.importAll(data);
        U.toast('Đã đưa ' + label + ' vào tài khoản.');
        onDone && onDone();
      } catch (e) { err.textContent = 'Chưa nhập được: ' + ((e && (e.message || e.code)) || 'lỗi'); busy(false); }
    };
    let fileData = null;
    const fileIn = el.querySelector('[data-file]'), out = el.querySelector('[data-file-out]'), go = el.querySelector('[data-import-file]');
    fileIn.onchange = async () => {
      fileData = null; go.hidden = true; out.className = 'small';
      const f = fileIn.files && fileIn.files[0]; if (!f) return;
      let data = null;
      try { data = U.parseJSONLoose(await f.text()); } catch (e) { data = null; }
      if (!validBackup(data)) { out.className = 'small err'; out.textContent = 'File này không phải bản sao lưu của app. Chọn đúng file .json tải từ Cài đặt.'; return; }
      fileData = data;
      const when = data.at ? new Date(data.at) : null;
      out.textContent = `Bản sao lưu${when && !isNaN(when) ? ' ngày ' + U.viDate(U.dayKey(when)) : ''}: ${sumText(countDocs(data.docs))}.`;
      go.hidden = false;
    };
    go.onclick = () => fileData && run(fileData, 'dữ liệu từ file');
    const bl = el.querySelector('[data-import-local]'); if (bl) bl.onclick = () => run(local, 'dữ liệu trên máy này');
    const bs = el.querySelector('[data-import-seed]'); if (bs) bs.onclick = () => run(seed, 'dữ liệu có sẵn');
    el.querySelector('[data-fresh]').onclick = async () => {
      busy(true);
      try { Store.saveProfile(); await Store.flush(); onDone && onDone(); }
      catch (e) { err.textContent = 'Chưa tạo được: ' + ((e && (e.message || e.code)) || 'lỗi'); busy(false); }
    };
  };

  /* ---------- #login trong app ---------- */
  A.Views.login = {
    title: 'Đăng nhập',
    render(el) {
      if (!A.Cloud || !A.Cloud.configured()) {
        el.innerHTML = `<div class="page"><div class="empty"><h2 class="hand">Bản này không đồng bộ</h2>
          <p>Đăng nhập chỉ có ở bản web trên mạng. Ở đây dữ liệu lưu trên máy này.</p><p><a class="btn primary" href="#today">Về Hôm nay</a></p></div></div>`;
        return;
      }
      if (A.Cloud.user()) {
        el.innerHTML = `<div class="page"><div class="empty"><h2 class="hand">Bạn đã đăng nhập</h2>
          <p>Tiến độ đang được đồng bộ.</p><p><a class="btn primary" href="#options">Xem trong Cài đặt</a></p></div></div>`;
        return;
      }
      el.innerHTML = `<div class="page v-login"><div class="page-head"><h1 class="hand">Đăng nhập để đồng bộ</h1>
        <p class="sub">Đang dùng thử trên máy này. Đăng nhập Google để dùng chung tiến độ trên điện thoại và máy tính.</p></div>
        <div class="card login-card">
          <button class="btn primary block" type="button" data-signin>Đăng nhập bằng Google</button>
          <p class="err small" data-err role="alert"></p>
          <p class="muted small">Sau khi đăng nhập, app hỏi có đưa dữ liệu đang có trên máy này vào tài khoản không.</p>
          ${SAFE}
        </div></div>`;
      bindSignin(el, () => { U.toast('Đã đăng nhập. Đang mở lại app…'); setTimeout(() => location.reload(), 300); });
      if (!A.Cloud.ready()) A.Cloud.init().catch(() => { });
    }
  };
})(window.App);
