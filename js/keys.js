/* keys.js — A.Keys: danh sách khoá AI của Minh (nhiều khoá, tự chuyển khi một khoá hết lượt).
   Một khoá: { id, provider: 'gemini'|'openai', label, key, base?, model?, added, off?, note? }
     - provider 'openai' = dịch vụ kiểu OpenAI (vd OpenRouter): cần base (https://…/v1) và model. Chỉ dùng cho chữ/JSON.
   Nơi lưu (backend):
     - mặc định: localStorage 'tabm.keys' (chỉ trên máy này);
     - luồng ĐỒNG BỘ gọi A.Keys.setBackend({ name:'cloud', load, save, watch }) sau khi đăng nhập
       → khoá nằm trong tài khoản (Firestore users/{uid}/private/keys), khoá trên máy được gộp vào, không mất khoá nào.
       setBackend(null) → quay về localStorage.
   Trạng thái từng khoá trên từng máy (hết lượt tới lúc nào, sai khoá, số lần dùng hôm nay) KHÔNG nằm ở đây:
   xem A.Gemini (localStorage 'tabm.keystate', không đồng bộ).
   An toàn: không bao giờ console.log khoá; giao diện chỉ hiện 4 ký tự cuối (A.Keys.mask). */
window.App = window.App || {};
(function (A) {
  const LS = 'tabm.keys';
  const OLD_LS = 'vo.gemini.key'; // khoá của bản thử 1 file
  const K = A.Keys = {};

  let list = [];
  let backend = null;      // null = localStorage
  let unwatch = null;
  const subs = new Set();

  const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clean = s => String(s == null ? '' : s).replace(/\s+/g, '');
  const copy = x => JSON.parse(JSON.stringify(x));

  /* Chuẩn hoá một khoá đọc từ nơi lưu: bỏ khoá hỏng, điền giá trị thiếu. */
  function norm(x, i) {
    if (!x || typeof x !== 'object') return null;
    const key = clean(x.key);
    if (!key) return null;
    const provider = x.provider === 'openai' ? 'openai' : 'gemini';
    const o = { id: String(x.id || uid()), provider, label: String(x.label || '').trim().slice(0, 40) || ('Khoá ' + (i + 1)), key, added: +x.added || Date.now() };
    if (provider === 'openai') { o.base = String(x.base || '').trim().replace(/\/+$/, ''); o.model = String(x.model || '').trim(); }
    if (x.off) o.off = true;
    if (x.note) o.note = String(x.note).slice(0, 200);
    return o;
  }
  const normAll = arr => {
    const out = []; const seen = new Set();
    (Array.isArray(arr) ? arr : []).forEach((x, i) => { const o = norm(x, i); if (o && !seen.has(o.provider + '|' + o.key)) { seen.add(o.provider + '|' + o.key); out.push(o); } });
    return out;
  };

  function readLocal() {
    try { return normAll(JSON.parse(localStorage.getItem(LS) || '[]')); } catch (e) { return []; }
  }
  function writeLocal(arr) {
    try { if (arr.length) localStorage.setItem(LS, JSON.stringify(arr)); else localStorage.removeItem(LS); return true; } catch (e) { return false; }
  }
  /* Chuyển khoá cũ của bản thử (vo.gemini.key) vào danh sách, một lần. */
  function migrateOld(arr) {
    let old = '';
    try { old = clean(localStorage.getItem(OLD_LS)); } catch (e) { return arr; }
    if (!old) return arr;
    if (!arr.some(k => k.key === old)) arr = arr.concat([{ id: uid(), provider: 'gemini', label: 'Khoá ' + (arr.length + 1), key: old, added: Date.now() }]);
    try { localStorage.removeItem(OLD_LS); } catch (e) { /* */ }
    return arr;
  }

  function emit() { subs.forEach(fn => { try { fn(K.list()); } catch (e) { console.error('Keys.onChange', e && e.message); } }); }

  let saving = Promise.resolve();
  function persist() {
    if (!backend) { writeLocal(list); return Promise.resolve(true); }
    const b = backend, snap = copy(list); // giữ đúng nơi lưu lúc ghi (setBackend có thể đổi ngay sau đó)
    saving = saving.then(() => b.save(snap)).then(() => true, e => { console.error('Keys: chưa lưu được vào tài khoản', e && (e.code || e.message)); K.lastError = e; return false; });
    return saving;
  }
  function commit() { const p = persist(); emit(); return p; }

  /* ---------- đọc ---------- */
  K.list = (provider) => copy(provider ? list.filter(k => k.provider === provider) : list);
  K.get = id => { const k = list.find(x => x.id === id); return k ? copy(k) : null; };
  K.count = provider => (provider ? list.filter(k => k.provider === provider) : list).length;
  /* Khoá đang bật, theo thứ tự ưu tiên. */
  K.active = provider => copy(list.filter(k => !k.off && (!provider || k.provider === provider)));
  K.where = () => (backend && backend.name) || 'local';
  K.mask = key => { key = String(key || ''); return key ? '…' + key.slice(-4) : ''; };
  K.findByKey = key => { key = clean(key); const k = list.find(x => x.key === key); return k ? copy(k) : null; };

  /* ---------- ghi ---------- */
  /* add({provider, label, key, base, model}) → khoá đã lưu. Trùng khoá thì trả về khoá cũ (bật lại nếu đang tắt), có cờ dup. */
  K.add = (obj = {}) => {
    const key = clean(obj.key);
    if (!key) throw { code: 'no_key' };
    const provider = obj.provider === 'openai' ? 'openai' : 'gemini';
    const dup = list.find(k => k.provider === provider && k.key === key);
    if (dup) {
      if (dup.off) { delete dup.off; commit(); }
      return Object.assign(copy(dup), { dup: true });
    }
    const o = norm(Object.assign({}, obj, { id: uid(), key, provider, added: Date.now(), label: String(obj.label || '').trim() || ('Khoá ' + (list.length + 1)) }), list.length);
    if (provider === 'openai' && !/^https:\/\/[^\s/]+/i.test(o.base || '')) throw { code: 'bad_base' };
    list.push(o);
    commit();
    return copy(o);
  };
  K.remove = id => { const n = list.length; list = list.filter(k => k.id !== id); if (list.length !== n) commit(); return list.length !== n; };
  K.update = (id, patch = {}) => {
    const k = list.find(x => x.id === id); if (!k) return null;
    if ('label' in patch) k.label = String(patch.label || '').trim().slice(0, 40) || k.label;
    if ('off' in patch) { if (patch.off) k.off = true; else delete k.off; }
    if ('note' in patch) { if (patch.note) k.note = String(patch.note).slice(0, 200); else delete k.note; }
    if ('key' in patch && clean(patch.key)) k.key = clean(patch.key);
    if (k.provider === 'openai') {
      if ('base' in patch) k.base = String(patch.base || '').trim().replace(/\/+$/, '');
      if ('model' in patch) k.model = String(patch.model || '').trim();
    }
    commit();
    return copy(k);
  };
  /* move(id, -1) lên trên, move(id, +1) xuống dưới. */
  K.move = (id, dir) => {
    const i = list.findIndex(k => k.id === id); const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return false;
    const t = list[i]; list[i] = list[j]; list[j] = t;
    commit();
    return true;
  };
  /* Đưa một khoá lên đầu danh sách (dùng khi người dùng dán lại một khoá đã có). */
  K.toTop = id => { const i = list.findIndex(k => k.id === id); if (i <= 0) return i === 0; list.unshift(list.splice(i, 1)[0]); commit(); return true; };
  /* Xoá hết khoá của một nhà cung cấp (vd "Xoá khoá" kiểu cũ). */
  K.clear = provider => { const n = list.length; list = provider ? list.filter(k => k.provider !== provider) : []; if (n !== list.length) commit(); };

  K.onChange = fn => { subs.add(fn); return () => subs.delete(fn); };
  /* Đợi các lần lưu vào tài khoản đang chờ xong (vd trước khi đăng xuất). */
  K.flush = () => saving;

  /* ---------- nơi lưu ---------- */
  /* b = { name?, load: () => array|Promise<array|null>, save: (array) => Promise, watch?: (cb(array)) => unsubscribe } hoặc null. */
  K.setBackend = async (b) => {
    if (unwatch) { try { unwatch(); } catch (e) { /* */ } unwatch = null; }
    if (!b) { backend = null; list = migrateOld(readLocal()); emit(); return K.list(); }
    const local = list.length ? list : migrateOld(readLocal());
    let remote = null;
    try { remote = await b.load(); } catch (e) { K.lastError = e; throw e; }
    const merged = normAll(remote || []);
    let added = 0;
    for (const k of local) if (!merged.some(m => m.provider === k.provider && m.key === k.key)) { merged.push(k); added++; }
    backend = b;
    list = merged;
    if (added || !remote) {
      const ok = await persist();
      /* Khoá đã nằm an toàn trong tài khoản → bỏ bản trên máy. */
      if (ok) writeLocal([]);
    } else writeLocal([]);
    if (typeof b.watch === 'function') {
      unwatch = b.watch(arr => {
        if (backend !== b) return;
        const next = normAll(arr || []);
        if (JSON.stringify(next) === JSON.stringify(list)) return;
        list = next; emit();
      });
    }
    emit();
    return K.list();
  };

  /* ---------- khởi động ---------- */
  list = migrateOld(readLocal());
  if (list.length) writeLocal(list);
})(window.App);
