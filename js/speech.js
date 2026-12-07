/* speech.js — Đọc tiếng Anh thành tiếng.
   Trên claude.ai: giọng Claude (capability "tts", 4 giọng).
   Bản riêng có khoá Gemini: bài nghe đọc bằng giọng Gemini (gemini-3.8-flash-tts), một lần gọi cho cả bài,
     cắt thành từng câu theo chỗ lặng, lưu trong máy (AudioCache) để mở lại không tốn lượt.
     Từ và câu lẻ mặc định dùng giọng của máy (đỡ tốn lượt), trừ khi bật settings.gwords.
   Còn lại: giọng của trình duyệt. */
window.App = window.App || {};
(function (A) {
  const { U, Store } = A;
  const Sp = A.Speech = { tts: null, ready: false, state: 'idle' };
  /* Thiếu audio-cache.js thì giữ tạm trong bộ nhớ. */
  if (!A.AudioCache) {
    const m = new Map();
    A.AudioCache = { get: async k => m.get(k) || null, put: async (k, v) => { m.set(k, v); return true; }, hash: v => { const s = JSON.stringify(v); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length; } };
  }
  const VOICES_F = ['airy', 'glassy'], VOICES_M = ['rounded', 'buttery'];
  Sp.VOICES = [
    { id: 'airy', vi: 'Giọng 1 (nhẹ)' }, { id: 'glassy', vi: 'Giọng 2 (trong)' },
    { id: 'rounded', vi: 'Giọng 3 (tròn)' }, { id: 'buttery', vi: 'Giọng 4 (ấm)' }
  ];
  /* 30 giọng có sẵn của Gemini. g: f nữ, m nam. */
  Sp.GVOICES = [
    ['Kore', 'f', 'chắc, rõ ràng'], ['Aoede', 'f', 'nhẹ nhàng, thoải mái'], ['Sulafat', 'f', 'ấm áp'], ['Leda', 'f', 'trẻ trung'],
    ['Zephyr', 'f', 'tươi sáng'], ['Autonoe', 'f', 'tươi sáng'], ['Callirrhoe', 'f', 'dễ chịu'], ['Despina', 'f', 'mượt mà'],
    ['Erinome', 'f', 'trong, rõ'], ['Laomedeia', 'f', 'vui vẻ'], ['Achernar', 'f', 'mềm, nhỏ nhẹ'], ['Gacrux', 'f', 'chín chắn'],
    ['Pulcherrima', 'f', 'dứt khoát'], ['Vindemiatrix', 'f', 'dịu dàng'],
    ['Puck', 'm', 'vui vẻ, có nhịp'], ['Charon', 'm', 'giống người dẫn tin'], ['Achird', 'm', 'thân thiện'], ['Iapetus', 'm', 'trong, rõ'],
    ['Orus', 'm', 'chắc'], ['Fenrir', 'm', 'hào hứng'], ['Enceladus', 'm', 'hơi thì thầm'], ['Umbriel', 'm', 'dễ chịu'],
    ['Algieba', 'm', 'mượt mà'], ['Algenib', 'm', 'khàn'], ['Rasalgethi', 'm', 'rõ, như giảng bài'], ['Alnilam', 'm', 'chắc'],
    ['Schedar', 'm', 'đều đều'], ['Zubenelgenubi', 'm', 'tự nhiên, thoải mái'], ['Sadachbia', 'm', 'sôi nổi'], ['Sadaltager', 'm', 'hiểu biết, điềm tĩnh']
  ].map(([id, g, vi]) => ({ id, g, vi }));
  const GV = Object.fromEntries(Sp.GVOICES.map(v => [v.id, v]));
  Sp.GDEFAULT = { gvoice: 'Kore', gvF: ['Kore', 'Aoede'], gvM: ['Puck', 'Charon'], gwords: false };
  const STYLE = 'Read clearly and naturally, like a friendly native speaker in a real everyday conversation, at a natural unhurried pace for a beginner English learner. Not robotic, not exaggerated.';

  const stateFns = new Set();
  Sp.onState = fn => stateFns.add(fn);
  const setState = s => { Sp.state = s; stateFns.forEach(f => { try { f(s); } catch (e) { /* bỏ qua */ } }); };
  let lineFn = null;

  Sp.init = async () => {
    if (window.claude && typeof window.claude.use === 'function') {
      try { Sp.tts = await U.withTimeout(window.claude.use('tts'), 12000); } catch (e) { Sp.tts = null; }
    }
    if (Sp.tts) {
      try {
        Sp.tts.onState(({ state }) => setState(state === 'speaking' ? 'speaking' : state === 'paused' ? 'paused' : 'idle'));
        Sp.tts.onLine(({ id }) => { if (lineFn && id != null) lineFn(+id); });
      } catch (e) { /* bỏ qua */ }
    }
    Sp.ready = true;
  };
  const gem = () => A.Gemini;
  Sp.engine = () => Sp.tts ? 'claude' : (A.STANDALONE && gem() && gem().hasKey() ? 'gemini' : 'browser');
  Sp.isGemini = () => Sp.engine() === 'gemini';
  Sp.available = () => !!Sp.tts || Sp.isGemini() || ('speechSynthesis' in window);
  Sp.isClaude = () => !!Sp.tts;
  Sp.rate = () => U.clamp(+Store.set().rate || 0.9, 0.7, 1.5);

  /* Cài đặt giọng Gemini (trong profile.settings, có giá trị mặc định). */
  const gset = () => {
    const s = (Store.S && Store.set()) || {};
    const okv = v => GV[v] ? v : null;
    const arr = (a, d) => { const x = (Array.isArray(a) ? a : []).map(okv).filter(Boolean); return [x[0] || d[0], x[1] || d[1]]; };
    return {
      gvoice: okv(s.gvoice) || Sp.GDEFAULT.gvoice,
      gvF: arr(s.gvF, Sp.GDEFAULT.gvF), gvM: arr(s.gvM, Sp.GDEFAULT.gvM),
      gwords: s.gwords === true
    };
  };
  Sp.gset = gset;

  /* Chọn giọng cho từng người nói trong bài. */
  Sp.voiceMap = speakers => {
    const map = {};
    if (Sp.isGemini()) {
      const g = gset();
      if (speakers.length === 1) {
        const s = speakers[0], pref = GV[g.gvoice];
        map[s.name] = (s.gender && pref && pref.g !== s.gender) ? (s.gender === 'f' ? g.gvF[0] : g.gvM[0]) : g.gvoice;
        return map;
      }
      const used = new Set(); let f = 0, m = 0;
      const take = list => { for (const v of list) if (!used.has(v)) { used.add(v); return v; } return list[0]; };
      speakers.forEach(s => {
        if (s.gender === 'f') map[s.name] = take(g.gvF.slice(f++ % 2).concat(g.gvF, g.gvM));
        else if (s.gender === 'm') map[s.name] = take(g.gvM.slice(m++ % 2).concat(g.gvM, g.gvF));
      });
      const mix = [g.gvF[0], g.gvM[0], g.gvF[1], g.gvM[1]];
      speakers.forEach(s => { if (!map[s.name]) map[s.name] = take(mix.concat(Sp.GVOICES.map(v => v.id))); });
      return map;
    }
    let f = 0, m = 0, k = 0;
    const pref = Store.set().voice;
    speakers.forEach((s, i) => {
      let v;
      if (s.gender === 'f') v = VOICES_F[f++ % 2];
      else if (s.gender === 'm') v = VOICES_M[m++ % 2];
      else v = ['airy', 'rounded', 'glassy', 'buttery'][k++ % 4];
      if (i === 0 && pref && speakers.length === 1) v = pref;
      map[s.name] = v;
    });
    return map;
  };

  /* =====================================================================
     Phát âm thanh (một thẻ <audio> dùng chung)
     ===================================================================== */
  let audioEl = null, playing = null, playTok = 0;
  function audio() {
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.preload = 'auto';
      try { audioEl.preservesPitch = true; } catch (e) { /* */ }
    }
    return audioEl;
  }
  /* Phát một url; trả về true nếu nghe hết, false nếu bị dừng/lỗi. onTime(t) báo vị trí (giây). */
  function playUrl(url, { rate = 1, onTime } = {}) {
    stopPlayback();
    const a = audio();
    return new Promise(resolve => {
      let iv = null, fin = false;
      const done = ok => {
        if (fin) return; fin = true;
        a.removeEventListener('ended', onEnded); a.removeEventListener('error', onErr);
        clearInterval(iv);
        if (playing && playing.a === done) playing = null;
        setState('idle');
        resolve(ok);
      };
      const onEnded = () => done(true);
      const onErr = () => done(false);
      a.addEventListener('ended', onEnded); a.addEventListener('error', onErr);
      playing = { a: done, stop: () => { try { a.pause(); } catch (e) { /* */ } done(false); } };
      if (a.src !== url) a.src = url;
      try { a.currentTime = 0; } catch (e) { /* */ }
      a.defaultPlaybackRate = rate; a.playbackRate = rate;
      if (onTime) iv = setInterval(() => { if (!a.paused) onTime(a.currentTime); }, 90);
      const p = a.play();
      setState('speaking');
      if (p && p.catch) p.catch(() => done(false));
    });
  }
  function stopPlayback() { if (playing) { const p = playing; playing = null; p.stop(); } }

  /* =====================================================================
     Giọng Gemini: bài nghe
     ===================================================================== */
  const lessons = new Map(); // khoá → { status, promise, lines, pcm, rate, segs, url, segUrls }
  const LESSON_MEM = 3;
  let warned = false;
  function warnOnce(e) {
    if (warned) return; warned = true;
    const g = gem();
    const why = e && e.code === 'quota' ? 'Gemini hết lượt giọng đọc lúc này' : (g ? g.errorVi(e).replace(/\.\s*$/, '') : 'Chưa tạo được giọng Gemini');
    U.toast(why + '. Tạm dùng giọng của máy.', 'warn');
  }
  const normText = t => String(t || '').trim().replace(/\s+/g, ' ');
  const safeName = n => String(n || '').replace(/[^A-Za-z0-9]/g, '') || 'Speaker';

  /* Chia bài thành các lần gọi: mỗi lần ≤2 người nói và ≤1500 ký tự. */
  function plan(lines, vmap) {
    const chunks = []; let cur = null;
    lines.forEach((l, i) => {
      const sp = l.sp || 'A';
      const text = normText(l.en);
      const fits = cur && cur.chars + text.length <= 1500 && (cur.sps.includes(sp) || cur.sps.length < 2);
      if (!fits) { cur = { sps: [], idx: [], chars: 0 }; chunks.push(cur); }
      if (!cur.sps.includes(sp)) cur.sps.push(sp);
      cur.idx.push(i); cur.chars += text.length;
    });
    const g = gset();
    const out = chunks.map(c => {
      const names = {}; const used = new Set();
      c.sps.forEach((sp, k) => { let n = safeName(sp); if (used.has(n)) n += (k + 1); used.add(n); names[sp] = n; });
      const voiceOf = sp => (GV[vmap[sp]] ? vmap[sp] : g.gvoice);
      const multi = c.sps.length >= 2 && voiceOf(c.sps[0]) !== voiceOf(c.sps[1]);
      return {
        idx: c.idx,
        parts: c.idx.map(i => ({ text: normText(lines[i].en), speaker: multi ? names[lines[i].sp || 'A'] : undefined, style: STYLE })),
        voice: multi ? undefined : voiceOf(c.sps[0]),
        voices: multi ? Object.fromEntries(c.sps.map(sp => [names[sp], voiceOf(sp)])) : undefined
      };
    });
    const sig = { v: 1, style: STYLE, chunks: out.map(c => ({ p: c.parts.map(p => [p.text, p.speaker || '']), v: c.voice || '', vs: c.voices || {} })) };
    return { chunks: out, key: 'L' + A.AudioCache.hash(sig) };
  }

  Sp.prepare = (lines, vmap) => {
    if (!Sp.isGemini() || !lines || !lines.length) return Promise.resolve(null);
    const P = plan(lines, vmap);
    let L = lessons.get(P.key);
    if (L) { lessons.delete(P.key); lessons.set(P.key, L); return L.promise; }
    L = { key: P.key, status: 'loading', lines: lines.map(l => normText(l.en)), segUrls: [] };
    lessons.set(P.key, L);
    while (lessons.size > LESSON_MEM) {
      const [k, old] = lessons.entries().next().value;
      if (old.url) URL.revokeObjectURL(old.url);
      (old.segUrls || []).forEach(u => u && URL.revokeObjectURL(u));
      lessons.delete(k);
    }
    L.promise = (async () => {
      const hit = await A.AudioCache.get(P.key);
      if (hit && hit.segs && hit.segs.length === lines.length) {
        L.pcm = new Int16Array(hit.pcm); L.rate = hit.rate; L.segs = hit.segs; L.cached = true;
      } else {
        let rate = 0; const pieces = []; const segs = new Array(lines.length); let off = 0;
        for (const c of P.chunks) {
          const r = await gem().tts({ parts: c.parts, voice: c.voice, voices: c.voices });
          let pcm = r.pcm;
          if (!rate) rate = r.sampleRate;
          else if (r.sampleRate !== rate) pcm = resample(pcm, r.sampleRate, rate);
          if (pieces.length) { const gap = new Int16Array(Math.round(rate * 0.35)); pieces.push(gap); off += gap.length / rate; }
          const cs = Sp.segment(pcm, rate, c.parts.map(p => p.text));
          c.idx.forEach((li, k) => { segs[li] = [round3(off + cs[k][0]), round3(off + cs[k][1])]; });
          pieces.push(pcm); off += pcm.length / rate;
        }
        const total = pieces.reduce((s, p) => s + p.length, 0);
        const pcm = new Int16Array(total); let o = 0;
        for (const p of pieces) { pcm.set(p, o); o += p.length; }
        L.pcm = pcm; L.rate = rate; L.segs = segs;
        A.AudioCache.put(P.key, { pcm: pcm.buffer, rate, segs }).catch(() => { });
      }
      L.url = URL.createObjectURL(gem().wavBlob(L.pcm, L.rate));
      L.status = 'ready';
      return L;
    })();
    L.promise.catch(e => { L.status = 'error'; L.err = e; if (lessons.get(P.key) === L) lessons.delete(P.key); });
    return L.promise;
  };
  /* Bài này đã có âm thanh sẵn chưa: 'ready' | 'loading' | 'none'. */
  Sp.lessonStatus = (lines, vmap) => {
    if (!Sp.isGemini()) return 'none';
    const L = lessons.get(plan(lines, vmap).key);
    return L ? L.status : 'none';
  };
  const round3 = x => Math.round(x * 1000) / 1000;
  function resample(pcm, from, to) {
    const n = Math.round(pcm.length * to / from), out = new Int16Array(n);
    for (let i = 0; i < n; i++) { const x = i * from / to, j = Math.floor(x), f = x - j; out[i] = (pcm[j] || 0) * (1 - f) + (pcm[j + 1] || 0) * f; }
    return out;
  }

  /* Cắt âm thanh thành từng câu: tìm các chỗ lặng (≥120 ms), chọn N-1 chỗ lặng hợp nhất với
     vị trí dự kiến (chia theo độ dài chữ) bằng quy hoạch động; không có chỗ lặng hợp lý thì cắt theo tỉ lệ chữ.
     Trả về [[đầu, cuối], …] tính bằng giây. */
  Sp.segment = (pcm, sr, texts) => {
    const n = texts.length, dur = pcm.length / sr;
    if (n <= 1) return [[0, dur]];
    const FS = 0.02, F = Math.max(1, Math.round(sr * FS)), nf = Math.floor(pcm.length / F);
    const rms = new Float32Array(nf);
    for (let f = 0; f < nf; f++) {
      let s = 0; const o = f * F;
      for (let i = 0; i < F; i++) { const v = pcm[o + i] / 32768; s += v * v; }
      rms[f] = Math.sqrt(s / F);
    }
    const sorted = Array.from(rms).sort((a, b) => a - b);
    const floor = sorted[Math.floor(nf * 0.08)] || 0, peak = sorted[Math.floor(nf * 0.95)] || 0;
    const thr = Math.max(floor + (peak - floor) * 0.07, 0.0025);
    let first = 0, last = nf - 1;
    while (first < nf && rms[first] < thr) first++;
    while (last > first && rms[last] < thr) last--;
    const sp0 = first * FS, sp1 = (last + 1) * FS;
    const prop = () => {
      const w = texts.map(t => String(t).length + 6), tot = w.reduce((a, b) => a + b, 0);
      let c = 0; const cuts = [];
      for (let k = 0; k < n - 1; k++) { c += w[k]; cuts.push(sp0 + (sp1 - sp0) * c / tot); }
      return cuts;
    };
    if (!(sp1 > sp0) || nf < 10) return toSegs(prop().map(p => ({ s: p, e: p, c: p })), n, dur, 0, dur);
    const gaps = [];
    for (let i = first; i <= last;) {
      if (rms[i] < thr) {
        let j = i; while (j <= last && rms[j] < thr) j++;
        const len = (j - i) * FS;
        if (len >= 0.12) gaps.push({ s: i * FS, e: j * FS, c: (i + j) / 2 * FS, len });
        i = j;
      } else i++;
    }
    const exp = prop();
    const avg = (sp1 - sp0) / n;
    /* Ứng viên cho mỗi ranh giới: các chỗ lặng gần vị trí dự kiến + một ranh giới "ảo" ở đúng vị trí dự kiến. */
    const cand = exp.map(x => {
      const list = gaps.filter(g => Math.abs(g.c - x) <= Math.max(1.6 * avg, 1.2))
        .map(g => ({ g, p: g.c, sc: Math.min(g.len, 0.8) * 5 - Math.abs(g.c - x) / avg * 1.6 }));
      list.push({ g: null, p: x, sc: -2.2 });
      return list;
    });
    const MINL = 0.25;
    const dp = cand.map(l => l.map(() => -Infinity)), bk = cand.map(l => l.map(() => -1));
    cand[0].forEach((c, j) => { if (c.p - sp0 >= MINL) dp[0][j] = c.sc; });
    for (let k = 1; k < cand.length; k++) {
      cand[k].forEach((c, j) => {
        cand[k - 1].forEach((pc, i) => {
          if (dp[k - 1][i] === -Infinity || c.p - pc.p < MINL || (c.g && c.g === pc.g)) return;
          const v = dp[k - 1][i] + c.sc;
          if (v > dp[k][j]) { dp[k][j] = v; bk[k][j] = i; }
        });
      });
    }
    const K = cand.length - 1;
    let bj = -1, bv = -Infinity;
    dp[K].forEach((v, j) => { if (v > bv && sp1 - cand[K][j].p >= MINL * 0.5) { bv = v; bj = j; } });
    if (bj < 0) return toSegs(exp.map(p => ({ s: p, e: p, c: p })), n, dur, sp0, sp1);
    const pick = new Array(cand.length);
    for (let k = K, j = bj; k >= 0; k--) { pick[k] = cand[k][j]; j = bk[k][j]; }
    return toSegs(pick.map(c => c.g ? c.g : { s: c.p, e: c.p, c: c.p }), n, dur, sp0, sp1);
  };
  function toSegs(bounds, n, dur, sp0, sp1) {
    const segs = [];
    for (let i = 0; i < n; i++) {
      const prev = bounds[i - 1], next = bounds[i];
      const a = i === 0 ? Math.max(0, sp0 - 0.08) : Math.max(prev.s, prev.e - 0.08);
      const b = i === n - 1 ? Math.min(dur, sp1 + 0.15) : Math.min(next.e, next.s + 0.12);
      segs.push([round3(a), round3(Math.max(b, a + 0.05))]);
    }
    return segs;
  }

  Sp._debug = { audio: () => audioEl, lessons }; // cho script thử

  function segUrl(L, i) {
    if (!L.segUrls[i]) {
      const [a, b] = L.segs[i];
      L.segUrls[i] = URL.createObjectURL(gem().wavBlob(L.pcm.subarray(Math.floor(a * L.rate), Math.ceil(b * L.rate)), L.rate));
    }
    return L.segUrls[i];
  }
  /* Tìm câu trong các bài đang mở (đã có hoặc đang tạo âm thanh). */
  function findLine(text) {
    const t = normText(text);
    let best = null;
    for (const L of lessons.values()) {
      const i = L.lines.indexOf(t);
      if (i >= 0 && (!best || L.status === 'ready')) best = { L, i };
    }
    return best;
  }

  /* =====================================================================
     Giọng Gemini: từ, câu lẻ, nghe thử giọng
     ===================================================================== */
  const clipUrls = new Map();
  async function clip(text, voice) {
    const key = 'C' + A.AudioCache.hash({ v: 1, t: text, voice, style: STYLE });
    if (clipUrls.has(key)) return clipUrls.get(key);
    let hit = await A.AudioCache.get(key), pcm, rate;
    if (hit) { pcm = new Int16Array(hit.pcm); rate = hit.rate; }
    else {
      const r = await gem().tts({ parts: [{ text, style: STYLE }], voice });
      pcm = r.pcm; rate = r.sampleRate;
      A.AudioCache.put(key, { pcm: pcm.buffer, rate, segs: [[0, pcm.length / rate]] }).catch(() => { });
    }
    const url = URL.createObjectURL(gem().wavBlob(pcm, rate));
    clipUrls.set(key, url);
    if (clipUrls.size > 60) { const [k, u] = clipUrls.entries().next().value; URL.revokeObjectURL(u); clipUrls.delete(k); }
    return url;
  }
  /* Nghe thử một giọng Gemini (luôn dùng Gemini, có lưu lại). */
  Sp.sample = async voice => {
    if (!Sp.isGemini()) return false;
    const tok = ++playTok; stopAll();
    const v = GV[voice] ? voice : gset().gvoice;
    setState('loading');
    try {
      const url = await clip(`Hello, I'm ${v}. Nice to meet you. Let's learn English together.`, v);
      if (tok !== playTok) return false;
      return playUrl(url, { rate: 1 });
    } catch (e) {
      setState('idle');
      if (tok === playTok) U.toast(gem().errorVi(e), 'warn');
      return false;
    }
  };

  /* =====================================================================
     API dùng chung
     ===================================================================== */
  /* Đọc một đoạn ngắn (từ, câu). */
  Sp.say = async (text, opts = {}) => {
    text = String(text || '').slice(0, 1900);
    if (!text) return;
    const rate = opts.rate || Sp.rate();
    if (Sp.tts) {
      try { await Sp.tts.speak(text, { voice: opts.voice || Store.set().voice || undefined, rate, language: 'en' }); return; }
      catch (e) {
        if (e && (e.code === 'not_granted')) Sp.tts = null; else if (e && e.code === 'viewer_stopped') return;
        else if (e && e.code) { U.toast('Chưa đọc được: ' + e.code, 'warn'); return; }
      }
    }
    /* opts.device: dùng giọng của máy, không tốn lượt đọc Gemini (bài kiểm tra trình độ). */
    if (Sp.isGemini() && !opts.device) {
      const tok = ++playTok; stopAll();
      const hit = findLine(text);
      if (hit) {
        try {
          if (hit.L.status !== 'ready') setState('loading');
          await hit.L.promise;
          if (tok !== playTok) return;
          await playUrl(segUrl(hit.L, hit.i), { rate });
          return;
        } catch (e) { if (tok !== playTok) return; warnOnce(e); setState('idle'); return browserSay(text, rate); }
      }
      if (gset().gwords) {
        try {
          setState('loading');
          const url = await clip(normText(text), GV[opts.voice] ? opts.voice : gset().gvoice);
          if (tok !== playTok) return;
          await playUrl(url, { rate });
          return;
        } catch (e) { if (tok !== playTok) return; warnOnce(e); setState('idle'); }
      }
    }
    return browserSay(text, rate);
  };

  /* Đọc nhiều dòng liền nhau (bài nghe). onLine(i) báo dòng đang đọc. Trả về true nếu đọc hết. */
  Sp.sayLines = async (lines, voiceMap, onLine, opts = {}) => {
    const rate = opts.rate || Sp.rate();
    lineFn = onLine || null;
    if (Sp.tts) {
      try {
        await Sp.tts.speak(lines.map((l, i) => ({ text: l.en.slice(0, 1900), voice: voiceMap[l.sp] || 'airy', id: String(i), language: 'en', rate })));
        lineFn = null; return true;
      } catch (e) {
        lineFn = null;
        if (e && e.code === 'not_granted') Sp.tts = null; else return false;
      }
    }
    if (Sp.isGemini()) {
      const tok = ++playTok; stopAll(); lineFn = onLine || null;
      let L = null;
      try {
        if (Sp.lessonStatus(lines, voiceMap) !== 'ready') setState('loading');
        L = await Sp.prepare(lines, voiceMap);
      } catch (e) {
        if (tok !== playTok) return false;
        setState('idle'); warnOnce(e);
        L = null;
      }
      if (tok !== playTok) return false;
      if (L) {
        let cur = -1;
        const fire = i => { if (i !== cur) { cur = i; if (onLine && tok === playTok) onLine(i); } };
        fire(0);
        const ok = await playUrl(L.url, {
          rate, onTime: t => { let i = 0; while (i + 1 < L.segs.length && t >= L.segs[i + 1][0]) i++; fire(i); }
        });
        if (tok === playTok) lineFn = null;
        return ok;
      }
    }
    const tok = ++playTok; stopFlag = false;
    for (let i = 0; i < lines.length; i++) {
      if (stopFlag || tok !== playTok) { stopFlag = false; return false; }
      if (onLine) onLine(i);
      await browserSay(lines[i].en, rate, i % 2);
      await U.sleep(250);
    }
    return !(stopFlag || tok !== playTok);
  };

  let stopFlag = false;
  function stopAll() {
    stopPlayback();
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) { /* */ } }
  }
  Sp.stop = () => {
    stopFlag = true; lineFn = null; playTok++;
    if (Sp.tts) { try { Sp.tts.stop(); } catch (e) { /* */ } }
    stopAll();
    setState('idle');
  };
  Sp.pause = () => {
    if (Sp.tts) { try { Sp.tts.pause(); } catch (e) { /* */ } return; }
    if (playing && audioEl && !audioEl.paused) { audioEl.pause(); setState('paused'); return; }
    if ('speechSynthesis' in window) speechSynthesis.pause();
  };
  Sp.resume = () => {
    if (Sp.tts) { try { Sp.tts.resume(); } catch (e) { /* */ } return; }
    if (playing && audioEl && audioEl.paused) { const p = audioEl.play(); if (p && p.catch) p.catch(() => { }); setState('speaking'); return; }
    if ('speechSynthesis' in window) speechSynthesis.resume();
  };

  function browserSay(text, rate, alt = 0) {
    return new Promise(res => {
      if (!('speechSynthesis' in window)) { U.toast('Máy này không đọc được tiếng Anh thành tiếng.', 'warn'); return res(); }
      stopFlag = false;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB'; u.rate = rate;
      const vs = speechSynthesis.getVoices().filter(v => /^en(-|_)/i.test(v.lang));
      if (vs.length) u.voice = vs[alt % vs.length];
      u.onend = u.onerror = () => { setState('idle'); res(); };
      setState('speaking');
      speechSynthesis.speak(u);
    });
  }

  /* =====================================================================
     Mục "Giọng đọc" trong Cài đặt
     ===================================================================== */
  const vOpt = (cur, filter) => Sp.GVOICES.filter(v => !filter || v.g === filter)
    .map(v => `<option value="${v.id}" ${cur === v.id ? 'selected' : ''}>${v.id} · ${v.g === 'f' ? 'nữ' : 'nam'}, ${U.esc(v.vi)}</option>`).join('');
  Sp.settingsHTML = s => {
    const icon = n => (A.UI ? A.UI.icon(n) : '');
    const rateField = `<div class="field"><label for="opt-rate">Tốc độ: <b data-rate-val>${(+s.rate || 0.9).toFixed(2)}</b></label>
            <input id="opt-rate" type="range" min="0.7" max="1.2" step="0.05" value="${+s.rate || 0.9}" data-rate>
            <div class="row between muted small"><span>Chậm</span><span>Bình thường (1.00)</span><span>Nhanh</span></div></div>`;
    const eng = Sp.engine();
    if (eng !== 'gemini') {
      const note = eng === 'claude' ? 'Đang dùng giọng Claude.'
        : A.STANDALONE ? 'Đang dùng giọng của máy. Dán khoá Gemini ở mục <a href="#connect">Kết nối Gemini</a> để bài nghe được đọc bằng giọng Gemini tự nhiên hơn.'
          : 'Đang dùng giọng của trình duyệt (giọng Claude chỉ có khi mở app trên claude.ai).';
      return `<section class="section card" data-voice-sec><h2>Giọng đọc</h2>
          <p class="muted small">${note}</p>
          ${eng === 'claude' || !A.STANDALONE ? `<div class="field"><label for="opt-voice">Giọng</label>
            <select id="opt-voice" data-voice><option value="">Giọng mặc định</option>
            ${Sp.VOICES.map(v => `<option value="${v.id}" ${s.voice === v.id ? 'selected' : ''}>${U.esc(v.vi)}</option>`).join('')}</select></div>` : ''}
          ${rateField}
          <button class="btn" data-test-voice>${icon('speaker')} Nghe thử</button>
        </section>`;
    }
    const g = gset();
    const pick = (id, label, key, cur, filter) => `<div class="field"><label for="${id}">${label}</label>
        <div class="gv-row"><select id="${id}" data-gv="${key}">${vOpt(cur, filter)}</select>
        <button type="button" class="btn small" data-gtest="${id}" aria-label="Nghe thử giọng này">${icon('play')} <span>Nghe thử</span></button></div></div>`;
    return `<section class="section card" data-voice-sec><h2>Giọng đọc</h2>
        <p class="muted small">Bài nghe được đọc bằng giọng Gemini (mỗi bài chỉ tạo giọng một lần, lần sau mở lại không tốn lượt). Từ và câu lẻ dùng giọng của máy cho đỡ tốn lượt, trừ khi bật ô dưới cùng.</p>
        ${pick('opt-gv1', 'Giọng đọc khi bài chỉ có 1 người nói', 'gvoice', g.gvoice)}
        <div class="grid two">
          ${pick('opt-gvf1', 'Hội thoại: giọng nữ thứ nhất', 'gvF.0', g.gvF[0], 'f')}
          ${pick('opt-gvf2', 'Hội thoại: giọng nữ thứ hai', 'gvF.1', g.gvF[1], 'f')}
          ${pick('opt-gvm1', 'Hội thoại: giọng nam thứ nhất', 'gvM.0', g.gvM[0], 'm')}
          ${pick('opt-gvm2', 'Hội thoại: giọng nam thứ hai', 'gvM.1', g.gvM[1], 'm')}
        </div>
        ${rateField}
        <label class="gv-check"><input type="checkbox" data-gwords ${g.gwords ? 'checked' : ''}> <span>Dùng giọng Gemini cho từ và câu lẻ (tốn thêm lượt)</span></label>
        <p class="muted small">Đổi giọng thì bài nghe cũ sẽ được tạo lại giọng mới khi mở.</p>
      </section>`;
  };
  Sp.bindSettings = (root, s, saved) => {
    const sec = root.querySelector('[data-voice-sec]');
    if (!sec) return;
    const save = () => { Store.saveProfile(); if (saved) saved(); };
    const rate = sec.querySelector('[data-rate]'), rateVal = sec.querySelector('[data-rate-val]');
    if (rate) {
      rate.oninput = () => { rateVal.textContent = (+rate.value).toFixed(2); };
      rate.onchange = () => { s.rate = +(+rate.value).toFixed(2); save(); };
    }
    const voiceSel = sec.querySelector('[data-voice]');
    if (voiceSel) voiceSel.onchange = e => { s.voice = e.target.value; save(); };
    const test = sec.querySelector('[data-test-voice]');
    if (test) test.onclick = () => Sp.say('Hello Minh. Let\'s learn English today.', { voice: s.voice || undefined, rate: +rate.value });
    sec.querySelectorAll('[data-gv]').forEach(sel => sel.onchange = () => {
      const g = gset();
      const [k, i] = sel.dataset.gv.split('.');
      if (i == null) s[k] = sel.value;
      else { const arr = g[k].slice(); arr[+i] = sel.value; s[k] = arr; }
      save();
    });
    sec.querySelectorAll('[data-gtest]').forEach(b => b.onclick = async () => {
      const sel = sec.querySelector('#' + b.dataset.gtest);
      b.disabled = true;
      try { await Sp.sample(sel.value); } finally { b.disabled = false; }
    });
    const gw = sec.querySelector('[data-gwords]');
    if (gw) gw.onchange = () => { s.gwords = gw.checked; save(); };
  };
})(window.App);
