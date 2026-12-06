/* store.js — Lưu dữ liệu. Trên claude.ai dùng db (đồng bộ điện thoại và máy tính);
   bản web đã đăng nhập dùng Firestore qua A.Cloud.db; còn lại lưu trong trình duyệt (localStorage).
   Tài liệu trong db:
     app/profile           cài đặt, trạng thái bài ngữ pháp, danh sách ngăn thẻ, nhật ký nghe ngoài
     cards/<ngăn>          { items: { id: thẻ } }   thẻ từ vựng (t:'v') và thẻ lỗi (t:'m')
     logs/<YYYY-MM>        { days: { ngày: thống kê }, ev: { id: sự kiện } }
     lib/<ngăn>            { items: { id: bài nghe / bài đọc đã soạn } } */
window.App = window.App || {};
(function (A) {
  const { U } = A;
  const LOCAL_KEY = 'vo-tieng-anh-v1';
  const BUCKET_BYTES = 150000;

  const Store = A.Store = {
    mode: 'loading', db: null, status: 'idle', error: '',
    S: null, loadedAt: 0, libLoaded: false
  };
  const listeners = new Set();
  Store.onStatus = fn => listeners.add(fn);
  const setStatus = s => { Store.status = s; listeners.forEach(f => f(s)); };

  Store.defaultProfile = () => ({
    v: 1, created: Date.now(), name: '',
    settings: { ai: 'claude', tier: 'default', level: 'A1', newPerDay: 8, goalMin: 25, voice: '', rate: 0.9, examDate: '', examLabel: '', showVi: true, roundSize: 5 },
    units: {}, focus: 'g1-be', buckets: [], libBuckets: [], logMonths: [], aiNotes: [], extLog: [], about: ''
  });

  function emptyState() {
    return { profile: Store.defaultProfile(), cards: {}, cardBucket: {}, cardSize: {}, bucketBytes: {}, logs: {}, lib: {}, libBucket: {}, libSize: {}, libBytes: {} };
  }

  /* ---------- tầng đọc/ghi tài liệu ---------- */
  let localDocs = null;
  function readLocal() {
    if (localDocs) return localDocs;
    try { localDocs = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') || {}; } catch (e) { localDocs = {}; }
    return localDocs;
  }
  function writeLocalNow() {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(localDocs || {})); return true; } catch (e) { return false; }
  }
  async function getDoc(path) {
    if (Store.mode === 'cloud') {
      const snap = await U.withTimeout(Store.db.doc(path).get(), 15000);
      return snap.exists ? JSON.parse(JSON.stringify(snap.data())) : null;
    }
    const d = readLocal()[path];
    return d ? JSON.parse(JSON.stringify(d)) : null;
  }
  /* Hàng đợi ghi: mỗi lần chỉ một lệnh ghi. */
  let chain = Promise.resolve();
  function enqueue(fn) {
    const p = chain.then(fn, fn);
    chain = p.catch(() => { });
    return p;
  }
  async function setDoc(path, body) {
    if (Store.mode === 'cloud') return enqueue(() => retryOnce(() => Store.db.doc(path).set(body)));
    readLocal()[path] = JSON.parse(JSON.stringify(body));
    if (!writeLocalNow()) throw { code: 'local_full', message: 'Bộ nhớ trình duyệt đầy' };
  }
  async function mergeDoc(path, patch) {
    if (Store.mode === 'cloud') return enqueue(() => retryOnce(() => Store.db.doc(path).update(patch)));
    const docs = readLocal();
    docs[path] = deepMerge(docs[path] || {}, JSON.parse(JSON.stringify(patch)));
    if (!writeLocalNow()) throw { code: 'local_full', message: 'Bộ nhớ trình duyệt đầy' };
  }
  async function retryOnce(fn) {
    try { return await fn(); } catch (e) {
      if (e && e.code === 'unavailable') { await U.sleep(600 + Math.random() * 900); return fn(); }
      throw e;
    }
  }
  function deepMerge(t, s) {
    for (const k of Object.keys(s)) {
      const v = s[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], v);
      else t[k] = v;
    }
    return t;
  }

  /* ---------- khởi động ---------- */
  /* opts.db: bộ chuyển Firestore của A.Cloud khi đã đăng nhập bản web (Store.backend = 'firebase').
     Không có thì: trong claude.ai dùng db của claude.ai ('claude'), còn lại lưu trên máy ('local'). */
  Store.backend = 'local';
  Store.init = async (opts = {}) => {
    let db = null, backend = 'local';
    if (opts.db) { db = opts.db; backend = 'firebase'; }
    else if (window.claude && typeof window.claude.use === 'function') {
      try { db = await U.withTimeout(window.claude.use('db'), 12000); } catch (e) { db = null; }
      if (db) backend = 'claude';
    }
    Store.db = db; Store.mode = db ? 'cloud' : 'local'; Store.backend = backend;
    if (Store.mode === 'local' && A.STANDALONE && !opts.noSeed) seedLocal();
    await Store.load();
  };

  /* Dữ liệu đang lưu trên máy này (dạng file sao lưu), hoặc null nếu máy chưa có hồ sơ. */
  Store.localSnapshot = () => {
    const docs = readLocal();
    if (!docs['app/profile']) return null;
    return { app: 'vo-tieng-anh', v: 1, at: new Date().toISOString(), docs: JSON.parse(JSON.stringify(docs)) };
  };

  /* Bản riêng (Gemini) mở lần đầu trên máy: nạp dữ liệu có sẵn từ bản Claude (nhúng trong file HTML).
     Chỉ nạp khi máy này chưa có hồ sơ, không ghi đè dữ liệu đang có. */
  Store.seeded = false;
  function seedLocal() {
    const seed = window.__SEED_DOCS__;
    if (!seed || typeof seed !== 'object') return;
    const docs = readLocal();
    if (docs['app/profile']) return;
    const ok = /^(app\/profile|cards\/[\w.-]+|lib\/[\w.-]+|logs\/\d{4}-\d{2})$/;
    for (const [path, body] of Object.entries(seed)) {
      if (!ok.test(path) || !body || typeof body !== 'object' || docs[path]) continue;
      docs[path] = JSON.parse(JSON.stringify(body));
    }
    if (writeLocalNow()) Store.seeded = true;
  }

  Store.load = async () => {
    setStatus('loading');
    const S = emptyState();
    const prof = await getDoc('app/profile');
    Store.fresh = !prof;
    if (prof) S.profile = normalizeProfile(prof);
    const P = S.profile;
    const docs = await Promise.all(P.buckets.map(b => getDoc('cards/' + b.id).then(d => [b.id, d])));
    for (const [bid, d] of docs) {
      const items = (d && d.items) || {};
      let bytes = 0;
      for (const [id, c] of Object.entries(items)) {
        if (!c || c.del) continue;
        const sz = JSON.stringify(c).length;
        S.cards[id] = c; S.cardBucket[id] = bid; S.cardSize[id] = sz; bytes += sz;
      }
      S.bucketBytes[bid] = bytes;
    }
    /* Nhật ký tháng này và tháng trước (để tính chuỗi ngày học). */
    const m = U.monthKey(); const d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - 1); const pm = U.monthKey(d0);
    const [lg, lp] = await Promise.all([getDoc('logs/' + m), P.logMonths.includes(pm) ? getDoc('logs/' + pm) : null]);
    S.logs[m] = lg || { days: {}, ev: {} };
    if (lp) S.logs[pm] = lp;
    Store.S = S; Store.loadedAt = Date.now(); Store.libLoaded = false;
    setStatus('ok');
    return S;
  };

  function normalizeProfile(p) {
    const d = Store.defaultProfile();
    const out = Object.assign(d, p);
    out.settings = Object.assign(Store.defaultProfile().settings, p.settings || {});
    for (const k of ['units']) out[k] = out[k] || {};
    for (const k of ['buckets', 'libBuckets', 'logMonths', 'aiNotes', 'extLog']) out[k] = Array.isArray(out[k]) ? out[k] : [];
    return out;
  }

  /* ---------- hồ sơ ---------- */
  let profDirty = false;
  Store.saveProfile = () => { profDirty = true; scheduleFlush(); };
  Store.P = () => Store.S.profile;
  Store.set = () => Store.S.profile.settings;

  /* ---------- thẻ ---------- */
  const dirtyCards = {}; // bid -> {id:1}
  const newBuckets = new Set();
  const fullRewrite = new Set();
  Store.cards = () => Object.values(Store.S.cards);
  Store.card = id => Store.S.cards[id];
  function assignBucket(S, size) {
    const P = S.profile;
    let b = P.buckets[P.buckets.length - 1];
    if (!b || (S.bucketBytes[b.id] || 0) + size > BUCKET_BYTES) {
      b = { id: 'c' + (P.buckets.length + 1) + '-' + Math.random().toString(36).slice(2, 5) };
      P.buckets.push(b); S.bucketBytes[b.id] = 0; newBuckets.add(b.id); profDirty = true;
    }
    return b.id;
  }
  Store.putCard = card => {
    const S = Store.S;
    card.upd = Date.now();
    if (!card.id) card.id = U.uid(card.t || 'x');
    if (!card.created) card.created = Date.now();
    S.cards[card.id] = card;
    let bid = S.cardBucket[card.id];
    const size = JSON.stringify(card).length;
    if (!bid) { bid = assignBucket(S, size); S.cardBucket[card.id] = bid; }
    S.bucketBytes[bid] = (S.bucketBytes[bid] || 0) + size - (S.cardSize[card.id] || 0);
    S.cardSize[card.id] = size;
    (dirtyCards[bid] = dirtyCards[bid] || {})[card.id] = 1;
    scheduleFlush();
    return card;
  };
  Store.delCard = id => {
    const S = Store.S; const bid = S.cardBucket[id];
    if (bid) S.bucketBytes[bid] = Math.max(0, (S.bucketBytes[bid] || 0) - (S.cardSize[id] || 0));
    delete S.cards[id]; delete S.cardBucket[id]; delete S.cardSize[id];
    if (bid) { fullRewrite.add(bid); scheduleFlush(); }
  };

  /* ---------- nhật ký học ---------- */
  let dirtyLogs = {}; // month -> {days:{key:1}, ev:{id:1}}
  Store.day = (key = U.dayKey()) => {
    const m = key.slice(0, 7);
    const L = Store.S.logs[m] = Store.S.logs[m] || { days: {}, ev: {} };
    return L.days[key] = L.days[key] || { s: 0, n: 0, k: 0, sk: {}, nw: 0, u: [] };
  };
  function touchDay(key) {
    const m = key.slice(0, 7);
    const P = Store.S.profile;
    if (!P.logMonths.includes(m)) { P.logMonths.push(m); P.logMonths.sort(); profDirty = true; }
    const d = dirtyLogs[m] = dirtyLogs[m] || { days: {}, ev: {} };
    d.days[key] = 1;
    scheduleFlush();
  }
  let lastAct = 0;
  /* Ghi một câu trả lời. skill: w từ vựng, m sổ lỗi, g ngữ pháp, l nghe, r đọc, x viết. */
  Store.logAnswer = (skill, ok) => {
    const now = Date.now(); const key = U.dayKey();
    const D = Store.day(key);
    const gap = lastAct ? (now - lastAct) / 1000 : 20;
    D.s += Math.min(gap, 90); lastAct = now;
    D.n++; if (ok) D.k++;
    const s = D.sk[skill] = D.sk[skill] || [0, 0]; s[0]++; if (ok) s[1]++;
    touchDay(key);
  };
  /* Cộng thời gian khi đang học mà không trả lời (ví dụ đang nghe). */
  Store.logTime = sec => { const key = U.dayKey(); const D = Store.day(key); D.s += Math.min(sec, 600); lastAct = Date.now(); touchDay(key); };
  Store.resetIdle = () => { lastAct = Date.now(); };
  Store.logNewWords = n => { const key = U.dayKey(); Store.day(key).nw += n; touchDay(key); };
  Store.logUnit = uid => { const key = U.dayKey(); const D = Store.day(key); if (!D.u.includes(uid)) D.u.push(uid); touchDay(key); };
  Store.event = (kind, title, n = 0, k = 0, extra = {}) => {
    const key = U.dayKey(); const m = key.slice(0, 7);
    const L = Store.S.logs[m] = Store.S.logs[m] || { days: {}, ev: {} };
    const id = U.uid('e');
    L.ev[id] = Object.assign({ t: Date.now(), d: key, kind, title, n, k }, extra);
    touchDay(key);
    (dirtyLogs[m].ev)[id] = 1;
  };
  Store.loadLogs = async () => {
    const P = Store.S.profile;
    const want = P.logMonths.filter(m => !Store.S.logs[m]);
    const docs = await Promise.all(want.map(m => getDoc('logs/' + m).then(d => [m, d])));
    for (const [m, d] of docs) Store.S.logs[m] = d || { days: {}, ev: {} };
  };
  Store.allDays = () => {
    const out = {};
    for (const L of Object.values(Store.S.logs)) Object.assign(out, L.days || {});
    return out;
  };
  Store.allEvents = () => {
    const out = [];
    for (const L of Object.values(Store.S.logs)) for (const [id, e] of Object.entries(L.ev || {})) out.push(Object.assign({ id }, e));
    return out.sort((a, b) => b.t - a.t);
  };

  /* ---------- thư viện bài nghe/đọc ---------- */
  const dirtyLib = {};
  const newLibBuckets = new Set();
  Store.loadLib = async () => {
    if (Store.libLoaded) return;
    const S = Store.S, P = S.profile;
    const docs = await Promise.all(P.libBuckets.map(b => getDoc('lib/' + b.id).then(d => [b.id, d])));
    for (const [bid, d] of docs) {
      let bytes = 0;
      for (const [id, it] of Object.entries((d && d.items) || {})) {
        if (!it || it.del) continue;
        const sz = JSON.stringify(it).length;
        S.lib[id] = it; S.libBucket[id] = bid; S.libSize[id] = sz; bytes += sz;
      }
      S.libBytes[bid] = bytes;
    }
    Store.libLoaded = true;
  };
  Store.libItems = () => Object.values(Store.S.lib).sort((a, b) => (b.created || 0) - (a.created || 0));
  Store.putLib = item => {
    const S = Store.S, P = S.profile;
    if (!item.id) item.id = U.uid('l');
    if (!item.created) item.created = Date.now();
    item.upd = Date.now();
    S.lib[item.id] = item;
    let bid = S.libBucket[item.id];
    const size = JSON.stringify(item).length;
    if (!bid) {
      let b = P.libBuckets[P.libBuckets.length - 1];
      if (!b || (S.libBytes[b.id] || 0) + size > BUCKET_BYTES) {
        b = { id: 'l' + (P.libBuckets.length + 1) + '-' + Math.random().toString(36).slice(2, 5) };
        P.libBuckets.push(b); S.libBytes[b.id] = 0; newLibBuckets.add(b.id); profDirty = true;
      }
      bid = b.id; S.libBucket[item.id] = bid;
    }
    S.libBytes[bid] = (S.libBytes[bid] || 0) + size - (S.libSize[item.id] || 0);
    S.libSize[item.id] = size;
    (dirtyLib[bid] = dirtyLib[bid] || {})[item.id] = 1;
    scheduleFlush();
    return item;
  };

  /* ---------- ghi xuống ---------- */
  let flushTimer = null, flushing = null;
  function scheduleFlush() {
    clearTimeout(flushTimer);
    setStatus('dirty');
    flushTimer = setTimeout(() => Store.flush(), 1200);
  }
  Store.hasPending = () => profDirty || Object.keys(dirtyCards).length > 0 || Object.keys(dirtyLogs).length > 0 || Object.keys(dirtyLib).length > 0 || fullRewrite.size > 0;
  Store.flush = async () => {
    clearTimeout(flushTimer);
    if (flushing) { await flushing; if (!Store.hasPending()) return; }
    flushing = (async () => {
      const S = Store.S;
      if (!S) return;
      setStatus('saving');
      try {
        /* Ngăn mới phải có trong hồ sơ trước, rồi tạo ngăn, rồi mới ghi thẻ. */
        const createB = [...newBuckets]; newBuckets.clear();
        const createL = [...newLibBuckets]; newLibBuckets.clear();
        const rewrite = [...fullRewrite]; fullRewrite.clear();
        const cards = Object.assign({}, dirtyCards); for (const k in dirtyCards) delete dirtyCards[k];
        const lib = Object.assign({}, dirtyLib); for (const k in dirtyLib) delete dirtyLib[k];
        const logs = dirtyLogs; dirtyLogs = {};
        const prof = profDirty; profDirty = false;

        if (prof || createB.length || createL.length) await setDoc('app/profile', S.profile);
        const bucketItems = bid => {
          const items = {};
          for (const [id, b] of Object.entries(S.cardBucket)) if (b === bid && S.cards[id]) items[id] = S.cards[id];
          return items;
        };
        for (const bid of new Set([...createB, ...rewrite])) { await setDoc('cards/' + bid, { items: bucketItems(bid) }); delete cards[bid]; }
        for (const [bid, ids] of Object.entries(cards)) {
          const items = {};
          for (const id of Object.keys(ids)) if (S.cards[id]) items[id] = S.cards[id];
          if (Object.keys(items).length) await mergeDoc('cards/' + bid, { items });
        }
        for (const bid of createL) {
          const items = {};
          for (const [id, b] of Object.entries(S.libBucket)) if (b === bid) items[id] = S.lib[id];
          await setDoc('lib/' + bid, { items }); delete lib[bid];
        }
        for (const [bid, ids] of Object.entries(lib)) {
          const items = {};
          for (const id of Object.keys(ids)) if (S.lib[id]) items[id] = S.lib[id];
          if (Object.keys(items).length) await mergeDoc('lib/' + bid, { items });
        }
        for (const [m, d] of Object.entries(logs)) {
          const L = S.logs[m];
          const days = {}, ev = {};
          for (const k of Object.keys(d.days)) days[k] = L.days[k];
          for (const k of Object.keys(d.ev)) ev[k] = L.ev[k];
          await setOrMerge('logs/' + m, { days, ev });
        }
        setStatus(Store.hasPending() ? 'dirty' : 'ok');
      } catch (e) {
        Store.error = (e && (e.message || e.code)) || 'lỗi';
        setStatus('error');
        console.error('flush', e);
        /* Đánh dấu ghi lại toàn bộ lần sau cho chắc. */
        profDirty = true;
        for (const b of Store.S.profile.buckets) fullRewrite.add(b.id);
        clearTimeout(flushTimer); flushTimer = setTimeout(() => Store.flush(), 8000);
      }
    })();
    await flushing; flushing = null;
  };
  const knownLogDocs = new Set();
  async function setOrMerge(path, patch) {
    if (Store.mode !== 'cloud') return mergeDoc(path, patch);
    if (knownLogDocs.has(path)) return mergeDoc(path, patch);
    try { await mergeDoc(path, patch); knownLogDocs.add(path); }
    catch (e) {
      if (e && e.code === 'invalid_argument') {
        const cur = (await getDoc(path)) || { days: {}, ev: {} };
        await setDoc(path, deepMerge(cur, patch)); knownLogDocs.add(path);
      } else throw e;
    }
  }

  /* Khi quay lại app trên máy khác: tải lại nếu không có gì đang chờ ghi. */
  Store.refreshIfIdle = async (minAgeMs = 60000) => {
    if (Store.mode !== 'cloud' || Store.hasPending() || flushing) return false;
    if (Date.now() - Store.loadedAt < minAgeMs) return false;
    try { await Store.load(); return true; } catch (e) { return false; }
  };

  /* ---------- sao lưu ---------- */
  Store.exportAll = async () => {
    await Store.flush();
    await Store.loadLogs(); await Store.loadLib();
    const S = Store.S, docs = {};
    docs['app/profile'] = S.profile;
    for (const b of S.profile.buckets) {
      const items = {}; for (const [id, bid] of Object.entries(S.cardBucket)) if (bid === b.id) items[id] = S.cards[id];
      docs['cards/' + b.id] = { items };
    }
    for (const b of S.profile.libBuckets) {
      const items = {}; for (const [id, bid] of Object.entries(S.libBucket)) if (bid === b.id) items[id] = S.lib[id];
      docs['lib/' + b.id] = { items };
    }
    for (const [m, L] of Object.entries(S.logs)) docs['logs/' + m] = L;
    return { app: 'vo-tieng-anh', v: 1, at: new Date().toISOString(), docs };
  };
  Store.importAll = async data => {
    if (!data || data.app !== 'vo-tieng-anh' || !data.docs || !data.docs['app/profile']) throw { message: 'File không đúng dạng sao lưu của app.' };
    const ok = /^(app\/profile|cards\/[\w.-]+|lib\/[\w.-]+|logs\/\d{4}-\d{2})$/;
    for (const [path, body] of Object.entries(data.docs)) {
      if (!ok.test(path) || !body || typeof body !== 'object') continue;
      await setDoc(path, body);
    }
    await Store.load();
  };
})(window.App);
