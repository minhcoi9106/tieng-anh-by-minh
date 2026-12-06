/* views/mistakes.js — Sổ lỗi (#mistakes): mọi câu làm sai, lọc theo bài / nguồn, ôn lại theo lịch. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, D, UI } = A;
  A.Views = A.Views || {};
  const focus = on => { if (typeof A.focusMode === 'function') A.focusMode(on); };
  const go = h => { if (typeof A.go === 'function') A.go(h); else location.hash = h; };

  const groupKey = c => (c.unit && C.UNIT[c.unit]) ? 'u:' + c.unit : 's:' + (c.src || 'khác');
  const groupLabel = c => (c.unit && C.UNIT[c.unit]) ? C.UNIT[c.unit].title : (c.src ? c.src.charAt(0).toUpperCase() + c.src.slice(1) : 'Khác');
  const STATUS = [['open', 'Chưa sửa xong'], ['fixed', 'Đã sửa xong'], ['all', 'Tất cả']];
  const vs = { group: 'all', status: 'open', limit: 150 };

  function rowHtml(c) {
    const right = c.fixedText || (Array.isArray(c.a) ? c.a[0] : c.a) || '';
    const q = c.kind === 'write' ? `<span class="muted small">Dịch sang tiếng Anh:</span> ${U.esc(c.vi)}` : U.blank(c.q);
    const due = c.fixed ? 'đã sửa xong' : (c.srs && c.srs.st > 0 ? 'ôn ' + U.relDue(c.srs.due) : '');
    const date = c.date ? U.viDate(c.date) : '';
    return `<li class="li mk-row ${c.fixed ? 'is-fixed' : ''}">
      <div class="grow mk-body">
        <p class="mk-q">${q}</p>
        <p class="mk-ans">${c.given ? `<s class="mk-given">${U.esc(c.given)}</s> <span class="muted">→</span> ` : ''}<b class="mk-right">${U.esc(right)}</b></p>
        ${c.why ? `<p class="mk-why small">${U.esc(c.why)}</p>` : ''}
        <p class="muted small mk-meta">${U.esc(groupLabel(c))} · sai ${c.times || 1} lần${due ? ' · ' + U.esc(due) : ''}${date ? ' · ' + date : ''}</p>
      </div>
      <button class="icon-btn mk-del" data-del="${U.esc(c.id)}" aria-label="Xóa lỗi này">${UI.icon('x')}</button></li>`;
  }

  A.Views.mistakes = {
    title: 'Sổ lỗi',
    render(el) {
      focus(false);
      const all = D.mistakes();
      const open = all.filter(c => !c.fixed);
      const due = all.filter(c => D.isDue(c));
      const fixed = all.filter(c => c.fixed);
      el.innerHTML = `<div class="page v-mistakes">
        <div class="page-head"><h1 class="hand">Sổ lỗi</h1>
          <p class="sub">Câu nào làm sai cũng vào đây và tự quay lại để ôn. Ôn đúng nhiều lần, cách nhau xa dần, thì lỗi được tính là đã sửa xong.</p>
          <div class="actions row">
            <button class="btn primary" data-due ${due.length ? '' : 'disabled'}>Ôn lỗi đến hạn (${due.length})</button>
            <button class="btn" data-all ${open.length ? '' : 'disabled'}>Luyện tất cả lỗi chưa sửa (${Math.min(open.length, 20)})</button>
          </div></div>
        <div class="mk-stats">
          <div class="mk-stat"><b>${open.length}</b><span>đang ôn</span></div>
          <div class="mk-stat due"><b>${due.length}</b><span>đến hạn hôm nay</span></div>
          <div class="mk-stat done"><b>${fixed.length}</b><span>đã sửa xong</span></div>
        </div>
        ${all.length ? `<section class="section">
          <div class="seg mk-seg" data-status role="group" aria-label="Trạng thái">${STATUS.map(([id, vi]) => `<button type="button" data-s="${id}" class="${vs.status === id ? 'on' : ''}">${vi}</button>`).join('')}</div>
          <div class="row mk-groups" data-groups></div>
          <ul class="list mk-list" data-list></ul>
          <div class="row center" data-more></div>
        </section>` : `<div class="empty stack"><p>Sổ lỗi còn trống. Khi Minh làm sai ở Ngữ pháp, Nghe hay bài ôn, câu đó sẽ tự vào đây.</p>
          <div class="row center"><a class="btn primary" href="#grammar">Luyện ngữ pháp</a><a class="btn ghost" href="#today">Về Hôm nay</a></div></div>`}
      </div>`;
      const $ = s => el.querySelector(s);
      $('[data-due]').onclick = () => startSession(el, D.dueCards().filter(c => c.t === 'm').slice(0, 40), 'Ôn lỗi đến hạn');
      $('[data-all]').onclick = () => startSession(el, U.shuffle(D.mistakes().filter(c => !c.fixed && !c.sus)).slice(0, 20), 'Luyện lỗi chưa sửa');
      if (!all.length) return;

      const renderList = () => {
        const byStatus = all.filter(c => vs.status === 'all' || (vs.status === 'fixed' ? c.fixed : !c.fixed));
        const groups = {};
        byStatus.forEach(c => { const k = groupKey(c); (groups[k] = groups[k] || { label: groupLabel(c), n: 0 }).n++; });
        if (vs.group !== 'all' && !groups[vs.group]) vs.group = 'all';
        $('[data-groups]').innerHTML = `<button type="button" class="chip ${vs.group === 'all' ? 'on' : ''}" data-g="all">Tất cả <span class="muted">${byStatus.length}</span></button>`
          + Object.entries(groups).sort((a, b) => b[1].n - a[1].n).map(([k, g]) => `<button type="button" class="chip ${vs.group === k ? 'on' : ''}" data-g="${U.esc(k)}">${U.esc(g.label)} <span class="muted">${g.n}</span></button>`).join('');
        $('[data-groups]').querySelectorAll('[data-g]').forEach(b => b.onclick = () => { vs.group = b.dataset.g; vs.limit = 150; renderList(); });
        const list = byStatus.filter(c => vs.group === 'all' || groupKey(c) === vs.group).sort((a, b) => (b.upd || b.created || 0) - (a.upd || a.created || 0));
        $('[data-list]').innerHTML = list.length ? list.slice(0, vs.limit).map(rowHtml).join('') : '<li class="empty">Không có lỗi nào ở mục này.</li>';
        $('[data-more]').innerHTML = list.length > vs.limit ? `<button class="btn ghost" data-morebtn>Xem thêm (${list.length - vs.limit})</button>` : '';
        const mb = $('[data-morebtn]'); if (mb) mb.onclick = () => { vs.limit += 150; renderList(); };
        $('[data-list]').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
          const ok = await U.confirm('Xóa lỗi này?', 'Câu này sẽ không quay lại để ôn nữa.', 'Xóa', true);
          if (!ok) return;
          Store.delCard(b.dataset.del); U.toast('Đã xóa.'); A.Views.mistakes.render(el);
        });
      };
      $('[data-status]').querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
        vs.status = b.dataset.s; vs.limit = 150;
        $('[data-status]').querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b));
        renderList();
      });
      renderList();
    }
  };

  function startSession(el, cards, title) {
    if (!cards.length) { U.toast('Không có lỗi nào để ôn lúc này.'); return; }
    el.innerHTML = '<div class="page v-mistakes" data-run></div>';
    A.Review.session(el.querySelector('[data-run]'), cards.map(c => D.mistakeItem(c)), {
      title: `${title}: ${cards.length} câu`, event: 'mistakes', wrongTitle: 'Câu còn sai, sẽ quay lại sớm',
      buttons: () => {
        const b = [{ label: 'Về Sổ lỗi', kind: 'primary', onClick: () => A.Views.mistakes.render(el) }];
        if (D.dueCards().length) b.push({ label: 'Ôn tập chung', onClick: () => go('#review') });
        b.push({ label: 'Về Hôm nay', onClick: () => go('#today') });
        return b;
      }
    });
  }
})(window.App);
