/* today.js — Màn "Hôm nay": mở app là học. Danh sách việc của ngày, mỗi việc một nút. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, D, UI } = A;
  A.Views = A.Views || {};

  const KIND_VI = { review: 'Ôn tập', grammar: 'Ngữ pháp', listen: 'Nghe', learn: 'Từ mới', words: 'Từ vựng', mistakes: 'Sổ lỗi', check: 'Kiểm tra', speak: 'Nói', level: 'Trình độ' }; // v2 extras: speak, level
  const ICON_CHECK = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function ring(pct) {
    const r = 14, c = 2 * Math.PI * r, v = U.clamp(pct, 0, 1) * c;
    return `<svg class="ring" viewBox="0 0 34 34" aria-hidden="true"><circle class="track" cx="17" cy="17" r="${r}"/>
      ${v > 0.5 ? `<circle class="val" cx="17" cy="17" r="${r}" stroke-dasharray="${v.toFixed(1)} ${c.toFixed(1)}"/>` : ''}</svg>`;
  }

  function task({ id, done, title, chip = '', sub = '', btn = '' }) {
    return `<li class="task ${done ? 'done' : ''}" data-task="${id}">
      <span class="chk" aria-label="${done ? 'Đã xong' : 'Chưa xong'}">${done ? ICON_CHECK : ''}</span>
      <div class="txt"><div class="t">${title}${chip}</div>${sub ? `<p class="s">${sub}</p>` : ''}</div>
      <div class="go">${btn}</div></li>`;
  }
  const link = (href, label, kind = 'primary') => `<a class="btn ${kind}" href="${href}">${U.esc(label)}</a>`;
  const button = (attr, label, kind = 'primary') => `<button class="btn ${kind}" ${attr}>${U.esc(label)}</button>`;

  function render(el) {
    const P = Store.P(), set = P.settings;
    const now = new Date(), key = U.dayKey(now);
    const day = Store.allDays()[key] || { s: 0, n: 0, u: [] };
    const goal = Math.max(5, +set.goalMin || 25);
    const mins = U.mins(day.s);
    const streak = D.streak();
    const events = Store.allEvents();

    /* Đếm ngược kỳ thi (nếu có). */
    let exam = '';
    if (set.examDate) {
      const left = U.daysBetween(key, set.examDate);
      if (left >= 0) exam = `<span class="meter exam plain">${U.esc(set.examLabel || 'Kỳ thi')}: ${left === 0 ? 'hôm nay' : 'còn ' + left + ' ngày'}</span>`;
      /* Thi xong (2 tuần đầu): không đếm âm, gợi ý đặt mốc mới. */
      else if (left >= -14) exam = `<a class="meter exam plain" href="#options">${U.esc(set.examLabel || 'Kỳ thi')}: đã xong · đặt mốc mới</a>`;
    }

    /* Việc hôm nay. */
    const rows = [];
    /* Ôn theo kế hoạch hôm nay: tối đa N thẻ/ngày (Cài đặt), thẻ tồn chia dần cho các ngày sau. */
    const plan = D.reviewPlan();
    const todo = plan.cards;
    const dueW = todo.filter(c => c.t === 'v').length, dueM = todo.filter(c => c.t === 'm').length;
    const what = [dueW ? `${dueW} từ` : '', dueM ? `${dueM} lỗi cũ` : ''].filter(Boolean).join(', ');
    const reviewedToday = events.some(e => e.d === key && e.kind === 'review');
    let rSub, rBtn = todo.length ? link('#review', 'Ôn ngay') : '';
    if (todo.length && plan.left > 0) rSub = `Hôm nay ôn ${what}. Còn ${plan.left} thẻ để dành các ngày sau, app tự chia dần.`;
    else if (todo.length) rSub = what + ' đến hạn ôn hôm nay';
    else if (plan.due > 0) { rSub = `Đã ôn đủ ${plan.done} thẻ hôm nay. ${plan.due} thẻ còn lại để mai, không sao.`; rBtn = link('#review', 'Ôn thêm', 'ghost'); }
    else rSub = reviewedToday ? 'Đã ôn hết bài đến hạn.' : 'Không có bài đến hạn. App tự nhắc khi tới ngày ôn.';
    rows.push(task({ id: 'review', done: todo.length === 0, title: 'Ôn tập', sub: rSub, btn: rBtn }));

    const checks = D.unitChecksDue();
    for (const u of checks) {
      rows.push(task({
        id: 'check-' + u.id, done: false,
        title: 'Vòng kiểm tra: ' + U.esc(u.title),
        sub: 'Không có khung quy tắc. Đúng hết là bài được tính Đã đạt.',
        btn: A.Grammar ? button(`data-check="${U.esc(u.id)}"`, 'Làm ngay') : link('#unit-' + u.id, 'Làm ngay')
      }));
    }

    const fu = D.focusUnit();
    /* Đã qua hết mọi bài (không còn bài mới/đang học/cần ôn): đừng bảo "học tiếp" một bài đã đạt. */
    const allPassed = fu && !C.UNITS.some(u => ['new', 'learning', 'review'].includes(D.unit(u.id).st));
    if (allPassed) {
      rows.push(task({
        id: 'grammar', done: true, title: `Ngữ pháp: đã qua hết ${C.UNITS.length} bài`,
        sub: 'App tự đưa vòng kiểm tra khi tới lịch ôn. Muốn luyện thêm thì chọn một bài bất kỳ.',
        btn: link('#grammar', 'Chọn bài', 'ghost')
      }));
    } else if (fu) {
      const fs = D.unit(fu.id), stInfo = C.STATUS[fs.st] || C.STATUS.new;
      const practiced = (day.u || []).includes(fu.id);
      const streakDots = `<span class="dots" aria-label="${fs.streak || 0} trên 2 vòng đúng hết"><i class="${(fs.streak || 0) >= 1 ? 'on' : ''}"></i><i class="${(fs.streak || 0) >= 2 ? 'on' : ''}"></i></span>`;
      const sub = fs.st === 'new'
        ? 'Bài mới. Đọc khung quy tắc rồi luyện vòng đầu tiên.'
        : `${streakDots} Đúng hết 2 vòng liền để qua bài.`;
      rows.push(task({
        id: 'grammar', done: practiced,
        title: 'Ngữ pháp: ' + U.esc(fu.title), chip: ` <span class="${stInfo.cls}">${stInfo.name}</span>`,
        sub, btn: link('#unit-' + fu.id, fs.st === 'new' ? 'Bắt đầu' : 'Học tiếp', practiced ? 'ghost' : 'primary')
      }));
    }

    const target = Math.max(1, +set.newPerDay || 8);
    const learned = D.newLearnedToday(), avail = D.newWords().length, pend = D.pendingWords().length;
    let wSub = `Hôm nay đã học ${learned}/${target} từ`;
    if (avail) wSub += `. Còn ${avail} từ đang chờ học.`;
    else if (pend) wSub += `. Có ${pend} từ chưa soạn thẻ.`;
    else wSub += '. Chưa có từ mới: thêm từ Minh đang học.';
    let wBtn;
    if (learned < target && avail) wBtn = link('#learn', 'Học từ mới');
    else if (pend) wBtn = link('#words', 'Soạn thẻ', learned >= target ? 'ghost' : 'primary');
    else wBtn = link('#words', 'Thêm từ', learned >= target ? 'ghost' : 'primary');
    const pauseNew = plan.pauseNew && learned < target;
    if (pauseNew) {
      wSub = `Tạm dừng từ mới vài ngày: còn ${plan.due} thẻ ôn tồn, ôn bớt trước cho nhẹ. Muốn học vẫn bấm được.`;
      wBtn = avail ? link('#learn', 'Học từ mới', 'ghost') : '';
    }
    rows.push(task({ id: 'words', done: learned >= target || pauseNew, title: pauseNew ? 'Từ mới (tạm dừng)' : 'Từ mới', sub: wSub, btn: wBtn }));

    const listened = events.some(e => e.d === key && e.kind === 'listen');
    rows.push(task({
      id: 'listen', done: listened, title: 'Nghe',
      sub: listened ? 'Đã nghe hôm nay. Nghe thêm một bài nếu còn sức.' : 'Một bài nghe mới, có bảng từ trước và dịch từng câu.',
      btn: link('#listen', listened ? 'Nghe thêm' : 'Nghe', listened ? 'ghost' : 'primary')
    }));

    const doneCount = (rows.join('').match(/class="task done"/g) || []).length;

    /* Lần đầu dùng app. */
    const fresh = Store.cards().length === 0 && !Object.values(P.units || {}).some(u => u && u.st && u.st !== 'new');
    const firstRun = fresh ? `<div class="card tint firstrun section">
        <h2>Cách dùng app</h2>
        <ol>
          <li><b>Từ vựng:</b> thêm từ Minh đang học (từ 4English hay từ bài học), bấm Soạn thẻ. ${U.esc(A.AI ? A.AI.name() : 'AI')} viết nghĩa, cụm từ, câu mẫu.</li>
          <li><b>Ngữ pháp:</b> chọn bài, bấm Luyện vòng mới. Khung quy tắc nằm trên mỗi vòng, đúng hết 2 vòng liền là qua bài.</li>
          <li><b>Mỗi ngày:</b> mở app, làm hết danh sách trên. App tự nhắc ôn lại đúng lúc sắp quên.</li>
        </ol></div>` : '';

    /* Nghỉ lâu rồi quay lại: chào, nói rõ không phải ôn hết một lúc. */
    const off = plan.back - 1;
    const welcome = off >= 6 && !day.n ? `<div class="card tint section welcome-back" data-welcome>
        <h2>Chào mừng Minh quay lại!</h2>
        <p>${plan.due > todo.length
          ? `Nghỉ ${off} ngày nên có ${plan.due} thẻ đến hạn. Không cần ôn hết một lúc: hôm nay ôn ${todo.length} thẻ, thẻ còn nhớ khá ôn trước, phần còn lại app chia dần cho các ngày sau.${plan.pauseNew ? ' Từ mới tạm dừng vài ngày cho nhẹ.' : ''}`
          : `Nghỉ ${off} ngày rồi. Bắt đầu nhẹ nhàng: ${todo.length ? `ôn ${todo.length} thẻ đến hạn trước` : 'học vài từ mới hoặc một bài nghe ngắn'}, 10–15 phút là đủ.`}</p>
        <p class="muted small">Mỗi ngày ôn tối đa ${plan.cap || 'không giới hạn'} thẻ (đổi trong Cài đặt).</p></div>` : '';
    /* Bản trên máy (không đăng nhập): bộ nhớ trình duyệt chỉ ~5 MB. */
    const localFull = Store.backend === 'local' && Store.localChars && (Store.errorCode === 'local_full' || Store.localChars() > 2e6)
      ? `<div class="card err-card section" data-local-full><h2>Bộ nhớ trình duyệt sắp đầy</h2>
        <p>Dữ liệu học trên máy này đã khoảng ${(Store.localChars() / 1e6).toFixed(1)} triệu ký tự, gần chạm giới hạn của trình duyệt${Store.errorCode === 'local_full' ? ' và <b>tiến độ mới chưa lưu được</b>' : ''}.
        Hãy vào Cài đặt → Tải file sao lưu, rồi dùng bản web đăng nhập Google (lưu trên mạng, không giới hạn).</p>
        <p><a class="btn primary" href="#options">Mở Cài đặt</a></p></div>` : '';

    const recent = events.slice(0, 5);
    const recentHtml = recent.length ? `<div class="section recent"><h2>Gần đây</h2><ul class="list">${recent.map(e => {
      const when = e.d === key ? 'hôm nay' : e.d === U.addDays(key, -1) ? 'hôm qua' : U.viShort(e.d);
      const score = e.n ? ` · ${e.k}/${e.n}` : '';
      return `<li class="li"><span><span class="tag">${U.esc(KIND_VI[e.kind] || e.kind)}</span> ${U.esc(e.title || '')}${score}</span><span class="when">${when}</span></li>`;
    }).join('')}</ul></div>` : '';

    el.innerHTML = `<div class="page v-today">
      <div class="today-head">
        <div><h1 class="hand">${U.WEEKDAYS[now.getDay()]}, ${U.viShort(key)}</h1>
          <p class="sub">${doneCount >= rows.length ? 'Xong hết việc hôm nay. Giỏi lắm!' : 'Việc hôm nay, làm từ trên xuống.'}</p></div>
        <div class="meters">
          <span class="meter" title="Phút học hôm nay">${ring(mins / goal)}${mins}/${goal} phút</span>
          <span class="meter streak plain">Chuỗi <b>${streak}</b> ngày</span>
          ${exam}
        </div>
      </div>
      <div class="progress-line"><span>Xong ${doneCount}/${rows.length} việc</span>${U.bar(doneCount / rows.length * 100)}</div>
      ${localFull}${welcome}${A.Level && !welcome ? A.Level.todayCard() : ''}
      <ul class="tasks">${rows.join('')}</ul>
      ${firstRun}
      ${recentHtml}
      <div class="section report-cta"><button class="btn" data-report>Báo cáo hôm nay cho file 02</button>
        <p class="muted small">Chép kết quả hôm nay sang file 02 trên Google Drive.</p></div>
    </div>`;

    const rep = el.querySelector('[data-report]');
    if (rep) rep.onclick = () => { if (A.showReport02) A.showReport02(1); };

    el.querySelectorAll('[data-check]').forEach(b => b.onclick = () => {
      const id = b.dataset.check;
      if (A.Grammar && typeof A.Grammar.start === 'function') A.Grammar.start(id, { check: true });
      else A.go('#unit-' + id);
    });
    if (A.Level) A.Level.bindToday(el); // v2 extras: kiểm tra trình độ
    if (A.Extras && A.Extras.today) A.Extras.today(el); // v2 extras: chuỗi mềm, tóm tắt tuần, ôn nhanh
  }

  A.Views.today = { title: 'Hôm nay', render };
})(window.App);
