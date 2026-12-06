/* audio-cache.js — Giữ âm thanh Gemini đã tạo trong IndexedDB của máy này để lần sau không gọi lại
   (đỡ tốn lượt miễn phí). Không đồng bộ, không nằm trong file sao lưu.
   A.AudioCache.get(key) → { pcm: ArrayBuffer, rate, segs } | null
   A.AudioCache.put(key, { pcm, rate, segs })  (tự xoá bản cũ nhất khi quá ~150 MB)
   A.AudioCache.hash(value) → chuỗi khoá ổn định (không phụ thuộc mẫu Gemini). */
window.App = window.App || {};
(function (A) {
  const DB_NAME = 'vo-audio', VER = 1, CAP = 150 * 1024 * 1024;
  const AC = A.AudioCache = {};
  const mem = new Map(); // dự phòng khi trình duyệt không cho dùng IndexedDB
  const MEM_MAX = 30;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      try {
        if (!('indexedDB' in window)) return res(null);
        const rq = indexedDB.open(DB_NAME, VER);
        rq.onupgradeneeded = () => {
          const db = rq.result;
          if (!db.objectStoreNames.contains('clips')) db.createObjectStore('clips', { keyPath: 'k' });
          if (!db.objectStoreNames.contains('idx')) db.createObjectStore('idx', { keyPath: 'k' }).createIndex('t', 't');
        };
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
        rq.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  const done = tx => new Promise(res => { tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); });
  const req = r => new Promise(res => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });

  function memPut(k, v) {
    mem.delete(k); mem.set(k, v);
    while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value);
  }

  AC.get = async key => {
    if (mem.has(key)) { const v = mem.get(key); memPut(key, v); return v; }
    const db = await open();
    if (!db) return null;
    try {
      const tx = db.transaction(['clips', 'idx'], 'readwrite');
      const v = await req(tx.objectStore('clips').get(key));
      if (v) tx.objectStore('idx').put({ k: key, bytes: v.pcm.byteLength, t: Date.now() });
      await done(tx);
      if (!v) return null;
      const out = { pcm: v.pcm, rate: v.rate, segs: v.segs };
      memPut(key, out);
      return out;
    } catch (e) { return null; }
  };

  AC.put = async (key, { pcm, rate, segs }) => {
    const val = { pcm, rate, segs };
    memPut(key, val);
    const db = await open();
    if (!db) return false;
    try {
      const tx = db.transaction(['clips', 'idx'], 'readwrite');
      tx.objectStore('clips').put({ k: key, pcm, rate, segs, created: Date.now() });
      tx.objectStore('idx').put({ k: key, bytes: pcm.byteLength, t: Date.now() });
      const ok = await done(tx);
      if (ok) trim(db).catch(() => { });
      return ok;
    } catch (e) { return false; }
  };

  /* Quá dung lượng thì xoá bản ít dùng nhất. */
  async function trim(db) {
    const tx = db.transaction(['idx'], 'readonly');
    const all = (await req(tx.objectStore('idx').index('t').getAll())) || [];
    let total = all.reduce((s, x) => s + (x.bytes || 0), 0);
    if (total <= CAP) return;
    const del = [];
    for (const x of all) { if (total <= CAP * 0.85) break; del.push(x.k); total -= x.bytes || 0; }
    const tx2 = db.transaction(['clips', 'idx'], 'readwrite');
    for (const k of del) { tx2.objectStore('clips').delete(k); tx2.objectStore('idx').delete(k); mem.delete(k); }
    await done(tx2);
  }

  AC.usage = async () => {
    const db = await open();
    if (!db) return { n: mem.size, bytes: 0 };
    const tx = db.transaction(['idx'], 'readonly');
    const all = (await req(tx.objectStore('idx').getAll())) || [];
    return { n: all.length, bytes: all.reduce((s, x) => s + (x.bytes || 0), 0) };
  };
  AC.clear = async () => {
    mem.clear();
    const db = await open();
    if (!db) return;
    const tx = db.transaction(['clips', 'idx'], 'readwrite');
    tx.objectStore('clips').clear(); tx.objectStore('idx').clear();
    await done(tx);
  };

  /* Băm 2×53 bit (cyrb53), đủ để không trùng ở quy mô này, chạy được cả khi mở từ file://. */
  function cyrb53(str, seed) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  AC.hash = v => { const s = typeof v === 'string' ? v : JSON.stringify(v); return cyrb53(s, 1) + cyrb53(s, 7); };
})(window.App);
