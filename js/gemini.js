/* gemini.js — Gọi Gemini API bằng các khoá riêng của Minh (bản chạy ngoài claude.ai).
   Khoá nằm trong A.Keys (keys.js): nhiều khoá, theo thứ tự ưu tiên. Khoá này hết lượt thì tự chuyển khoá khác.
   Trạng thái từng khoá trên máy này (hết lượt tới lúc nào, sai khoá, số lần dùng hôm nay) lưu localStorage
   'tabm.keystate', KHÔNG đồng bộ, KHÔNG sao lưu.
   A.Gemini.json(prompt, opts)  → đối tượng JSON (tự xoay khoá / mẫu dự phòng khi hết lượt)
   A.Gemini.text(prompt, opts)  → chữ, hiện dần qua opts.onText
     opts.task: tên việc (G.TASKS) → chọn mẫu (việc chính: chỉ mẫu tốt; xem modelsFor). opts.light: Minh đã chọn mẫu nhẹ.
   A.Gemini.budget()            → lượt mẫu tốt / giọng đọc ước còn hôm nay, nhóm khoá chung dự án, giờ có lượt mới
   A.Gemini.tts({ parts, voice, voices, signal }) → { sampleRate, pcm: Int16Array, model }
   Lỗi ném ra có dạng { code, message } với code: no_key, bad_key, denied, quota, model, busy, network, blocked, empty, cancelled, timeout, bad_json. */
window.App = window.App || {};
(function (A) {
  const { U } = A;
  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const STATE_LS = 'tabm.keystate';
  const G = A.Gemini = { lastModel: '', lastTtsModel: '', lastKey: '', lastProvider: '', usage: { calls: 0, tts: 0 } };

  A.STANDALONE = !(window.claude && typeof window.claude.use === 'function');

  /* Mẫu chữ: thứ tự thử khi mẫu trước hết lượt hoặc không có. */
  G.MODELS = [
    { id: 'gemini-4-hydrogen', vi: 'Gemini 4 Hydrogen', note: 'Thông minh nhất trong gói miễn phí. Nên dùng.' },
    { id: 'gemini-3.8-flash', vi: 'Gemini 3.8 Flash', note: 'Nhanh, cũng miễn phí.' },
    { id: 'gemini-3.5-flash-lite', vi: 'Gemini 3.5 Flash-Lite', note: 'Mẫu nhẹ: nhanh nhất nhưng kém kỹ. Chỉ dùng cho việc phụ, hoặc khi Minh tự chọn lúc hai mẫu trên hết lượt.' }
  ];
  /* Mẫu giọng đọc. */
  G.TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];

  /* ---------- việc → mẫu ----------
     Mẫu TỐT (Hydrogen, 3.8 Flash) cho mọi việc tạo nội dung học và chấm bài. Mẫu NHẸ (Flash-Lite, và dịch vụ kiểu OpenAI)
     chỉ cho việc phụ (thử khoá), hoặc khi Minh tự bấm "Dùng mẫu nhẹ cho lần này". KHÔNG BAO GIỜ tự hạ xuống mẫu nhẹ. */
  G.GOOD = ['gemini-4-hydrogen', 'gemini-3.8-flash'];
  G.LIGHT = ['gemini-3.5-flash-lite'];
  G.TASKS = {
    grammar: 'Ra đề ngữ pháp', listen: 'Soạn bài nghe', listenText: 'Soạn bài từ lời bài nghe dán vào', grade: 'Chấm câu viết',
    explain: 'Giải thích khi hỏi thêm', words: 'Soạn nghĩa, ví dụ cho từ', suggest: 'Gợi ý từ theo chủ đề', rule: 'Soạn khung quy tắc',
    ping: 'Thử khoá (việc phụ)'
  };
  const MINOR = new Set(['ping']);
  /* Việc không có tên coi là việc chính (an toàn: không bao giờ tự dùng mẫu nhẹ). */
  G.isCore = task => !MINOR.has(task || 'core');
  /* Hạn mức NGÀY miễn phí theo DỰ ÁN Google × mẫu (AI Studio, 12/2026). Lỗi 429 có quotaValue thì app học số thật. */
  G.LIMITS = { 'gemini-4-hydrogen': 20, 'gemini-3.8-flash': 20, 'gemini-3.5-flash-lite': 500, 'gemini-3.8-flash-tts': 10, 'gemini-3.8-flash-lite-tts': 10 };
  /* Mức suy nghĩ theo "Chất lượng" trong Cài đặt. */
  const LEVEL_OF = { quick: 'low', default: 'medium', complex: 'high' };

    /* ---------- khoá (A.Keys) ---------- */
  const Keys = () => A.Keys;
  const geminiKeys = () => (Keys() ? Keys().active('gemini') : []);
  const openaiKeys = () => (Keys() ? Keys().active('openai').filter(k => k.base && k.model) : []);

  /* Khoá Gemini đầu tiên đang dùng được (để tương thích chỗ cũ chỉ biết 1 khoá). */
  G.key = () => {
    const ks = geminiKeys();
    const k = ks.find(x => !isBad(x.id)) || ks[0];
    return k ? k.key : '';
  };
  /* Có ít nhất một khoá Gemini đang bật (dùng cho chữ + giọng đọc). */
  G.hasKey = () => geminiKeys().length > 0;
  /* Có khoá nào hỏi chữ được (Gemini hoặc dịch vụ kiểu OpenAI). */
  G.hasTextKey = () => G.hasKey() || openaiKeys().length > 0;
  /* Kiểu cũ: đặt "khoá chính". '' = xoá mọi khoá Gemini. Khoá đã có → đưa lên đầu và xoá trạng thái lỗi. */
  G.setKey = k => {
    k = String(k || '').replace(/\s+/g, '');
    const KS = Keys(); if (!KS) return;
    if (!k) { KS.list('gemini').forEach(x => clearState(x.id)); KS.clear('gemini'); noThinking.clear(); return; }
    const had = KS.findByKey(k);
    const o = had || KS.add({ provider: 'gemini', key: k });
    KS.toTop(o.id); clearState(o.id);
  };
  /* Khoá kiểu cũ: AIza… (39 ký tự). Khoá kiểu mới (cuối 2026): AQ.… có dấu chấm, dài hơn. */
  G.looksLikeKey = k => /^[A-Za-z0-9._\-]{30,200}$/.test(String(k || '').trim());

  const setting = (k, d) => { try { const v = A.Store && A.Store.S && A.Store.set()[k]; return v == null || v === '' ? d : v; } catch (e) { return d; } };
  G.model = () => setting('gmodel', G.MODELS[0].id);
  G.level = tier => LEVEL_OF[tier || setting('tier', 'default')] || 'medium';

  /* ---------- trạng thái khoá trên máy này ---------- */
  /* { [id]: { bad?: {code, msg, at}, cool: { [model]: {until, kind:'minute'|'day'} }, use: {d, n, t} } } */
  let ST = null;
  const loadState = () => { if (ST) return ST; try { ST = JSON.parse(localStorage.getItem(STATE_LS) || '{}') || {}; } catch (e) { ST = {}; } return ST; };
  const saveState = () => { try { localStorage.setItem(STATE_LS, JSON.stringify(ST || {})); } catch (e) { /* */ } };
  const st = id => { const S = loadState(); return S[id] || (S[id] = { cool: {} }); };
  function clearState(id) { const S = loadState(); if (S[id]) { delete S[id].bad; S[id].cool = {}; saveState(); } }
  const isBad = id => !!(id && loadState()[id] && loadState()[id].bad);
  const coolOf = (id, model) => { const c = id && loadState()[id] && loadState()[id].cool && loadState()[id].cool[model]; return c && c.until > Date.now() ? c : null; };
  function setCool(id, model, kind, until) { if (!id) return; st(id).cool[model] = { until, kind }; saveState(); }
  function markBad(id, code, msg) { if (!id) return; st(id).bad = { code, msg: String(msg || '').slice(0, 160), at: Date.now() }; saveState(); }
  const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  /* Đếm lượt: s.use theo ngày giờ Việt Nam (để hiện "Hôm nay đã dùng"), s.q theo NGÀY HẠN MỨC (giờ Thái Bình Dương)
     và theo từng mẫu (để ước lượt còn lại). */
  function bumpUse(id, kind, model) {
    if (!id) return;
    const s = st(id); const d = localDay();
    if (!s.use || s.use.d !== d) s.use = { d, n: 0, t: 0 };
    s.use[kind === 'tts' ? 't' : 'n']++;
    if (model) {
      const q = quotaDay();
      if (!s.q || s.q.d !== q) s.q = { d: q, m: {} };
      s.q.m[model] = (s.q.m[model] || 0) + 1;
    }
    saveState();
  }
  const usedToday = (id, model) => { const s = id && loadState()[id]; return s && s.q && s.q.d === quotaDay() ? (s.q.m[model] || 0) : 0; };
  G.resetKey = id => { clearState(id); unlinkKey(id); };
  /* Ghi thêm 1 lần dùng (vd lần thử khoá trước khi lưu). */
  G.countUse = (id, kind, model) => bumpUse(id, kind, model);

  /* ---------- nhóm hạn mức (khoá chung một dự án Google) ----------
     Hạn mức tính theo DỰ ÁN, không theo khoá: các khoá cùng dự án hết lượt cùng lúc. App tự nhận ra nhóm:
     - lỗi có ErrorInfo.metadata.consumer = "projects/…" → biết chắc dự án;
     - hoặc khoá A vừa hết lượt NGÀY của mẫu M, khoá B gọi M cũng báo hết NGÀY trong 2 phút, trong khi máy này đã dùng
       nhóm của A + B gần hết hạn mức (≥ 60%) mà B thì chưa → A, B chung dự án.
     Cùng nhóm: một khoá hết lượt (phút/ngày) thì đánh dấu cả nhóm, không gọi thử thêm.
     Nhóm đoán (không có mã dự án) có thể sai (vd máy khác đã dùng hết khoá B): trước khi báo "hết lượt mẫu tốt", app thử lại
     MỘT khoá bị đánh dấu theo nhóm, tối đa 1 lần mỗi ngày (lỗi 429 không tính lượt); trả lời được → tách khoá đó khỏi nhóm.
     Lưu localStorage 'tabm.keygroups' (theo máy, không đồng bộ, không sao lưu, không chứa khoá). */
  const GROUP_LS = 'tabm.keygroups';
  let GR = null;
  const loadGroups = () => {
    if (GR) return GR;
    try { GR = JSON.parse(localStorage.getItem(GROUP_LS) || '{}') || {}; } catch (e) { GR = {}; }
    GR.k = GR.k || {}; GR.lim = GR.lim || {}; GR.probe = GR.probe || {};
    return GR;
  };
  const saveGroups = () => { try { localStorage.setItem(GROUP_LS, JSON.stringify(GR || {})); } catch (e) { /* */ } };
  const hits = {}; // model → { id, at }: khoá vừa hết lượt ngày (trong bộ nhớ, vài giây là đủ)
  const groupOf = id => { const g = loadGroups().k[id]; return (g && g.g) || id; };
  const projOf = id => { const g = loadGroups().k[id]; return (g && g.proj) || ''; };
  const limitOf = model => loadGroups().lim[model] || G.LIMITS[model] || 20;
  const groupMates = (id, list) => list.filter(k => k.id !== id && groupOf(k.id) === groupOf(id));
  const groupUsed = (id, model, list) => [id].concat(groupMates(id, list).map(k => k.id)).reduce((n, x) => n + usedToday(x, model), 0);
  function linkKeys(a, b) {
    const G2 = loadGroups(), ga = groupOf(a), gb = groupOf(b);
    if (ga === gb) return;
    Object.keys(G2.k).forEach(x => { if (G2.k[x].g === gb) G2.k[x].g = ga; });
    G2.k[b] = Object.assign(G2.k[b] || {}, { g: ga });
    G2.k[a] = Object.assign(G2.k[a] || {}, { g: ga });
    saveGroups();
  }
  function unlinkKey(id) {
    const G2 = loadGroups(); if (!G2.k[id]) return;
    const old = groupOf(id);
    if (old === id) { const rest = Object.keys(G2.k).filter(x => x !== id && G2.k[x].g === id); rest.forEach(x => { G2.k[x].g = rest[0]; }); }
    G2.k[id] = { g: id };
    saveGroups();
  }
  function setProject(id, proj) {
    const G2 = loadGroups();
    G2.k[id] = Object.assign(G2.k[id] || { g: id }, { proj });
    Object.keys(G2.k).forEach(x => {
      if (x === id) return;
      if (G2.k[x].proj === proj) linkKeys(id, x);
      else if (G2.k[x].proj && G2.k[x].g === groupOf(id)) G2.k[x].g = x; // khác dự án đã biết → tách
    });
    saveGroups();
  }
  function noteDayHit(k, model) {
    const now = Date.now(), prev = hits[model], all = geminiKeys();
    hits[model] = { id: k.id, at: now };
    if (!prev || prev.id === k.id || now - prev.at > 120000 || !all.some(x => x.id === prev.id)) return;
    if (groupOf(prev.id) === groupOf(k.id)) return;
    const pa = projOf(prev.id), pb = projOf(k.id);
    if (pa && pb) return; // đã biết dự án của cả hai (khác nhau) → không đoán
    const lim = limitOf(model);
    if (usedToday(k.id, model) < lim && groupUsed(prev.id, model, all) + usedToday(k.id, model) >= Math.ceil(lim * 0.6)) linkKeys(prev.id, k.id);
  }
  /* Cùng nhóm: đánh dấu hết lượt cho các khoá còn lại (via = khoá đã thật sự hết). */
  function spreadCool(id, model, kind, until) {
    groupMates(id, geminiKeys()).forEach(m => {
      const c = coolOf(m.id, model);
      if (!c || c.until < until) { st(m.id).cool[model] = { until, kind, via: id }; }
    });
    saveState();
  }
  /* Khoá trả lời được mẫu M trong khi khoá cùng nhóm đang thật sự hết lượt ngày của M → không chung dự án. */
  function checkSplit(id, model) {
    if (groupOf(id) === id && !groupMates(id, geminiKeys()).length) return;
    const own = groupMates(id, geminiKeys()).some(m => { const c = coolOf(m.id, model); return c && c.kind === 'day' && !c.via; });
    if (own && !projOf(id)) unlinkKey(id);
  }
  const quotaDay = (t = Date.now()) => { try { const p = laParts(t); return `${p.year}-${p.month}-${p.day}`; } catch (e) { return localDay(t - 8 * 3600000); } };

  /* Lúc hạn mức NGÀY của Gemini đặt lại: nửa đêm giờ Thái Bình Dương (America/Los_Angeles),
     = 15:00 giờ Việt Nam mùa đông, 14:00 khi Mỹ theo giờ mùa hè. Tính bằng Intl nên đúng cả ngày đổi giờ. */
  let laFmt = null;
  const laParts = t => {
    if (!laFmt) laFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    const o = {}; laFmt.formatToParts(new Date(t)).forEach(p => { if (p.type !== 'literal') o[p.type] = +p.value; });
    if (o.hour === 24) o.hour = 0;
    return o;
  };
  G.nextQuotaReset = (now = Date.now()) => {
    try {
      const p = laParts(now);
      let t = now - (now % 1000) + ((24 * 60 - (p.hour * 60 + p.minute)) * 60 - p.second) * 1000;
      for (let i = 0; i < 2; i++) { // ngày đổi giờ dài 23 hoặc 25 tiếng: chỉnh lại cho đúng 00:00
        const q = laParts(t);
        if (q.hour === 0 && q.minute === 0) break;
        t += (q.hour >= 12 ? (24 - q.hour) : -q.hour) * 3600000 - q.minute * 60000;
      }
      return t;
    } catch (e) {
      const d = new Date(now); d.setUTCHours(8, 0, 0, 0); // dự phòng: 08:00 UTC = 15:00 giờ Việt Nam
      return d.getTime() > now ? d.getTime() : d.getTime() + 86400000;
    }
  };

  /* Trạng thái một khoá để hiện trên màn Khoá AI. */
  G.keyStatus = id => {
    const KS = Keys(); const k = KS && KS.get(id);
    if (!k) return null;
    const s = loadState()[id] || {};
    const uses = s.use && s.use.d === localDay() ? s.use : { n: 0, t: 0 };
    /* Khoá Gemini "hết lượt" khi cả hai mẫu tốt hết lượt (việc học không dùng mẫu nhẹ nếu Minh không chọn). */
    const models = k.provider === 'gemini' ? G.GOOD : [k.model];
    const cools = models.map(m => coolOf(id, m)).filter(Boolean);
    const pref = k.provider === 'gemini' ? (G.GOOD.includes(G.model()) ? G.model() : G.GOOD[0]) : k.model;
    const main = coolOf(id, pref);
    let state = 'ready', until = 0;
    if (k.off) state = 'off';
    else if (s.bad) state = 'bad';
    else if (cools.length === models.length) { state = 'cool'; until = Math.min(...cools.map(c => c.until)); }
    return { id, state, until, mainUntil: main ? main.until : 0, mainModel: pref, via: !!(main && main.via), bad: s.bad || null, uses: uses.n || 0, tts: uses.t || 0 };
  };

  /* ---------- lỗi ---------- */
  G.ERR_VI = {
    no_key: 'Chưa có khoá Gemini. Vào Cài đặt → Khoá AI để thêm khoá.',
    bad_key: 'Khoá AI không đúng hoặc đã bị xoá. Vào Cài đặt → Khoá AI để kiểm tra hoặc thêm khoá khác.',
    denied: 'Khoá AI bị Google chặn hoặc chưa được phép dùng. Vào Cài đặt → Khoá AI để thêm khoá khác.',
    quota: 'Các khoá AI đã hết lượt miễn phí lúc này. Đợi vài phút (hoặc tới chiều) rồi thử lại.',
    model: 'Mẫu Gemini này không còn dùng được. Vào Cài đặt → Khoá AI chọn mẫu khác.',
    busy: 'Máy chủ AI đang bận. Bấm Thử lại sau ít giây.',
    network: 'Không kết nối được mạng. Kiểm tra wifi/4G rồi thử lại.',
    blocked: 'AI từ chối nội dung này. Thử chủ đề khác.',
    empty: 'AI không trả lời gì. Bấm Thử lại.',
    timeout: 'AI trả lời quá lâu. Bấm Thử lại.',
    bad_json: 'AI trả lời sai định dạng. Bấm Thử lại.',
    location: 'Gemini chưa hỗ trợ vị trí mạng hiện tại.',
    bad_base: 'Địa chỉ dịch vụ phải bắt đầu bằng https://'
  };
  G.timeVi = t => {
    const d = new Date(t);
    const hm = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
    return localDay(t) === localDay() ? hm : `${hm} ngày ${d.getDate()}/${d.getMonth() + 1}`;
  };
  G.errorVi = e => {
    if (e && e.code === 'quota' && e.good && e.until) return `Hai mẫu tốt (Gemini 4 Hydrogen và Gemini 3.8 Flash) đã hết lượt trên mọi khoá. Lượt mẫu tốt mới lúc ${G.timeVi(e.until)}.`;
    if (e && e.code === 'quota' && e.until) return `Các khoá AI đã hết lượt miễn phí. Dùng lại được lúc ${G.timeVi(e.until)}.`;
    return (e && G.ERR_VI[e.code]) || ('Có lỗi khi gọi AI' + (e && e.code ? ` (${e.code})` : '') + '. Bấm Thử lại.');
  };

  /* Đọc lỗi 429: hết lượt theo phút hay theo ngày, và nên nghỉ bao lâu. */
  function quotaInfo(err) {
    const details = Array.isArray(err.details) ? err.details : [];
    let ids = '', retry = 0, zero = false;
    for (const d of details) {
      if (d && Array.isArray(d.violations)) d.violations.forEach(v => { ids += ' ' + (v.quotaId || '') + ' ' + (v.quotaMetric || ''); if (String(v.quotaValue) === '0') zero = true; });
      if (d && d.retryDelay) { const m = /([\d.]+)s/.exec(String(d.retryDelay)); if (m) retry = Math.ceil(+m[1] * 1000); }
    }
    const msg = String(err.message || '');
    const day = /PerDay/i.test(ids) || (!/PerMinute/i.test(ids) && /per day|daily/i.test(msg)) || zero;
    return { kind: day ? 'day' : 'minute', retry, limit: day && !zero ? limitIn(details) : 0 };
  }
  const limitIn = details => {
    let n = 0;
    details.forEach(d => (d && Array.isArray(d.violations) ? d.violations : []).forEach(v => { if (/PerDay/i.test(v.quotaId || '')) { const x = parseInt(v.quotaValue, 10); if (x > 0 && x < 100000) n = x; } }));
    return n;
  };
  /* ErrorInfo.metadata.consumer = "projects/123…" (nếu Google gửi kèm) → biết khoá thuộc dự án nào. Không lưu gì khác của lỗi. */
  const projectIn = details => {
    for (const d of details) {
      const c = d && d.metadata && (d.metadata.consumer || d.metadata.consumer_project || d.metadata.project);
      if (c && /^projects\/[\w-]{1,40}$/.test(String(c))) return String(c);
      if (c && /^[\w-]{1,40}$/.test(String(c))) return 'projects/' + c;
    }
    return '';
  };

  function httpError(status, body) {
    const err = (body && body.error) || {};
    const msg = String(err.message || '');
    const reasons = JSON.stringify(err.details || '');
    let code = 'busy';
    if (status === 400 && (/API key not valid|API_KEY_INVALID|API key expired/i.test(msg + reasons))) code = 'bad_key';
    else if (status === 400 && /location is not supported/i.test(msg)) code = 'location';
    else if (status === 400 && /thinking/i.test(msg)) code = 'no_thinking';
    else if (status === 400 && /(not found|is not supported|unsupported model|does not support)/i.test(msg)) code = 'model';
    else if (status === 400) code = 'bad_request';
    else if (status === 401) code = 'bad_key';
    else if (status === 403) code = /API_KEY|key/i.test(msg + reasons) && /invalid|expired|revoked|leaked/i.test(msg) ? 'bad_key' : 'denied';
    else if (status === 404) code = 'model';
    else if (status === 429) code = 'quota';
    const out = { code, status, message: msg.slice(0, 300) };
    if (code === 'quota') Object.assign(out, quotaInfo(err));
    const proj = projectIn(Array.isArray(err.details) ? err.details : []);
    if (proj) out.project = proj;
    return out;
  }

  /* ---------- gọi API ---------- */
  async function send(url, init, { signal, timeoutMs = 90000 } = {}) {
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    if (signal) { if (signal.aborted) throw { code: 'cancelled' }; signal.addEventListener('abort', onAbort); }
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
    const done = () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', onAbort); };
    let res;
    try {
      res = await fetch(url, Object.assign({}, init, { signal: ctl.signal }));
    } catch (e) {
      done();
      if (timedOut) throw { code: 'timeout' };
      if (signal && signal.aborted) throw { code: 'cancelled' };
      throw { code: 'network', message: String(e && e.message || e) };
    }
    return { res, timer, done, isTimedOut: () => timedOut };
  }

  async function post(model, method, body, { key, signal, timeoutMs = 90000, stream = false } = {}) {
    if (!key) throw { code: 'no_key' };
    const h = await send(`${BASE}/models/${encodeURIComponent(model)}:${method}${stream ? '?alt=sse' : ''}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    }, { signal, timeoutMs });
    if (!h.res.ok) {
      let j = null; try { j = await h.res.json(); } catch (e) { /* */ }
      h.done();
      throw httpError(h.res.status, j);
    }
    return h;
  }

  /* Đọc luồng SSE. pick(j) trả về { text?, finish?, block?, err? } cho mỗi gói. */
  async function readSSE(h, onText, signal, pick) {
    const reader = h.res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', text = '', finish = '', block = '';
    try {
      outer: while (true) {
        let r;
        try { r = await reader.read(); } catch (e) {
          if (h.isTimedOut()) throw { code: 'timeout' };
          if (signal && signal.aborted) throw { code: 'cancelled' };
          throw { code: 'network', message: String(e && e.message || e) };
        }
        if (r.done) break;
        buf += dec.decode(r.value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') break outer;
          let j; try { j = JSON.parse(data); } catch (e) { continue; }
          const p = pick(j);
          if (p.err) throw p.err;
          if (p.block) block = p.block;
          if (p.finish) finish = p.finish;
          if (p.text) { text += p.text; if (onText) onText(text); }
        }
      }
    } finally { h.done(); }
    if (block || /SAFETY|PROHIBITED|BLOCKLIST|SPII|content_filter/.test(finish)) throw { code: 'blocked', message: block || finish };
    if (!text.trim()) throw { code: 'empty', message: finish };
    return text;
  }
  const pickGemini = j => {
    if (j.error) return { err: httpError(j.error.code || 500, j) };
    const out = {};
    if (j.promptFeedback && j.promptFeedback.blockReason) out.block = j.promptFeedback.blockReason;
    const c = j.candidates && j.candidates[0];
    if (!c) return out;
    if (c.finishReason) out.finish = c.finishReason;
    out.text = ((c.content && c.content.parts) || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
    return out;
  };
  const pickOpenAI = j => {
    if (j.error) return { err: { code: j.error.code === 429 ? 'quota' : 'busy', message: String(j.error.message || '').slice(0, 200), kind: 'minute' } };
    const c = j.choices && j.choices[0];
    if (!c) return {};
    return { text: (c.delta && typeof c.delta.content === 'string') ? c.delta.content : '', finish: c.finish_reason || '' };
  };

  /* Bỏ qua mẫu không còn tồn tại (404) trong 30 phút; mẫu không nhận thinkingConfig. */
  const modelGone = new Map();
  const noThinking = new Set();
  /* Thứ tự mẫu cho một việc.
     Việc chính: mẫu tốt đang chọn (mặc định Hydrogen) → mẫu tốt còn lại; mẫu nhẹ chỉ khi light=true (Minh tự chọn).
     Việc phụ (thử khoá): Flash-Lite trước để không tốn lượt Hydrogen/3.8 Flash. */
  const modelsFor = (task, light) => {
    let ids;
    if (G.isCore(task)) {
      const pref = G.model();
      ids = G.GOOD.includes(pref) ? [pref].concat(G.GOOD.filter(x => x !== pref)) : G.GOOD.slice();
      if (light) ids = ids.concat(G.LIGHT);
    } else ids = G.LIGHT.concat(G.GOOD.slice().reverse());
    const ok = ids.filter(id => !(modelGone.get(id) > Date.now()));
    return ok.length ? ok : ids;
  };
  G.modelsFor = (task, light) => modelsFor(task, light);

  /* Một lần gọi Gemini chữ với một khoá + một mẫu (tự thử lại 1 lần khi bận, bỏ thinking nếu mẫu không nhận). */
  async function geminiOnce(k, model, { prompt, system, json, level, onText, signal, temperature }) {
    let busyTried = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const gen = {};
      if (json) gen.responseMimeType = 'application/json';
      if (temperature != null) gen.temperature = temperature;
      if (level && !noThinking.has(model)) gen.thinkingConfig = { thinkingLevel: level };
      const body = { contents: [{ role: 'user', parts: [{ text: String(prompt) }] }], generationConfig: gen };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      try {
        const h = await post(model, 'streamGenerateContent', body, { key: k.key, signal, stream: true });
        return await readSSE(h, onText, signal, pickGemini);
      } catch (e) {
        if (e.code === 'no_thinking' && !noThinking.has(model)) { noThinking.add(model); continue; }
        if (e.code === 'busy' && !busyTried) { busyTried = true; await U.sleep(1500 + Math.random() * 1500); continue; }
        throw e;
      }
    }
    throw { code: 'busy' };
  }

  /* Dịch vụ kiểu OpenAI (vd OpenRouter): POST {base}/chat/completions, stream. Chỉ chữ/JSON. */
  async function openaiOnce(k, { prompt, system, json, onText, signal, temperature }) {
    let useFormat = !!json, busyTried = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const messages = [];
      const sys = [system || '', json ? 'Reply with one valid JSON object only, no markdown.' : ''].filter(Boolean).join('\n\n');
      if (sys) messages.push({ role: 'system', content: sys });
      messages.push({ role: 'user', content: String(prompt) });
      const body = { model: k.model, messages, stream: true };
      if (temperature != null) body.temperature = temperature;
      if (useFormat) body.response_format = { type: 'json_object' };
      const h = await send(k.base + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + k.key },
        body: JSON.stringify(body)
      }, { signal });
      if (!h.res.ok) {
        let j = null; try { j = await h.res.json(); } catch (e) { /* */ }
        h.done();
        const s = h.res.status, msg = String((j && j.error && (j.error.message || j.error)) || '').slice(0, 200);
        if (s === 400 && useFormat && /response_format|json/i.test(msg)) { useFormat = false; continue; }
        if ((s >= 500 || s === 408) && !busyTried) { busyTried = true; await U.sleep(1500); continue; }
        const ra = +(h.res.headers.get('retry-after') || 0);
        throw s === 401 || s === 403 ? { code: 'bad_key', status: s, message: msg }
          : s === 402 ? { code: 'quota', kind: 'day', status: s, message: msg }
          : s === 429 ? { code: 'quota', kind: 'minute', retry: ra ? ra * 1000 : 0, status: s, message: msg }
          : s === 404 ? { code: 'model', status: s, message: msg }
          : s === 400 ? { code: 'bad_request', status: s, message: msg }
          : { code: 'busy', status: s, message: msg };
      }
      try { return await readSSE(h, onText, signal, pickOpenAI); }
      catch (e) { if (e.code === 'busy' && !busyTried) { busyTried = true; continue; } throw e; }
    }
    throw { code: 'busy' };
  }

  /* Ghi nhận lỗi vào trạng thái khoá. Trả về: 'next-key' (thử khoá khác cùng mẫu), 'next-model', hoặc 'throw'. */
  function absorb(k, model, e) {
    if (e.code === 'quota') {
      const kind = e.kind === 'day' ? 'day' : 'minute';
      const until = kind === 'day' ? G.nextQuotaReset() + 60000 : Date.now() + Math.min(Math.max(e.retry || 60000, 5000), 120000);
      setCool(k.id, model, kind, until);
      if (k.provider === 'gemini' && k.id) {
        if (e.project) setProject(k.id, e.project);
        if (kind === 'day') {
          if (e.limit) { loadGroups().lim[model] = e.limit; saveGroups(); }
          noteDayHit(k, model);
        }
        spreadCool(k.id, model, kind, until);
      }
      return 'next-key';
    }
    if (e.code === 'bad_key' || e.code === 'denied') { markBad(k.id, e.code, e.message); return 'next-key'; }
    if (e.code === 'model') { if (k.provider === 'gemini') modelGone.set(model, Date.now() + 30 * 60000); return k.provider === 'gemini' ? 'next-model' : 'next-key'; }
    if (e.code === 'bad_request' || e.code === 'busy') return k.provider === 'gemini' ? 'next-model' : 'next-key';
    return 'throw';
  }

  /* Lỗi tổng kết khi không khoá nào trả lời được.
     info.good: việc chính, mẫu tốt hết lượt trên mọi khoá → { code:'quota', good:true, until (giờ có lượt mẫu tốt mới), light (còn mẫu nhẹ không) }. */
  function finalError(keys, models, lastErr, info = {}) {
    if (!keys.length) return { code: 'no_key' };
    const live = keys.filter(k => !isBad(k.id));
    if (!live.length) { const b = loadState()[keys[0].id].bad; return { code: (b && b.code) || 'bad_key', message: b && b.msg }; }
    const untils = [];
    live.forEach(k => (k.provider === 'gemini' ? models : [k.model]).forEach(m => { const c = coolOf(k.id, m); if (c) untils.push(c.until); }));
    if (lastErr && lastErr.code !== 'quota' && lastErr.code !== 'bad_key' && lastErr.code !== 'denied') return lastErr;
    if (untils.length) {
      const out = { code: 'quota', until: Math.min(...untils) };
      if (info.good) Object.assign(out, { good: true, light: lightLeft() });
      return out;
    }
    return lastErr || { code: 'busy' };
  }
  /* Còn mẫu nhẹ dùng được không (Flash-Lite trên một khoá Gemini, hoặc một khoá dịch vụ kiểu OpenAI). */
  function lightLeft() {
    const g = geminiKeys().filter(k => !isBad(k.id));
    if (g.some(k => G.LIGHT.some(m => !coolOf(k.id, m) && !(modelGone.get(m) > Date.now())))) return true;
    return openaiKeys().some(k => !isBad(k.id) && !coolOf(k.id, k.model));
  }
  /* Ước số lượt còn lại hôm nay của các mẫu tốt và giọng đọc (đếm trên máy này, theo nhóm hạn mức). */
  G.budget = () => {
    const keys = geminiKeys().filter(k => !isBad(k.id));
    const groups = new Map();
    keys.forEach(k => { const g = groupOf(k.id); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(k); });
    const fam = (id, vi, model) => {
      const lim = limitOf(model); let left = 0, used = 0;
      groups.forEach(ks => {
        const u = ks.reduce((n, k) => n + usedToday(k.id, model), 0);
        const out = ks.some(k => { const c = coolOf(k.id, model); return c && c.kind === 'day'; });
        used += u; left += out ? 0 : Math.max(0, lim - u);
      });
      return { id, vi, model, per: lim, limit: lim * groups.size, used, left };
    };
    const shared = [...groups.values()].filter(ks => ks.length > 1).map(ks => ({ ids: ks.map(k => k.id), labels: ks.map(k => k.label), sure: ks.every(k => !!projOf(k.id)) }));
    return {
      keys: keys.length, groups: groups.size, shared, reset: G.nextQuotaReset(),
      fams: [fam('hydrogen', 'Gemini 4 Hydrogen', G.GOOD[0]), fam('flash', 'Gemini 3.8 Flash', G.GOOD[1]), fam('tts', 'Giọng đọc', G.TTS_MODELS[0])]
    };
  };

  /* Chờ (có thể bấm Dừng). */
  const wait = (ms, signal) => new Promise((res, rej) => {
    if (signal && signal.aborted) return rej({ code: 'cancelled' });
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', ab); res(); }, ms);
    const ab = () => { clearTimeout(t); rej({ code: 'cancelled' }); };
    if (signal) signal.addEventListener('abort', ab, { once: true });
  });

  /* Gọi chữ, tự xoay khoá.
     opts.task: tên việc (G.TASKS). Việc chính chỉ dùng mẫu TỐT: mẫu tốt nhất thử trên MỌI khoá Gemini trước, rồi mới tới
     mẫu tốt thứ hai. Mẫu nhẹ (Flash-Lite, dịch vụ kiểu OpenAI) chỉ khi opts.light (Minh tự chọn) hoặc việc phụ.
     Lý do: hạn mức tính theo (dự án Google × mẫu), nên khoá khác thường vẫn còn lượt cho mẫu tốt; đề và chấm bài từ mẫu tốt
     quan trọng với việc học hơn là giữ lượt của khoá đầu.
     Hết lượt THEO PHÚT (≤ 65 giây nữa có lượt) → đợi rồi thử lại, không hạ mẫu (opts.onWait(ms) để báo trên màn).
     only: chỉ dùng các khoá này (Thử từng khoá); record=false: khoá chưa lưu, không ghi trạng thái. */
  async function generate(prompt, opts = {}) {
    const { only, record = true, signal } = opts;
    const core = G.isCore(opts.task);
    const light = !!opts.light || !core;
    G.usage.calls++;
    const all = only || geminiKeys().concat(openaiKeys());
    const gks = all.filter(k => k.provider === 'gemini');
    /* Dịch vụ kiểu OpenAI (mẫu miễn phí, kém Gemini) cũng là "mẫu nhẹ". */
    const oks = all.filter(k => k.provider === 'openai' && (light || only));
    const keys = gks.concat(oks);
    const models = modelsFor(opts.task, light);
    const call = Object.assign({}, opts, { prompt });
    let lastErr = null;
    const skipKey = new Set();
    const pass = async () => {
      lastErr = null;
      for (const model of models) {
        for (const k of gks) {
          if (skipKey.has(k.id) || (record && (isBad(k.id) || coolOf(k.id, model)))) continue;
          try {
            const text = await geminiOnce(k, model, call);
            G.lastModel = model; G.lastKey = k.label || ''; G.lastProvider = 'gemini'; G.lastTask = opts.task || 'core';
            if (record) { bumpUse(k.id, 'text', model); checkSplit(k.id, model); }
            return text;
          } catch (e) {
            lastErr = e;
            const act = record ? absorb(k, model, e) : (e.code === 'quota' || e.code === 'model' || e.code === 'busy' || e.code === 'bad_request' ? 'next-model' : 'throw');
            if (act === 'throw') throw e;
            if (!record && (e.code === 'bad_key' || e.code === 'denied')) throw e;
            if (e.code === 'bad_key' || e.code === 'denied') skipKey.add(k.id);
            if (act === 'next-model') break;
          }
        }
      }
      for (const k of oks) {
        if (record && (isBad(k.id) || coolOf(k.id, k.model))) continue;
        try {
          const text = await openaiOnce(k, call);
          G.lastModel = k.model; G.lastKey = k.label || ''; G.lastProvider = 'openai'; G.lastTask = opts.task || 'core';
          if (record) bumpUse(k.id, 'text', k.model);
          return text;
        } catch (e) {
          lastErr = e;
          if (!record) throw e;
          if (absorb(k, k.model, e) === 'throw') throw e;
        }
      }
      return null;
    };
    let waits = 0;
    for (let round = 0; round < 6; round++) {
      const text = await pass();
      if (text != null) return text;
      if (!record) throw lastErr || { code: 'busy' };
      if (lastErr && !['quota', 'bad_key', 'denied'].includes(lastErr.code)) break;
      const live = gks.filter(k => !isBad(k.id));
      /* Thử lại MỘT khoá chỉ bị đánh dấu theo nhóm đoán (tối đa 1 lần/ngày/khoá/mẫu). */
      const qd = quotaDay(); let probe = null;
      for (const m of models) {
        for (const k of live) {
          const c = coolOf(k.id, m);
          if (c && c.via && c.kind === 'day' && !projOf(k.id) && loadGroups().probe[groupOf(k.id) + '|' + m] !== qd) { probe = { k, m }; break; }
        }
        if (probe) break;
      }
      if (probe) {
        const P = loadGroups().probe; P[groupOf(probe.k.id) + '|' + probe.m] = qd;
        Object.keys(P).forEach(x => { if (P[x] !== qd) delete P[x]; });
        saveGroups();
        delete st(probe.k.id).cool[probe.m]; saveState();
        continue;
      }
      /* Chỉ hết lượt theo phút: đợi rồi thử lại (giữ mẫu tốt). */
      if (core && opts.wait !== false && waits < 2) {
        const cs = []; live.forEach(k => models.forEach(m => { const c = coolOf(k.id, m); if (c) cs.push(c); }));
        const soon = cs.length && cs.length === live.length * models.length ? cs.reduce((a, b) => (a.until <= b.until ? a : b)) : null;
        const ms = soon ? soon.until - Date.now() : Infinity;
        if (soon && soon.kind === 'minute' && ms <= 65000) {
          waits++;
          if (opts.onWait) { try { opts.onWait(ms); } catch (e) { /* */ } }
          await wait(Math.max(0, ms) + 300, signal);
          continue;
        }
      }
      break;
    }
    throw finalError(keys, models, lastErr, { good: core && !light });
  }

  G.text = (prompt, opts = {}) => generate(prompt, Object.assign({ level: opts.level || 'low' }, opts));
  G.json = async (prompt, opts = {}) => {
    const text = await generate(prompt, Object.assign({ json: true, level: opts.level || G.level(opts.tier) }, opts));
    const v = U.parseJSONLoose(text);
    if (v == null) throw { code: 'bad_json', message: text.slice(0, 200) };
    return v;
  };

  /* Thử kết nối bằng một câu rất ngắn — việc phụ: dùng Flash-Lite trước (không tốn lượt Hydrogen/3.8 Flash).
     G.test()          → thử như khi học (xoay khoá).
     G.test('AIza…')   → thử một khoá CHƯA lưu (không ghi trạng thái, không lưu khoá).
     G.testKey(id)     → thử đúng một khoá đã lưu (xoá trạng thái lỗi cũ trước khi thử). */
  const PING = 'Reply with exactly: OK';
  const pingOut = (text, t0) => ({ ok: true, text: String(text).trim().slice(0, 40), model: G.lastModel, key: G.lastKey, provider: G.lastProvider, ms: Date.now() - t0 });
  const PING_OPTS = { level: 'low', temperature: 0, task: 'ping', wait: false };
  G.test = async (key) => {
    const t0 = Date.now();
    if (key != null && String(key).trim()) {
      const k = { id: null, provider: 'gemini', label: '', key: String(key).replace(/\s+/g, '') };
      return pingOut(await generate(PING, Object.assign({ only: [k], record: false }, PING_OPTS)), t0);
    }
    return pingOut(await generate(PING, PING_OPTS), t0);
  };
  /* Thử khoá kiểu OpenAI chưa lưu: { base, model, key }. */
  G.testOpenAI = async (cfg) => {
    const t0 = Date.now();
    const k = { id: null, provider: 'openai', label: '', key: String(cfg.key || '').replace(/\s+/g, ''), base: String(cfg.base || '').trim().replace(/\/+$/, ''), model: String(cfg.model || '').trim() };
    if (!/^https:\/\//i.test(k.base)) throw { code: 'bad_base' };
    return pingOut(await generate(PING, { temperature: 0, task: 'ping', wait: false, only: [k], record: false }), t0);
  };
  G.testKey = async (id) => {
    const k = Keys() && Keys().get(id);
    if (!k) throw { code: 'no_key' };
    clearState(id);
    const t0 = Date.now();
    return pingOut(await generate(PING, Object.assign({ only: [k] }, PING_OPTS)), t0);
  };

  /* ---------- giọng đọc ---------- */
  /* parts: [{ text, speaker?, style? }]; voice: tên giọng (1 người đọc); voices: { speaker: tên giọng } (2 người).
     Xoay khoá như chữ: mẫu giọng tốt trước trên mọi khoá, rồi mới sang mẫu giọng nhẹ hơn. */
  G.tts = async ({ parts, voice, voices, signal, model }) => {
    const speakers = voices ? Object.keys(voices) : [];
    const multi = speakers.length >= 2;
    const mkParts = () => parts.map(p => {
      const meta = {};
      if (multi && p.speaker) meta.speaker = p.speaker;
      if (p.style) meta.style = p.style;
      return Object.keys(meta).length ? { text: p.text, speech_metadata: meta } : { text: p.text };
    });
    const speechConfig = legacy => multi
      ? { multiSpeakerVoiceConfig: { speakerVoiceConfigs: speakers.slice(0, 2).map(s => ({ speaker: s, voiceConfig: { prebuiltVoiceConfig: { voiceName: voices[s] } } })) } }
      : (legacy ? { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } } } : { voiceConfig: { voice: voice || 'Kore' } });
    const keys = geminiKeys();
    if (!keys.length) throw { code: 'no_key' };
    const models = (model ? [model] : G.TTS_MODELS).filter(m => !(modelGone.get(m) > Date.now()));
    let lastErr = null;
    G.usage.tts++;
    for (const m of models) {
      let nextModel = false;
      for (const k of keys) {
        if (isBad(k.id) || coolOf(k.id, m)) continue;
        for (const legacy of [false, true]) {
          if (legacy && multi) break;
          const body = { contents: [{ role: 'user', parts: mkParts() }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: speechConfig(legacy) } };
          try {
            const h = await post(m, 'generateContent', body, { key: k.key, signal, timeoutMs: 150000 });
            let j;
            try { j = await h.res.json(); } catch (e) { throw { code: 'empty' }; } finally { h.done(); }
            const c = j.candidates && j.candidates[0];
            const part = c && c.content && (c.content.parts || []).find(p => p.inlineData && p.inlineData.data);
            if (!part) throw { code: (c && /SAFETY|PROHIBITED/.test(c.finishReason || '')) ? 'blocked' : 'empty' };
            const out = G.decodeAudio(part.inlineData.mimeType || '', part.inlineData.data);
            out.model = m; G.lastTtsModel = m; G.lastKey = k.label || '';
            bumpUse(k.id, 'tts', m); checkSplit(k.id, m);
            return out;
          } catch (e) {
            lastErr = e;
            if (e.code === 'bad_request' && !legacy && !multi) continue; // thử cách ghi giọng cũ
            const act = absorb(k, m, e);
            if (act === 'throw') throw e;
            if (act === 'next-model') nextModel = true;
            break;
          }
        }
        if (nextModel) break;
      }
    }
    throw finalError(keys, models, lastErr);
  };

  /* Cho test: xem/xoá trạng thái. */
  G._state = () => JSON.parse(JSON.stringify(loadState()));
  G._resetState = () => { ST = {}; saveState(); modelGone.clear(); noThinking.clear(); GR = { k: {}, lim: {}, probe: {} }; saveGroups(); Object.keys(hits).forEach(m => delete hits[m]); };
  G._groups = () => JSON.parse(JSON.stringify(loadGroups()));
  /* Cho test: giả lập sang ngày hạn mức mới (xoá lượt đã đếm + trạng thái hết lượt, GIỮ nhóm đã biết). */
  G._newDay = () => { const S = loadState(); Object.keys(S).forEach(id => { S[id].cool = {}; delete S[id].q; }); saveState(); loadGroups().probe = {}; saveGroups(); Object.keys(hits).forEach(m => delete hits[m]); };

/* Âm thanh trả về: WAV (có đầu RIFF) hoặc PCM 16-bit thô ("audio/L16;rate=24000"). */
  G.decodeAudio = (mime, b64) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dv = new DataView(bytes.buffer);
    const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (bytes.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
      let o = 12, rate = 24000, ch = 1, bits = 16, dataOff = -1, dataLen = 0;
      while (o + 8 <= bytes.length) {
        const id = tag(o), len = dv.getUint32(o + 4, true);
        if (id === 'fmt ') { ch = dv.getUint16(o + 10, true); rate = dv.getUint32(o + 12, true); bits = dv.getUint16(o + 22, true); }
        if (id === 'data') { dataOff = o + 8; dataLen = Math.min(len, bytes.length - dataOff); break; }
        o += 8 + len + (len % 2);
      }
      if (dataOff < 0 || bits !== 16) throw { code: 'empty', message: 'WAV không đọc được' };
      let pcm = new Int16Array(bytes.buffer.slice(dataOff, dataOff + dataLen - (dataLen % 2)));
      if (ch === 2) { const m = new Int16Array(pcm.length >> 1); for (let i = 0; i < m.length; i++) m[i] = (pcm[2 * i] + pcm[2 * i + 1]) >> 1; pcm = m; }
      return { sampleRate: rate, pcm };
    }
    const rm = /rate=(\d+)/i.exec(mime);
    return { sampleRate: rm ? +rm[1] : 24000, pcm: new Int16Array(bytes.buffer.slice(0, bytes.length - (bytes.length % 2))) };
  };

  /* Đóng gói PCM thành file WAV để phát bằng thẻ <audio>. */
  G.wavBlob = (pcm, sampleRate) => {
    const len = pcm.length * 2;
    const buf = new ArrayBuffer(44 + len);
    const dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + len, true); w(8, 'WAVE');
    w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    w(36, 'data'); dv.setUint32(40, len, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: 'audio/wav' });
  };
})(window.App);
