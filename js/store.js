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
  /* Cỡ ngăn đo bằng BYTE UTF-8 (như Firestore; chữ Việt có dấu 2–3 byte). Firestore cho tối đa 1 MiB/doc.
     Ngăn cuối đầy ~200 KB thì mở ngăn mới; ngăn nào lớn dần quá 400 KB (thẻ được soạn thêm, bài nghe thêm lượt)
     thì chuyển bớt thẻ sang ngăn khác. Từ chờ AI soạn thẻ được giữ chỗ trước cho thẻ đầy đủ sau này. */
  const BUCKET_BYTES = 200 * 1024;
  const BUCKET_MAX = 400 * 1024;
  const PENDING_RESERVE = 1600;
  const utf8Len = s => { let n = s.length; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 0x7f) n += (c > 0x7ff && (c < 0xd800 || c > 0xdfff)) ? 2 : 1; } return n; };
  const cardBytes = c => Math.max(utf8Len(JSON.stringify(c)), c && c.t === 'v' && !c.ready ? PENDING_RESERVE : 0);
  const itemBytes = it => utf8Len(JSON.stringify(it));
  /* Chữ ký nhật ký tháng (khoá xếp theo thứ tự) để biết máy khác có ghi thêm không. */
  const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : (v && typeof v === 'object') ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
    : (typeof v === 'number' && !isFinite(v)) ? 'null' : JSON.stringify(v === undefined ? null : v);
  const logSig = L => L ? canon({ days: L.days || {}, ev: L.ev || {}, stamp: L.stamp || null }) : '';
  let lastSeen = '';
  const DEV = Math.random().toString(36).slice(2, 8);
  /* Số liệu từng ngày lúc đồng bộ gần nhất: máy khác ghi xen vào thì cộng phần chênh của máy này vào bản trên
     mạng, không ghi đè (2 máy cùng học một ngày không mất phút/câu của nhau). */
  let base = {}, lastSync = 0, remoteDirty = false;
  const cloneDay = d => JSON.parse(JSON.stringify(d || {}));
  function addDay(r, ours, b) {
    r = cloneDay(r); b = b || {};
    for (const f of ['s', 'n', 'k', 'nw', 'rv']) {
      const v = (r[f] || 0) + (ours[f] || 0) - (b[f] || 0);
      if (v || f in r || f in ours) r[f] = Math.max(0, v);
    }
    r.sk = r.sk || {};
    for (const [sk, v] of Object.entries(ours.sk || {})) {
      const bb = (b.sk || {})[sk] || [0, 0], rr = r.sk[sk] || [0, 0];
      r.sk[sk] = [Math.max(0, rr[0] + v[0] - bb[0]), Math.max(0, rr[1] + v[1] - bb[1])];
    }
    r.u = [...new Set([...(r.u || []), ...(ours.u || [])])];
    return r;
  }
  function mergeRemoteLog(S, mk, remote, dirty) {
    const L = S.logs[mk] = S.logs[mk] || { days: {}, ev: {} };
    for (const [k, rd] of Object.entries(remote.days || {})) {
      if (dirty && dirty.days[k] && L.days[k]) L.days[k] = addDay(rd, L.days[k], base[k]);
      else if (!(dirty && dirty.days[k])) L.days[k] = rd;
    }
    for (const [id, e] of Object.entries(remote.ev || {})) if (!L.ev[id]) L.ev[id] = e;
    if (remote.stamp) L.stamp = remote.stamp;
  }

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

  /* opts.keepOld: tải lại khi quay lại app — giữ nhật ký các tháng cũ đã nạp (ít khi đổi) để không phải đọc lại. */
  Store.load = async (opts = {}) => {
    setStatus('loading');
    const old = Store.S;
    const S = emptyState();
    const prof = await getDoc('app/profile');
    Store.fresh = !prof;
    if (prof) S.profile = normalizeProfile(prof);
    const P = S.profile;
    const docs = await Promise.all(P.buckets.map(b => getDoc('cards/' + b.id).then(d => [b.id, d])));
    const fix = new Set();
    for (const [bid, d] of docs) {
      S.bucketBytes[bid] = S.bucketBytes[bid] || 0;
      for (const [id, c] of Object.entries((d && d.items) || {})) {
        if (!c || c.del) continue;
        const ob = S.cardBucket[id];
        if (ob) { /* cùng thẻ nằm ở 2 ngăn (chuyển ngăn dở dang / máy khác ghi): giữ bản mới hơn, ghi lại ngăn kia */
          if ((c.upd || 0) < (S.cards[id].upd || 0)) { fix.add(bid); continue; }
          fix.add(ob); S.bucketBytes[ob] -= S.cardSize[id];
        }
        const sz = cardBytes(c);
        S.cards[id] = c; S.cardBucket[id] = bid; S.cardSize[id] = sz; S.bucketBytes[bid] += sz;
      }
    }
    /* Nhật ký tháng này và tháng trước (để tính chuỗi ngày học). */
    const m = U.monthKey(); const d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - 1); const pm = U.monthKey(d0);
    const [lg, lp] = await Promise.all([getDoc('logs/' + m), P.logMonths.includes(pm) ? getDoc('logs/' + pm) : null]);
    S.logs[m] = lg || { days: {}, ev: {} };
    if (lp) S.logs[pm] = lp;
    if (opts.keepOld && old && old.logs) for (const [k, L] of Object.entries(old.logs)) if (!S.logs[k] && k < pm && P.logMonths.includes(k)) S.logs[k] = L;
    lastSeen = logSig(S.logs[m]);
    base = {}; for (const L of [S.logs[m], S.logs[pm]]) if (L) for (const [k, d] of Object.entries(L.days || {})) base[k] = cloneDay(d);
    lastSync = Date.now(); remoteDirty = false;
    Store.S = S; Store.loadedAt = Date.now(); Store.libLoaded = false;
    setStatus('ok');
    rebalance(S, fix);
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
  function assignBucket(S, size, avoid) {
    const P = S.profile;
    let b = P.buckets[P.buckets.length - 1];
    if (!b || b.id === avoid || (S.bucketBytes[b.id] == null ? BUCKET_MAX : S.bucketBytes[b.id]) + size > BUCKET_BYTES) {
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
    const size = cardBytes(card);
    if (!bid) { bid = assignBucket(S, size); S.cardBucket[card.id] = bid; }
    S.bucketBytes[bid] = (S.bucketBytes[bid] || 0) + size - (S.cardSize[card.id] || 0);
    S.cardSize[card.id] = size;
    (dirtyCards[bid] = dirtyCards[bid] || {})[card.id] = 1;
    if (S.bucketBytes[bid] > BUCKET_MAX) moveCard(S, card.id);
    scheduleFlush();
    return card;
  };
  /* Chuyển một thẻ sang ngăn khác (ngăn cũ được ghi lại toàn bộ, SAU khi ngăn mới đã có thẻ). */
  function moveCard(S, id) {
    const from = S.cardBucket[id], sz = S.cardSize[id] || cardBytes(S.cards[id]);
    S.bucketBytes[from] = Math.max(0, (S.bucketBytes[from] || 0) - sz);
    fullRewrite.add(from);
    const to = assignBucket(S, sz, from);
    S.cardBucket[id] = to; S.cardSize[id] = sz; S.bucketBytes[to] = (S.bucketBytes[to] || 0) + sz;
    (dirtyCards[to] = dirtyCards[to] || {})[id] = 1;
  }
  /* Sau khi tải: ngăn nào quá lớn (dữ liệu cũ, hoặc từ chờ soạn được giữ chỗ) thì chuyển bớt thẻ mới nhất ra ngăn khác. */
  function rebalance(S, fix) {
    for (const b of S.profile.buckets.slice()) {
      if ((S.bucketBytes[b.id] || 0) <= BUCKET_MAX) continue;
      const ids = Object.keys(S.cardBucket).filter(id => S.cardBucket[id] === b.id)
        .sort((x, y) => (S.cards[y].created || 0) - (S.cards[x].created || 0));
      for (const id of ids) { if (S.bucketBytes[b.id] <= BUCKET_BYTES) break; moveCard(S, id); }
    }
    for (const bid of fix) if (bid) fullRewrite.add(bid);
    if (fullRewrite.size || newBuckets.size) scheduleFlush();
  }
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
  /* Một thẻ đến hạn đã ôn (đếm cho giới hạn ôn mỗi ngày). */
  Store.logReview = () => { const key = U.dayKey(); const D = Store.day(key); D.rv = (D.rv || 0) + 1; touchDay(key); };
  /* Bản trên máy (không đăng nhập): dữ liệu đang chiếm bao nhiêu ký tự trong bộ nhớ trình duyệt (~5 MB). */
  Store.localChars = () => { try { return (localStorage.getItem(LOCAL_KEY) || '').length; } catch (e) { return 0; } };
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
  const fullRewriteLib = new Set();
  Store.loadLib = async () => {
    if (Store.libLoaded) return;
    const S = Store.S, P = S.profile;
    const docs = await Promise.all(P.libBuckets.map(b => getDoc('lib/' + b.id).then(d => [b.id, d])));
    if (Store.S !== S) return; // dữ liệu vừa được tải lại: lần sau nạp lại
    for (const [bid, d] of docs) {
      for (const [id, it] of Object.entries((d && d.items) || {})) {
        if (!it || it.del) continue;
        const ob = S.libBucket[id];
        if (ob) { /* bài đã có trên máy (vừa soạn) hoặc nằm ở 2 ngăn: giữ bản mới hơn */
          if ((it.upd || 0) <= (S.lib[id].upd || 0)) { if (ob !== bid) fullRewriteLib.add(bid); continue; }
          if (ob !== bid) fullRewriteLib.add(ob);
        }
        S.lib[id] = it; S.libBucket[id] = bid;
      }
    }
    for (const b of P.libBuckets) S.libBytes[b.id] = 0;
    for (const [id, bid] of Object.entries(S.libBucket)) { const sz = itemBytes(S.lib[id]); S.libSize[id] = sz; S.libBytes[bid] = (S.libBytes[bid] || 0) + sz; }
    Store.libLoaded = true;
    /* Ngăn bài quá lớn (bản cũ đếm theo ký tự, hoặc bài thêm nhiều lượt nghe): bài mới nhất sang ngăn khác. */
    for (const b of P.libBuckets.slice()) {
      if ((S.libBytes[b.id] || 0) <= BUCKET_MAX) continue;
      const ids = Object.keys(S.libBucket).filter(id => S.libBucket[id] === b.id).sort((x, y) => (S.lib[y].created || 0) - (S.lib[x].created || 0));
      for (const id of ids) { if (S.libBytes[b.id] <= BUCKET_BYTES) break; moveLib(S, id); }
    }
    if (fullRewriteLib.size || newLibBuckets.size) scheduleFlush();
  };
  Store.libItems = () => Object.values(Store.S.lib).sort((a, b) => (b.created || 0) - (a.created || 0));
  Store.putLib = item => {
    const S = Store.S, P = S.profile;
    if (!item.id) item.id = U.uid('l');
    if (!item.created) item.created = Date.now();
    item.upd = Date.now();
    S.lib[item.id] = item;
    let bid = S.libBucket[item.id];
    const size = itemBytes(item);
    if (!bid) { bid = assignLib(S, size); S.libBucket[item.id] = bid; }
    S.libBytes[bid] = (S.libBytes[bid] || 0) + size - (S.libSize[item.id] || 0);
    S.libSize[item.id] = size;
    (dirtyLib[bid] = dirtyLib[bid] || {})[item.id] = 1;
    if (S.libBytes[bid] > BUCKET_MAX) moveLib(S, item.id);
    scheduleFlush();
    return item;
  };
  /* Ngăn bài chưa nạp (chưa biết cỡ) thì coi như đầy: bài mới vào ngăn mới, không đoán. */
  function assignLib(S, size, avoid) {
    const P = S.profile;
    let b = P.libBuckets[P.libBuckets.length - 1];
    if (!b || b.id === avoid || (S.libBytes[b.id] == null ? BUCKET_MAX : S.libBytes[b.id]) + size > BUCKET_BYTES) {
      b = { id: 'l' + (P.libBuckets.length + 1) + '-' + Math.random().toString(36).slice(2, 5) };
      P.libBuckets.push(b); S.libBytes[b.id] = 0; newLibBuckets.add(b.id); profDirty = true;
    }
    return b.id;
  }
  function moveLib(S, id) {
    const from = S.libBucket[id], sz = S.libSize[id] || itemBytes(S.lib[id]);
    S.libBytes[from] = Math.max(0, (S.libBytes[from] || 0) - sz);
    fullRewriteLib.add(from);
    const to = assignLib(S, sz, from);
    S.libBucket[id] = to; S.libSize[id] = sz; S.libBytes[to] = (S.libBytes[to] || 0) + sz;
    (dirtyLib[to] = dirtyLib[to] || {})[id] = 1;
  }

  /* ---------- ghi xuống ---------- */
  let flushTimer = null, flushing = null;
  function scheduleFlush() {
    clearTimeout(flushTimer);
    setStatus('dirty');
    flushTimer = setTimeout(() => Store.flush(), 1200);
  }
  Store.hasPending = () => profDirty || Object.keys(dirtyCards).length > 0 || Object.keys(dirtyLogs).length > 0 || Object.keys(dirtyLib).length > 0 || fullRewrite.size > 0 || fullRewriteLib.size > 0 || newBuckets.size > 0 || newLibBuckets.size > 0;
  let failCount = 0;
  Store.flush = async () => {
    clearTimeout(flushTimer);
    if (flushing) { await flushing; if (!Store.hasPending()) return; }
    flushing = (async () => {
      const S = Store.S;
      if (!S) return;
      setStatus('saving');
      /* Lấy ra phần cần ghi lần này; lỗi thì trả lại đúng phần đó (không ghi lại cả kho). */
      const createB = [...newBuckets]; newBuckets.clear();
      const createL = [...newLibBuckets]; newLibBuckets.clear();
      const rewrite = [...fullRewrite]; fullRewrite.clear();
      const rewriteL = [...fullRewriteLib]; fullRewriteLib.clear();
      const cards = {}; for (const k in dirtyCards) { cards[k] = dirtyCards[k]; delete dirtyCards[k]; }
      const lib = {}; for (const k in dirtyLib) { lib[k] = dirtyLib[k]; delete dirtyLib[k]; }
      const logs = dirtyLogs; dirtyLogs = {};
      const prof = profDirty; profDirty = false;
      try {
        /* Thứ tự an toàn: hồ sơ (danh sách ngăn) → ngăn mới → trộn thẻ vào ngăn cũ → ghi lại toàn bộ ngăn
           (bỏ thẻ đã chuyển đi). Mất mạng giữa chừng thì thẻ có thể nằm ở 2 ngăn, không bao giờ ở 0 ngăn. */
        if (prof || createB.length || createL.length) {
          if (Store.mode === 'cloud') await unionRemoteLists(S.profile);
          await setDoc('app/profile', S.profile);
        }
        const bucketItems = bid => {
          const items = {};
          for (const [id, b] of Object.entries(S.cardBucket)) if (b === bid && S.cards[id]) items[id] = S.cards[id];
          return items;
        };
        const libItems = bid => {
          const items = {};
          for (const [id, b] of Object.entries(S.libBucket)) if (b === bid && S.lib[id]) items[id] = S.lib[id];
          return items;
        };
        for (const bid of createB) await setDoc('cards/' + bid, { items: bucketItems(bid) });
        for (const [bid, ids] of Object.entries(cards)) {
          if (createB.includes(bid) || rewrite.includes(bid)) continue;
          const items = {};
          for (const id of Object.keys(ids)) if (S.cards[id] && S.cardBucket[id] === bid) items[id] = S.cards[id];
          if (Object.keys(items).length) await mergeDoc('cards/' + bid, { items });
        }
        for (const bid of rewrite) if (!createB.includes(bid)) await setDoc('cards/' + bid, { items: bucketItems(bid) });
        for (const bid of createL) await setDoc('lib/' + bid, { items: libItems(bid) });
        for (const [bid, ids] of Object.entries(lib)) {
          if (createL.includes(bid) || rewriteL.includes(bid)) continue;
          const items = {};
          for (const id of Object.keys(ids)) if (S.lib[id] && S.libBucket[id] === bid) items[id] = S.lib[id];
          if (Object.keys(items).length) await mergeDoc('lib/' + bid, { items });
        }
        for (const bid of rewriteL) if (!createL.includes(bid)) await setDoc('lib/' + bid, { items: libItems(bid) });
        /* Lâu rồi mới ghi (có thể máy khác vừa học): xem nhật ký trên mạng trước, cộng dồn thay vì ghi đè. */
        if (Store.mode === 'cloud' && Date.now() - lastSync > 60000) {
          for (const mk of Object.keys(logs)) {
            const remote = await U.withTimeout(getDoc('logs/' + mk), 3000).catch(() => null);
            const changed = remote && logSig(remote) !== (mk === U.monthKey() ? lastSeen : '');
            if (changed) { mergeRemoteLog(S, mk, remote, logs[mk]); if (mk === U.monthKey()) remoteDirty = true; } // máy khác vừa ghi: lần quay lại tới sẽ tải lại cả kho
          }
        }
        const wrote = prof || createB.length || createL.length || rewrite.length || rewriteL.length || Object.keys(cards).length || Object.keys(lib).length || Object.keys(logs).length;
        const m = U.monthKey();
        if (wrote && Store.mode === 'cloud' && !logs[m]) logs[m] = { days: {}, ev: {} }; // dấu "đã đổi" cho máy khác
        for (const [mk, d] of Object.entries(logs)) {
          const L = S.logs[mk] = S.logs[mk] || { days: {}, ev: {} };
          const days = {}, ev = {};
          for (const k of Object.keys(d.days)) days[k] = L.days[k];
          for (const k of Object.keys(d.ev)) ev[k] = L.ev[k];
          const patch = { days, ev };
          if (mk === m && Store.mode === 'cloud') { L.stamp = patch.stamp = { t: Date.now(), dev: DEV }; }
          await setOrMerge('logs/' + mk, patch);
        }
        if (S.logs[m]) lastSeen = logSig(S.logs[m]);
        for (const [mk, d] of Object.entries(logs)) for (const k of Object.keys(d.days)) base[k] = cloneDay(S.logs[mk].days[k]);
        lastSync = Date.now();
        failCount = 0; Store.errorCode = '';
        setStatus(Store.hasPending() ? 'dirty' : 'ok');
      } catch (e) {
        Store.error = (e && (e.message || e.code)) || 'lỗi';
        Store.errorCode = (e && e.code) || '';
        setStatus('error');
        console.error('flush', e);
        /* Trả lại phần chưa chắc đã ghi (ghi lại là an toàn: trộn/ghi đè cùng nội dung). */
        if (prof) profDirty = true;
        createB.forEach(b => newBuckets.add(b)); createL.forEach(b => newLibBuckets.add(b));
        rewrite.forEach(b => fullRewrite.add(b)); rewriteL.forEach(b => fullRewriteLib.add(b));
        for (const [bid, ids] of Object.entries(cards)) Object.assign(dirtyCards[bid] = dirtyCards[bid] || {}, ids);
        for (const [bid, ids] of Object.entries(lib)) Object.assign(dirtyLib[bid] = dirtyLib[bid] || {}, ids);
        for (const [mk, d] of Object.entries(logs)) { const t = dirtyLogs[mk] = dirtyLogs[mk] || { days: {}, ev: {} }; Object.assign(t.days, d.days); Object.assign(t.ev, d.ev); }
        /* Thử lại thưa dần (8 giây → tối đa 5 phút) để không đốt hạn mức ghi miễn phí khi lỗi kéo dài. */
        failCount++;
        clearTimeout(flushTimer); flushTimer = setTimeout(() => Store.flush(), Math.min(300000, 8000 * Math.pow(2, Math.min(6, failCount - 1))));
      }
    })();
    await flushing; flushing = null;
  };
  /* Trước khi ghi đè hồ sơ: gộp danh sách ngăn/tháng mà máy khác vừa thêm (nếu không, thẻ ở ngăn đó bị "lạc"). */
  async function unionRemoteLists(P) {
    let r = null;
    try { r = await getDoc('app/profile'); } catch (e) { return; }
    if (!r) return;
    const S = Store.S;
    for (const [key, bytes] of [['buckets', S.bucketBytes], ['libBuckets', S.libBytes]]) {
      const have = new Set((P[key] || []).map(b => b.id));
      for (const b of (Array.isArray(r[key]) ? r[key] : [])) if (b && b.id && !have.has(b.id)) { P[key].splice(Math.max(0, P[key].length - 1), 0, b); bytes[b.id] = BUCKET_MAX; }
    }
    for (const m of (Array.isArray(r.logMonths) ? r.logMonths : [])) if (!P.logMonths.includes(m)) P.logMonths.push(m);
    P.logMonths.sort();
  }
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

  /* Khi quay lại app (đổi thẻ, bấm lại cửa sổ): máy khác có ghi gì không? Chỉ đọc 1 doc (nhật ký tháng này:
     dấu "đã đổi" + số liệu từng ngày); khác thì mới tải lại cả kho (trước đây lần nào cũng đọc lại mọi ngăn thẻ). */
  let refreshing = null;
  Store.refreshIfIdle = (minAgeMs = 60000) => {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      if (Store.mode !== 'cloud' || Store.hasPending() || flushing) return false;
      if (Date.now() - Store.loadedAt < minAgeMs) return false;
      try {
        const m = U.monthKey();
        if (lastSeen && Store.S.logs[m] && !remoteDirty) {
          const lg = await getDoc('logs/' + m);
          if (lg && logSig(lg) === lastSeen && !Store.hasPending()) { Store.loadedAt = Date.now(); lastSync = Date.now(); return false; }
        }
        if (Store.hasPending()) return false;
        await Store.load({ keepOld: true }); return true;
      } catch (e) { return false; }
    })().finally(() => { refreshing = null; });
    return refreshing;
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
