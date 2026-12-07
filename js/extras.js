/* extras.js — Tính năng thêm của v2 (lý do: xem RESEARCH.md).
   1. Chuỗi ngày mềm: mỗi tuần (Thứ Hai–Chủ nhật) được nghỉ N ngày (mặc định 1, chỉnh 0–2) mà chuỗi không mất.
      Thay D.streak để Hôm nay, Tiến độ và báo cáo file 02 dùng chung một cách tính.
   2. Tóm tắt tuần: ở Tiến độ (tuần này so với tuần trước), và thẻ "Tuần trước của Minh" ở Hôm nay vào đầu tuần.
   3. Ôn nhanh 2 phút (#quick): 6 câu đến hạn nhất; nếu không có bài đến hạn thì luyện thêm từ hay quên (không đổi lịch ôn).
   4. Nói theo: ở bước "Lời và dịch" của bài nghe. Nghe một câu, nói lại, máy nghe và tô màu từ đúng/thiếu.
      Dùng nhận giọng nói của trình duyệt; máy không hỗ trợ thì ẩn hẳn.
   Các màn gọi vào đây bằng một dòng có ghi chú "v2 extras": A.Extras.today(el), A.Extras.stats(el), A.Extras.lessonLines(body, ctx).
   Dữ liệu mới: settings.restPerWeek (0–2), profile.ext.weekSeen ('YYYY-MM-DD' Thứ Hai của tuần đã xem tóm tắt). */
window.App = window.App || {};
(function (A) {
  const { U, Store, D, SRS, Runner, UI, Speech } = A;
  const X = A.Extras = {};
  const icon = n => (UI && UI.icon ? UI.icon(n) : '');

  /* =====================================================================
     1. Chuỗi ngày mềm
     ===================================================================== */
  const MIN_N = 5, MIN_S = 300; // một ngày "đã học": ít nhất 5 câu hoặc 5 phút (giống D.studied)
  X.monday = k => { const d = U.parseDay(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return U.dayKey(d); };
  X.restPerWeek = () => {
    const raw = Store.set().restPerWeek;
    return raw == null || raw === '' ? 1 : U.clamp(Math.round(+raw) || 0, 0, 2);
  };
  const studiedIn = days => k => { const d = days[k]; return !!d && ((d.n || 0) >= MIN_N || (d.s || 0) >= MIN_S); };

  /* Trả về { n: số ngày đã học trong chuỗi, rest: số ngày nghỉ được tha, restLeft: ngày nghỉ còn lại tuần này,
     allow, todayDone, partial: true nếu cần nạp thêm nhật ký tháng cũ để đếm đủ, week: trạng thái 7 ngày tuần này }. */
  X.streak = (todayKey = U.dayKey()) => {
    const days = Store.allDays();
    const studied = studiedIn(days);
    const allow = X.restPerWeek();
    const loaded = new Set(Object.keys((Store.S && Store.S.logs) || {}));
    const months = Store.P().logMonths || [];
    const first = Object.keys(days).filter(studied).sort()[0];
    const todayDone = studied(todayKey);
    let k = todayDone ? todayKey : U.addDays(todayKey, -1);
    let n = 0, rest = 0, partial = false;
    const used = {}, committed = {};
    let pend = [];
    for (let guard = 0; first && k >= first && guard < 5000; guard++) {
      const m = k.slice(0, 7);
      if (!loaded.has(m) && months.includes(m)) { partial = true; break; }
      if (studied(k)) {
        n++; rest += pend.length;
        for (const w of pend) committed[w] = (committed[w] || 0) + 1;
        pend = [];
      } else {
        const w = X.monday(k);
        if ((used[w] || 0) >= allow) break;
        used[w] = (used[w] || 0) + 1; pend.push(w);
      }
      k = U.addDays(k, -1);
    }
    if (!n) rest = 0;
    const mon = X.monday(todayKey);
    const restLeft = Math.max(0, allow - (n ? (committed[mon] || 0) : 0));
    /* 7 ô của tuần này: done | rest | miss | today | future */
    const week = [];
    for (let i = 0; i < 7; i++) {
      const d = U.addDays(mon, i);
      week.push({ d, st: d > todayKey ? 'future' : studied(d) ? 'done' : d === todayKey ? 'today' : 'off' });
    }
    return { n, rest, restLeft, allow, todayDone, partial, week };
  };
  /* Mọi chỗ dùng D.streak (Hôm nay, Tiến độ, báo cáo file 02) dùng cách tính mềm. */
  if (D) D.streak = () => X.streak().n;

  /* Nạp nhật ký các tháng cũ một lần cho MỖI lần tải dữ liệu (tải lại khi quay lại app thì thử lại),
     nếu không chuỗi ngày học chỉ đếm được từ đầu tháng trước. */
  let logsTried = null;
  X.ensureLogs = async () => {
    if (logsTried === Store.S) return false;
    logsTried = Store.S;
    const P = Store.P();
    if (!(P.logMonths || []).some(m => !Store.S.logs[m])) return false;
    try { await Store.loadLogs(); return true; } catch (e) { return false; }
  };

  const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  function weekDots(s) {
    return `<div class="x-week" role="list" aria-label="Tuần này">${s.week.map((c, i) => {
      const lbl = c.st === 'done' ? 'đã học' : c.st === 'today' ? 'hôm nay' : c.st === 'future' ? 'chưa tới' : 'nghỉ';
      return `<span class="x-wd ${c.st}" role="listitem" aria-label="${WD[i]} ${U.viShort(c.d)}: ${lbl}"><i>${c.st === 'done' ? icon('check') : c.st === 'off' ? '<span aria-hidden="true">–</span>' : ''}</i><small>${WD[i]}</small></span>`;
    }).join('')}</div>`;
  }

  X.showStreakInfo = () => {
    const s = X.streak();
    const opts = [0, 1, 2];
    return U.modal({
      title: 'Chuỗi ngày học',
      html: `<div class="x-streak-info">
        <p class="x-big"><b>${s.n}</b> ngày học liền${s.rest ? ` <span class="muted small">(đã nghỉ ${s.rest} ngày, chuỗi vẫn giữ)</span>` : ''}</p>
        ${weekDots(s)}
        <ul class="x-rules small">
          <li>Một ngày được tính là <b>đã học</b> khi làm ít nhất 5 câu hoặc học 5 phút.</li>
          <li>Mỗi tuần được nghỉ vài ngày mà chuỗi không mất. Bận, ốm, đi chơi cứ nghỉ, không sao.</li>
          <li>Tuần này còn <b>${s.restLeft}</b> ngày nghỉ.</li>
        </ul>
        <div class="field"><label>Số ngày được nghỉ mỗi tuần</label>
          <div class="seg" data-rest>${opts.map(v => `<button type="button" data-v="${v}" class="${v === s.allow ? 'on' : ''}" aria-pressed="${v === s.allow}">${v === 0 ? 'Không nghỉ' : v + ' ngày'}</button>`).join('')}</div></div>
      </div>`,
      actions: [{ label: 'Đóng', value: null, kind: 'primary' }],
      onOpen(wrap) {
        wrap.querySelectorAll('[data-rest] [data-v]').forEach(b => b.onclick = () => {
          Store.set().restPerWeek = +b.dataset.v; Store.saveProfile();
          wrap.querySelectorAll('[data-rest] [data-v]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
          const ns = X.streak();
          const big = wrap.querySelector('.x-big b'); if (big) big.textContent = ns.n;
          const li = wrap.querySelectorAll('.x-rules li')[2]; if (li) li.innerHTML = `Tuần này còn <b>${ns.restLeft}</b> ngày nghỉ.`;
          if (/^#?(today)?$/.test(location.hash) || location.hash === '#stats') A.refresh();
        });
      }
    });
  };

  /* =====================================================================
     2. Tóm tắt tuần
     ===================================================================== */
  X.week = (mon, todayKey = U.dayKey()) => {
    const days = Store.allDays(), studied = studiedIn(days);
    const end = U.addDays(mon, 6);
    const out = { mon, end, sec: 0, n: 0, k: 0, nw: 0, studied: 0, listens: 0, speaks: 0, reviews: 0, sk: {} };
    for (let i = 0; i < 7; i++) {
      const key = U.addDays(mon, i);
      if (key > todayKey) break;
      const d = days[key]; if (!d) continue;
      out.sec += d.s || 0; out.n += d.n || 0; out.k += d.k || 0; out.nw += d.nw || 0;
      if (studied(key)) out.studied++;
      for (const [s, v] of Object.entries(d.sk || {})) { const t = out.sk[s] = out.sk[s] || [0, 0]; t[0] += v[0] || 0; t[1] += v[1] || 0; }
    }
    for (const e of Store.allEvents()) {
      if (!e.d || e.d < mon || e.d > end) continue;
      if (e.kind === 'listen') out.listens++;
      else if (e.kind === 'speak') out.speaks++;
      else if (e.kind === 'review') out.reviews++;
    }
    out.min = U.mins(out.sec);
    out.pct = out.n ? Math.round(out.k / out.n * 100) : null;
    return out;
  };
  const SKILL_VI = { w: 'Từ vựng', m: 'Sổ lỗi', g: 'Ngữ pháp', l: 'Nghe', r: 'Đọc', x: 'Viết' };
  X.weekTip = w => {
    if (!w.studied && !w.n) return 'Tuần này Minh nghỉ. Không sao, bắt đầu lại nhẹ nhàng: mỗi ngày 10 phút là đủ.';
    const weak = Object.entries(w.sk).filter(([s, v]) => SKILL_VI[s] && v[0] >= 5 && v[1] / v[0] < 0.6)
      .sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0])[0];
    if (weak) {
      const p = Math.round(weak[1][1] / weak[1][0] * 100);
      const hint = weak[0] === 'l' ? 'Làm lại một bài nghe cũ, đọc bảng từ trước khi nghe.'
        : weak[0] === 'g' ? 'Đọc lại khung quy tắc rồi luyện thêm một vòng.'
          : weak[0] === 'w' || weak[0] === 'm' ? 'Ôn đều mỗi ngày một ít, đừng để dồn.' : 'Làm chậm lại, đọc kỹ câu hỏi.';
      return `Cần chú ý: ${SKILL_VI[weak[0]]} (${p}% đúng). ${hint}`;
    }
    if (!w.listens) return 'Tuần này chưa nghe bài nào. Thử một bài nghe ngắn nhé.';
    if (w.studied >= 5) return 'Học đều lắm! Cứ giữ nhịp này.';
    return 'Tốt rồi. Tuần tới thử học thêm 1–2 ngày nữa.';
  };
  const matureLine = () => { const n = matureCount(); return n ? `Đang có ${n} từ nhớ lâu (nhớ được 3 tuần trở lên).` : 'Chưa có từ nhớ lâu. Ôn đều thì sau khoảng 3 tuần sẽ có.'; };
  const matureCount = () => D.words().filter(c => c.srs && SRS.level && SRS.level(c.srs).id === 'mature').length;

  function weekTable(cur, prev) {
    const fmtPct = w => w.pct == null ? '—' : w.pct + '%';
    const rows = [
      ['Phút học', cur.min, prev.min],
      ['Ngày đã học', cur.studied + '/7', prev.studied + '/7'],
      ['Câu đã làm', cur.n, prev.n],
      ['Tỉ lệ đúng', fmtPct(cur), fmtPct(prev)],
      ['Từ mới đã học', cur.nw, prev.nw],
      ['Bài nghe', cur.listens, prev.listens]
    ];
    if (cur.speaks || prev.speaks) rows.push(['Nói theo', cur.speaks, prev.speaks]);
    return `<table class="x-wtable"><thead><tr><th></th><th>Tuần này</th><th>Tuần trước</th></tr></thead><tbody>
      ${rows.map(r => `<tr><th scope="row">${r[0]}</th><td><b>${U.esc(r[1])}</b></td><td>${U.esc(r[2])}</td></tr>`).join('')}</tbody></table>`;
  }

  /* =====================================================================
     Hôm nay
     ===================================================================== */
  X.today = el => {
    const page = el.querySelector('.v-today'); if (!page) return;
    const s = X.streak();
    if (s.partial) X.ensureLogs().then(ch => { if (ch && /^#?(today)?$/.test(location.hash)) A.refresh(); });

    /* Chuỗi: bấm để xem cách tính và chỉnh ngày nghỉ. */
    const meter = page.querySelector('.meter.streak');
    if (meter) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'meter streak plain x-streak'; b.setAttribute('data-x-streak', '');
      b.setAttribute('aria-label', `Chuỗi ${s.n} ngày. Bấm để xem cách tính`);
      b.innerHTML = `Chuỗi <b>${s.n}</b> ngày`;
      meter.replaceWith(b);
      b.onclick = () => X.showStreakInfo();
    }
    /* Một dòng nhắc nhẹ: hôm nay đã được tính chưa, còn ngày nghỉ không. */
    const line = page.querySelector('.progress-line');
    if (line && !page.querySelector('.x-daynote')) {
      const p = document.createElement('p');
      p.className = 'x-daynote small';
      p.textContent = s.todayDone ? 'Hôm nay đã được tính là ngày học.'
        : 'Học 5 phút hoặc 5 câu là hôm nay được tính. ' + (s.restLeft > 0 ? `Bận quá thì nghỉ cũng được: tuần này còn ${s.restLeft} ngày nghỉ.` : 'Tuần này đã dùng hết ngày nghỉ, học một chút để giữ chuỗi nhé.');
      line.after(p);
    }
    const tasks = page.querySelector('.tasks');
    /* Thẻ "Tuần trước của Minh" vào đầu tuần (đến khi bấm Đã xem). */
    const P = Store.P(); P.ext = P.ext || {};
    const mon = X.monday(U.dayKey()), lastMon = U.addDays(mon, -7);
    if (tasks && P.ext.weekSeen !== mon) {
      const w = X.week(lastMon);
      if (w.n || w.sec) {
        const card = document.createElement('section');
        card.className = 'card x-weekcard section';
        card.innerHTML = `<div class="row between"><h2>Tuần trước của Minh</h2><span class="muted small">${U.viShort(lastMon)}–${U.viShort(w.end)}</span></div>
          <div class="x-wsum">
            <span><b>${w.min}</b> phút</span><span><b>${w.studied}</b>/7 ngày học</span>
            <span><b>${w.n}</b> câu${w.pct != null ? `, đúng ${w.pct}%` : ''}</span><span><b>${w.nw}</b> từ mới</span><span><b>${w.listens}</b> bài nghe</span>
          </div>
          <p class="x-tip small">${U.esc(X.weekTip(w))}</p>
          <p class="muted small">${matureLine()}</p>
          <div class="row"><button class="btn small" data-x-seen>Đã xem</button><a class="btn small ghost" href="#stats">Xem ở Tiến độ</a></div>`;
        tasks.after(card);
        card.querySelector('[data-x-seen]').onclick = () => { P.ext.weekSeen = mon; Store.saveProfile(); card.remove(); };
      }
    }
    /* Ôn nhanh khi ít thời gian. */
    if (tasks && Store.cards().length && !page.querySelector('.x-quick')) {
      const due = D.dueCards().length;
      const q = document.createElement('div');
      q.className = 'x-quick';
      q.innerHTML = `<div class="grow"><b>Ít thời gian?</b> <span class="muted small">${due ? `Ôn 6 câu đến hạn nhất (đang có ${due} câu).` : 'Luyện nhanh 6 câu với các từ hay quên.'}</span></div>
        <a class="btn" href="#quick" data-x-quick>Ôn nhanh 2 phút</a>`;
      const after = page.querySelector('.x-weekcard') || tasks;
      after.after(q);
    }
  };

  /* =====================================================================
     Tiến độ
     ===================================================================== */
  X.stats = el => {
    const page = el.querySelector('.v-stats'); if (!page) return;
    const s = X.streak();
    const tile = page.querySelector('.tile.streak');
    if (tile) {
      tile.classList.add('x-tile');
      tile.innerHTML = `<b>${s.n}</b><span>ngày học liền${s.rest ? ` (nghỉ ${s.rest})` : ''}</span>
        <button type="button" class="btn small ghost x-tile-btn" data-x-streak>Cách tính</button>`;
      tile.querySelector('[data-x-streak]').onclick = () => X.showStreakInfo();
    }
    const note = Array.from(page.querySelectorAll('p.muted.small')).find(p => /được tính là "đã học"/.test(p.textContent));
    if (note) note.textContent = note.textContent.replace(/\.$/, '') + `. Mỗi tuần được nghỉ ${s.allow} ngày mà chuỗi không mất.`;
    if (!page.querySelector('.x-weeksec')) {
      const mon = X.monday(U.dayKey());
      const cur = X.week(mon), prev = X.week(U.addDays(mon, -7));
      const sec = document.createElement('section');
      sec.className = 'section card x-weeksec';
      sec.innerHTML = `<h2>Tuần này so với tuần trước</h2>
        ${weekTable(cur, prev)}
        <p class="x-tip small">${U.esc(X.weekTip(cur.n || cur.sec ? cur : prev))}</p>
        <p class="muted small">${matureLine()} So với chính mình tuần trước, không so với ai khác.</p>`;
      const after = page.querySelector('.tiles + p') || page.querySelector('.tiles');
      if (after) after.after(sec); else page.appendChild(sec);
    }
  };

  /* =====================================================================
     3. Ôn nhanh 2 phút
     ===================================================================== */
  const QUICK_N = 6;
  const okKind = c => c.t === 'v' || c.kind === 'mc' || c.kind === 'type'; // bỏ câu viết (cần AI chấm)
  X.quickPick = () => {
    const due = D.dueCards();
    if (due.length) {
      const w = due.filter(c => c.t === 'v'), m = due.filter(c => c.t === 'm');
      let pick = w.slice(0, 4).concat(m.slice(0, 2));
      for (const c of due) { if (pick.length >= QUICK_N) break; if (!pick.includes(c)) pick.push(c); }
      return { mode: 'due', cards: pick.slice(0, QUICK_N), left: due.length - Math.min(QUICK_N, pick.length) };
    }
    const hard = D.words().filter(c => c.ready && !c.sus && c.srs && c.srs.st > 0)
      .sort((a, b) => ((b.srs.lapses || 0) - (a.srs.lapses || 0)) || ((a.srs.due || 0) - (b.srs.due || 0)));
    const errs = D.mistakes().filter(c => !c.fixed && !c.sus && okKind(c)).sort((a, b) => (b.times || 1) - (a.times || 1));
    let pick = hard.slice(0, 4).concat(errs.slice(0, 2));
    for (const c of hard.concat(errs)) { if (pick.length >= QUICK_N) break; if (!pick.includes(c)) pick.push(c); }
    return { mode: 'practice', cards: U.shuffle(pick.slice(0, QUICK_N)), left: 0 };
  };
  const toItem = c => c.t === 'v' ? D.vocabItem(c) : D.mistakeItem(c);

  A.Views = A.Views || {};
  A.Views.quick = {
    title: 'Ôn nhanh',
    render(el) {
      const q = X.quickPick();
      if (!q.cards.length) {
        A.focusMode(false);
        el.innerHTML = `<div class="page x-quickpage"><div class="page-head"><h1 class="hand">Ôn nhanh</h1>
          <p class="sub">Chưa có từ nào để ôn. Học vài từ mới trước nhé.</p></div>
          <div class="empty row center"><a class="btn primary" href="#learn">Học từ mới</a><a class="btn" href="#words">Thêm từ</a><a class="btn ghost" href="#today">Về Hôm nay</a></div></div>`;
        return;
      }
      el.innerHTML = '<div class="page v-review x-quickpage" data-run></div>';
      const box = el.querySelector('[data-run]');
      const items = q.cards.map(toItem);
      if (q.mode === 'due' && A.Review && A.Review.session) {
        A.Review.session(box, items, {
          title: `Ôn nhanh: ${items.length} câu`, event: 'review',
          note: q.left > 0 ? `Còn ${q.left} câu đến hạn. Lúc rảnh hơn bấm Ôn tập để ôn tiếp.` : 'Đã ôn hết câu đến hạn hôm nay.',
          buttons: () => [{ label: 'Về Hôm nay', kind: 'primary', onClick: () => A.go('#today') }]
            .concat(D.dueCards().length ? [{ label: 'Ôn nhanh thêm 6 câu', onClick: () => A.refresh() }] : [])
        });
        return;
      }
      A.focusMode(true);
      Runner.run({
        el: box, title: `Luyện nhanh: ${items.length} câu`, items, canEasy: false,
        onResult(it, res) { Store.logAnswer(it.skill || 'w', res.ok); return {}; },
        onFinish(sum, el2) {
          A.focusMode(false);
          if (sum.n) Store.event('review', 'Ôn nhanh (luyện thêm)', sum.n, sum.k);
          Runner.summary(el2, sum, {
            title: sum.n ? 'Xong rồi!' : 'Đã dừng',
            note: 'Không có câu đến hạn nên đây là luyện thêm. Lịch ôn của từng từ không đổi.',
            buttons: [{ label: 'Về Hôm nay', kind: 'primary', onClick: () => A.go('#today') }, { label: 'Luyện thêm 6 câu', onClick: () => A.refresh() }]
          });
          const h = el2.querySelector('.summary h3');
          if (h) h.textContent = 'Câu sai (sẽ gặp lại khi tới lịch ôn)';
        }
      });
    }
  };

  /* =====================================================================
     4. Nói theo (shadowing)
     ===================================================================== */
  const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  X.canSpeak = () => !!SR() && window.isSecureContext !== false;
  let recNow = null;
  X.recognize = ({ lang = 'en-US', ms = 10000 } = {}) => new Promise((resolve, reject) => {
    const C = SR();
    if (!C) return reject({ code: 'unsupported' });
    const r = new C();
    r.lang = lang; r.interimResults = false; r.maxAlternatives = 3; r.continuous = false;
    let done = false;
    const fin = (fn, v) => {
      if (done) return; done = true; clearTimeout(t); recNow = null;
      try { r.abort(); } catch (e) { /* đã dừng */ }
      fn(v);
    };
    const t = setTimeout(() => fin(reject, { code: 'no-speech' }), ms);
    r.onresult = e => {
      const res = e.results && e.results[0]; const alts = [];
      if (res) for (let i = 0; i < res.length; i++) if (res[i] && res[i].transcript) alts.push(res[i].transcript);
      if (alts.length) fin(resolve, alts); else fin(reject, { code: 'no-speech' });
    };
    r.onerror = e => fin(reject, { code: (e && e.error) || 'error' });
    r.onend = () => fin(reject, { code: 'no-speech' });
    recNow = { stop: () => { try { r.stop(); } catch (e) { /* */ } } };
    try { r.start(); } catch (e) { fin(reject, { code: 'start' }); }
  });
  const REC_ERR = {
    'not-allowed': 'Máy chưa cho app dùng micro. Bấm biểu tượng ổ khoá cạnh địa chỉ trang, cho phép Micro, rồi thử lại.',
    'service-not-allowed': 'Trình duyệt này chưa cho nhận giọng nói. Trên iPhone: bật Đọc chính tả (Dictation) trong Cài đặt > Bàn phím.',
    'no-speech': 'Chưa nghe thấy tiếng. Bấm Nói rồi đọc to, rõ hơn nhé.',
    'audio-capture': 'Không tìm thấy micro.',
    'network': 'Nhận giọng nói cần có mạng. Kiểm tra mạng rồi thử lại.',
    'aborted': 'Đã dừng.'
  };
  X.recErr = e => REC_ERR[e && e.code] || `Chưa nghe được (lỗi: ${(e && e.code) || 'không rõ'}).`;

  /* So từng từ: đọc số thành chữ, bỏ dấu câu, mở rộng viết tắt (I'm → I am). */
  const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  const words = s => U.expand(s).split(/\s+/).map(w => w.replace(/[^a-z0-9']/g, '')).filter(Boolean).map(w => /^\d+$/.test(w) && +w <= 20 ? NUM[+w] : w);
  X.compare = (expected, said) => {
    const E = String(expected).split(/\s+/).filter(Boolean);
    const eN = E.map(w => words(w).join(' '));
    const g = words(said);
    /* Ghép theo dãy con chung dài nhất (một "từ" của câu gốc có thể thành 2 từ khi mở rộng, ví dụ I'm). */
    const eFlat = [], owner = [];
    eN.forEach((w, i) => w.split(' ').filter(Boolean).forEach(x => { eFlat.push(x); owner.push(i); }));
    const m = eFlat.length, n = g.length;
    const T = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) T[i][j] = eFlat[i] === g[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const hit = new Set();
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (eFlat[i] === g[j]) { hit.add(i); i++; j++; }
      else if (T[i + 1][j] >= T[i][j + 1]) i++; else j++;
    }
    const okWord = E.map((_, k) => { const idx = owner.map((o, x) => o === k ? x : -1).filter(x => x >= 0); return idx.length === 0 || idx.every(x => hit.has(x)); });
    const counted = E.filter((_, k) => eN[k]).length || 1;
    const pct = Math.round(okWord.filter((v, k) => v && eN[k]).length / counted * 100);
    return { pct, html: E.map((w, k) => `<span class="${okWord[k] ? 'x-ok' : 'x-miss'}">${U.esc(w)}</span>`).join(' ') };
  };
  X.bestOf = (expected, alts) => (alts || []).map(a => Object.assign({ said: a }, X.compare(expected, a))).sort((a, b) => b.pct - a.pct)[0] || { said: '', pct: 0, html: U.esc(expected) };

  X.lessonLines = (body, ctx) => {
    if (!body || !X.canSpeak() || !ctx || !(ctx.lines || []).length) return;
    if (body.querySelector('.x-shadow-cta')) return;
    const box = document.createElement('div');
    box.className = 'card x-shadow-cta';
    box.innerHTML = `<div class="grow"><b>Nói theo</b><p class="muted small">Nghe từng câu rồi nói lại. Máy nghe Minh nói và tô xanh từ đúng, tô đỏ từ còn thiếu.</p></div>
      <button class="btn primary" type="button" data-x-shadow>Bắt đầu nói theo</button>`;
    const player = body.querySelector('[data-player]');
    if (player) player.after(box); else body.prepend(box);
    box.querySelector('[data-x-shadow]').onclick = () => X.shadow(ctx);
  };

  X.shadow = ctx => {
    const lines = (ctx.lines || []).filter(l => l && l.en);
    if (!lines.length) return;
    const rate = () => (typeof ctx.rate === 'function' ? ctx.rate() : ctx.rate) || 0.9;
    const res = {}; // chỉ số câu → điểm cao nhất
    let i = 0;
    const t0 = Date.now();
    const play = (slow) => { const l = lines[i]; return Speech.say(l.en, { voice: ctx.vmap ? ctx.vmap[l.sp] : undefined, rate: slow ? 0.7 : rate() }); };
    const draw = wrap => {
      const l = lines[i], r = res[i];
      wrap.querySelector('[data-x-body]').innerHTML = `
        <div class="row between"><span class="muted small">Câu ${i + 1}/${lines.length}${l.sp ? ' · ' + U.esc(l.sp) : ''}</span>
          <span class="small x-done">${Object.keys(res).length} câu đã nói</span></div>
        <p class="en x-line">${r ? r.html : U.esc(l.en)}</p>
        ${l.vi ? `<p class="vi">${U.esc(l.vi)}</p>` : ''}
        <div class="row x-ctrl">
          <button type="button" class="btn" data-x-play>${icon('play')} Nghe</button>
          <button type="button" class="btn ghost small" data-x-slow>Nghe chậm</button>
          <button type="button" class="btn primary x-mic" data-x-mic>${micIcon} <span>Nói</span></button>
        </div>
        <div class="x-res" data-x-res aria-live="polite">${r ? resHtml(r) : '<p class="muted small">Bấm Nghe, rồi bấm Nói và đọc lại câu.</p>'}</div>
        <div class="row between x-nav">
          <button type="button" class="btn ghost" data-x-prev ${i === 0 ? 'disabled' : ''}>${icon('back')} Câu trước</button>
          <button type="button" class="btn" data-x-next>${i === lines.length - 1 ? 'Xong' : 'Câu tiếp'} ${icon('next')}</button>
        </div>`;
      const q = s => wrap.querySelector(s);
      q('[data-x-play]').onclick = () => play(false);
      q('[data-x-slow]').onclick = () => play(true);
      q('[data-x-prev]').onclick = () => { if (i > 0) { stopAll(); i--; draw(wrap); } };
      q('[data-x-next]').onclick = () => { stopAll(); if (i < lines.length - 1) { i++; draw(wrap); } else wrap.querySelector('[data-x]').click(); };
      const mic = q('[data-x-mic]'), out = q('[data-x-res]');
      mic.onclick = async () => {
        if (recNow) { recNow.stop(); return; }
        try { Speech.stop(); } catch (e) { /* */ }
        mic.classList.add('rec'); mic.querySelector('span').textContent = 'Đang nghe… bấm để dừng';
        out.innerHTML = '<p class="muted small">Đọc to câu trên…</p>';
        try {
          const alts = await X.recognize();
          const best = X.bestOf(l.en, alts);
          Store.logTime(Math.min(20, l.en.split(/\s+/).length * 0.8 + 3));
          if (!res[i] || best.pct >= res[i].pct) res[i] = best;
          if (!mic.isConnected) return;
          q('.x-line').innerHTML = best.html;
          out.innerHTML = resHtml(best);
          q('.x-done').textContent = Object.keys(res).length + ' câu đã nói';
        } catch (e) {
          if (mic.isConnected) out.innerHTML = `<p class="err small">${U.esc(X.recErr(e))}</p>`;
        } finally {
          if (mic.isConnected) { mic.classList.remove('rec'); mic.querySelector('span').textContent = 'Nói'; }
        }
      };
    };
    const stopAll = () => { if (recNow) recNow.stop(); try { Speech.stop(); } catch (e) { /* */ } };
    return U.modal({
      title: 'Nói theo: ' + (ctx.title || ''), wide: true,
      html: '<div class="x-shadow" data-x-body></div>',
      actions: [{ label: 'Đóng', value: null }],
      onOpen: wrap => draw(wrap)
    }).then(() => {
      stopAll();
      const vals = Object.values(res);
      if (vals.length) {
        const good = vals.filter(r => r.pct >= 80).length;
        Store.event('speak', 'Nói theo: ' + (ctx.title || ''), vals.length, good, ctx.id ? { lib: ctx.id } : {});
        U.toast(`Đã nói theo ${vals.length} câu, ${good} câu tốt.`);
      }
      void t0;
    });
  };
  const micIcon = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  function resHtml(r) {
    const lv = r.pct >= 80 ? 'ok' : r.pct >= 50 ? 'mid' : 'low';
    const msg = r.pct >= 80 ? 'Tốt lắm!' : r.pct >= 50 ? 'Gần được rồi. Nghe lại rồi nói thêm lần nữa.' : 'Nghe chậm rồi nói từng cụm ngắn nhé.';
    return `<p class="x-score ${lv}"><b>${r.pct}%</b> từ đúng · ${msg}</p>
      <p class="small muted">Máy nghe được: <span class="en">${U.esc(r.said || '—')}</span></p>`;
  }
})(window.App);
