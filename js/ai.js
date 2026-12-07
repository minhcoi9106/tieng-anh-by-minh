/* ai.js — Gọi AI để soạn bài và chấm bài.
   Cách 1 (tự động, trong claude.ai): Claude có sẵn (capability "sample").
   Cách 1b (tự động, bản riêng ngoài claude.ai): Gemini bằng khoá riêng của Minh (js/gemini.js).
   Cách 2 (dự phòng): sao chép lệnh sang AI khác (ChatGPT, Gemini…), dán kết quả JSON về.
   Mọi lệnh đều kèm hồ sơ người học: ngữ pháp đã học (chỉ được dùng các cấu trúc này), trình độ, lỗi AI từng mắc. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store } = A;
  const AI = A.AI = {};

  let samplePromise = null;
  AI.sample = () => {
    if (!samplePromise) {
      samplePromise = (window.claude && typeof window.claude.use === 'function')
        ? U.withTimeout(window.claude.use('sample'), 12000).catch(() => null)
        : Promise.resolve(null);
    }
    return samplePromise;
  };
  AI.claudeBlocked = false; // người xem đã từ chối hoặc tài khoản không dùng được

  /* Đang dùng AI nào: 'claude' (trong claude.ai), 'gemini' (bản riêng, hoặc chọn Gemini), 'manual' (dán tay). */
  AI.provider = () => {
    const v = Store.S ? Store.set().ai : 'claude';
    if (v === 'manual') return 'manual';
    if (A.STANDALONE || v === 'gemini') return 'gemini';
    return 'claude';
  };
  AI.name = () => ({ gemini: 'Gemini', claude: 'Claude' })[AI.provider()] || 'AI';

  /* ---------- hồ sơ người học đưa vào mọi lệnh ---------- */
  const LEARNED = ['learning', 'pending', 'review', 'mastered'];
  AI.learnedUnits = () => C.UNITS.filter(u => LEARNED.includes((Store.P().units[u.id] || {}).st));
  AI.context = (extraAllow = []) => {
    const P = Store.P(), set = P.settings;
    const learned = AI.learnedUnits();
    const allowed = learned.map(u => u.allow).concat(extraAllow);
    const notYet = C.UNITS.filter(u => !learned.includes(u) && !extraAllow.includes(u.allow)).slice(0, 10).map(u => u.allow);
    const notes = (P.aiNotes || []).slice(-8);
    /* Gemini (gói miễn phí) có thể dùng dữ liệu gửi lên để cải thiện sản phẩm: không gửi thông tin cá nhân (P.about). */
    const gem = AI.provider() === 'gemini';
    /* Trình độ: theo mức ra bài (Cài đặt hoặc bài Kiểm tra trình độ) và kết quả kiểm tra gần nhất. */
    const lv = set.level || 'A1';
    const stage = { A1: 'a beginner', A2: 'a near-beginner (elementary)', B1: 'an intermediate learner', B2: 'an upper-intermediate learner' }[lv] || 'a near-beginner';
    const vocab = { A1: 'very common A1 words', A2: 'common A1–A2 words', B1: 'common A2–B1 words', B2: 'B1–B2 words' }[lv] || 'common A1–A2 words';
    const ll = set.levelListen || lv;
    /* Bài Kiểm tra trình độ gần nhất (Đọc, Nghe). */
    const lt = (P.levelTests || []).slice(-1)[0];
    const ORD = ['A0', 'A1', 'A2', 'B1', 'B2'], nm = x => x === 'A0' ? 'below A1' : x;
    const ltLine = lt && lt.r ? `- Placement test ${lt.d}: reading solid at ${nm(lt.r.passed)}; listening ${lt.l ? 'solid at ' + nm(lt.l.passed) : 'not tested'}.` : '';
    const listenWeak = !(lt && lt.r && lt.l && ORD.indexOf(lt.l.passed) >= ORD.indexOf(lt.r.passed)) ? ' Real listening is much weaker than reading.' : '';
    const levels = `Target level for new material: ${lv}.${ll !== lv ? ` Listening scripts (length, speed of ideas, vocabulary): level ${ll}.` : ''}`;
    return [
      'LEARNER PROFILE',
      `- Vietnamese university student (engineering), ${stage}. ${levels}${listenWeak}`,
      ltLine,
      (!gem && P.about) ? `- About the learner: ${P.about}` : '',
      `- ALLOWED GRAMMAR (the learner has studied ONLY these, so every English sentence you write must use only these structures): ${allowed.length ? allowed.join('; ') : 'to be (am/is/are) and simple present only'}.`,
      `- NOT YET STUDIED, do NOT use: ${notYet.join('; ') || 'nothing listed'}. If unsure, use the simple present and short sentences.`,
      `- Vocabulary: ${vocab}. Give a Vietnamese meaning for any harder word wherever the format has a place for it.`,
      '- Explanations: short, simple Vietnamese. Never explain with grammar terms from the NOT YET STUDIED list.',
      notes.length ? `- The learner complained about these AI mistakes before. Never repeat them: ${notes.map(n => '"' + n + '"').join('; ')}` : ''
    ].filter(Boolean).join('\n');
  };
  const JSON_ONLY = 'Reply with ONLY the JSON value described, no other text, no Markdown.';

  /* ---------- chạy một việc AI ---------- */
  /* opts: { title, prompt, validate(raw)->{ok,data,err}, tier, task, quiet, light } → trả về data hoặc ném lỗi {code:'cancelled'}
     task: tên việc (A.Gemini.TASKS) để chọn mẫu. Việc chính chỉ dùng mẫu tốt (Hydrogen → 3.8 Flash).
     Hai mẫu tốt hết lượt trên mọi khoá → hỏi Minh (Ôn tập không cần AI / Dùng mẫu nhẹ cho lần này / Chờ), không tự hạ mẫu.
     quiet: không hiện hộp hỏi khi lỗi, ném lỗi cho nơi gọi tự xử lý (chấm câu viết). light: đã chọn mẫu nhẹ cho lần này. */
  AI.run = async opts => {
    const prov = AI.provider();
    if (prov === 'gemini') {
      let light = !!opts.light;
      while (true) {
        try { return await runGemini(opts, light); }
        catch (e) {
          if (e && e.code === 'cancelled') throw e;
          if (opts.quiet) throw e;
          if (e && e.code === 'quota' && e.good) {
            const c = await AI.goodQuotaModal(e);
            if (c === 'light') { light = true; continue; }
            if (c === 'review') AI.goReview();
            throw { code: 'cancelled' };
          }
          const next = await failModal(e, 'gemini');
          if (next === 'retry') continue;
          if (next === 'manual') break;
          if (next === 'connect') A.go('#connect');
          throw { code: 'cancelled' };
        }
      }
      return runManual(opts);
    }
    if (prov === 'claude' && !AI.claudeBlocked) {
      const sample = await AI.sample();
      if (sample) {
        while (true) {
          try { return await runClaude(sample, opts); }
          catch (e) {
            if (e && e.code === 'cancelled') throw e;
            if (opts.quiet) throw e;
            if (e && ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e.code)) AI.claudeBlocked = true;
            const next = await failModal(e);
            if (next === 'retry') continue;
            if (next === 'manual') break;
            throw { code: 'cancelled' };
          }
        }
      }
    }
    if (opts.quiet) throw { code: 'no_ai' };
    return runManual(opts);
  };

  async function runClaude(sample, { title, prompt, validate, tier }) {
    const ctl = new AbortController();
    const busy = showBusy(title, () => ctl.abort());
    try {
      const raw = await sample.json(prompt, {
        modelTier: tier || Store.set().tier || 'default', cache: false, signal: ctl.signal,
        onText: ({ text }) => busy.progress(text.length)
      });
      const v = validate(raw);
      if (!v.ok) throw { code: 'bad_shape', message: v.err };
      return v.data;
    } finally { busy.close(); }
  }

  /* Gemini: tự soạn bằng khoá riêng. Chất lượng (Nhanh/Cân bằng/Kỹ) → mức suy nghĩ low/medium/high. */
  async function runGemini({ title, prompt, validate, tier, task }, light) {
    const ctl = new AbortController();
    const busy = showBusy(title, () => ctl.abort(), 'Gemini');
    try {
      const raw = await A.Gemini.json(prompt, {
        tier: tier || Store.set().tier || 'default', signal: ctl.signal, task: task || 'core', light: !!light,
        onText: t => busy.progress(t.length),
        onWait: ms => busy.note(`Mẫu tốt đang nghỉ theo phút (gói miễn phí). App đợi khoảng ${Math.max(1, Math.ceil(ms / 1000))} giây rồi tự thử lại, không đổi sang mẫu kém hơn.`)
      });
      const v = validate(raw);
      if (!v.ok) throw { code: 'bad_shape', message: v.err };
      return v.data;
    } finally { busy.close(); }
  }

  function showBusy(title, onStop, who) {
    who = who || AI.name();
    const el = document.createElement('div');
    el.className = 'busy-wrap';
    el.innerHTML = `<div class="busy" role="status"><div class="pen" aria-hidden="true"></div>
      <div><b>${U.esc(title || who + ' đang soạn bài')}</b><p class="muted small" data-p>${U.esc(who)} đang soạn bài… thường mất 10–40 giây.</p></div>
      <button class="btn ghost" data-stop>Dừng</button></div>`;
    el.querySelector('[data-stop]').onclick = onStop;
    document.body.appendChild(el);
    const p = el.querySelector('[data-p]');
    return {
      progress: n => { p.textContent = `${who} đang viết… (${n.toLocaleString('vi-VN')} ký tự)`; },
      note: t => { p.textContent = t; },
      close: () => el.remove()
    };
  }

  /* Hai mẫu tốt hết lượt trên mọi khoá: hỏi Minh, KHÔNG tự hạ mẫu. Trả về 'review' | 'light' | null (Chờ). */
  AI.goodQuotaModal = e => {
    const G = A.Gemini;
    const at = e && e.until ? G.timeVi(e.until) : '';
    const n = A.Keys ? A.Keys.active('gemini').length : 0;
    const actions = [{ label: 'Chờ', value: null }];
    if (e && e.light) actions.push({ label: 'Dùng mẫu nhẹ cho lần này', value: 'light' });
    actions.push({ label: 'Ôn tập không cần AI', value: 'review', kind: 'primary' });
    return U.modal({
      title: 'Mẫu AI tốt đã hết lượt',
      html: `<div class="ai-quota"><p>Gemini 4 Hydrogen và Gemini 3.8 Flash đã hết lượt miễn phí trên ${n > 1 ? 'cả ' + n + ' khoá' : 'khoá'} của Minh.</p>
        ${at ? `<p><b>Lượt mẫu tốt mới lúc ${U.esc(at)}</b> (giờ Việt Nam).</p>` : ''}
        <p class="muted small">App không tự đổi sang mẫu nhẹ để giữ chất lượng bài học.${e && e.light ? ' Mẫu nhẹ (Gemini 3.5 Flash-Lite) ra đề và chấm bài kém kỹ hơn, chỉ dùng khi Minh chọn.' : ''} Trong lúc chờ, ôn từ và lỗi cũ không cần AI.</p></div>`,
      actions
    });
  };
  /* Ôn tập không cần AI: thẻ đến hạn (từ + lỗi cũ) nếu có, không thì Ôn nhanh. */
  AI.goReview = () => {
    let due = 0;
    try { due = A.D && A.D.dueCards ? A.D.dueCards().length : 0; } catch (e) { /* */ }
    A.go(due || !A.Views || !A.Views.quick ? '#review' : '#quick');
  };

  const ERR_VI = {
    rate_limited: 'Claude đang hết lượt dùng hoặc bị gọi quá nhiều. Đợi một lúc rồi thử lại, hoặc dùng AI khác cho bài này.',
    not_granted: 'App chưa được phép dùng Claude. Lần sau khi app hỏi, Minh bấm cho phép. Bây giờ có thể dùng AI khác.',
    sampling_disabled: 'Tài khoản này chưa dùng được Claude trong app. Dùng AI khác cho bài này.',
    session_expired: 'Phiên đăng nhập Claude đã hết. Đăng nhập lại claude.ai rồi thử lại.',
    invalid_json: 'Claude trả lời sai định dạng. Bấm Thử lại.',
    bad_shape: 'Bài Claude soạn bị thiếu phần. Bấm Thử lại.',
    refused: 'Claude từ chối yêu cầu này. Thử chủ đề khác.',
    upstream_error: 'Mạng hoặc máy chủ đang lỗi. Bấm Thử lại.',
    timeout: 'Claude không trả lời. Bấm Thử lại.'
  };
  /* Câu báo lỗi tiếng Việt cho người học, theo AI đang dùng. */
  AI.errorVi = (e, prov = AI.provider()) => {
    if (e && e.code === 'bad_shape') return 'Bài AI soạn bị thiếu phần. Bấm Thử lại.';
    if (prov === 'gemini') return A.Gemini.errorVi(e);
    return ERR_VI[e && e.code] || ('Có lỗi khi gọi Claude' + (e && e.code ? ` (${e.code})` : '') + '. Bấm Thử lại.');
  };
  function failModal(e, prov = 'claude') {
    const msg = AI.errorVi(e, prov);
    const code = e && e.code;
    const actions = [{ label: 'Thôi', value: null }, { label: 'Dùng AI khác', value: 'manual' }];
    if (prov === 'gemini') {
      if (['no_key', 'bad_key', 'denied', 'model'].includes(code)) actions.push({ label: 'Mở Kết nối Gemini', value: 'connect', kind: code === 'no_key' || code === 'bad_key' ? 'primary' : '' });
      if (code !== 'no_key' && code !== 'bad_key') actions.push({ label: 'Thử lại', value: 'retry', kind: 'primary' });
    } else if (!AI.claudeBlocked) actions.push({ label: 'Thử lại', value: 'retry', kind: 'primary' });
    return U.modal({ title: 'Chưa soạn được bài', html: `<p>${U.esc(msg)}</p>${e && e.message && e.code === 'bad_shape' ? `<p class="muted small">${U.esc(e.message)}</p>` : ''}`, actions });
  }

  /* Cách dự phòng: sao chép lệnh, dán kết quả. */
  function runManual({ title, prompt, validate }) {
    return new Promise((resolve, reject) => {
      let result = null;
      U.modal({
        title: 'Dùng AI khác: ' + (title || 'soạn bài'), wide: true,
        html: `<ol class="steps">
          <li><p>Bấm <b>Sao chép lệnh</b>, mở một AI bất kỳ, dán vào và gửi.</p>
            <div class="row wrap"><button class="btn primary" data-copy>Sao chép lệnh</button>
            ${C.AI_LINKS.map(l => `<a class="chip-link" href="${l.url}" target="_blank" rel="noopener">${U.esc(l.name)}</a>`).join('')}</div>
            <details><summary>Xem lệnh</summary><pre class="prompt">${U.esc(prompt)}</pre></details></li>
          <li><p>Sao chép <b>toàn bộ</b> câu trả lời của AI, dán vào ô dưới.</p>
            <textarea data-paste rows="6" placeholder="Dán câu trả lời của AI vào đây"></textarea>
            <p class="err" data-err></p></li></ol>`,
        actions: [{ label: 'Thôi', value: null }, {
          label: 'Dùng kết quả', value: 'ok', kind: 'primary', onClick: wrap => {
            const raw = U.parseJSONLoose(wrap.querySelector('[data-paste]').value);
            const errEl = wrap.querySelector('[data-err]');
            if (raw == null) { errEl.textContent = 'Không đọc được. Hãy bảo AI: "Chỉ trả về JSON đúng mẫu", rồi dán lại.'; return false; }
            const v = validate(raw);
            if (!v.ok) { errEl.textContent = 'Kết quả thiếu phần: ' + v.err + '. Bảo AI làm lại đúng mẫu.'; return false; }
            result = v.data;
          }
        }],
        onOpen: wrap => {
          wrap.querySelector('[data-copy]').onclick = async ev => {
            const ok = await U.copy(prompt);
            ev.target.textContent = ok ? 'Đã sao chép ✓' : 'Không sao chép được, mở "Xem lệnh" để chép tay';
          };
        }
      }).then(v => (v === 'ok' && result) ? resolve(result) : reject({ code: 'cancelled' }));
    });
  }

  /* Hỏi đáp tự do (giải thích thêm). Trả về chữ, có hiện dần. opts: { task (mặc định 'explain'), light } */
  AI.ask = async (prompt, onText, opts = {}) => {
    const set = Store.set();
    const prov = AI.provider();
    if (prov === 'gemini') {
      if (!A.Gemini.hasKey()) return null;
      return A.Gemini.text(prompt, { level: 'low', task: opts.task || 'explain', light: !!opts.light, signal: opts.signal, onWait: opts.onWait, onText: t => onText && onText(t) });
    }
    const sample = (prov === 'claude' && !AI.claudeBlocked) ? await AI.sample() : null;
    if (!sample) return null;
    const { text } = await sample(prompt, { cache: false, modelTier: set.tier || 'default', onText: ({ text }) => onText && onText(text) });
    return text;
  };
  AI.canAsk = async () => {
    const prov = AI.provider();
    if (prov === 'gemini') return A.Gemini.hasKey();
    return prov === 'claude' && !AI.claudeBlocked && !!(await AI.sample());
  };

  /* ---------- chuẩn hóa và kiểm tra dữ liệu AI trả về ---------- */
  const str = v => (typeof v === 'string' ? v.trim() : (v == null ? '' : String(v).trim()));
  const fixGap = q => str(q).replace(/_{2,}|…{1,}|\.{4,}|\(\s*\.{3}\s*\)/g, '___');
  AI.cleanMC = it => {
    if (!it || typeof it !== 'object') return null;
    const q = fixGap(it.q);
    let opts = Array.isArray(it.opts || it.options) ? (it.opts || it.options).map(str).filter(Boolean) : [];
    opts = [...new Set(opts)];
    let a = it.a ?? it.answer;
    if (typeof a === 'number' && opts[a] != null) a = opts[a];
    a = str(a);
    if (/^[A-D]$/i.test(a) && !opts.includes(a)) a = opts['ABCD'.indexOf(a.toUpperCase())] || a;
    a = a.replace(/^[A-D][.)]\s*/, '');
    opts = opts.map(o => o.replace(/^[A-D][.)]\s+/, ''));
    if (!q || (q.match(/___/g) || []).length !== 1) return null;
    if (opts.length < 3 || opts.length > 4 || !opts.includes(a)) return null;
    return { kind: 'mc', q, opts, a, vi: str(it.vi), why: str(it.why), hint: str(it.hint) };
  };
  const listOf = v => (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
  AI.cleanType = it => {
    if (!it) return null;
    const q = fixGap(it.q); const a = listOf(it.a ?? it.answer);
    if (!q || !q.includes('___') || !a.length) return null;
    return { kind: 'type', q, a, vi: str(it.vi), why: str(it.why), hint: str(it.hint) };
  };
  AI.cleanWrite = it => {
    if (!it) return null;
    const vi = str(it.vi || it.q_vi || it.q); const a = listOf(it.a ?? it.answer);
    if (!vi || !a.length) return null;
    return { kind: 'write', vi, a, why: str(it.why), hint: str(it.hint) };
  };
  const cleanItems = (raw, fn, min) => {
    const arr = Array.isArray(raw) ? raw : (raw && raw.items);
    if (!Array.isArray(arr)) return { ok: false, err: 'không có danh sách câu hỏi (items)' };
    const items = arr.map(fn).filter(Boolean);
    if (items.length < min) return { ok: false, err: `chỉ có ${items.length} câu hợp lệ` };
    return { ok: true, data: items };
  };

  /* ---------- Từ vựng ---------- */
  const cleanWord = w => {
    if (!w || !str(w.w) || !str(w.vi)) return null;
    const ex = (Array.isArray(w.ex) ? w.ex : []).map(e => {
      const en = str(e && e.en); let cloze = fixGap(e && e.cloze); const ans = str(e && e.ans);
      if (!en) return null;
      if (!cloze.includes('___') || !ans) {
        const idx = ans ? en.toLowerCase().indexOf(ans.toLowerCase()) : -1;
        cloze = idx >= 0 ? en.slice(0, idx) + '___' + en.slice(idx + ans.length) : '';
      }
      return { en, vi: str(e.vi), cloze: cloze.includes('___') ? cloze : '', ans };
    }).filter(Boolean);
    return {
      w: str(w.w), pos: str(w.pos), ipa: str(w.ipa), vi: str(w.vi),
      col: (Array.isArray(w.col) ? w.col : []).map(c => ({ en: str(c && c.en), vi: str(c && c.vi) })).filter(c => c.en).slice(0, 3),
      ex, fam: (Array.isArray(w.fam) ? w.fam : []).map(f => ({ w: str(f && f.w), pos: str(f && f.pos), vi: str(f && f.vi) })).filter(f => f.w).slice(0, 4),
      note: str(w.note)
    };
  };
  const WORD_SPEC = `For each word return an object:
- "w": the word or phrase (fix the spelling if it is clearly wrong)
- "pos": part of speech in Vietnamese: danh từ / động từ / tính từ / trạng từ / giới từ / cụm từ
- "ipa": British IPA, e.g. "/dɪˈlɪvə(r)/"
- "vi": short Vietnamese meaning, the most common meaning first, at most 6 words
- "col": 2 common collocations, each {"en","vi"}
- "ex": 2 example sentences of 6–12 words in everyday, school, office or factory situations, using ONLY the allowed grammar. Each {"en","vi","cloze","ans"}: "cloze" is "en" with the target word (in the form used) replaced by "___", and "ans" is exactly the replaced text.
- "fam": up to 3 word-family members, each {"w","pos","vi"} (e.g. deliver → delivery), or [] if none
- "note": one short Vietnamese tip on how to use the word or a common mistake, or ""`;
  AI.enrichWords = async words => {
    const prompt = `${AI.context()}

TASK: Make vocabulary cards that teach HOW TO USE each word, not only its meaning.
Words:
${words.map((w, i) => `${i + 1}. ${w.w}${w.hint ? ' (the learner noted: ' + w.hint + ')' : ''}`).join('\n')}

${WORD_SPEC}

${JSON_ONLY} Shape: {"words":[{...}, ...]} in the same order as the list.`;
    return AI.run({
      title: `Soạn thẻ cho ${words.length} từ`, prompt, task: 'words',
      validate: raw => {
        const arr = raw && (raw.words || raw);
        if (!Array.isArray(arr)) return { ok: false, err: 'không có danh sách từ (words)' };
        const out = arr.map(cleanWord).filter(Boolean);
        return out.length ? { ok: true, data: out } : { ok: false, err: 'không có từ nào hợp lệ' };
      }
    });
  };
  /* Gửi CẢ danh sách từ đã có (trước chỉ gửi 400 từ gần nhất: sau vài tháng có hàng nghìn từ, AI gợi ý lại từ cũ, phí lượt).
     ~4.000 từ ≈ 10 nghìn token, vẫn nằm trong giới hạn miễn phí (lượt tính theo số lần gọi, không theo độ dài).
     Khi đã có nhiều từ: xin thêm vài từ dự phòng, lọc từ đã có ngay trên máy, giữ đúng n từ mới. */
  AI.KNOWN_MAX = 8000;
  AI.suggestWords = async (topic, n, known) => {
    const seen = new Set(), list = [];
    for (let i = (known || []).length - 1; i >= 0; i--) {
      const w = String(known[i] || '').trim().toLowerCase();
      if (w && !seen.has(w)) { seen.add(w); list.push(w); }
    }
    const extra = list.length > 200 ? Math.min(4, Math.ceil(n / 3)) : 0;
    const prompt = `${AI.context()}

TASK: Suggest ${n + extra} useful new English words or short phrases about "${topic.en}" for this learner. Prefer high-frequency words that also appear in TOEIC and daily work. Mix nouns, verbs and adjectives.
The learner already has these ${list.length} words. Do NOT suggest any of them, nor another form of them (plural, -s, -ed, -ing): ${list.slice(0, AI.KNOWN_MAX).join(', ') || '(none)'}.

${WORD_SPEC}

${JSON_ONLY} Shape: {"words":[{...}, ...]}`;
    return AI.run({
      title: `Gợi ý từ: ${topic.vi}`, prompt, task: 'suggest',
      validate: raw => {
        const arr = raw && (raw.words || raw);
        if (!Array.isArray(arr)) return { ok: false, err: 'không có danh sách từ (words)' };
        const out = arr.map(cleanWord).filter(Boolean);
        if (out.length < 3) return { ok: false, err: 'quá ít từ hợp lệ' };
        /* Từ đã có thì bỏ ở đây (không bắt AI làm lại, khỏi tốn thêm lượt). */
        const fresh = out.filter((w, i, a) => !seen.has(w.w.toLowerCase()) && a.findIndex(x => x.w.toLowerCase() === w.w.toLowerCase()) === i);
        return { ok: true, data: fresh.slice(0, n) };
      }
    });
  };

  /* ---------- Ngữ pháp ---------- */
  const KIND_SPEC = {
    mc: n => `Make ${n} multiple-choice gap-fill items (TOEIC Part 5 style, short sentences).
Each item: {"q": sentence with exactly one gap written as ___, "opts": 4 options, "a": the correct option (exact text), "vi": Vietnamese translation of the full correct sentence, "why": 1–2 short Vietnamese sentences explaining why, using the rule's tips, "hint": a short Vietnamese hint that does not give the answer away}.`,
    type: n => `Make ${n} type-the-answer items. The gap needs ONE word or a short form the learner types.
Each item: {"q": sentence with exactly one gap ___ and, if useful, the base word in brackets after the gap, e.g. "She ___ (go) to work by bus.", "a": array of ALL accepted answers (e.g. ["goes"]), "vi": Vietnamese translation of the correct sentence, "why": short Vietnamese explanation, "hint": short Vietnamese hint without the answer}.`,
    write: n => `Make ${n} translation items: a short Vietnamese sentence the learner translates into English using the target point.
Each item: {"vi": the Vietnamese sentence (natural, 5–10 words), "a": array of 2–4 accepted English translations (with and without contractions), "why": short Vietnamese note on the key point, "hint": short Vietnamese hint (e.g. a key word in English)}.`
  };
  AI.grammarRound = async (unit, kind, n, opts = {}) => {
    const recent = (opts.avoid || []).slice(-30);
    const mistakes = (opts.mistakes || []).slice(-6);
    const extra = LEARNED.includes((Store.P().units[unit.id] || {}).st) ? [] : [unit.allow];
    const prompt = `${AI.context(extra)}

TARGET POINT: ${unit.title}
Rule taught to the learner (in Vietnamese): ${unit.sum}
Tips taught: ${unit.tips.join(' | ')}
${opts.mix ? `Also mix in these other studied points: ${opts.mix.map(u => u.title).join('; ')}.` : ''}
${mistakes.length ? `The learner recently got these wrong; test the same ideas with NEW sentences: ${mistakes.map(m => '"' + m + '"').join('; ')}` : ''}

TASK: ${KIND_SPEC[kind](n)}

STRICT RULES
- Every sentence uses only the allowed grammar plus the target point. Short and clear.
- Exactly ONE correct answer. Wrong options must be clearly wrong in that sentence, not just less natural. Never write an item where two options are grammatical (bad example: "The shop ___ on Sunday." with "isn't open" and "doesn't open").
- Wrong options are typical Vietnamese learner mistakes for this point.
- Use varied situations: Vietnamese students, office, factory, family. Names like Lan, Nam, Minh, Mr. Long, Ms. Ha.
- Do not reuse these sentences: ${recent.length ? recent.map(q => '"' + q + '"').join('; ') : '(none)'}
- Check every item yourself before replying.

${JSON_ONLY} Shape: {"items":[...]}`;
    const fn = kind === 'mc' ? AI.cleanMC : kind === 'type' ? AI.cleanType : AI.cleanWrite;
    return AI.run({ title: `Soạn ${n} câu: ${unit.title}`, prompt, task: 'grammar', validate: raw => cleanItems(raw, fn, Math.max(2, n - 2)) });
  };

  /* Khung quy tắc do AI viết cho bài chưa có sẵn nội dung đầy đủ (dùng cho G4 sau này). */
  AI.ruleBox = async unit => {
    const prompt = `${AI.context([unit.allow])}
TASK: Write a short Vietnamese rule box teaching "${unit.title}" to this learner.
${JSON_ONLY} Shape: {"sum": 1–2 sentences, "table": [[header cells], [row cells]...] (3–6 rows), "ex": [["English example","Vietnamese"], ...] (3 items), "tips": [2–3 short Vietnamese tips]}`;
    return AI.run({
      title: 'Soạn khung quy tắc', prompt, task: 'rule',
      validate: r => (r && r.sum && Array.isArray(r.table) && Array.isArray(r.ex)) ? { ok: true, data: { sum: str(r.sum), table: r.table, ex: r.ex, tips: listOf(r.tips || []) } } : { ok: false, err: 'thiếu phần' }
    });
  };

  /* ---------- Chấm câu viết ---------- */
  /* items: [{vi, a, given}] → [{ok, cat, fixed, why, cached?}]. opts: { quiet, light }.
     Tiết kiệm lượt (không giảm chất lượng): câu đã chấm (cùng đề + cùng câu trả lời) lấy lại kết quả cũ; chỉ gửi AI các câu
     chưa có kết quả, gộp chung 1 lần gọi. Kết quả mới được nhớ (AI.remember). */
  AI.gradeWriting = async (items, opts = {}) => {
    const out = items.map(it => { const c = gradeCached(it); return c ? Object.assign({}, c, { cached: true }) : null; });
    const need = items.map((it, i) => (out[i] ? -1 : i)).filter(i => i >= 0);
    if (!need.length) return out;
    const todo = need.map(i => items[i]);
    const prompt = `${AI.context()}

TASK: Grade the learner's English sentences. Be fair and encouraging.
Ignore: capital letter at the start of the sentence, a missing final full stop, and extra spaces.
Categories: "ok" = correct; "a" = grammar mistake; "b" = grammatical but does not say what the Vietnamese means; "c" = correct but a more natural version exists (counts as correct); "d" = a different but acceptable answer (counts as correct).

Items:
${todo.map((it, i) => `${i}. Vietnamese: "${it.vi}" | Model answers: ${it.a.map(x => '"' + x + '"').join(', ')} | Learner wrote: "${it.given}"`).join('\n')}

For each item return {"i": index, "ok": true if category is ok, c or d, "cat": one of ok/a/b/c/d, "fixed": the corrected sentence closest to what the learner wrote, "why": 1–2 short Vietnamese sentences pointing at the exact mistake (empty if ok)}.
${JSON_ONLY} Shape: {"results":[...]}`;
    const res = await AI.run({
      title: 'Chấm câu viết', prompt, task: 'grade', quiet: !!opts.quiet, light: !!opts.light,
      tier: Store.set().tier === 'complex' ? 'default' : Store.set().tier,
      validate: raw => {
        const arr = raw && (raw.results || raw);
        if (!Array.isArray(arr)) return { ok: false, err: 'không có kết quả (results)' };
        const r = todo.map((_, i) => {
          const x = arr.find(y => y && +y.i === i) || arr[i];
          if (!x) return null;
          const cat = ['ok', 'a', 'b', 'c', 'd'].includes(x.cat) ? x.cat : (x.ok ? 'ok' : 'a');
          return { ok: !!x.ok || ['ok', 'c', 'd'].includes(cat), cat, fixed: str(x.fixed), why: str(x.why) };
        });
        return r.every(Boolean) ? { ok: true, data: r } : { ok: false, err: 'thiếu kết quả cho một số câu' };
      }
    });
    /* Chỉ nhớ kết quả của mẫu tốt (hoặc Claude): kết quả mẫu nhẹ không được dùng lại cho lần sau. */
    const keep = AI.provider() !== 'gemini' || (A.Gemini.GOOD || []).includes(A.Gemini.lastModel);
    need.forEach((i, j) => { out[i] = res[j]; if (keep) AI.remember(items[i], res[j]); });
    return out;
  };

  /* ---------- Tiết kiệm lượt AI mà không giảm chất lượng ----------
     1. Chuẩn hoá câu trả lời (hoa/thường, dấu câu, khoảng trắng, I'm = I am = Im, don't = do not = dont, can not = cannot…)
        → khớp đáp án mẫu thì chấm đúng ngay, không gọi AI.
     2. Nhớ kết quả chấm (đề + câu trả lời) và lời giải thích (đề + câu hỏi): hỏi lại y hệt thì lấy kết quả cũ.
     3. Nhớ câu AI đã chấm đúng và câu AI đã sửa ("fixed") cho từng đề: lần sau Minh gõ đúng câu đó thì chấm đúng ngay.
     Lưu localStorage 'tabm.aicache' trên máy này (không đồng bộ, không sao lưu, không có khoá), giữ 120 ngày, tối đa vài trăm mục. */
  const CACHE_LS = 'tabm.aicache';
  const CACHE_MAX = { g: 500, e: 150, acc: 500 };
  const CACHE_TTL = 120 * 86400000;
  let CACHE = null;
  const loadCache = () => {
    if (CACHE) return CACHE;
    try { CACHE = JSON.parse(localStorage.getItem(CACHE_LS) || '{}') || {}; } catch (e) { CACHE = {}; }
    Object.keys(CACHE_MAX).forEach(k => { if (!CACHE[k] || typeof CACHE[k] !== 'object') CACHE[k] = {}; });
    return CACHE;
  };
  const saveCache = () => {
    try { localStorage.setItem(CACHE_LS, JSON.stringify(CACHE)); }
    catch (e) { try { CACHE.e = {}; localStorage.setItem(CACHE_LS, JSON.stringify(CACHE)); } catch (e2) { /* đầy bộ nhớ: bỏ qua */ } }
  };
  const hash = s => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + '.' + s.length.toString(36); };
  const cGet = (kind, key) => {
    const b = loadCache()[kind], c = b[key];
    if (!c) return null;
    if (Date.now() - c.t > CACHE_TTL) { delete b[key]; saveCache(); return null; }
    c.t = Date.now(); saveCache();
    return c.v;
  };
  const cPut = (kind, key, v) => {
    const b = loadCache()[kind];
    b[key] = { v, t: Date.now() };
    const ks = Object.keys(b);
    if (ks.length > CACHE_MAX[kind]) ks.sort((x, y) => b[x].t - b[y].t).slice(0, ks.length - CACHE_MAX[kind]).forEach(k => delete b[k]);
    saveCache();
  };
  AI.clearCache = () => { CACHE = { g: {}, e: {}, acc: {} }; saveCache(); };
  AI._cache = () => JSON.parse(JSON.stringify(loadCache()));

  const BARE = [
    [/\bim\b/g, 'i am'], [/\b(he|she|that|there|what|where|who)s\b/g, '$1 is'], [/\b(you|they)re\b/g, '$1 are'],
    [/\bisnt\b/g, 'is not'], [/\barent\b/g, 'are not'], [/\bdoesnt\b/g, 'does not'], [/\bdont\b/g, 'do not'], [/\bdidnt\b/g, 'did not'],
    [/\bcant\b/g, 'cannot'], [/\bcan not\b/g, 'cannot'], [/\bwont\b/g, 'will not'],
    [/\b(was|were|has|have|had|should|could|would|must)nt\b/g, '$1 not']
  ];
  AI.normAnswer = s => {
    let t = U.expand(s)
      .replace(/\b(was|were|has|have|had|should|could|would|must|need)n't\b/g, '$1 not').replace(/\blet's\b/g, 'let us')
      .replace(/[.,!?;:"()[\]…]+/g, ' ').replace(/\s+-+\s+|\s*[–—]+\s*/g, ' ');
    BARE.forEach(([re, to]) => { t = t.replace(re, to); });
    return t.replace(/\s+/g, ' ').trim();
  };
  AI.sameAnswer = (given, answers) => {
    const g = AI.normAnswer(given);
    return !!g && (Array.isArray(answers) ? answers : [answers]).some(a => a && AI.normAnswer(a) === g);
  };
  const viKey = it => hash(U.norm(it.vi || it.q || ''));
  const gradeKey = it => hash(U.norm(it.vi || it.q || '') + '|' + AI.normAnswer(it.given));
  const gradeCached = it => cGet('g', gradeKey(it));
  /* Nhớ một kết quả chấm của AI cho đề này. */
  AI.remember = (it, r) => {
    if (!it || !r || !it.given) return;
    cPut('g', gradeKey(it), { ok: !!r.ok, cat: r.cat, fixed: r.fixed || '', why: r.why || '' });
    const add = [];
    if (r.ok && (r.cat === 'ok' || r.cat === 'd')) add.push(it.given);
    if (r.fixed && (!r.ok || r.cat === 'c')) add.push(r.fixed);
    if (!add.length) return;
    const k = viKey(it), old = cGet('acc', k) || [];
    const list = old.concat(add.map(AI.normAnswer)).filter((x, i, a) => x && a.indexOf(x) === i).slice(-12);
    cPut('acc', k, list);
  };
  /* Chấm tại máy (không gọi AI) nếu được. extra: đáp án đúng khác (vd câu đã sửa trong Sổ lỗi).
     → { ok, cat, fixed, why, local: 'model'|'ai'|'cache' } hoặc null (cần AI chấm). */
  AI.localGrade = (it, given, extra = []) => {
    if (!it || !String(given || '').trim()) return null;
    const answers = (Array.isArray(it.a) ? it.a : [it.a]).concat(extra || []).filter(Boolean);
    if (AI.sameAnswer(given, answers)) return { ok: true, cat: 'ok', fixed: '', why: '', local: 'model' };
    const acc = cGet('acc', viKey(it));
    if (acc && acc.includes(AI.normAnswer(given))) return { ok: true, cat: 'ok', fixed: '', why: '', local: 'ai' };
    const c = gradeCached({ vi: it.vi || it.q, given });
    return c ? Object.assign({}, c, { local: 'cache' }) : null;
  };

  /* Giải thích thêm, có nhớ: cùng bài + cùng câu hỏi thì lấy lời giải thích cũ (không gọi AI). */
  AI.explain = async (ctx, question, onText, opts = {}) => {
    const key = hash(AI.provider() + '|' + ctx + '|' + String(question || '').trim().toLowerCase());
    const hit = cGet('e', key);
    if (hit) { if (onText) onText(hit); return hit; }
    const text = await AI.ask(AI.explainPrompt(ctx, question), onText, Object.assign({ task: 'explain' }, opts));
    const keep = AI.provider() !== 'gemini' || (A.Gemini.GOOD || []).includes(A.Gemini.lastModel);
    if (text && keep) cPut('e', key, String(text).slice(0, 4000));
    return text;
  };
  /* Số từ soạn thẻ mỗi lần gọi (views/words.js nên dùng: AI.WORD_BATCH). 20 từ vẫn vừa sức mẫu tốt, ít lượt hơn 12. */
  AI.WORD_BATCH = 20;

  /* ---------- Nghe ---------- */
  const LESSON_SPEC = `Return:
{"title": short English title, "title_vi": Vietnamese title, "intro_vi": one Vietnamese sentence describing the situation without giving answers,
"speakers": [{"name": first name, "gender": "f" or "m"}],
"vocab": 6–10 words or phrases the learner must know BEFORE listening, each {"w","vi","ipa"},
"lines": [{"sp": speaker name, "en": what they say (one or two sentences), "vi": Vietnamese translation, "link": "" or a short Vietnamese note about connected speech in this line, e.g. "want to → /ˈwɒnə/; send an email → /sen dən iːmeɪl/"}],
"qs": 4 multiple-choice questions in English, each {"q","q_vi": Vietnamese translation of the question,"opts": 3 options,"a": correct option text,"line": index of the line that has the evidence}. Include one detail trap (two similar numbers, times or names are said).
"dict": indexes of 2 short lines (5–9 words) that are good for dictation}`;
  const cleanLesson = raw => {
    if (!raw || !Array.isArray(raw.lines)) return { ok: false, err: 'không có lời bài nghe (lines)' };
    const lines = raw.lines.map(l => ({ sp: str(l && l.sp) || 'A', en: str(l && l.en), vi: str(l && l.vi), link: str(l && l.link) })).filter(l => l.en);
    if (lines.length < 2) return { ok: false, err: 'bài nghe quá ngắn' };
    const qs = (Array.isArray(raw.qs) ? raw.qs : []).map(q => {
      const m = AI.cleanMC({ q: '___ ' + str(q && q.q), opts: q && q.opts, a: q && q.a });
      return m ? { q: str(q.q), q_vi: str(q.q_vi), opts: m.opts, a: m.a, line: Number.isInteger(q.line) ? q.line : -1 } : null;
    }).filter(Boolean);
    const names = [...new Set(lines.map(l => l.sp))];
    const speakers = names.map(n => {
      const s = (Array.isArray(raw.speakers) ? raw.speakers : []).find(x => x && str(x.name) === n);
      return { name: n, gender: s && s.gender === 'm' ? 'm' : (s && s.gender === 'f' ? 'f' : '') };
    });
    const dict = (Array.isArray(raw.dict) ? raw.dict : []).map(Number).filter(i => Number.isInteger(i) && lines[i]).slice(0, 3);
    return {
      ok: true, data: {
        title: str(raw.title) || 'Listening', title_vi: str(raw.title_vi), intro_vi: str(raw.intro_vi), speakers,
        vocab: (Array.isArray(raw.vocab) ? raw.vocab : []).map(v => ({ w: str(v && v.w), vi: str(v && v.vi), ipa: str(v && v.ipa) })).filter(v => v.w),
        lines, qs, dict
      }
    };
  };
  AI.listening = async (kind, topic, size) => {
    const lens = { short: '6–8 lines, about 70 words', medium: '9–12 lines, about 120 words', long: '13–16 lines, about 180 words' };
    const prompt = `${AI.context()}

TASK: Write an original listening lesson. Type: ${kind.en}. Topic: ${topic.en}. Length: ${lens[size] || lens.short}.
The learner hears it read by a text-to-speech voice. Use natural spoken English with short sentences and common words. Names, numbers, times and prices are good listening details.

${LESSON_SPEC}

${JSON_ONLY}`;
    return AI.run({ title: 'Soạn bài nghe', prompt, task: 'listen', validate: cleanLesson });
  };
  AI.listeningFromText = async (text, title) => {
    const prompt = `${AI.context()}

TASK: The learner listens to a real recording (title: "${title || 'unknown'}") and pasted its transcript below. Build a lesson from it.
Keep the English lines EXACTLY as in the transcript (split into one line per speaker turn; if there are no speaker names use "A", "B"). Do not simplify the transcript. The questions and explanations must follow the learner rules.

TRANSCRIPT:
"""
${String(text).slice(0, 12000)}
"""

${LESSON_SPEC}

${JSON_ONLY}`;
    return AI.run({ title: 'Soạn bài từ lời bài nghe', prompt, task: 'listenText', validate: cleanLesson });
  };

  /* ---------- Giải thích thêm ---------- */
  AI.explainPrompt = (ctx, question) => `${AI.context()}

You are a kind English teacher for this learner. Answer in short, simple Vietnamese (at most 120 words). Use English only for examples, and only the allowed grammar.
CONTEXT (the exercise):
${ctx}

LEARNER'S QUESTION: ${question || 'Giải thích kỹ hơn vì sao đáp án đúng, và vì sao lựa chọn của tôi sai.'}`;
})(window.App);
