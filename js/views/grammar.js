/* views/grammar.js — Ngữ pháp: lộ trình dài hạn (#grammar) và trang từng bài (#unit-<id>).
   Một vòng = AI (Claude hoặc Gemini) soạn mới N câu; khung quy tắc nằm trên mỗi câu khi đang học,
   thu gọn khi làm vòng kiểm tra. Qua bài: 2 vòng liền đúng hết → Chờ kiểm tra → ngày khác đúng hết vòng kiểm tra → Đã đạt. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, AI, D, Runner, UI } = A;
  A.Views = A.Views || {};

  const KIND_VI = { mc: 'Chọn đáp án', type: 'Gõ đáp án', write: 'Viết câu' };
  const chip = st => { const s = C.STATUS[st] || C.STATUS.new; return `<span class="chip ${s.cls}">${U.esc(s.name)}</span>`; };
  const back = (href, label) => `<a class="g-back" href="${href}">${UI.icon('back')}<span>${U.esc(label)}</span></a>`;
  const isDueCheck = s => !!(s.srs && s.srs.due && s.srs.due <= U.endOfDay());

  /* Lệnh bắt đầu vòng ngay sau khi trang bài hiện ra (dùng cho A.Grammar.start). */
  let pending = null;

  A.Grammar = {
    start(unitId, { kind = 'mc', check = false } = {}) {
      if (!C.UNIT[unitId]) return;
      pending = { id: unitId, kind, check };
      if (location.hash === '#unit-' + unitId) A.refresh(); else A.go('#unit-' + unitId);
    }
  };

  /* ---------------- #grammar: lộ trình ---------------- */
  A.Views.grammar = {
    title: 'Ngữ pháp',
    render(el) {
      const focus = D.focusUnit();
      const fs = D.unit(focus.id);
      const checks = D.unitChecksDue();
      const order = ['mastered', 'pending', 'review', 'learning', 'new'];
      const counts = order.map(st => [st, D.unitsByStatus(st).length]).filter(x => x[1] > 0);

      const focusLine = fs.st === 'new' ? 'Bài mới: đọc khung quy tắc rồi luyện vòng đầu.'
        : fs.st === 'review' ? 'Cần ôn: luyện lại có khung, đúng hết 2 vòng liền là được.'
          : `Đúng hết 2 vòng liền để qua bài. Hiện tại ${Math.min(fs.streak || 0, 2)}/2.`;

      const levels = C.LEVELS.map(lv => {
        const units = C.UNITS.filter(u => u.lv === lv.id);
        const done = units.filter(u => D.unit(u.id).st === 'mastered').length;
        const head = `<div class="g-lvhead"><h2><span class="g-lvid">${U.esc(lv.id)}</span> ${U.esc(lv.name)}</h2>
          <p class="muted small">${U.esc(lv.note)}</p>${units.length ? `<div class="g-lvbar">${U.bar(done / units.length * 100)}<span class="small muted">${done}/${units.length} đã đạt</span></div>` : ''}</div>`;
        if (!units.length) return `<section class="section g-level">${head}<p class="g-locked">Mở khi xong G3, phần Đọc sẽ dẫn dắt.</p></section>`;
        const rows = units.map((u, i) => {
          const s = D.unit(u.id);
          const meta = s.last ? `Lần cuối ${U.viShort(s.last)} · ${s.rounds || 0} vòng` : 'Chưa luyện';
          const due = ['pending', 'mastered'].includes(s.st) && isDueCheck(s) ? '<span class="tag g-due">Đến hạn kiểm tra</span>' : '';
          return `<li class="g-node st-${U.esc(s.st)} ${u.id === focus.id ? 'is-focus' : ''}">
            <span class="g-dot" aria-hidden="true"></span>
            <a class="g-link" href="#unit-${U.esc(u.id)}">
              <span class="g-num">${U.esc(lv.id)}.${i + 1}</span>
              <span class="g-body"><span class="g-title">${U.esc(u.title)}</span>
                <span class="g-meta">${chip(s.st)}${u.id === focus.id ? '<span class="tag g-focus">Bài chính</span>' : ''}${due}<span class="small muted">${U.esc(meta)}</span></span></span>
              ${UI.icon('next', 'g-arrow')}
            </a></li>`;
        }).join('');
        return `<section class="section g-level">${head}<ol class="g-path">${rows}</ol></section>`;
      }).join('');

      el.innerHTML = `<div class="page v-grammar">
        <div class="page-head"><h1 class="hand">Ngữ pháp</h1>
          <p class="sub">Lộ trình dài hạn. Mỗi bài: đúng hết 2 vòng liền, rồi kiểm tra lại vào ngày khác là Đã đạt.</p></div>
        <div class="g-top">
          <div class="card tint g-focuscard">
            <p class="small muted">Bài chính</p>
            <h2 class="hand">${U.esc(focus.title)}</h2>
            <div class="row">${chip(fs.st)}<span class="small muted">${U.esc(focusLine)}</span></div>
            <div class="row g-focusbtns"><button class="btn primary" data-go="${U.esc(focus.id)}">Học tiếp</button>
              <a class="btn ghost" href="#unit-${U.esc(focus.id)}">Xem bài</a></div>
          </div>
          <div class="card g-counts">
            <p class="small muted">Tổng quan ${C.UNITS.length} bài</p>
            <div class="row">${counts.map(([st, n]) => `<span class="chip ${C.STATUS[st].cls}">${U.esc(C.STATUS[st].name)} <b>${n}</b></span>`).join('')}</div>
            ${checks.length ? `<div class="g-checks"><p class="small"><b>Đến hạn kiểm tra hôm nay</b></p>
              <ul class="list">${checks.map(u => `<li class="li"><span class="grow">${U.esc(u.title)}</span>
                <button class="btn small" data-check="${U.esc(u.id)}">Kiểm tra</button></li>`).join('')}</ul></div>`
          : '<p class="small muted">Hôm nay không có bài đến hạn kiểm tra.</p>'}
          </div>
        </div>
        ${levels}
      </div>`;

      el.querySelector('[data-go]').onclick = e => A.Grammar.start(e.currentTarget.dataset.go, { kind: 'mc' });
      el.querySelectorAll('[data-check]').forEach(b => b.onclick = () => A.Grammar.start(b.dataset.check, { kind: 'mc', check: true }));
    }
  };

  /* ---------------- #unit-<id>: trang một bài ---------------- */
  A.Views.unit = {
    title: 'Bài ngữ pháp',
    render(el, param) {
      const unit = C.UNIT[param];
      if (!unit) {
        el.innerHTML = `<div class="page v-unit">${back('#grammar', 'Lộ trình ngữ pháp')}
          <div class="empty"><p>Không tìm thấy bài này.</p><a class="btn" href="#grammar">Về lộ trình</a></div></div>`;
        return;
      }
      renderUnit(el, unit);
      if (pending && pending.id === unit.id) {
        const p = pending; pending = null;
        startRound(el, unit, p.kind, p.check);
      }
    }
  };

  function statusText(s) {
    switch (s.st) {
      case 'learning': return ['Đang học', `Đúng hết 2 vòng liền để qua bài. Hiện tại ${Math.min(s.streak || 0, 2)}/2.`];
      case 'review': return ['Cần ôn', 'Luyện lại có khung quy tắc. Đúng hết 2 vòng liền là được.'];
      case 'pending': return ['Chờ kiểm tra', s.passDay === U.dayKey()
        ? 'Hôm nay đã qua 2 vòng. Ngày mai làm vòng kiểm tra không có khung, đúng hết là Đã đạt.'
        : 'Làm vòng kiểm tra không có khung quy tắc. Đúng hết là Đã đạt.'];
      case 'mastered': return ['Đã đạt', `Bài sẽ quay lại để ôn: ${U.relDue(s.srs && s.srs.due)}.`];
      default: return ['Chưa học', 'Đọc khung quy tắc bên dưới rồi luyện vòng đầu tiên.'];
    }
  }

  function renderUnit(el, unit) {
    const s = D.unit(unit.id);
    const P = Store.P();
    const isFocus = D.focusUnit().id === unit.id;
    const [stName, stLine] = statusText(s);
    const streak = ['pending', 'mastered'].includes(s.st) ? 2 : Math.min(s.streak || 0, 2);
    const due = isDueCheck(s);
    const showCheck = ['pending', 'mastered'].includes(s.st) || (s.st === 'review' && due);
    const n = Store.set().roundSize || 5;
    const hist = (s.hist || []).slice(-10).reverse();
    const mist = D.mistakes().filter(c => c.unit === unit.id).sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 5);

    el.innerHTML = `<div class="page v-unit">
      ${back('#grammar', 'Lộ trình ngữ pháp')}
      <div class="page-head"><h1 class="hand">${U.esc(unit.title)}</h1>
        <p class="sub row"><span class="tag">${U.esc(unit.lv)}</span>${chip(s.st)}${isFocus ? '<span class="tag g-focus">Bài chính</span>' : ''}</p></div>

      <div class="card u-state">
        <div class="row between u-statusrow">
          <div class="grow"><b>${U.esc(stName)}</b><p class="small muted">${U.esc(stLine)}</p></div>
          <div class="u-streak"><div class="dots" aria-label="${streak} trên 2 vòng đúng hết"><i class="${streak >= 1 ? 'on' : ''}"></i><i class="${streak >= 2 ? 'on' : ''}"></i></div>
            <span class="small muted">2 vòng liền đúng hết để qua bài</span></div>
        </div>
        <div class="u-btns">
          <button class="btn primary" data-round="mc">Luyện vòng mới</button>
          <button class="btn" data-round="type">Gõ đáp án</button>
          <button class="btn" data-round="write">Viết câu</button>
          ${showCheck ? `<button class="btn ${due ? 'primary' : 'ghost'} u-check" data-check>Vòng kiểm tra (không có khung)${due ? ' · đến hạn' : ''}</button>` : ''}
        </div>
        <p class="small muted">Mỗi vòng ${n} câu, ${U.esc(AI.name())} soạn câu mới mỗi lần. Câu sai tự vào Sổ lỗi.</p>
      </div>

      ${UI.rule(unit)}

      <section class="section">
        <h2>Lịch sử luyện</h2>
        ${hist.length ? `<div class="scroll"><table class="u-hist"><thead><tr><th>Ngày</th><th>Kiểu vòng</th><th class="num">Kết quả</th></tr></thead>
          <tbody>${hist.map(h => `<tr class="${h.n && h.k === h.n ? 'perfect' : ''}"><td>${U.esc(U.viShort(h.d))}</td>
            <td>${U.esc(KIND_VI[h.kind] || h.kind || '')}${h.check ? ' <span class="tag">kiểm tra</span>' : ''}</td>
            <td class="num">${+h.k || 0}/${+h.n || 0}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="empty small">Chưa luyện vòng nào.</p>'}
      </section>

      <section class="section">
        <div class="section-head"><h2>Lỗi gần đây của bài này</h2><a class="btn ghost small" href="#mistakes">Xem Sổ lỗi</a></div>
        ${mist.length ? `<ul class="list u-mist">${mist.map(c => {
          const right = Array.isArray(c.a) ? c.a[0] : c.a;
          const q = c.kind === 'write' ? U.esc(c.vi) : U.blank(c.q);
          return `<li class="li"><div class="grow"><p class="q">${q}</p>
            <p class="small">Đã chọn: <s>${U.esc(c.given || '—')}</s> → <b>${U.esc(c.fixedText || right || '')}</b>${c.fixed ? ' <span class="tag">đã sửa xong</span>' : ''}</p></div></li>`;
        }).join('')}</ul>` : '<p class="empty small">Chưa có lỗi nào ở bài này.</p>'}
      </section>

      <div class="row u-small">
        ${!isFocus ? '<button class="btn ghost small" data-focus>Đặt làm bài chính</button>' : ''}
        ${s.st === 'new' ? '<button class="btn ghost small" data-learned>Đánh dấu đã học trước đây</button>' : ''}
        ${s.st !== 'new' ? '<button class="btn ghost small" data-reset>Đặt lại bài này</button>' : ''}
      </div>
    </div>`;

    el.querySelectorAll('[data-round]').forEach(b => b.onclick = () => startRound(el, unit, b.dataset.round, false));
    const ck = el.querySelector('[data-check]'); if (ck) ck.onclick = () => startRound(el, unit, 'mc', true);
    const fo = el.querySelector('[data-focus]');
    if (fo) fo.onclick = () => { P.focus = unit.id; Store.saveProfile(); U.toast('Đã đặt làm bài chính.'); renderUnit(el, unit); };
    const le = el.querySelector('[data-learned]');
    if (le) le.onclick = () => { D.setUnit(unit.id, { st: 'learning' }); U.toast('Đã chuyển sang Đang học.'); renderUnit(el, unit); };
    const rs = el.querySelector('[data-reset]');
    if (rs) rs.onclick = async () => {
      const ok = await U.confirm('Đặt lại bài này?', 'Trạng thái và lịch sử luyện của bài sẽ về như chưa học. Các câu trong Sổ lỗi vẫn giữ.', 'Đặt lại', true);
      if (!ok) return;
      Store.P().units[unit.id] = { st: 'new' }; Store.saveProfile();
      U.toast('Đã đặt lại bài.'); renderUnit(el, unit);
    };
  }

  /* ---------------- Một vòng luyện ---------------- */
  async function startRound(el, unit, kind, check) {
    const n = Store.set().roundSize || 5;
    const s = D.unit(unit.id);
    const mistakes = D.mistakes().filter(c => c.unit === unit.id)
      .sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 6)
      .map(c => c.kind === 'write' ? c.vi : c.q).filter(Boolean);
    let mix;
    if (check && s.st === 'mastered') {
      const others = AI.learnedUnits().filter(u => u.id !== unit.id);
      if (others.length) mix = U.pick(others, Math.min(2, others.length));
    }
    let items;
    try {
      items = await AI.grammarRound(unit, kind, n, { avoid: D.recentQs(unit.id), mistakes, mix });
    } catch (e) {
      if (!e || e.code !== 'cancelled') U.toast('Chưa soạn được vòng luyện. Thử lại sau.', 'warn');
      renderUnit(el, unit);
      return;
    }
    items = items.map(it => Object.assign(it, { skill: 'g', ref: { type: 'unit', id: unit.id } }));
    A.focusMode(true);
    Runner.run({
      el, items, rule: unit, ruleCollapsed: !!check,
      title: (check ? 'Kiểm tra: ' : '') + unit.title,
      onResult(it, res) {
        Store.logAnswer('g', res.ok);
        if (!res.ok) {
          const c = D.addMistake(it, res, { unit: unit.id, src: 'Ngữ pháp' });
          /* Chỉ xóa được khi báo sai nếu thẻ lỗi vừa tạo mới (không phải lỗi cũ lặp lại). */
          if (c && (c.times || 1) === 1) it._mid = c.id;
        }
        return {};
      },
      onFlag(it, note) {
        D.noteAI(note + ' (bài ' + unit.title + ')');
        if (it._mid) { Store.delCard(it._mid); it._mid = null; }
      },
      onFinish(sum, el2) {
        const leave = () => { A.focusMode(false); renderUnit(el, unit); window.scrollTo(0, 0); };
        if (!sum.n) return leave();
        D.rememberQs(unit.id, items.map(i => i.kind === 'write' ? i.vi : i.q).filter(Boolean));
        let msg;
        if (sum.early) {
          /* Vòng bỏ dở không tính để qua bài (tránh 2/2 câu được coi là đúng hết cả vòng). */
          Store.logUnit(unit.id);
          msg = 'Vòng chưa làm hết nên chưa tính để qua bài. Kết quả từng câu vẫn được lưu.';
        } else {
          msg = D.unitRoundDone(unit.id, { n: sum.n, k: sum.k, kind, check }).msg;
        }
        Store.event('grammar', unit.title, sum.n, sum.k, { kind, check, early: !!sum.early });
        const perfect = sum.n > 0 && sum.k === sum.n && !sum.early;
        Runner.summary(el2, sum, {
          title: perfect ? 'Đúng hết!' : 'Xong vòng!',
          note: U.esc(msg),
          buttons: [
            { label: 'Vòng mới', kind: 'primary', onClick: () => startRound(el, unit, kind, false) },
            { label: 'Về bài', onClick: leave },
            { label: 'Về Hôm nay', kind: 'ghost', onClick: () => { A.focusMode(false); A.go('#today'); } }
          ]
        });
      }
    });
  }
})(window.App);
