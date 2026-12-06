/* listen.js — Phần Nghe.
   #listen        : soạn bài nghe mới (AI), soạn từ lời bài thật (British Council, VOA…), thư viện, nhật ký nghe.
   #lesson-<id>   : học một bài theo 6 bước: từ trước khi nghe → nghe lần 1 → câu hỏi → lời và dịch → chép chính tả → kết quả. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, AI, Speech, D, Runner, UI } = A;
  A.Views = A.Views || {};

  const BC_URL = 'https://learnenglish.britishcouncil.org/free-resources/listening/a1';
  const VOA_URL = 'https://learningenglish.voanews.com/p/5644.html';
  const SIZES = [{ id: 'short', vi: 'Ngắn' }, { id: 'medium', vi: 'Vừa' }, { id: 'long', vi: 'Dài' }];
  const STEPS = ['Từ trước khi nghe', 'Nghe lần 1', 'Câu hỏi', 'Lời và dịch', 'Chép chính tả', 'Kết quả'];
  const RATES = [0.7, 0.8, 0.9, 1.0];
  const form = { kind: 'dialog', topic: 'any', size: 'short' };

  const safeUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
  const dayOf = t => U.viDate(U.dayKey(new Date(t || Date.now())));
  const fail = e => { if (!e || e.code !== 'cancelled') U.toast('Chưa soạn được bài' + (e && (e.message || e.code) ? ': ' + (e.message || e.code) : '.'), 'warn'); };
  const best = it => (it.runs || []).reduce((b, r) => (!b || (r.k / (r.n || 1)) > (b.k / (b.n || 1)) ? r : b), null);
  const listenItems = () => Store.libItems().filter(i => i.type === 'listen');

  /* ---------- âm thanh: chỉ một phiên bài nghe tại một lúc ---------- */
  let sess = null;
  if (Speech.onState) Speech.onState(st => { if (sess && sess.onState) sess.onState(st); });
  window.addEventListener('hashchange', () => {
    if (sess && location.hash !== '#lesson-' + sess.id) { stopAudio(); sess.cleanup(); sess = null; }
  });
  function stopAudio() {
    try { Speech.stop(); } catch (e) { /* bỏ qua */ }
    if (sess) { sess.endPlay(); sess.pstate = 'idle'; if (sess.onState) sess.onState('idle'); }
  }

  /* =====================================================================
     #listen
     ===================================================================== */
  A.Views.listen = {
    title: 'Nghe',
    async render(el) {
      el.innerHTML = `<div class="page v-listen">
        <div class="page-head"><h1 class="hand">Nghe</h1>
          <p class="sub">Đọc bảng từ trước, nghe không nhìn chữ, rồi xem lời và dịch từng câu.</p></div>
        <section class="section card" data-new></section>
        <section class="section card" data-paste></section>
        <section class="section" data-lib><h2>Bài đã soạn</h2><p class="muted">Đang tải…</p></section>
        <section class="section" data-log><h2>Nhật ký nghe</h2><p class="muted">Đang tải…</p></section>
      </div>`;
      renderNew(el.querySelector('[data-new]'));
      renderPaste(el.querySelector('[data-paste]'));
      try { await Store.loadLib(); } catch (e) { /* vẫn hiện phần còn lại */ }
      if (!el.querySelector('.v-listen')) return; // đã chuyển màn khác
      renderLib(el.querySelector('[data-lib]'));
      renderLog(el.querySelector('[data-log]'));
    }
  };

  function renderNew(box) {
    const segBtn = (key, v, label) => `<button type="button" class="${form[key] === v ? 'on' : ''}" aria-pressed="${form[key] === v}" data-${key}="${U.esc(v)}">${U.esc(label)}</button>`;
    box.innerHTML = `<h2>Bài nghe mới</h2>
      <p class="muted small">${U.esc(AI.name ? AI.name() : 'AI')} viết bài vừa sức Minh, chỉ dùng ngữ pháp đã học, rồi đọc bằng ${voiceName()}.</p>
      <div class="field"><label>Dạng bài</label><div class="seg wrap">${C.LISTEN_KINDS.map(k => segBtn('kind', k.id, k.vi)).join('')}</div></div>
      <div class="field"><label>Chủ đề</label><div class="chips">
        <button type="button" class="chip ${form.topic === 'any' ? 'on' : ''}" aria-pressed="${form.topic === 'any'}" data-topic="any">Ngẫu nhiên</button>
        ${C.TOPICS.map(t => `<button type="button" class="chip ${form.topic === t.id ? 'on' : ''}" aria-pressed="${form.topic === t.id}" data-topic="${U.esc(t.id)}">${U.esc(t.vi)}</button>`).join('')}</div></div>
      <div class="field"><label>Độ dài</label><div class="seg">${SIZES.map(s => segBtn('size', s.id, s.vi)).join('')}</div></div>
      <button class="btn primary block" data-make>${UI.icon('plus')} Soạn bài nghe</button>`;
    box.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      for (const key of ['kind', 'topic', 'size']) {
        if (b.dataset[key] != null) { form[key] = b.dataset[key]; renderNew(box); return; }
      }
      if (b.hasAttribute('data-make')) {
        const kind = C.LISTEN_KINDS.find(k => k.id === form.kind) || C.LISTEN_KINDS[0];
        const topic = form.topic === 'any' ? U.pick(C.TOPICS, 1)[0] : (C.TOPICS.find(t => t.id === form.topic) || C.TOPICS[0]);
        b.disabled = true;
        try {
          const lesson = await AI.listening(kind, topic, form.size);
          const item = Store.putLib(Object.assign({ type: 'listen', src: 'ai', kind: kind.id, topic: topic.id, size: form.size, runs: [] }, lesson));
          A.go('#lesson-' + item.id);
        } catch (err) { fail(err); } finally { b.disabled = false; }
      }
    };
  }

  function renderPaste(box) {
    box.innerHTML = `<h2>Luyện bằng bài thật (British Council, VOA…)</h2>
      <ol class="guide small">
        <li>Mở bài nghe trên <a href="${BC_URL}" target="_blank" rel="noopener">British Council A1</a> hoặc <a href="${VOA_URL}" target="_blank" rel="noopener">VOA Let's Learn English</a>.</li>
        <li>Mở thẻ <b>Transcript</b>, chọn hết lời bài, sao chép.</li>
        <li>Dán vào ô dưới rồi bấm nút. App làm bảng từ, câu hỏi và dịch từng câu. Minh nghe bằng bài gốc.</li></ol>
      <div class="field"><label for="lp-title">Tên bài</label><input id="lp-title" type="text" placeholder="Ví dụ: A voicemail message" autocomplete="off"></div>
      <div class="field"><label for="lp-url">Link bài (https://…)</label><input id="lp-url" type="url" inputmode="url" placeholder="https://learnenglish.britishcouncil.org/…" autocomplete="off"></div>
      <div class="field"><label for="lp-text">Lời bài (transcript)</label><textarea id="lp-text" rows="6" placeholder="Dán lời bài vào đây"></textarea></div>
      <p class="err" data-err></p>
      <button class="btn primary block" data-go>Soạn bài từ lời bài nghe</button>`;
    box.querySelector('[data-go]').onclick = async e => {
      const b = e.currentTarget, err = box.querySelector('[data-err]');
      const title = box.querySelector('#lp-title').value.trim();
      const urlRaw = box.querySelector('#lp-url').value.trim();
      const text = box.querySelector('#lp-text').value.trim();
      err.textContent = '';
      if (urlRaw && !safeUrl(urlRaw)) { err.textContent = 'Link phải bắt đầu bằng https://'; return; }
      if (text.length < 40) { err.textContent = 'Hãy dán lời bài (transcript) vào ô trên.'; return; }
      b.disabled = true;
      try {
        const lesson = await AI.listeningFromText(text, title);
        if (title) lesson.title = title;
        const item = Store.putLib(Object.assign({ type: 'listen', src: 'paste', url: safeUrl(urlRaw), runs: [] }, lesson));
        A.go('#lesson-' + item.id);
      } catch (er) { fail(er); } finally { b.disabled = false; }
    };
  }

  function renderLib(box) {
    const items = listenItems();
    if (!items.length) {
      box.innerHTML = `<h2>Bài đã soạn</h2><div class="empty"><p>Chưa có bài nghe nào. Soạn bài đầu tiên ở trên nhé.</p></div>`;
      return;
    }
    box.innerHTML = `<h2>Bài đã soạn</h2><ul class="list">${items.map(it => {
      const b = best(it);
      return `<li><a class="li" href="#lesson-${U.esc(it.id)}">
        <div class="grow"><b class="en">${U.esc(it.title)}</b>
          <div class="small muted">${it.title_vi ? U.esc(it.title_vi) + ' · ' : ''}${dayOf(it.created)}</div></div>
        <span class="tag">${it.src === 'paste' ? 'Bài thật' : 'AI soạn'}</span>
        <span class="lscore ${b ? '' : 'none'}">${b ? `${b.k}/${b.n}` : 'Chưa làm'}</span></a></li>`;
    }).join('')}</ul>`;
  }

  function renderLog(box) {
    const P = Store.P();
    const rows = [];
    for (const it of listenItems()) for (const r of (it.runs || [])) {
      rows.push({ d: r.d, title: it.title, task: it.src === 'paste' ? 'Bài thật, trong app' : 'AI soạn, trong app', s1: r.n ? `${r.k}/${r.n}` : '—', s2: r.dn ? `chép ${r.dk}/${r.dn}` : '—', note: '' });
    }
    for (const e of (P.extLog || [])) rows.push({ d: e.d, title: e.title, task: e.task || 'Ngoài app', s1: e.s1 || '—', s2: e.s2 || '—', note: e.note || '' });
    rows.sort((a, b) => String(b.d || '').localeCompare(String(a.d || '')));
    const shown = rows.slice(0, 60);
    box.innerHTML = `<div class="section-head"><h2>Nhật ký nghe</h2></div>
      ${shown.length ? `<div class="scroll"><table class="loglist"><thead><tr><th>Ngày</th><th>Bài</th><th>Lần 1</th><th>Lần 2</th><th>Chỗ không nghe ra</th></tr></thead><tbody>
        ${shown.map(r => `<tr><td data-l="Ngày">${r.d ? U.esc(U.viShort(r.d)) : '—'}</td><td data-l="Bài"><span class="en">${U.esc(r.title)}</span><br><span class="small muted">${U.esc(r.task)}</span></td>
          <td data-l="Lần 1" class="num">${U.esc(r.s1)}</td><td data-l="Lần 2" class="num">${U.esc(r.s2)}</td><td data-l="Ghi chú">${U.esc(r.note)}</td></tr>`).join('')}
      </tbody></table></div>${rows.length > shown.length ? `<p class="small muted">Đang hiện ${shown.length} dòng gần nhất.</p>` : ''}`
        : '<div class="empty"><p>Chưa có dòng nào.</p></div>'}
      <details class="addext card"><summary>Ghi bài nghe ngoài app (YouTube, British Council…)</summary>
        <form data-ext>
          <div class="field"><label for="le-title">Tên bài</label><input id="le-title" type="text" required autocomplete="off"></div>
          <div class="grid two">
            <div class="field"><label for="le-s1">Lần 1 đúng</label><input id="le-s1" type="text" placeholder="ví dụ 2/4" autocomplete="off"></div>
            <div class="field"><label for="le-s2">Lần 2 đúng</label><input id="le-s2" type="text" placeholder="ví dụ 3/4" autocomplete="off"></div>
          </div>
          <div class="field"><label for="le-note">Chỗ không nghe ra</label><input id="le-note" type="text" autocomplete="off"></div>
          <button class="btn primary" type="submit">Lưu vào nhật ký</button>
        </form></details>`;
    box.querySelector('[data-ext]').onsubmit = e => {
      e.preventDefault();
      const f = e.currentTarget;
      const title = f.querySelector('#le-title').value.trim();
      if (!title) { f.querySelector('#le-title').focus(); return; }
      P.extLog = (P.extLog || []).concat([{ d: U.dayKey(), title, task: 'Ngoài app', s1: f.querySelector('#le-s1').value.trim(), s2: f.querySelector('#le-s2').value.trim(), note: f.querySelector('#le-note').value.trim() }]);
      Store.saveProfile();
      U.toast('Đã ghi vào nhật ký nghe.');
      renderLog(box);
    };
  }

  /* =====================================================================
     #lesson-<id>
     ===================================================================== */
  A.Views.lesson = {
    title: 'Bài nghe',
    async render(el, id) {
      el.innerHTML = '<div class="page v-lesson"><p class="muted">Đang mở bài…</p></div>';
      try { await Store.loadLib(); } catch (e) { /* xử lý bên dưới */ }
      const L = Store.S.lib[id];
      if (!L) {
        el.innerHTML = `<div class="page v-lesson"><div class="empty"><p>Không tìm thấy bài nghe này.</p><a class="btn" href="#listen">Về trang Nghe</a></div></div>`;
        return;
      }
      if (A.focusMode) A.focusMode(true);
      stopAudio();
      sess = makeSession(L, el);
      /* Giọng Gemini: tạo âm thanh ngay khi mở bài (bài thật thì chỉ tạo khi bấm nghe, đỡ tốn lượt). */
      if (L.src !== 'paste' && Speech.prepare) Speech.prepare(sess.lines, sess.vmap).catch(() => { });
      sess.go(0);
    }
  };
  const voiceName = () => { const e = Speech.engine ? Speech.engine() : (Speech.isClaude() ? 'claude' : 'browser'); return e === 'claude' ? 'giọng Claude' : e === 'gemini' ? 'giọng Gemini' : 'giọng máy'; };
  const PREP_MSG = 'Đang tạo giọng đọc… lần đầu mất khoảng 10–30 giây.';

  function makeSession(L, el) {
    const lines = (L.lines || []).filter(l => l && l.en);
    const speakers = (L.speakers && L.speakers.length) ? L.speakers : [...new Set(lines.map(l => l.sp))].map(n => ({ name: n, gender: '' }));
    const vmap = Speech.voiceMap(speakers);
    const S = {
      id: L.id, L, lines, vmap, step: 0, max: 0, q: null, dict: {}, saved: false, plays: 0,
      playT: 0, pstate: 'idle', showVi: true, onState: null
    };
    S.rate = () => { const r = +Store.set().rate || 0.9; return RATES.reduce((b, x) => Math.abs(x - r) < Math.abs(b - r) ? x : b, RATES[2]); };
    S.endPlay = () => { if (S.playT) { Store.logTime((Date.now() - S.playT) / 1000); S.playT = 0; } };
    /* Bộ chạy câu hỏi gắn phím tắt vào trang: xóa nội dung cũ để phím không bấm nhầm vào câu đã rời. */
    S.cleanup = () => { if (S.runEl) { S.runEl.innerHTML = ''; S.runEl = null; } };
    S.go = i => {
      stopAudio();
      S.cleanup();
      S.step = U.clamp(i, 0, STEPS.length - 1); S.max = Math.max(S.max, S.step);
      S.onState = null;
      frame();
      window.scrollTo({ top: 0 });
    };

    function frame() {
      el.innerHTML = `<div class="page v-lesson">
        <div class="lhead"><a class="icon-btn" href="#listen" aria-label="Thoát về trang Nghe">${UI.icon('back')}</a>
          <div class="grow"><div class="ltitle en">${U.esc(L.title)}</div>${L.title_vi ? `<div class="small muted">${U.esc(L.title_vi)}</div>` : ''}</div>
          ${L.src === 'paste' ? '<span class="tag">Bài thật</span>' : ''}</div>
        <ol class="lsteps" aria-label="Các bước">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}" class="${i === S.step ? 'on' : ''} ${i < S.step ? 'past' : ''}" ${i <= S.max ? '' : 'disabled'} ${i === S.step ? 'aria-current="step"' : ''}>
          <span class="n">${i + 1}</span><span class="t">${U.esc(s)}</span></button></li>`).join('')}</ol>
        <h2 class="steptitle">${S.step + 1}. ${U.esc(STEPS[S.step])}</h2>
        <div class="stepbody" data-body></div>
        <div class="stepnav" data-nav></div></div>`;
      el.querySelectorAll('[data-step]').forEach(b => b.onclick = () => S.go(+b.dataset.step));
      const body = el.querySelector('[data-body]');
      [step0, step1, step2, step3, step4, step5][S.step](body);
      nav(el.querySelector('[data-nav]'));
    }

    function nav(box) {
      if (S.step === STEPS.length - 1) { box.innerHTML = ''; return; }
      const nextLabel = S.step === 2 && !S.q && (L.qs || []).length ? 'Bỏ qua câu hỏi' : 'Tiếp: ' + STEPS[S.step + 1];
      box.innerHTML = `${S.step > 0 ? `<button class="btn ghost" data-back>${UI.icon('back')} Quay lại</button>` : '<span></span>'}
        <button class="btn ${S.step === 2 && !S.q && (L.qs || []).length ? 'ghost' : 'primary'}" data-next>${U.esc(nextLabel)} ${UI.icon('next')}</button>`;
      const back = box.querySelector('[data-back]'); if (back) back.onclick = () => S.go(S.step - 1);
      box.querySelector('[data-next]').onclick = () => S.go(S.step + 1);
    }

    /* Trình phát dùng chung: đọc cả bài, onLine(i) báo câu đang đọc. */
    function bindPlayer(root, { label, onLine, onDone }) {
      const play = root.querySelector('[data-play]'), stop = root.querySelector('[data-stop]');
      if (!play) return;
      if (!Speech.available()) {
        play.disabled = true;
        if (stop) stop.disabled = true;
        return;
      }
      const nowEl = root.querySelector('[data-now]');
      const setUI = st => {
        S.pstate = st;
        play.innerHTML = st === 'speaking' ? `${UI.icon('pause')} <span>Tạm dừng</span>` : st === 'paused' ? `${UI.icon('play')} <span>Nghe tiếp</span>`
          : st === 'loading' ? `<span class="spin" aria-hidden="true"></span> <span>Đang tạo giọng đọc…</span>` : `${UI.icon('play')} <span>${U.esc(label)}</span>`;
        play.setAttribute('aria-busy', String(st === 'loading'));
        root.classList.toggle('playing', st === 'speaking');
        root.classList.toggle('loading', st === 'loading');
        if (nowEl && st === 'loading') nowEl.textContent = PREP_MSG;
      };
      S.onState = st => { if (st === 'paused' || ((st === 'speaking' || st === 'loading') && S.pstate !== 'idle')) setUI(st); };
      setUI('idle');
      /* Âm thanh Gemini còn đang tạo nền: báo cho Minh biết, xong thì đổi lời nhắn. */
      if (nowEl && Speech.lessonStatus && Speech.lessonStatus(lines, vmap) === 'loading') {
        const before = nowEl.textContent;
        nowEl.textContent = PREP_MSG;
        Speech.prepare(lines, vmap).then(() => { if (nowEl.isConnected && nowEl.textContent === PREP_MSG && S.pstate === 'idle') nowEl.textContent = before || 'Giọng đọc đã sẵn sàng.'; })
          .catch(() => { if (nowEl.isConnected && nowEl.textContent === PREP_MSG) nowEl.textContent = 'Chưa tạo được giọng Gemini. Bấm Nghe để thử lại (nếu vẫn lỗi, app đọc bằng giọng máy).'; });
      }
      play.onclick = async () => {
        if (S.pstate === 'loading') return;
        if (S.pstate === 'speaking') { Speech.pause(); setUI('paused'); return; }
        if (S.pstate === 'paused') { Speech.resume(); setUI('speaking'); return; }
        setUI(Speech.lessonStatus && Speech.engine() === 'gemini' && Speech.lessonStatus(lines, vmap) !== 'ready' ? 'loading' : 'speaking');
        S.playT = Date.now(); Store.resetIdle();
        const ok = await Speech.sayLines(lines, vmap, i => { if (onLine) onLine(i); }, { rate: S.rate() });
        S.endPlay();
        if (!root.isConnected) return;
        setUI('idle');
        if (ok) { S.plays++; if (onDone) onDone(); }
      };
      if (stop) stop.onclick = () => { stopAudio(); setUI('idle'); if (onLine) onLine(-1); };
    }

    function rateSeg() {
      const cur = S.rate();
      return `<div class="field"><label>Tốc độ đọc</label><div class="seg" data-rate>${RATES.map(r => `<button type="button" class="${r === cur ? 'on' : ''}" aria-pressed="${r === cur}" data-r="${r}">${r === 1 ? 'Bình thường' : r.toString().replace('.', ',')}</button>`).join('')}</div></div>`;
    }
    function bindRate(root) {
      root.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
        Store.set().rate = +b.dataset.r; Store.saveProfile();
        root.querySelectorAll('[data-r]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      });
    }
    const noAudio = () => Speech.available() ? '' : '<p class="notice">Máy này không đọc được tiếng Anh thành tiếng. Hãy đọc lời bài ở bước 4.</p>';

    /* ----- Bước 1: từ trước khi nghe ----- */
    function step0(body) {
      const vocab = L.vocab || [];
      body.innerHTML = `${L.intro_vi ? `<p class="intro">${U.esc(L.intro_vi)}</p>` : ''}
        <p class="muted small">Đọc to từng từ, bấm loa để nghe. Nhớ nghĩa rồi mới nghe bài.</p>
        ${vocab.length ? `<div class="scroll"><table class="vocab"><thead><tr><th>Từ</th><th>Phát âm</th><th>Nghĩa</th></tr></thead><tbody>
          ${vocab.map(v => `<tr><td data-l="Từ"><span class="en">${U.esc(v.w)}</span> ${UI.sayBtn(v.w)}</td><td data-l="Phát âm" class="ipa">${U.esc(v.ipa || '')}</td><td data-l="Nghĩa">${U.esc(v.vi)}</td></tr>`).join('')}
        </tbody></table></div>
        <button class="btn" data-add>${UI.icon('plus')} Thêm các từ này vào Từ vựng</button>` : '<div class="empty"><p>Bài này không có bảng từ.</p></div>'}`;
      const add = body.querySelector('[data-add]');
      if (add) add.onclick = () => {
        let n = 0;
        for (const v of vocab) {
          if (!v.w || D.findWord(v.w)) continue;
          D.addWord({ w: v.w, hint: v.vi, vi: v.vi, ipa: v.ipa || '', ready: false, src: 'Bài nghe' });
          n++;
        }
        U.toast(n ? `Đã thêm ${n} từ. Vào Từ vựng bấm "Soạn thẻ" để AI làm câu mẫu.` : 'Các từ này đã có trong Từ vựng.');
        add.disabled = true;
      };
    }

    /* ----- Bước 2: nghe lần 1 (không nhìn chữ) ----- */
    function step1(body) {
      const url = safeUrl(L.url);
      const paste = L.src === 'paste';
      body.innerHTML = `${paste && url ? `<div class="card tint origin"><p>Nghe bằng bài gốc, giọng thật:</p>
          <a class="btn primary" href="${U.esc(url)}" target="_blank" rel="noopener">Mở bài gốc để nghe</a>
          <p class="small muted">Nghe xong quay lại đây. Nếu không mở được, nghe ${voiceName()} đọc lời ở dưới.</p></div>` : ''}
        ${noAudio()}
        <div class="player card" data-player>
          <div class="pbtns"><button class="btn primary big" data-play></button>
            <button class="icon-btn" data-stop aria-label="Dừng">${UI.icon('stop')}</button></div>
          <div class="now" data-now aria-live="polite">${paste ? `Bấm để nghe ${voiceName()} đọc lời bài.` : 'Bấm Nghe để bắt đầu.'}</div>
          ${rateSeg()}
        </div>
        <ul class="tips small">
          <li>Lần 1: chỉ nghe, chưa nhìn chữ.</li>
          <li>Cố bắt từ chính: tên, số, giờ, giá.</li>
          <li>Nghe xong, kể lại ý chính bằng tiếng Việt trong đầu.</li></ul>
        <p class="small">Đã nghe: <b data-plays>${S.plays}</b> lần</p>`;
      const player = body.querySelector('[data-player]'), now = body.querySelector('[data-now]');
      bindRate(player);
      bindPlayer(player, {
        label: paste ? `Nghe ${voiceName()} đọc lời` : 'Nghe',
        onLine: i => { now.textContent = i < 0 ? 'Đã dừng.' : `Người nói: ${lines[i].sp} · Câu ${i + 1}/${lines.length}`; },
        onDone: () => { now.textContent = 'Nghe xong. Bấm "Tiếp" để làm câu hỏi, hoặc nghe lại một lần nữa.'; body.querySelector('[data-plays]').textContent = S.plays; }
      });
    }

    /* ----- Bước 3: câu hỏi ----- */
    function step2(body) {
      const qs = L.qs || [];
      body.innerHTML = `<div class="replay" data-player>
          <button class="btn small" data-play></button>
          <button class="icon-btn" data-stop aria-label="Dừng">${UI.icon('stop')}</button>
          <span class="small muted" data-now aria-live="polite"></span></div>
        <div data-run></div>`;
      const player = body.querySelector('[data-player]'), now = body.querySelector('[data-now]');
      bindPlayer(player, { label: 'Nghe lại', onLine: i => { now.textContent = i < 0 ? '' : `Câu ${i + 1}/${lines.length}`; }, onDone: () => { now.textContent = ''; } });
      const run = body.querySelector('[data-run]');
      S.runEl = run;
      if (!qs.length) { run.innerHTML = '<div class="empty"><p>Bài này không có câu hỏi. Bấm "Tiếp" để xem lời và dịch.</p></div>'; return; }
      if (S.q) {
        run.innerHTML = `<div class="card done"><p>Đã làm câu hỏi: <b class="big">${S.q.k}/${S.q.n}</b></p>
          <button class="btn" data-redo>Làm lại câu hỏi</button></div>`;
        run.querySelector('[data-redo]').onclick = () => { S.q = null; step2(body); nav(el.querySelector('[data-nav]')); };
        return;
      }
      const created = new Map();
      const items = qs.map((q, i) => {
        const ln = lines[q.line];
        return {
          kind: 'mc', prompt: `Câu ${i + 1}/${qs.length}: chọn đáp án đúng`, q: q.q, opts: q.opts, a: q.a,
          hint: q.q_vi ? 'Dịch câu hỏi: ' + q.q_vi : '', vi: '', showFull: false, skill: 'l',
          why: ln ? `Bằng chứng: "${ln.en}" (${ln.vi})` : '', ref: { type: 'lesson', id: L.id, qi: i }
        };
      });
      Runner.run({
        el: run, title: 'Câu hỏi bài nghe', items,
        onResult: (it, res) => {
          Store.logAnswer('l', res.ok);
          if (!res.ok) {
            const before = D.mistakes().length;
            const card = D.addMistake(it, res, { src: 'Nghe: ' + L.title });
            if (D.mistakes().length > before) created.set(it, card.id);
          }
        },
        onFlag: (it, note) => {
          D.noteAI('Bài nghe: ' + note);
          const id = created.get(it); if (id) { Store.delCard(id); created.delete(it); }
        },
        onFinish: sum => {
          if (sum.n) S.q = { n: sum.n, k: sum.k };
          if (sum.early && !sum.n) { step2(body); return; }
          S.go(3);
        }
      });
    }

    /* ----- Bước 4: lời và dịch ----- */
    function step3(body) {
      body.innerHTML = `${noAudio()}<div class="replay" data-player>
          <button class="btn" data-play></button>
          <button class="icon-btn" data-stop aria-label="Dừng">${UI.icon('stop')}</button>
          <label class="toggle"><input type="checkbox" data-vi ${S.showVi ? 'checked' : ''}> Hiện tiếng Việt</label></div>
        <p class="muted small">Đọc từng câu, bấm loa để nghe riêng câu đó. Chú ý các chỗ <span class="tag link">Nối âm</span>: từ đọc dính vào nhau nên khó nghe.</p>
        <ol class="lines ${S.showVi ? '' : 'novi'}" data-lines>${lines.map((l, i) => `<li data-i="${i}">
          <div class="sp">${U.esc(l.sp)}</div>
          <div class="grow"><p class="en">${U.esc(l.en)} <button class="say" data-line="${i}" aria-label="Nghe câu ${i + 1}">${UI.icon('speaker')}</button></p>
            ${l.vi ? `<p class="vi">${U.esc(l.vi)}</p>` : ''}
            ${l.link ? `<p class="link"><span class="tag link">Nối âm</span> ${U.esc(l.link)}</p>` : ''}</div></li>`).join('')}</ol>`;
      const list = body.querySelector('[data-lines]');
      const mark = i => {
        list.querySelectorAll('li.now').forEach(x => x.classList.remove('now'));
        const li = list.querySelector(`li[data-i="${i}"]`);
        if (li) { li.classList.add('now'); li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      };
      bindPlayer(body.querySelector('[data-player]'), { label: 'Nghe lại cả bài', onLine: mark, onDone: () => mark(-1) });
      body.querySelector('[data-vi]').onchange = e => { S.showVi = e.target.checked; list.classList.toggle('novi', !S.showVi); };
      list.querySelectorAll('[data-line]').forEach(b => b.onclick = () => {
        const l = lines[+b.dataset.line];
        Speech.say(l.en, { voice: vmap[l.sp], rate: S.rate() });
      });
      if (A.Extras && A.Extras.lessonLines) A.Extras.lessonLines(body, { id: L.id, title: L.title, lines, vmap, rate: S.rate }); // v2 extras: nói theo
    }

    /* ----- Bước 5: chép chính tả ----- */
    function dictIdx() {
      let idx = (L.dict || []).filter(i => lines[i]);
      if (!idx.length) {
        const wc = i => lines[i].en.split(/\s+/).length;
        const all = lines.map((_, i) => i);
        idx = all.filter(i => wc(i) >= 5 && wc(i) <= 10);
        if (idx.length < 2) idx = all.slice();
        idx = idx.sort((a, b) => wc(a) - wc(b)).slice(0, 2).sort((a, b) => a - b);
      }
      return idx.slice(0, 3);
    }
    function step4(body) {
      const idx = dictIdx();
      body.innerHTML = `${noAudio()}<p class="muted small">Nghe từng câu rồi gõ lại. Không cần đúng dấu câu và chữ hoa. Nghe bao nhiêu lần cũng được.</p>
        ${idx.map((li, k) => {
          const prev = S.dict[k];
          return `<div class="dict card" data-k="${k}">
            <div class="row"><button class="btn" data-dplay="${k}">${UI.icon('play')} Nghe câu ${k + 1}</button>
              <button class="btn ghost small" data-dslow="${k}">Nghe chậm</button></div>
            <form class="typeform" data-dform="${k}"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ lại câu vừa nghe" aria-label="Câu ${k + 1}" value="${prev ? U.esc(prev.given) : ''}">
              <button class="btn primary" type="submit">Kiểm tra</button></form>
            <div data-dres="${k}"></div></div>`;
        }).join('')}`;
      idx.forEach((li, k) => {
        const line = lines[li];
        const play = slow => Speech.say(line.en, { voice: vmap[line.sp], rate: slow ? 0.7 : Math.min(S.rate(), 0.9) });
        body.querySelector(`[data-dplay="${k}"]`).onclick = () => play(false);
        body.querySelector(`[data-dslow="${k}"]`).onclick = () => play(true);
        const f = body.querySelector(`[data-dform="${k}"]`), res = body.querySelector(`[data-dres="${k}"]`);
        const show = given => {
          const m = U.matchAnswer(given, line.en);
          const ok = m !== 'wrong';
          const d = wordDiff(line.en, given);
          res.innerHTML = `<div class="fb ${ok ? 'ok' : 'no'}"><div class="mark ${ok ? 'ok' : 'no'}">${ok ? (m === 'close' ? 'Gần đúng' : 'Đúng rồi!') : `Đúng ${d.pct}% số từ`}</div>
            <p class="small muted">Câu đúng (chữ gạch đỏ là chỗ Minh thiếu hoặc sai):</p><p class="en cmp">${d.exp}</p>
            <p class="small muted">Minh viết:</p><p class="en cmp">${d.giv || '—'}</p>
            ${line.vi ? `<p class="vi">${U.esc(line.vi)}</p>` : ''}
            ${line.link ? `<p class="link"><span class="tag link">Nối âm</span> ${U.esc(line.link)}</p>` : ''}</div>`;
          return ok;
        };
        if (S.dict[k]) show(S.dict[k].given);
        f.onsubmit = e => {
          e.preventDefault();
          const given = f.querySelector('input').value.trim();
          if (!given) { f.querySelector('input').focus(); return; }
          const ok = show(given);
          if (!S.dict[k]) { S.dict[k] = { ok, given }; Store.logAnswer('l', ok); }
          else S.dict[k].given = given;
        };
      });
    }

    /* ----- Bước 6: kết quả ----- */
    function step5(body) {
      const qn = S.q ? S.q.n : 0, qk = S.q ? S.q.k : 0;
      const dv = Object.values(S.dict), dn = dv.length, dk = dv.filter(x => x.ok).length;
      if (!S.saved && (qn || dn)) {
        L.runs = (L.runs || []).concat([{ d: U.dayKey(), n: qn, k: qk, dn, dk }]);
        Store.putLib(L);
        Store.event('listen', L.title, qn, qk, { lib: L.id, dn, dk });
        S.saved = true;
      }
      const links = lines.filter(l => l.link);
      const pct = qn ? Math.round(qk / qn * 100) : 0;
      const msg = !qn && !dn ? 'Minh chưa làm câu hỏi hay chép chính tả. Quay lại bước 3 và bước 5 nhé.'
        : pct === 100 && (!dn || dk === dn) ? 'Rất tốt! Lần sau thử tốc độ nhanh hơn hoặc bài dài hơn.'
          : 'Không sao. Nghe lại bài này ngày mai, nhìn bảng từ trước, sẽ nghe ra nhiều hơn.';
      body.innerHTML = `<div class="results">
          <div class="rgrid">
            <div class="rbox"><span class="small muted">Câu hỏi</span><b class="hand">${qn ? `${qk}/${qn}` : '—'}</b></div>
            <div class="rbox"><span class="small muted">Chép chính tả</span><b class="hand">${dn ? `${dk}/${dn}` : '—'}</b></div>
            <div class="rbox"><span class="small muted">Số lần nghe</span><b class="hand">${S.plays}</b></div>
          </div>
          <p class="note">${U.esc(msg)}</p>
          ${links.length ? `<h3>Nối âm trong bài</h3><ul class="list links">${links.map(l => `<li class="li"><div class="grow"><p class="en">${U.esc(l.en)}</p><p class="link">${U.esc(l.link)}</p></div>
            <button class="say" data-sline="${lines.indexOf(l)}" aria-label="Nghe câu">${UI.icon('speaker')}</button></li>`).join('')}</ul>` : ''}
          <div class="actions">
            <button class="btn" data-again>Nghe lại từ đầu</button>
            <a class="btn primary" href="#listen">Bài nghe mới</a>
            <a class="btn ghost" href="#today">Về Hôm nay</a></div></div>`;
      body.querySelectorAll('[data-sline]').forEach(b => b.onclick = () => { const l = lines[+b.dataset.sline]; Speech.say(l.en, { voice: vmap[l.sp], rate: S.rate() }); });
      body.querySelector('[data-again]').onclick = () => { S.q = null; S.dict = {}; S.saved = false; S.max = 0; S.go(0); };
    }

    return S;
  }

  /* So sánh từng từ (dài nhất chung) để tô đỏ chỗ thiếu/sai. */
  function wordDiff(expected, given) {
    const E = String(expected).split(/\s+/).filter(Boolean), G = String(given).split(/\s+/).filter(Boolean);
    const nw = w => w.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[^a-z0-9']/g, '');
    const e = E.map(nw), g = G.map(nw);
    const m = e.length, n = g.length;
    const T = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) T[i][j] = e[i] && e[i] === g[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const mE = new Set(), mG = new Set();
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (e[i] && e[i] === g[j]) { mE.add(i); mG.add(j); i++; j++; }
      else if (T[i + 1][j] >= T[i][j + 1]) i++; else j++;
    }
    const countable = e.filter(Boolean).length || 1;
    return {
      exp: E.map((w, k) => (mE.has(k) || !e[k]) ? `<span class="okw">${U.esc(w)}</span>` : `<span class="miss">${U.esc(w)}</span>`).join(' '),
      giv: G.map((w, k) => (mG.has(k) || !g[k]) ? U.esc(w) : `<s class="bad">${U.esc(w)}</s>`).join(' '),
      pct: Math.round(mE.size / countable * 100)
    };
  }
})(window.App);
