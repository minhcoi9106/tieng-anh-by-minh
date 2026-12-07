/* runner.js — Bộ chạy bài tập dùng chung cho Ôn tập, Ngữ pháp, Nghe, Sổ lỗi.
   Loại câu: 'mc' bấm chọn, 'type' gõ từ, 'write' viết câu (AI chấm), 'show' xem thẻ từ mới.
   Mỗi câu: { kind, q, opts, a, vi, why, hint, prompt, say, autoSay, skill, ref, card } */
window.App = window.App || {};
(function (A) {
  const { U, AI, Store } = A;
  const UI = A.UI = A.UI || {};

  /* Khung quy tắc tiếng Việt. */
  UI.rule = (u, { collapsed = false, title = true } = {}) => {
    if (!u) return '';
    const table = (u.table && u.table.length) ? `<div class="scroll"><table class="rt"><thead><tr>${u.table[0].map(c => `<th>${U.esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${u.table.slice(1).map(r => `<tr>${r.map(c => `<td>${U.esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    const ex = (u.ex || []).length ? `<ul class="ex">${u.ex.map(e => `<li><span class="en">${U.esc(e[0])}</span><span class="vi">${U.esc(e[1] || '')}</span></li>`).join('')}</ul>` : '';
    const tips = (u.tips || []).length ? `<ul class="tips">${u.tips.map(t => `<li>${U.esc(t)}</li>`).join('')}</ul>` : '';
    const body = `<p class="sum">${U.esc(u.sum || '')}</p>${table}${ex}${tips}`;
    const peek = collapsed && u.sum ? `<span class="rule-peek">${U.esc(u.sum)}</span>` : '';
    return `<details class="rule" ${collapsed ? '' : 'open'}><summary><span class="rule-t">${title ? 'Khung quy tắc: ' + U.esc(u.title) : 'Xem khung quy tắc'}${peek}</span></summary>${body}</details>`;
  };

  /* Biểu tượng SVG nhỏ (không dùng emoji). */
  const ICONS = {
    speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none"/>',
    play: '<path d="M7 5l12 7-12 7z"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>', stop: '<path d="M6 6h12v12H6z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none"/>', x: '<path d="M6 6l12 12M18 6L6 18" fill="none"/>',
    plus: '<path d="M12 5v14M5 12h14" fill="none"/>', search: '<circle cx="11" cy="11" r="6" fill="none"/><path d="M16 16l4 4" fill="none"/>',
    back: '<path d="M15 5l-7 7 7 7" fill="none"/>', next: '<path d="M9 5l7 7-7 7" fill="none"/>',
    flag: '<path d="M6 21V4h10l-2 4 2 4H6" fill="none"/>', copy: '<rect x="8" y="8" width="11" height="11" rx="2" fill="none"/><path d="M5 15V5h10" fill="none"/>'
  };
  UI.icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

  /* Nút loa đọc tiếng Anh. */
  UI.sayBtn = (text, label = 'Nghe') => `<button class="say" data-say="${U.esc(text)}" aria-label="${U.esc(label)}: ${U.esc(text)}">${UI.icon('speaker')}</button>`;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-say]');
    if (b) { e.preventDefault(); A.Speech.say(b.dataset.say); }
  });

  const R = A.Runner = {};
  /* opts: { el, title, items, rule, ruleCollapsed, onResult(item,res)->{requeue}, onFlag(item,note), onFinish(sum, el), canEasy } */
  R.run = opts => {
    const st = { queue: opts.items.slice(), i: 0, done: 0, ok: 0, wrong: [], started: Date.now(), flagged: 0, results: [] };
    const el = opts.el;
    Store.resetIdle();
    const total = () => st.queue.length;

    function header() {
      const pct = total() ? st.i / total() * 100 : 0;
      return `<div class="run-head"><button class="icon-btn" data-exit aria-label="Thoát">${UI.icon('x')}</button>
        <div class="grow"><div class="run-title">${U.esc(opts.title || '')}</div>${U.bar(pct)}</div>
        <span class="count">${Math.min(st.i + 1, total())}/${total()}</span></div>`;
    }

    function render() {
      if (st.i >= st.queue.length) return finish();
      const it = st.queue[st.i];
      /* Khung quy tắc: mở ở câu đầu mỗi vòng (Minh muốn thấy khung trên mỗi vòng); các câu sau thu gọn
         để câu hỏi không bị đẩy xuống trên điện thoại, nhưng vẫn hiện câu tóm tắt. Màn hình rộng: khung nằm bên phải, luôn mở. */
      const wide = window.matchMedia && window.matchMedia('(min-width: 1000px)').matches;
      const open = opts.ruleCollapsed ? st.ruleOpen === true : (wide || st.i === 0 || st.ruleOpen === true);
      const ruleHtml = opts.rule ? UI.rule(opts.rule, { collapsed: !open }) : '';
      el.innerHTML = `<div class="runner${opts.rule ? ' has-rule' : ''}">${header()}${ruleHtml}<div class="qcard" data-q></div></div>`;
      const det = el.querySelector('.runner > .rule');
      if (det) det.addEventListener('toggle', () => { if (st.i > 0 || opts.ruleCollapsed) st.ruleOpen = det.open; });
      el.querySelector('[data-exit]').onclick = exit;
      const box = el.querySelector('[data-q]');
      if (it.kind === 'show') return renderShow(box, it);
      renderQuestion(box, it);
      if (it.autoSay && it.say) setTimeout(() => A.Speech.say(it.say), 150);
    }

    async function exit() {
      if (st.done > 0 && st.i < st.queue.length) {
        const ok = await U.confirm('Dừng giữa chừng?', `Đã làm ${st.done} câu. Kết quả các câu đã làm vẫn được lưu.`, 'Dừng');
        if (!ok) return;
      }
      A.Speech.stop();
      finish(true);
    }

    function renderShow(box, it) {
      const c = it.card;
      box.innerHTML = `<p class="prompt">${U.esc(it.prompt || 'Từ mới')}</p>${UI.wordCard(c)}
        <div class="actions"><button class="btn primary" data-next autofocus>Đã xem, kiểm tra thử</button></div>`;
      box.querySelector('[data-next]').onclick = () => { st.i++; render(); };
      setTimeout(() => A.Speech.say(c.w), 200);
    }

    function renderQuestion(box, it) {
      const q = it.kind === 'write'
        ? `<p class="qvi">${U.esc(it.vi)}</p>`
        : (it.q ? `<p class="q">${U.blank(it.q)}</p>` : '');
      const sayB = it.say ? `<div class="row center">${UI.sayBtn(it.say)}<span class="muted small">Bấm loa để nghe lại</span></div>` : '';
      let input = '';
      if (it.kind === 'mc') {
        it._opts = it._opts || U.shuffle(it.opts);
        input = `<div class="opts">${it._opts.map((o, k) => `<button class="opt" data-o="${k}"><span class="key">${'ABCD'[k]}</span><span>${U.esc(o)}</span></button>`).join('')}</div>`;
      } else {
        const ph = it.kind === 'write' ? 'Gõ câu tiếng Anh…' : 'Gõ đáp án…';
        input = `<form class="typeform" data-f><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${ph}" aria-label="Câu trả lời" data-in>
          <button class="btn primary" type="submit">Kiểm tra</button></form>`;
      }
      const hint = it.hint ? `<details class="hint"><summary>Gợi ý</summary><p>${U.esc(it.hint)}</p></details>` : '';
      box.innerHTML = `${it.prompt ? `<p class="prompt">${U.esc(it.prompt)}</p>` : ''}${q}${sayB}${input}${hint}<div data-fb></div>`;
      const t0 = Date.now();
      let hinted = false;
      const h = box.querySelector('.hint'); if (h) h.addEventListener('toggle', () => { if (h.open) hinted = true; });
      if (it.kind === 'mc') {
        box.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
          const given = it._opts[+b.dataset.o];
          const ok = given === it.a;
          box.querySelectorAll('[data-o]').forEach(x => {
            x.disabled = true;
            const v = it._opts[+x.dataset.o];
            if (v === it.a) x.classList.add('right'); else if (x === b) x.classList.add('wrongpick');
          });
          done(box, it, { ok, given, grade: ok ? (hinted ? 2 : 3) : 1, ms: Date.now() - t0 });
        });
        box._keys = e => { const k = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase()); const b = box.querySelector(`[data-o="${k}"]`); if (b && !b.disabled) b.click(); };
      } else {
        const f = box.querySelector('[data-f]'), inp = box.querySelector('[data-in]');
        setTimeout(() => inp.focus(), 50);
        f.onsubmit = async e => {
          e.preventDefault();
          const given = inp.value.trim();
          if (!given) { inp.focus(); return; }
          inp.disabled = true; f.querySelector('button').disabled = true;
          const m = U.matchAnswer(given, it.a);
          if (m === 'exact') return done(box, it, { ok: true, given, grade: hinted ? 2 : 3, ms: Date.now() - t0 });
          /* Câu viết: sai một chữ cái có thể là lỗi ngữ pháp (work/works, a/an) → để AI chấm, không coi là "gần đúng". */
          if (it.kind === 'write') return gradeWrite(box, it, given, t0, { hinted });
          if (m === 'close') return done(box, it, { ok: true, close: true, given, grade: 2, ms: Date.now() - t0 });
          done(box, it, { ok: false, given, grade: 1, ms: Date.now() - t0 });
        };
      }
    }

    /* Chấm câu viết (luồng LƯỢT-AI). Thứ tự, để tiết kiệm lượt mà không giảm chất lượng:
       1. khớp đáp án mẫu sau chuẩn hoá / câu AI từng chấm đúng / câu đã sửa trong Sổ lỗi / kết quả cũ y hệt → không gọi AI;
       2. còn lại: mẫu tốt chấm ngay (Hydrogen → 3.8 Flash), không chờ gộp để Minh có phản hồi ngay;
       3. mẫu tốt hết lượt hoặc lỗi → Minh tự chấm theo đáp án mẫu (có nút "Chấm bằng mẫu nhẹ" / "Chấm lại" nếu hợp). */
    async function gradeWrite(box, it, given, t0, o = {}) {
      const fb = box.querySelector('[data-fb]');
      const extra = [];
      try { const c = it.ref && it.ref.type === 'card' && Store.card ? Store.card(it.ref.id) : null; if (c && c.fixedText) extra.push(c.fixedText); } catch (e) { /* */ }
      const loc = AI.localGrade ? AI.localGrade(it, given, extra) : null;
      const grade = r => (r.ok ? (r.cat === 'ok' && !o.hinted ? 3 : 2) : 1);
      if (loc) return done(box, it, { ok: loc.ok, given, grade: grade(loc), cat: loc.cat, fixed: loc.fixed, aiWhy: loc.why, local: loc.local, ms: Date.now() - t0 });
      let err = null;
      if (await AI.canAsk()) {
        fb.innerHTML = `<p class="muted">${U.esc(AI.name())} đang chấm câu của Minh…</p>`;
        try {
          const [r] = await AI.gradeWriting([{ vi: it.vi, a: it.a, given }], { quiet: true, light: !!o.light });
          return done(box, it, { ok: r.ok, given, grade: grade(r), cat: r.cat, fixed: r.fixed, aiWhy: r.why, light: !!o.light, ms: Date.now() - t0 });
        } catch (e) { err = e; if (e && e.code === 'cancelled') err = null; }
      }
      const G = A.Gemini;
      let why = '', more = '';
      if (err && err.code === 'quota' && err.good) {
        why = `Mẫu AI tốt đã hết lượt${err.until && G ? ', có lượt mới lúc ' + G.timeVi(err.until) : ''}. App không tự chấm bằng mẫu kém hơn.`;
        if (err.light) more = '<button class="btn ghost" data-light>Chấm bằng mẫu nhẹ</button>';
      } else if (err && ['busy', 'network', 'timeout', 'empty', 'bad_json', 'bad_shape'].includes(err.code)) {
        why = AI.errorVi(err);
        more = '<button class="btn ghost" data-regrade>Chấm lại</button>';
      } else if (err) why = AI.errorVi(err);
      fb.innerHTML = `<div class="fb">${why ? `<p class="muted small">${U.esc(why)}</p>` : ''}<p>Đáp án mẫu:</p><ul class="answers">${it.a.map(x => `<li>${U.esc(x)}</li>`).join('')}</ul>
        <p class="muted small">So với câu của Minh: <b>${U.esc(given)}</b>. Minh tự chấm:</p>
        <div class="row wrap"><button class="btn" data-self="0">Mình sai</button><button class="btn primary" data-self="1">Mình đúng ý</button>${more}</div></div>`;
      fb.querySelectorAll('[data-self]').forEach(b => b.onclick = () => {
        const ok = b.dataset.self === '1';
        done(box, it, { ok, given, grade: ok ? 2 : 1, self: true, ms: Date.now() - t0 });
      });
      const lb = fb.querySelector('[data-light]');
      if (lb) lb.onclick = () => gradeWrite(box, it, given, t0, Object.assign({}, o, { light: true }));
      const rb = fb.querySelector('[data-regrade]');
      if (rb) rb.onclick = () => gradeWrite(box, it, given, t0, o);
    }

    function done(box, it, res) {
      st.done++; if (res.ok) st.ok++; else st.wrong.push({ it, res });
      st.results.push({ it, res });
      const out = opts.onResult ? (opts.onResult(it, res) || {}) : {};
      if (out.requeue) {
        const copy = Object.assign({}, it, { _opts: null, _again: true });
        const pos = Math.min(st.queue.length, st.i + 1 + 3 + Math.floor(Math.random() * 2));
        st.queue.splice(pos, 0, copy);
      }
      feedback(box, it, res);
    }

    function feedback(box, it, res) {
      const fb = box.querySelector('[data-fb]');
      const right = Array.isArray(it.a) ? it.a[0] : it.a;
      const mark = res.ok ? `<div class="mark ok">${res.close ? 'Gần đúng, sai một chữ cái' : 'Đúng rồi!'}</div>` : `<div class="mark no">Chưa đúng</div>`;
      const fullEn = it.kind === 'mc' || it.kind === 'type' ? (it.q || '').replace(/_{2,}/, right) : '';
      const lines = [];
      if (!res.ok && it.kind !== 'mc') lines.push(`<p>Đáp án: <b class="ans">${U.esc(res.fixed || right)}</b></p>`);
      if (res.close) lines.push(`<p>Viết đúng: <b class="ans">${U.esc(right)}</b></p>`);
      if (it.kind === 'write' && res.ok && res.cat === 'c' && res.fixed) lines.push(`<p>Tự nhiên hơn: <b class="ans">${U.esc(res.fixed)}</b></p>`);
      if (it.kind === 'write' && it.a.length) lines.push(`<p class="muted small">Câu mẫu: ${it.a.slice(0, 2).map(U.esc).join(' / ')}</p>`);
      if (res.aiWhy) lines.push(`<p class="why">${U.esc(res.aiWhy)}</p>`);
      if (res.light) lines.push('<p class="muted small">Chấm bằng mẫu nhẹ (Minh đã chọn), có thể kém kỹ hơn.</p>');
      if (it.why && (!res.ok || it.kind !== 'show')) lines.push(`<p class="why">${U.esc(it.why)}</p>`);
      if (fullEn && it.showFull !== false) lines.push(`<p class="full">${U.esc(fullEn)} ${UI.sayBtn(fullEn)}</p>`);
      if (it.vi && it.kind !== 'write') lines.push(`<p class="vi">${U.esc(it.vi)}</p>`);
      if (it.extra) lines.push(it.extra);
      fb.innerHTML = `<div class="fb ${res.ok ? 'ok' : 'no'}">${mark}${lines.join('')}
        <div class="actions">
          <button class="btn primary" data-next>Tiếp</button>
          ${res.ok && opts.canEasy && it.ref && it.ref.type === 'card' ? '<button class="btn ghost" data-easy>Dễ quá</button>' : ''}
          <button class="btn ghost" data-ask>Hỏi thêm</button>
          ${it.flaggable !== false ? '<button class="btn ghost small" data-flag>Câu này sai?</button>' : ''}
        </div><div data-askbox></div></div>`;
      const next = () => { st.i++; document.removeEventListener('keydown', onKey); render(); };
      fb.querySelector('[data-next]').onclick = next;
      fb.querySelector('[data-next]').focus({ preventScroll: true });
      fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const easy = fb.querySelector('[data-easy]');
      if (easy) easy.onclick = () => { if (opts.onEasy) opts.onEasy(it); next(); };
      fb.querySelector('[data-ask]').onclick = () => askMore(fb.querySelector('[data-askbox]'), it, res);
      const fl = fb.querySelector('[data-flag]');
      if (fl) fl.onclick = async () => {
        const note = await flagModal(it);
        if (note == null) return;
        st.flagged++;
        if (!res.ok) { st.wrong = st.wrong.filter(w => w.it !== it); st.done--; }
        else { st.ok--; st.done--; }
        if (opts.onFlag) opts.onFlag(it, note, res);
        U.toast('Đã ghi lại. Câu này không tính điểm.');
        next();
      };
    }

    function onKey(e) {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      const box = el.querySelector('[data-q]');
      if (!box) return;
      if (box.querySelector('[data-next]') && e.key === 'Enter' && !e.target.closest('.modal')) { e.preventDefault(); box.querySelector('[data-next]').click(); return; }
      if (box._keys && !box.querySelector('[data-fb] .fb')) box._keys(e);
    }
    document.addEventListener('keydown', onKey);

    async function askMore(boxEl, it, res) {
      const ctx = [
        it.kind === 'write' ? `Translate into English: "${it.vi}". Model answers: ${it.a.join(' / ')}` : `Question: ${it.q}`,
        it.opts ? `Options: ${it.opts.join(' / ')}` : '',
        `Correct answer: ${Array.isArray(it.a) ? it.a.join(' / ') : it.a}`,
        `Learner answered: ${res.given || '(nothing)'} (${res.ok ? 'correct' : 'wrong'})`,
        it.why ? `Explanation shown: ${it.why}` : ''
      ].filter(Boolean).join('\n');
      boxEl.innerHTML = `<form class="ask"><input type="text" placeholder="Minh muốn hỏi gì? (bỏ trống: giải thích kỹ hơn)" data-qin aria-label="Câu hỏi">
        <button class="btn" type="submit">Hỏi</button></form><div class="answer" data-ans></div>`;
      const f = boxEl.querySelector('form'), out = boxEl.querySelector('[data-ans]');
      boxEl.querySelector('[data-qin]').focus();
      /* Hỏi thêm (luồng LƯỢT-AI): mẫu tốt; câu hỏi y hệt đã hỏi thì lấy lời giải thích cũ; mẫu tốt hết lượt thì hỏi Minh. */
      const ask = async light => {
        const question = boxEl.querySelector('[data-qin]').value.trim();
        const prompt = AI.explainPrompt(ctx, question);
        if (!(await AI.canAsk())) {
          out.innerHTML = `<p class="muted small">Đang dùng chế độ AI khác: bấm để sao chép câu hỏi, dán vào AI đang dùng.</p><button class="btn" data-cp>Sao chép câu hỏi</button>`;
          out.querySelector('[data-cp]').onclick = async ev => { ev.target.textContent = (await U.copy(prompt)) ? 'Đã sao chép ✓' : 'Không sao chép được'; };
          return;
        }
        out.textContent = AI.name() + ' đang trả lời…';
        try {
          const onText = t => { out.textContent = t; };
          const onWait = ms => { out.textContent = `Mẫu tốt đang nghỉ theo phút, đợi khoảng ${Math.max(1, Math.ceil(ms / 1000))} giây…`; };
          if (AI.explain) await AI.explain(ctx, question, onText, { light: !!light, onWait }); else await AI.ask(prompt, onText);
        } catch (err) {
          if (err && err.code === 'quota' && err.good) {
            out.innerHTML = `<p class="muted small">${U.esc(AI.errorVi(err))} App không tự trả lời bằng mẫu kém hơn.</p>${err.light ? '<button class="btn ghost small" data-light>Hỏi bằng mẫu nhẹ</button>' : ''}`;
            const lb = out.querySelector('[data-light]'); if (lb) lb.onclick = () => ask(true);
            return;
          }
          out.textContent = err && (err.code === 'rate_limited' || err.code === 'quota') ? AI.name() + ' đang hết lượt, thử lại sau.' : (AI.provider() === 'gemini' ? AI.errorVi(err) : 'Chưa hỏi được, thử lại sau.');
        }
      };
      f.onsubmit = e => { e.preventDefault(); ask(false); };
    }

    function flagModal(it) {
      return U.modal({
        title: 'Câu này sai ở đâu?',
        html: `<p class="muted small">Ví dụ: "có hai đáp án đúng", "dùng thì quá khứ chưa học", "đáp án sai". App sẽ nhắc AI tránh lỗi này.</p>
          <textarea rows="3" data-note autofocus></textarea>`,
        actions: [{ label: 'Thôi', value: null }, { label: 'Ghi lại', value: 'ok', kind: 'primary', onClick: w => { it._note = w.querySelector('[data-note]').value.trim() || 'câu hỏi sai'; } }]
      }).then(v => v === 'ok' ? it._note : null);
    }

    function finish(early = false) {
      document.removeEventListener('keydown', onKey);
      const sum = { n: st.done, k: st.ok, wrong: st.wrong, results: st.results, sec: Math.round((Date.now() - st.started) / 1000), early, flagged: st.flagged };
      if (opts.onFinish) opts.onFinish(sum, el);
    }

    render();
    return st;
  };

  /* Màn kết quả dùng chung. buttons: [{label, kind, onClick}] */
  R.summary = (el, sum, { title = 'Xong rồi!', note = '', buttons = [] } = {}) => {
    const pct = sum.n ? Math.round(sum.k / sum.n * 100) : 0;
    el.innerHTML = `<div class="summary">
      <h2 class="hand">${U.esc(title)}</h2>
      <div class="score"><b>${sum.k}</b><span>/${sum.n}</span></div>
      <p class="muted">${pct}% đúng · ${Math.max(1, U.mins(sum.sec))} phút</p>
      ${note ? `<p class="note">${note}</p>` : ''}
      ${sum.wrong.length ? `<h3>Câu sai, đã vào Sổ lỗi</h3><ul class="wronglist">${sum.wrong.map(w => {
        const it = w.it, right = Array.isArray(it.a) ? it.a[0] : it.a;
        const q = it.kind === 'write' ? it.vi : (it.q || it.prompt || '');
        return `<li><span class="q">${U.blank(q)}</span><span>Minh chọn: <s>${U.esc(w.res.given || '—')}</s> → <b>${U.esc(w.res.fixed || right)}</b></span></li>`;
      }).join('')}</ul>` : ''}
      <div class="actions">${buttons.map((b, i) => `<button class="btn ${b.kind || ''}" data-b="${i}">${U.esc(b.label)}</button>`).join('')}</div></div>`;
    el.querySelectorAll('[data-b]').forEach(b => b.onclick = () => buttons[+b.dataset.b].onClick());
  };

  /* Thẻ từ đầy đủ (dùng khi học từ mới và xem chi tiết). */
  UI.wordCard = c => `<div class="wcard">
    <div class="whead"><span class="w">${U.esc(c.w)}</span>${UI.sayBtn(c.w)}<span class="pos">${U.esc(c.pos || '')}</span><span class="ipa">${U.esc(c.ipa || '')}</span></div>
    <p class="wvi">${U.esc(c.vi || '')}</p>
    ${(c.col || []).length ? `<div class="wsec"><h4>Hay đi với</h4><ul>${c.col.map(x => `<li><span class="en">${U.esc(x.en)}</span> ${UI.sayBtn(x.en)} <span class="vi">${U.esc(x.vi)}</span></li>`).join('')}</ul></div>` : ''}
    ${(c.ex || []).length ? `<div class="wsec"><h4>Câu mẫu</h4><ul>${c.ex.map(x => `<li><span class="en">${U.esc(x.en)}</span> ${UI.sayBtn(x.en)}<br><span class="vi">${U.esc(x.vi)}</span></li>`).join('')}</ul></div>` : ''}
    ${(c.fam || []).length ? `<div class="wsec"><h4>Cùng họ</h4><p>${c.fam.map(f => `<b>${U.esc(f.w)}</b> <span class="muted">(${U.esc(f.pos)})</span> ${U.esc(f.vi)}`).join(' · ')}</p></div>` : ''}
    ${c.note ? `<p class="wnote">${U.esc(c.note)}</p>` : ''}
  </div>`;
})(window.App);
