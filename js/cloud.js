/* cloud.js — Đăng nhập Google và đồng bộ qua Firebase (CHỈ bản web trên mạng).
   Tự tắt khi: chạy trong claude.ai (có window.claude), mở file trên máy (file://), hoặc chưa có cấu hình.
   Dữ liệu nằm ở Firestore: users/{uid}/app/profile, cards/{ngăn}, logs/{YYYY-MM}, lib/{ngăn}, private/keys.
   Quy tắc Firestore chỉ cho đúng tài khoản đó đọc/ghi phần users/{uid} của mình.

   A.Cloud: supported(), configured(), init() → người dùng hoặc null, user(), signIn(), signOut(),
   onUser(fn), onStatus(fn), status, db (bộ chuyển cho Store: doc(path).get/set/update),
   localChosen()/chooseLocal(on), attachKeys(), errorVi(e). */
window.App = window.App || {};
(function (A) {
  const { U } = A;
  const VENDOR = ['vendor/firebase/firebase-app-compat.js', 'vendor/firebase/firebase-auth-compat.js', 'vendor/firebase/firebase-firestore-compat.js'];
  const MODE_KEY = 'tabm.mode';            // 'local' = đã chọn "Dùng thử trên máy này"
  const Cloud = A.Cloud = { status: 'off', error: '', db: null, persistent: false, sdk: '' };

  let fb = null, auth = null, fs = null, user = null, initP = null, pending = 0, signingOut = false;
  const userFns = new Set(), statusFns = new Set();

  const isClaude = () => !!(window.claude && typeof window.claude.use === 'function');
  Cloud.supported = () => !isClaude() && /^https?:$/.test(location.protocol);
  Cloud.configured = () => {
    const c = window.FIREBASE_CONFIG;
    return Cloud.supported() && !!(c && c.apiKey && c.projectId && c.authDomain);
  };
  Cloud.ready = () => !!auth;
  Cloud.user = () => user ? { uid: user.uid, email: user.email || '', name: user.displayName || '' } : null;
  Cloud.onUser = fn => { userFns.add(fn); return () => userFns.delete(fn); };
  Cloud.onStatus = fn => { statusFns.add(fn); return () => statusFns.delete(fn); };
  const setStatus = (s, err) => {
    if (err !== undefined) Cloud.error = err;
    Cloud.status = s;
    statusFns.forEach(f => { try { f(s); } catch (e) { console.error(e); } });
  };

  /* "Dùng thử trên máy này" (không đồng bộ) */
  Cloud.localChosen = () => { try { return localStorage.getItem(MODE_KEY) === 'local'; } catch (e) { return false; } };
  Cloud.chooseLocal = on => { try { if (on) localStorage.setItem(MODE_KEY, 'local'); else localStorage.removeItem(MODE_KEY); } catch (e) { /* */ } };

  /* ---------- lỗi dễ hiểu ---------- */
  const AUTH_VI = {
    'auth/popup-blocked': 'Trình duyệt đã chặn cửa sổ đăng nhập. Cho phép cửa sổ bật lên (pop-up) cho trang này rồi bấm lại.',
    'auth/popup-closed-by-user': 'Cửa sổ đăng nhập đã đóng trước khi xong. Bấm lại để thử.',
    'auth/cancelled-popup-request': 'Cửa sổ đăng nhập đã đóng trước khi xong. Bấm lại để thử.',
    'auth/user-cancelled': 'Bạn đã huỷ đăng nhập.',
    'auth/network-request-failed': 'Không có mạng hoặc mạng quá chậm. Kiểm tra mạng rồi thử lại.',
    'auth/unauthorized-domain': 'Trang này chưa được phép đăng nhập (tên miền chưa thêm trong Firebase).',
    'auth/operation-not-allowed': 'Chưa bật đăng nhập bằng Google trong Firebase.',
    'auth/admin-restricted-operation': 'Tài khoản Google này không được dùng app. Hãy chọn đúng tài khoản của bạn.',
    'auth/user-disabled': 'Tài khoản này đã bị khoá trong app.',
    'auth/web-storage-unsupported': 'Trình duyệt đang chặn lưu dữ liệu (thường do chế độ ẩn danh). Mở bằng Chrome hoặc Safari bình thường.',
    'auth/too-many-requests': 'Thử đăng nhập nhiều lần quá. Đợi vài phút rồi thử lại.',
    'auth/internal-error': 'Đăng nhập gặp lỗi bên trong trình duyệt. Tải lại trang rồi thử lại.'
  };
  const FS_VI = {
    'permission-denied': 'Máy chủ từ chối: tài khoản này không có quyền ghi dữ liệu này.',
    'unauthenticated': 'Phiên đăng nhập đã hết. Đăng nhập lại nhé.',
    'unavailable': 'Mất kết nối tới máy chủ. Dữ liệu vẫn lưu trên máy, có mạng sẽ tự đồng bộ.',
    'resource-exhausted': 'Hôm nay đã dùng hết hạn mức miễn phí của Firebase. Mai sẽ đồng bộ lại; dữ liệu vẫn lưu trên máy.',
    'invalid-argument': 'Dữ liệu có chỗ không hợp lệ nên chưa ghi được.',
    'failed-precondition': 'App đang mở ở nhiều thẻ cùng lúc. Đóng bớt thẻ rồi tải lại.',
    'sdk_load': 'Không tải được phần đăng nhập. Kiểm tra mạng rồi thử lại.',
    'timeout': 'Máy chủ trả lời quá lâu. Thử lại sau.'
  };
  Cloud.errorVi = e => {
    const code = String((e && e.code) || '');
    return AUTH_VI[code] || FS_VI[code] || FS_VI[code.replace(/^firestore\//, '')] || ((e && e.message) ? 'Lỗi: ' + e.message : 'Có lỗi không rõ.');
  };

  /* ---------- nạp thư viện Firebase (có sẵn trong vendor/, không dùng CDN) ---------- */
  function buildTag() {
    const m = document.querySelector('meta[name="app-build"]');
    return m && m.content ? '?v=' + encodeURIComponent(m.content) : '';
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src + buildTag(); s.async = false;
      s.onload = () => res();
      s.onerror = () => { s.remove(); rej({ code: 'sdk_load', message: 'Không tải được ' + src }); };
      document.head.appendChild(s);
    });
  }
  async function loadSDK() {
    if (window.firebase && window.firebase.auth && window.firebase.firestore) return window.firebase;
    for (const src of VENDOR) {
      const has = src.includes('app-compat') ? !!window.firebase : src.includes('auth') ? !!(window.firebase && window.firebase.auth) : !!(window.firebase && window.firebase.firestore);
      if (!has) await loadScript(src);
    }
    if (!window.firebase || !window.firebase.auth || !window.firebase.firestore) throw { code: 'sdk_load', message: 'Thiếu thư viện Firebase' };
    return window.firebase;
  }

  /* ---------- khởi động: nạp thư viện, bật bộ nhớ đệm offline, chờ biết đã đăng nhập chưa ---------- */
  Cloud.init = () => {
    if (!Cloud.configured()) { setStatus('off'); return Promise.resolve(null); }
    if (!initP) {
      initP = (async () => {
        fb = await loadSDK();
        Cloud.sdk = fb.SDK_VERSION || '';
        const app = fb.apps && fb.apps.length ? fb.app() : fb.initializeApp(window.FIREBASE_CONFIG);
        auth = app.auth();
        try { auth.useDeviceLanguage(); } catch (e) { /* */ }
        fs = app.firestore();
        try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) { console.warn('firestore settings', e); }
        try { await fs.enablePersistence({ synchronizeTabs: true }); Cloud.persistent = true; }
        catch (e) { Cloud.persistent = false; console.warn('Firestore offline cache off:', e && e.code); }
        user = await U.withTimeout(new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); }), 12000).catch(() => auth.currentUser);
        auth.onAuthStateChanged(u => {
          if (signingOut) { user = u; return; }
          const was = user && user.uid; user = u;
          if ((u && u.uid) !== was) userFns.forEach(f => { try { f(Cloud.user()); } catch (e) { console.error(e); } });
          setStatus(u ? netStatus() : 'signed-out');
        });
        window.addEventListener('online', () => { if (user) setStatus(netStatus()); });
        window.addEventListener('offline', () => { if (user) setStatus('offline'); });
        setStatus(user ? netStatus() : 'signed-out');
      })().catch(e => { initP = null; setStatus('error', Cloud.errorVi(e)); throw e; });
    }
    return initP.then(() => Cloud.user());
  };
  const netStatus = () => navigator.onLine === false ? 'offline' : pending > 0 ? 'syncing' : 'synced';

  /* Đăng nhập: PHẢI gọi thẳng trong sự kiện bấm (không chờ gì trước) để Safari không chặn cửa sổ. */
  Cloud.signIn = () => {
    if (!auth) return Promise.reject({ code: 'sdk_load', message: 'Chưa tải xong phần đăng nhập' });
    const p = new fb.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    return auth.signInWithPopup(p).then(r => {
      user = r.user || auth.currentUser;
      Cloud.chooseLocal(false);
      return Cloud.user();
    }, e => { throw { code: e && e.code, message: Cloud.errorVi(e), raw: e }; });
  };

  /* Đăng xuất: ghi nốt dữ liệu, thoát, xoá bản sao tạm của Firestore trên máy này (dữ liệu vẫn an toàn trên mạng). */
  Cloud.signOut = async () => {
    if (!auth) return;
    signingOut = true;
    try { if (A.Store && A.Store.mode === 'cloud') await U.withTimeout(A.Store.flush(), 8000); } catch (e) { /* */ }
    try { if (fs && pending) await U.withTimeout(fs.waitForPendingWrites(), 8000); } catch (e) { /* */ }
    await auth.signOut();
    user = null;
    try { await fs.terminate(); await fs.clearPersistence(); } catch (e) { console.warn('clearPersistence', e && e.code); }
    setStatus('signed-out');
  };

  /* ---------- mã hoá dữ liệu cho Firestore ----------
     Firestore không nhận mảng lồng mảng ([[1,2]]) → bọc thành [{__a:[1,2]}] khi ghi, gỡ ra khi đọc.
     Giá trị undefined bị bỏ qua (ignoreUndefinedProperties). */
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function enc(v, inArr) {
    if (Array.isArray(v)) { const a = v.map(x => enc(x, true)); return inArr ? { __a: a } : a; }
    if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = enc(v[k], false); return o; }
    if (typeof v === 'number' && !isFinite(v)) return null;
    return v;
  }
  function dec(v) {
    if (Array.isArray(v)) return v.map(x => (isObj(x) && Object.keys(x).length === 1 && Array.isArray(x.__a)) ? dec(x.__a) : dec(x));
    if (isObj(v)) {
      if (typeof v.toMillis === 'function') return v.toMillis();
      const o = {}; for (const k of Object.keys(v)) o[k] = dec(v[k]); return o;
    }
    return v;
  }
  Cloud._enc = enc; Cloud._dec = dec;

  /* Ghi: Firestore ghi vào máy ngay rồi gửi lên sau. Không bắt app chờ máy chủ khi mất mạng:
     chờ tối đa 1,5 giây; lỗi đến muộn thì báo qua trạng thái. */
  function track(p) {
    pending++; if (Cloud.status !== 'offline') setStatus('syncing');
    p.then(() => { pending--; if (!pending && user) setStatus(netStatus()); },
      e => { pending--; console.error('cloud write', e); setStatus('error', Cloud.errorVi(e)); });
    return Promise.race([p, U.sleep(1500)]).then(() => undefined);
  }
  function ref(path) {
    if (!user) throw { code: 'unauthenticated', message: 'Chưa đăng nhập' };
    if (!/^[\w.-]+\/[\w.-]+$/.test(path)) throw { code: 'invalid-argument', message: 'Đường dẫn lạ: ' + path };
    return fs.doc('users/' + user.uid + '/' + path);
  }
  const wrapErr = e => { throw { code: String((e && e.code) || '').replace(/^firestore\//, '') || 'error', message: Cloud.errorVi(e) }; };

  /* Bộ chuyển cho Store: đúng kiểu db.doc(path).get()/set(body)/update(patch); update = TRỘN SÂU. */
  Cloud.db = {
    doc(path) {
      return {
        get: () => ref(path).get().then(s => ({ exists: !!s.exists, data: () => dec(s.data() || {}) }), wrapErr),
        set: body => track(ref(path).set(enc(body))).catch(wrapErr),
        update: patch => track(ref(path).set(enc(patch), { merge: true })).catch(wrapErr)
      };
    }
  };

  /* ---------- khoá AI đồng bộ ở users/{uid}/private/keys ---------- */
  function keysBackend() {
    return {
      name: 'cloud',
      load: () => ref('private/keys').get().then(s => {
        const d = s.exists ? dec(s.data() || {}) : {};
        return Array.isArray(d.list) ? d.list : [];
      }),
      save: list => track(ref('private/keys').set({ list: enc(Array.isArray(list) ? list : []), upd: Date.now() })),
      watch: cb => ref('private/keys').onSnapshot(s => {
        if (s.metadata && s.metadata.hasPendingWrites) return;
        const d = s.exists ? dec(s.data() || {}) : {};
        cb(Array.isArray(d.list) ? d.list : []);
      }, e => console.warn('keys watch', e && e.code))
    };
  }
  /* Sau khi đăng nhập: chuyển A.Keys sang lưu trong tài khoản. A.Keys tự gộp khoá đang có trên máy vào
     (không mất khoá) rồi bỏ bản trên máy. */
  Cloud.attachKeys = async () => {
    const K = A.Keys;
    if (!user || !K || typeof K.setBackend !== 'function') return false;
    try { await U.withTimeout(Promise.resolve(K.setBackend(keysBackend())), 10000); return true; }
    catch (e) { console.warn('attachKeys', e && (e.code || e.message)); return false; }
  };
})(window.App);
