/* views/stats.js — Màn "Tiến độ": chuỗi ngày học, lịch học 16 tuần, phút học, độ đúng theo kỹ năng,
   thẻ từ, sổ lỗi, bài ngữ pháp, hoạt động gần đây, nhật ký nghe ngoài app. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, SRS, D, UI } = A;
  A.Views = A.Views || {};

  const SKILLS = [['w', 'Từ vựng'], ['m', 'Sổ lỗi'], ['g', 'Ngữ pháp'], ['l', 'Nghe'], ['r', 'Đọc'], ['x', 'Viết']];
  const KIND_VI = { review: 'Ôn tập', learn: 'Từ mới', grammar: 'Ngữ pháp', listen: 'Nghe', mistakes: 'Sổ lỗi', words: 'Từ vựng', read: 'Đọc', write: 'Viết', speak: 'Nói', level: 'Trình độ' }; // v2 extras: speak, level
  const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  /* Thứ Hai của tuần chứa ngày k. */
  const mondayOf = k => { const d = U.parseDay(k); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return U.dayKey(d); };
  const minsOf = d => U.mins(d && d.s);
  const lvl = m => m <= 0 ? 0 : m < 5 ? 1 : m < 15 ? 2 : m < 30 ? 3 : 4;

  function heatmap(days, today) {
    const start = U.addDays(mondayOf(today), -15 * 7);
    const cols = [];
    for (let w = 0; w < 16; w++) {
      const cells = [];
      for (let r = 0; r < 7; r++) cells.push(U.addDays(start, w * 7 + r));
      cols.push(cells);
    }
    /* Nhãn tháng đặt ở cột có ngày mùng 1; cột đầu tiên luôn có nhãn. */
    const months = cols.map((c, i) => {
      const first = c.find(k => k.endsWith('-01'));
      const m = first ? first.slice(5, 7) : (i === 0 ? c[0].slice(5, 7) : '');
      return `<span>${m ? 'Th' + (+m) : ''}</span>`;
    }).join('');
    const grid = cols.map(c => `<div class="hm-col">${c.map(k => {
      if (k > today) return '<i class="hm-cell future"></i>';
      const m = minsOf(days[k]);
      const tip = `${U.viDate(k)}: ${m} phút${days[k] && days[k].n ? `, ${days[k].n} câu` : ''}`;
      return `<i class="hm-cell l${lvl(m)}${k === today ? ' today' : ''}" title="${U.esc(tip)}" aria-label="${U.esc(tip)}"></i>`;
    }).join('')}</div>`).join('');
    return `<div class="heatmap" role="img" aria-label="Lịch học 16 tuần gần nhất">
      <div class="hm-months">${months}</div>
      <div class="hm-body"><div class="hm-wd">${WD.map((w, i) => `<span>${i % 2 === 0 ? w : ''}</span>`).join('')}</div><div class="hm-grid">${grid}</div></div>
      <div class="hm-legend"><span class="muted small">Ít</span>${[0, 1, 2, 3, 4].map(l => `<i class="hm-cell l${l}"></i>`).join('')}<span class="muted small">Nhiều (30+ phút)</span></div>
    </div>`;
  }

  function last14(days, today) {
    const rows = [];
    for (let i = 13; i >= 0; i--) rows.push(U.addDays(today, -i));
    const max = Math.max(Store.set().goalMin || 25, ...rows.map(k => minsOf(days[k])));
    return `<ul class="list minbars">${rows.map(k => {
      const m = minsOf(days[k]); const d = U.parseDay(k);
      return `<li class="${k === today ? 'today' : ''}"><span class="lbl">${WD[(d.getDay() + 6) % 7]} ${U.viShort(k)}</span>
        <span class="track"><i style="width:${max ? Math.round(m / max * 100) : 0}%"></i></span><span class="val">${m}′</span></li>`;
    }).join('')}</ul>`;
  }

  function accuracy(days, today) {
    const sum = {};
    for (let i = 0; i < 30; i++) {
      const d = days[U.addDays(today, -i)];
      if (!d || !d.sk) continue;
      for (const [s, v] of Object.entries(d.sk)) { const t = sum[s] = sum[s] || [0, 0]; t[0] += v[0] || 0; t[1] += v[1] || 0; }
    }
    const rows = SKILLS.filter(([s]) => sum[s] && sum[s][0]);
    if (!rows.length) return '<div class="empty">Chưa có câu trả lời nào trong 30 ngày qua.</div>';
    return `<ul class="list acc">${rows.map(([s, name]) => {
      const [n, k] = sum[s]; const p = Math.round(k / n * 100);
      return `<li><span class="lbl">${name}</span>${U.bar(p, p < 60 ? 'low' : '')}<span class="val">${p}%</span><span class="muted small">${k}/${n}</span></li>`;
    }).join('')}</ul>`;
  }

  function cardsBlock() {
    const words = D.words();
    const by = { new: 0, learning: 0, young: 0, mature: 0 };
    for (const c of words) by[SRS.level(c.srs).id]++;
    const pend = D.pendingWords().length;
    const ms = D.mistakes();
    const fixed = ms.filter(c => c.fixed).length;
    return `<div class="kv">
      <span>Tổng số từ</span><b>${words.length}</b>
      <span>Chưa học</span><b>${by.new}${pend ? ` <span class="muted small">(${pend} chờ AI soạn)</span>` : ''}</b>
      <span>Đang học</span><b>${by.learning}</b>
      <span>Đang nhớ</span><b>${by.young}</b>
      <span>Nhớ lâu (3 tuần trở lên)</span><b>${by.mature}</b>
    </div>
    <h3 class="sub-h">Sổ lỗi</h3>
    <div class="kv"><span>Đang ôn</span><b>${ms.length - fixed}</b><span>Đã sửa xong</span><b>${fixed}</b></div>`;
  }

  function grammarBlock() {
    const order = ['mastered', 'pending', 'learning', 'review', 'new'];
    const chips = order.map(st => `<span class="chip ${C.STATUS[st].cls}">${C.STATUS[st].name}: <b>${D.unitsByStatus(st).length}</b></span>`).join('');
    const done = D.unitsByStatus('mastered');
    return `<div class="row">${chips}</div>
      ${done.length ? `<ul class="list">${done.map(u => `<li class="li"><a href="#unit-${U.esc(u.id)}">${U.esc(u.title)}</a></li>`).join('')}</ul>`
        : '<p class="muted small">Chưa có bài nào Đã đạt. Đúng hết 2 vòng liền, rồi đúng hết vòng kiểm tra ở một ngày khác là đạt.</p>'}`;
  }

  function eventsBlock() {
    const ev = Store.allEvents().slice(0, 20);
    if (!ev.length) return '<div class="empty">Chưa có hoạt động nào. Học xong một bài sẽ hiện ở đây.</div>';
    return `<ul class="list events">${ev.map(e => {
      const t = new Date(e.t);
      return `<li class="li"><span class="when">${U.viShort(e.d || U.dayKey(t))} ${U.pad(t.getHours())}:${U.pad(t.getMinutes())}</span>
        <span class="tag">${U.esc(KIND_VI[e.kind] || e.kind || '')}</span><span class="grow">${U.esc(e.title || '')}</span>
        ${e.n ? `<b class="sc">${+e.k || 0}/${+e.n}</b>` : ''}</li>`;
    }).join('')}</ul>`;
  }

  function extLogBlock() {
    const log = (Store.P().extLog || []).slice().sort((a, b) => String(b.d).localeCompare(String(a.d)));
    if (!log.length) return '<div class="empty">Chưa có bài nghe ngoài app.</div>';
    return `<ul class="list ext">${log.map(r => `<li class="li"><span class="when">${r.d ? U.viShort(r.d) : ''}</span>
      <div class="grow"><b>${U.esc(r.title)}</b>${r.task ? ` <span class="muted small">· ${U.esc(r.task)}</span>` : ''}
        <div class="small">Lần 1: <b>${U.esc(r.s1)}</b> · Lần 2: ${U.esc(r.s2)}</div>
        ${r.note && r.note !== '—' ? `<div class="small muted">Chưa nghe ra: ${U.esc(r.note)}</div>` : ''}</div></li>`).join('')}</ul>`;
  }

  A.Views.stats = {
    title: 'Tiến độ',
    async render(el) {
      el.innerHTML = '<div class="page v-stats"><p class="muted">Đang tải nhật ký học…</p></div>';
      try { await Store.loadLogs(); } catch (e) { /* vẫn hiện phần đã có */ }
      const days = Store.allDays(), today = U.dayKey();
      const keys = Object.keys(days).filter(k => D.studied(k));
      const totalMin = U.mins(Object.values(days).reduce((s, d) => s + (d.s || 0), 0));
      const mon = mondayOf(today);
      let weekMin = 0; for (let i = 0; i < 7; i++) weekMin += minsOf(days[U.addDays(mon, i)]);
      const streak = D.streak();
      const goal = Store.set().goalMin || 25;
      const todayMin = minsOf(days[today]);
      el.innerHTML = `<div class="page v-stats">
        <div class="page-head"><h1 class="hand">Tiến độ</h1><p class="sub">Học đều mỗi ngày quan trọng hơn học nhiều một ngày.</p></div>
        <div class="tiles">
          <div class="tile streak"><b>${streak}</b><span>ngày học liền</span></div>
          <div class="tile"><b>${keys.length}</b><span>ngày đã học</span></div>
          <div class="tile"><b>${weekMin}</b><span>phút tuần này</span></div>
          <div class="tile"><b>${totalMin}</b><span>phút tất cả</span></div>
        </div>
        <p class="muted small">Hôm nay: ${todayMin}/${goal} phút. Một ngày được tính là "đã học" khi làm ít nhất 5 câu hoặc 5 phút.</p>
        <section class="section card"><h2>Lịch học 16 tuần</h2>${heatmap(days, today)}</section>
        <div class="grid two">
          <section class="section card"><h2>Phút học 14 ngày qua</h2>${last14(days, today)}</section>
          <section class="section card"><h2>Độ đúng 30 ngày qua</h2>${accuracy(days, today)}</section>
        </div>
        <div class="grid two">
          <section class="section card"><h2>Từ vựng</h2>${cardsBlock()}</section>
          <section class="section card"><h2>Ngữ pháp</h2>${grammarBlock()}</section>
        </div>
        ${A.Level ? A.Level.statsHTML() : ''}
        <section class="section card"><h2>Hoạt động gần đây</h2>${eventsBlock()}</section>
        <section class="section card"><h2>Nghe ngoài app</h2><p class="muted small">Bài nghe Minh làm trên trang British Council, VOA… trước khi có app.</p>${extLogBlock()}</section>
        <section class="section card"><h2>Báo cáo cho file 02</h2>
          <p class="muted small">Tóm tắt kết quả học trong app để dán vào file 02 trên Google Drive, hoặc gửi cho AI cập nhật file 02.</p>
          <div class="row"><button class="btn" data-rep="1">Hôm nay</button><button class="btn" data-rep="3">3 ngày</button><button class="btn" data-rep="7">7 ngày</button></div></section>
      </div>`;
      el.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => { if (A.showReport02) A.showReport02(+b.dataset.rep); });
      if (A.Extras && A.Extras.stats) A.Extras.stats(el); // v2 extras: chuỗi mềm, tóm tắt tuần
    }
  };
  void UI;
})(window.App);
