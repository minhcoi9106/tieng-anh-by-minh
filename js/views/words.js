/* views/words.js — Từ vựng (#words), thẻ từ (#word-<id>), học từ mới (#learn), ôn tập (#review).
   Cũng cung cấp A.Review.session(el, items, opts) — phiên ôn dùng chung cho Sổ lỗi. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, SRS, AI, D, Runner, UI } = A;
  A.Views = A.Views || {};
  const V = A.Views;
  const focus = on => { if (typeof A.focusMode === 'function') A.focusMode(on); };
  const go = h => { if (typeof A.go === 'function') A.go(h); else location.hash = h; };
  const aiFail = (e, what) => {
    if (e && e.code === 'cancelled') return;
    U.toast(`Chưa ${what} được: ${(e && (e.message || e.code)) || 'lỗi'}`, 'warn');
  };

  /* ---------------- Phiên ôn dùng chung ---------------- */
  /* o: { title, event, countNew, wrongTitle, buttons: () => [{label, kind, onClick}], note } */
  A.Review = A.Review || {};
  A.Review.session = (el, items, o = {}) => {
    focus(true);
    let st = null;
    const again = {}; // số lần đã cho làm lại trong phiên (tối đa 2 lần mỗi thẻ)
    const counted = {}; // thẻ đến hạn đã tính vào số thẻ ôn hôm nay
    const restore = it => {
      const c = it.ref && Store.card(it.ref.id);
      if (c && it._prev) { c.srs = JSON.parse(JSON.stringify(it._prev)); if (c.t === 'm') c.fixed = false; Store.putCard(c); }
      return c;
    };
    st = Runner.run({
      el, title: o.title || 'Ôn tập', items, canEasy: true,
      onResult(it, res) {
        const card = it.ref && Store.card(it.ref.id);
        if (!card) return {};
        it._prev = JSON.parse(JSON.stringify(card.srs || SRS.newState()));
        D.rateCard(card, res.grade);
        Store.logAnswer(it.skill || (card.t === 'm' ? 'm' : 'w'), res.ok);
        if (o.countNew && card.t === 'v' && it._prev.st === 0) Store.logNewWords(1);
        if (it._prev.st > 0 && !counted[card.id] && Store.logReview) { counted[card.id] = 1; Store.logReview(); }
        if (res.ok) return {};
        again[card.id] = (again[card.id] || 0) + 1;
        return again[card.id] <= 2 ? { requeue: true } : {};
      },
      onEasy(it) { const c = restore(it); if (c) D.rateCard(c, 4); },
      onFlag(it, note) {
        D.noteAI(note);
        restore(it);
        /* Bỏ các bản lặp lại của câu này còn trong hàng đợi. */
        if (st && it.ref) for (let i = st.queue.length - 1; i > st.i; i--) {
          const q = st.queue[i];
          if (q._again && q.ref && q.ref.id === it.ref.id) st.queue.splice(i, 1);
        }
      },
      onFinish(sum, el2) {
        focus(false);
        if (sum.n) Store.event(o.event || 'review', o.title || 'Ôn tập', sum.n, sum.k);
        const buttons = (o.buttons ? o.buttons() : defaultButtons());
        Runner.summary(el2, sum, { title: sum.n ? 'Xong rồi!' : 'Đã dừng', note: o.note || '', buttons });
        const h = el2.querySelector('.summary h3');
        if (h) h.textContent = o.wrongTitle || 'Câu sai, sẽ quay lại sớm để ôn';
      }
    });
    return st;
  };
  function defaultButtons() {
    const b = [{ label: 'Về Hôm nay', kind: 'primary', onClick: () => go('#today') }];
    const left = D.reviewPlan().cards.length;
    if (left) b.push({ label: `Ôn tiếp (${left})`, onClick: () => go('#review') });
    if (D.newWords().length) b.push({ label: 'Học từ mới', onClick: () => go('#learn') });
    return b;
  }
  /* Xen kẽ thẻ từ và thẻ lỗi. */
  function interleave(a, b) {
    const out = []; let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length) out.push(a[i++]);
      if (i < a.length) out.push(a[i++]);
      if (j < b.length) out.push(b[j++]);
    }
    return out;
  }

  /* ---------------- #review ---------------- */
  V.review = {
    title: 'Ôn tập',
    render(el) {
      /* Theo kế hoạch hôm nay (giới hạn thẻ/ngày); đã ôn đủ mà vẫn bấm Ôn thêm thì cho thêm 20 thẻ. */
      const plan = D.reviewPlan();
      const due = (plan.cards.length ? plan.cards : D.reviewOrder(D.dueCards()).slice(0, 20)).slice(0, 40);
      if (!due.length) {
        focus(false);
        const nw = D.newWords().length;
        el.innerHTML = `<div class="page v-review">
          <div class="page-head"><h1 class="hand">Ôn tập</h1><p class="sub">Không có thẻ nào đến hạn. Giỏi lắm!</p></div>
          <div class="empty stack">
            <p>Thẻ sẽ tự quay lại đúng lúc Minh sắp quên. Trong lúc chờ, Minh có thể:</p>
            <div class="row center">
              ${nw ? `<a class="btn primary" href="#learn">Học từ mới (${nw})</a>` : ''}
              <a class="btn ${nw ? '' : 'primary'}" href="#words">Thêm từ</a>
              <a class="btn ghost" href="#today">Về Hôm nay</a>
            </div>
          </div></div>`;
        return;
      }
      const words = due.filter(c => c.t === 'v'), errs = due.filter(c => c.t === 'm');
      const items = interleave(words, errs).map(c => c.t === 'v' ? D.vocabItem(c) : D.mistakeItem(c));
      el.innerHTML = '<div class="page v-review" data-run></div>';
      A.Review.session(el.querySelector('[data-run]'), items, { title: `Ôn tập: ${words.length} từ, ${errs.length} lỗi`, event: 'review' });
    }
  };

  /* ---------------- #learn ---------------- */
  V.learn = {
    title: 'Học từ mới',
    render(el) {
      focus(false);
      const set = Store.set();
      const all = D.newWords();
      const quota = Math.max(0, (+set.newPerDay || 8) - D.newLearnedToday());
      const pend = D.pendingWords().length;
      if (!all.length) {
        el.innerHTML = `<div class="page v-learn">
          <div class="page-head"><h1 class="hand">Học từ mới</h1><p class="sub">Chưa có từ mới chờ học.</p></div>
          <div class="empty stack">
            <p>${pend ? `Có ${pend} từ đang chờ AI soạn thẻ. Vào Từ vựng và bấm "Soạn thẻ bằng AI".` : 'Thêm từ Minh gặp (trong 4English, bài học, bài nghe) hoặc nhờ AI gợi ý từ theo chủ đề.'}</p>
            <div class="row center"><a class="btn primary" href="#words">Vào Từ vựng</a><a class="btn ghost" href="#today">Về Hôm nay</a></div>
          </div></div>`;
        return;
      }
      const start = n => {
        const list = all.slice(0, n);
        if (!list.length) return;
        const items = [];
        list.forEach(c => {
          items.push({ kind: 'show', card: c, prompt: 'Từ mới', ref: { type: 'card', id: c.id }, skill: 'w' });
          items.push(D.vocabItem(c, 'meaning'));
        });
        U.shuffle(list).forEach(c => items.push(D.vocabItem(c, 'recall')));
        el.innerHTML = '<div class="page v-learn" data-run></div>';
        A.Review.session(el.querySelector('[data-run]'), items, {
          title: `Học ${list.length} từ mới`, event: 'learn', countNew: true,
          buttons: () => {
            const b = [{ label: 'Về Hôm nay', kind: 'primary', onClick: () => go('#today') }];
            if (D.newWords().length) b.push({ label: 'Học thêm 5 từ', onClick: () => start(5) });
            b.push({ label: 'Từ vựng', onClick: () => go('#words') });
            return b;
          }
        });
      };
      const n = Math.min(quota, all.length);
      const preview = all.slice(0, n || 5);
      el.innerHTML = `<div class="page v-learn">
        <div class="page-head"><h1 class="hand">Học từ mới</h1>
          <p class="sub">${n ? `Hôm nay học ${n} từ. Mỗi từ: xem thẻ (nghĩa, cụm hay đi kèm, câu mẫu), rồi làm thử ngay.` : `Hôm nay Minh đã học đủ ${set.newPerDay} từ mới. Học thêm thì ôn sẽ nhiều hơn vào các ngày sau.`}</p></div>
        <div class="card stack">
          <div class="row wrap vl-chips">${preview.map(c => `<span class="chip en">${U.esc(c.w)}</span>`).join('')}</div>
          <p class="muted small">Còn ${all.length} từ đã soạn đang chờ học.</p>
          <div class="row">
            ${n ? `<button class="btn primary" data-go="${n}">Bắt đầu học ${n} từ</button>` : ''}
            <button class="btn ${n ? 'ghost' : 'primary'}" data-go="5">Học thêm 5 từ</button>
            <a class="btn ghost" href="#words">Từ vựng</a>
          </div>
        </div></div>`;
      el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => start(+b.dataset.go));
    }
  };

  /* ---------------- Soạn thẻ bằng AI ---------------- */
  function applyEnrich(batch, res) {
    const used = new Set();
    let n = 0;
    batch.forEach((card, i) => {
      let j = res.findIndex((x, k) => !used.has(k) && U.norm(x.w) === U.norm(card.w));
      if (j < 0 && res[i] && !used.has(i)) j = i;
      if (j < 0) return;
      used.add(j);
      const r = res[j];
      Object.assign(card, { w: r.w || card.w, pos: r.pos, ipa: r.ipa, vi: r.vi, col: r.col, ex: r.ex, fam: r.fam, note: r.note, ready: true });
      Store.putCard(card); n++;
    });
    return n;
  }
  async function enrichAll() {
    const pending = D.pendingWords();
    let done = 0;
    const B = (AI && AI.WORD_BATCH) || 12; // số từ mỗi lần gọi AI (luồng LƯỢT-AI đặt)
    for (let i = 0; i < pending.length; i += B) {
      const batch = pending.slice(i, i + B);
      let res;
      try { res = await AI.enrichWords(batch.map(c => ({ w: c.w, hint: c.hint || '' }))); }
      catch (e) { aiFail(e, 'soạn thẻ'); break; }
      done += applyEnrich(batch, res);
    }
    if (done) U.toast(`Đã soạn xong ${done} thẻ từ.`);
    return done;
  }

  /* Tách dòng "word - nghĩa" / "word: nghĩa" / "word<tab>nghĩa". */
  function parseLines(text) {
    return String(text || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).map(line => {
      const m = line.match(/^(.+?)(?:\s+[-–—:]\s*|\s*[–—:]\s+|\t+)(.+)$/);
      return m ? { w: m[1].trim(), hint: m[2].trim() } : { w: line, hint: '' };
    }).filter(x => x.w && x.w.length <= 60);
  }

  /* ---------------- #words ---------------- */
  const FILTERS = [['all', 'Tất cả'], ['new', 'Chờ học'], ['learning', 'Đang học'], ['mature', 'Nhớ lâu'], ['pending', 'Chờ soạn']];
  const lvOf = c => !c.ready ? 'pending' : SRS.level(c.srs).id;
  const inFilter = (c, f) => f === 'all' || (f === 'new' && lvOf(c) === 'new') || (f === 'learning' && ['learning', 'young'].includes(lvOf(c))) || (f === 'mature' && lvOf(c) === 'mature') || (f === 'pending' && lvOf(c) === 'pending');
  const viewState = { filter: 'all', q: '', limit: 200, count: 8, topic: 'office' };

  V.words = {
    title: 'Từ vựng',
    render(el) {
      focus(false);
      const S = viewState;
      el.innerHTML = `<div class="page v-words">
        <div class="page-head"><h1 class="hand">Từ vựng</h1>
          <p class="sub">Thêm từ, AI soạn thẻ có cụm hay đi kèm và câu mẫu, rồi ôn đúng lúc sắp quên để nhớ cách dùng.</p>
          <div class="actions row"><a class="btn primary" href="#learn">Học từ mới</a><a class="btn" href="#review">Ôn tập</a></div></div>
        <div class="vw-stats" data-stats></div>
        <div class="grid two vw-tools">
          <section class="card stack">
            <h2>Thêm từ</h2>
            <p class="muted small">Mỗi dòng một từ. Có thể ghi nghĩa hoặc ghi chú sau dấu gạch, ví dụ: <span class="en">deliver - giao hàng</span></p>
            <textarea rows="4" data-add aria-label="Từ muốn thêm" placeholder="deliver - giao hàng&#10;meeting room&#10;on time"></textarea>
            <div class="row"><button class="btn primary" data-addbtn>Thêm và soạn thẻ</button></div>
            <div data-pend></div>
          </section>
          <section class="card stack">
            <h2>Gợi ý từ theo chủ đề</h2>
            <p class="muted small">AI chọn từ hay gặp trong đời sống, công việc và TOEIC, bỏ qua từ Minh đã có.</p>
            <div class="field"><label for="vw-topic">Chủ đề</label>
              <select id="vw-topic" data-topic>${C.TOPICS.map(t => `<option value="${t.id}" ${t.id === S.topic ? 'selected' : ''}>${U.esc(t.vi)}</option>`).join('')}</select></div>
            <div class="seg" data-count role="group" aria-label="Số từ">${[5, 8, 10].map(n => `<button type="button" data-n="${n}" class="${n === S.count ? 'on' : ''}">${n} từ</button>`).join('')}</div>
            <div class="row"><button class="btn" data-suggest>Gợi ý từ</button></div>
          </section>
        </div>
        <section class="section">
          <div class="section-head"><h2>Danh sách từ</h2></div>
          <label class="vw-search">${UI.icon('search')}<input type="search" data-q placeholder="Tìm từ hoặc nghĩa" aria-label="Tìm từ" value="${U.esc(S.q)}"></label>
          <div class="row vw-filters" data-filters></div>
          <ul class="list vw-list" data-list></ul>
          <div class="row center" data-more></div>
        </section></div>`;

      const $ = s => el.querySelector(s);
      const renderStats = () => {
        const words = D.words();
        const due = D.dueCards().filter(c => c.t === 'v').length;
        const tiles = [[words.length, 'tổng số từ'], [due, 'đến hạn hôm nay'], [D.newWords().length, 'mới chờ học'], [D.pendingWords().length, 'chờ soạn thẻ']];
        $('[data-stats]').innerHTML = tiles.map(t => `<div class="vw-stat"><b>${t[0]}</b><span>${t[1]}</span></div>`).join('');
        const pend = D.pendingWords().length;
        $('[data-pend]').innerHTML = pend ? `<div class="row vw-pend"><span class="muted small">${pend} từ chưa có thẻ.</span><button class="btn small" data-enrich>Soạn thẻ bằng AI (${pend} từ)</button></div>` : '';
        const eb = $('[data-enrich]');
        if (eb) eb.onclick = async () => { eb.disabled = true; await enrichAll(); renderAll(); };
      };
      const renderList = () => {
        const words = D.words();
        const q = U.norm(S.q);
        const counts = Object.fromEntries(FILTERS.map(([id]) => [id, words.filter(c => inFilter(c, id)).length]));
        $('[data-filters]').innerHTML = FILTERS.map(([id, vi]) => `<button type="button" class="chip ${S.filter === id ? 'on' : ''}" data-f="${id}">${vi} <span class="muted">${counts[id]}</span></button>`).join('');
        $('[data-filters]').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; S.limit = 200; renderList(); });
        const list = words.filter(c => inFilter(c, S.filter))
          .filter(c => !q || U.norm(c.w).includes(q) || U.norm(c.vi || c.hint || '').includes(q))
          .sort((a, b) => (b.created || 0) - (a.created || 0));
        if (!words.length) {
          $('[data-list]').innerHTML = '<li class="empty">Chưa có từ nào. Gõ từ vào ô "Thêm từ" hoặc bấm "Gợi ý từ".</li>';
          $('[data-more]').innerHTML = ''; return;
        }
        if (!list.length) { $('[data-list]').innerHTML = '<li class="empty">Không có từ nào khớp.</li>'; $('[data-more]').innerHTML = ''; return; }
        $('[data-list]').innerHTML = list.slice(0, S.limit).map(rowHtml).join('');
        $('[data-more]').innerHTML = list.length > S.limit ? `<button class="btn ghost" data-morebtn>Xem thêm (${list.length - S.limit})</button>` : '';
        const mb = $('[data-morebtn]'); if (mb) mb.onclick = () => { S.limit += 200; renderList(); };
      };
      const renderAll = () => { renderStats(); renderList(); };

      $('[data-q]').addEventListener('input', U.debounce(e => { S.q = e.target.value; S.limit = 200; renderList(); }, 150));
      $('[data-addbtn]').onclick = async () => {
        const ta = $('[data-add]');
        const rows = parseLines(ta.value);
        if (!rows.length) { ta.focus(); return; }
        let added = 0; const dup = [];
        for (const r of rows) {
          if (D.findWord(r.w)) { dup.push(r.w); continue; }
          D.addWord({ w: r.w, hint: r.hint, ready: false, src: 'tay' }); added++;
        }
        ta.value = '';
        if (dup.length) U.toast(`Đã có sẵn: ${dup.slice(0, 5).join(', ')}${dup.length > 5 ? '…' : ''}`);
        renderAll();
        if (added) { const b = $('[data-addbtn]'); b.disabled = true; await enrichAll(); b.disabled = false; renderAll(); }
      };
      $('[data-topic]').onchange = e => { S.topic = e.target.value; };
      $('[data-count]').querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
        S.count = +b.dataset.n;
        $('[data-count]').querySelectorAll('[data-n]').forEach(x => x.classList.toggle('on', x === b));
      });
      $('[data-suggest]').onclick = async () => {
        const topic = C.TOPICS.find(t => t.id === S.topic) || C.TOPICS[0];
        let res;
        try { res = await AI.suggestWords(topic, S.count, D.words().map(c => c.w)); }
        catch (e) { aiFail(e, 'gợi ý từ'); return; }
        const fresh = res.filter(r => !D.findWord(r.w));
        if (!fresh.length) { U.toast('AI chỉ gợi ý từ Minh đã có. Thử chủ đề khác.'); return; }
        const picked = await pickModal(fresh, topic);
        if (!picked || !picked.length) return;
        picked.forEach(r => D.addWord(Object.assign({}, r, { ready: true, src: 'AI gợi ý' })));
        U.toast(`Đã thêm ${picked.length} từ. Vào "Học từ mới" để học.`);
        renderAll();
      };
      renderAll();
    }
  };
  function rowHtml(c) {
    const lv = c.ready ? SRS.level(c.srs) : { id: 'pending', vi: 'Chờ soạn' };
    const due = c.sus ? 'Tạm ẩn' : (c.ready && c.srs && c.srs.st > 0 ? 'Ôn ' + U.relDue(c.srs.due) : '');
    return `<li><a class="li vw-row ${c.sus ? 'is-sus' : ''}" href="#word-${U.esc(c.id)}">
      <span class="vw-w en">${U.esc(c.w)}</span>
      <span class="vw-vi">${U.esc(c.vi || c.hint || '')}</span>
      <span class="vw-meta"><span class="tag lv-${lv.id}">${lv.vi}</span>${due ? `<span class="muted small">${U.esc(due)}</span>` : ''}</span></a></li>`;
  }
  function pickModal(words, topic) {
    let chosen = null;
    return U.modal({
      title: `Từ gợi ý: ${topic.vi}`, wide: true,
      html: `<p class="muted small">Bỏ chọn từ Minh đã biết rồi.</p>
        <ul class="list vw-pick">${words.map((w, i) => `<li class="li"><label class="row"><input type="checkbox" data-pick="${i}" checked>
          <span class="grow"><b class="en">${U.esc(w.w)}</b> <span class="muted small">${U.esc(w.pos)} ${U.esc(w.ipa)}</span><br><span>${U.esc(w.vi)}</span>
          ${w.ex && w.ex[0] ? `<br><span class="small en">${U.esc(w.ex[0].en)}</span>` : ''}</span></label></li>`).join('')}</ul>`,
      actions: [{ label: 'Thôi', value: null }, {
        label: 'Thêm từ đã chọn', value: 'ok', kind: 'primary',
        onClick: wrap => { chosen = [...wrap.querySelectorAll("[data-pick]")].filter(x => x.checked).map(x => words[+x.dataset.pick]); }
      }]
    }).then(v => v === 'ok' ? chosen : null);
  }

  /* ---------------- #word-<id> ---------------- */
  V.word = {
    title: 'Thẻ từ',
    render(el, id) {
      focus(false);
      const card = Store.card(id);
      const back = `<a class="btn ghost small vw-back" href="#words">${UI.icon('back')} Từ vựng</a>`;
      if (!card || card.t !== 'v') {
        el.innerHTML = `<div class="page v-word">${back}<div class="empty">Không tìm thấy từ này. Có thể đã bị xóa.</div></div>`;
        return;
      }
      const s = card.srs || SRS.newState();
      const lv = card.ready ? SRS.level(s) : { id: 'pending', vi: 'Chờ soạn' };
      const created = card.created ? U.viDate(U.dayKey(new Date(card.created))) : '—';
      el.innerHTML = `<div class="page v-word">${back}
        ${card.ready ? UI.wordCard(card) : `<div class="card stack"><div class="row"><b class="en big">${U.esc(card.w)}</b>${UI.sayBtn(card.w)}</div>
          <p class="muted">Thẻ này chưa được soạn (chưa có nghĩa đầy đủ và câu mẫu).${card.hint ? ' Ghi chú: ' + U.esc(card.hint) : ''}</p></div>`}
        <div class="grid two">
          <section class="card stack"><h2>Lịch ôn</h2>
            <div class="kv">
              <span>Mức nhớ</span><span><span class="tag lv-${lv.id}">${lv.vi}</span></span>
              <span>Độ nhớ lúc này</span><span>${s.st ? Math.round(SRS.recall(s) * 100) + '%' : '—'}</span>
              <span>Số lần ôn</span><span>${s.reps || 0}</span>
              <span>Số lần quên</span><span>${s.lapses || 0}</span>
              <span>Ôn tiếp</span><span>${card.sus ? 'Đang tạm ẩn' : (s.st ? U.esc(U.relDue(s.due)) : 'chưa học')}</span>
              <span>Thêm ngày</span><span>${created}</span>
              <span>Nguồn</span><span>${U.esc(card.src || '—')}</span>
            </div></section>
          <section class="card"><h2>Sửa thẻ</h2>
            <form class="stack" data-edit>
              <div class="field"><label for="vw-vi">Nghĩa tiếng Việt</label><input id="vw-vi" data-vi value="${U.esc(card.vi || '')}"></div>
              <div class="field"><label for="vw-note">Ghi chú</label><textarea id="vw-note" data-note rows="2">${U.esc(card.note || '')}</textarea></div>
              <div class="row"><button class="btn" type="submit">Lưu</button></div>
            </form></section>
        </div>
        <div class="row vw-actions">
          <button class="btn" data-redo>${card.ready ? 'Soạn lại bằng AI' : 'Soạn thẻ bằng AI'}</button>
          <button class="btn ghost" data-sus>${card.sus ? 'Bỏ ẩn' : 'Tạm ẩn'}</button>
          <button class="btn danger" data-del>Xóa từ</button>
        </div></div>`;
      const $ = s2 => el.querySelector(s2);
      $('[data-edit]').onsubmit = e => {
        e.preventDefault();
        card.vi = $('[data-vi]').value.trim(); card.note = $('[data-note]').value.trim();
        Store.putCard(card); U.toast('Đã lưu.'); V.word.render(el, id);
      };
      $('[data-redo]').onclick = async () => {
        let res;
        try { res = await AI.enrichWords([{ w: card.w, hint: card.hint || '' }]); }
        catch (e) { aiFail(e, 'soạn thẻ'); return; }
        const r = res[0]; if (!r) return;
        Object.assign(card, { w: r.w || card.w, pos: r.pos, ipa: r.ipa, vi: r.vi, col: r.col, ex: r.ex, fam: r.fam, note: r.note, ready: true });
        Store.putCard(card); U.toast('Đã soạn lại thẻ.'); V.word.render(el, id);
      };
      $('[data-sus]').onclick = () => {
        card.sus = !card.sus; Store.putCard(card);
        U.toast(card.sus ? 'Đã tạm ẩn: từ này không xuất hiện khi ôn.' : 'Đã bỏ ẩn.');
        V.word.render(el, id);
      };
      $('[data-del]').onclick = async () => {
        const ok = await U.confirm('Xóa từ này?', `Xóa "${card.w}" và lịch ôn của nó. Không lấy lại được.`, 'Xóa', true);
        if (!ok) return;
        Store.delCard(card.id); U.toast('Đã xóa.'); go('#words');
      };
    }
  };
})(window.App);
