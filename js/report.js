/* report.js — "Báo cáo cho file 02": tóm tắt kết quả học trong app bằng tiếng Việt,
   để Minh dán vào file 02 trên Google Drive hoặc gửi cho AI cập nhật file 02.
   A.report02({ days }) → chữ thường (days = 1 hôm nay, 3, 7…). A.showReport02(days) mở hộp thoại có nút Sao chép.
   Ghi thêm: ngày học lần đầu của một thẻ (srs.first) để biết từ nào là "từ mới học" trong khoảng ngày. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, SRS, D } = A;

  /* Đóng dấu lần học đầu tiên vào trạng thái thẻ (thẻ mới → lần chấm đầu). */
  if (SRS && typeof SRS.rate === 'function' && !SRS.rate.__stamped) {
    const orig = SRS.rate;
    const wrapped = function (prev, g, now) {
      const out = orig.apply(this, arguments);
      try {
        const t = now || Date.now();
        if (out && typeof out === 'object') {
          if (prev && prev.first) out.first = prev.first;
          else if (!prev || !prev.st) out.first = t;
        }
      } catch (e) { /* bỏ qua */ }
      return out;
    };
    wrapped.__stamped = true;
    SRS.rate = wrapped;
  }

  const SKILL_VI = { w: 'Từ vựng', m: 'Ôn lỗi cũ', g: 'Ngữ pháp', l: 'Nghe', r: 'Đọc', x: 'Viết' };
  const pct = (k, n) => n ? Math.round(k / n * 100) : 0;
  const first = c => c.srs && (c.srs.first || (c.srs.reps === 1 && c.srs.last) || 0);
  const ans = a => Array.isArray(a) ? a[0] : a;

  A.report02 = ({ days = 1 } = {}) => {
    days = Math.max(1, Math.min(31, +days || 1));
    const today = U.dayKey();
    const from = U.addDays(today, -(days - 1));
    const inRange = k => k && k >= from && k <= today;
    const inRangeT = t => t && inRange(U.dayKey(new Date(t)));
    const allDays = Store.allDays();
    const P = Store.P();
    const out = [];
    const range = days === 1 ? `hôm nay, ${U.WEEKDAYS[new Date().getDay()]} ${U.viDate(today)}` : `${days} ngày, từ ${U.viDate(from)} đến ${U.viDate(today)}`;
    out.push(`BÁO CÁO HỌC TRÊN APP TIẾNG ANH BY MINH (${range})`);
    out.push('Cách dùng: dán vào file 02 trên Google Drive, hoặc gửi cho AI kèm câu "Cập nhật file 02 theo báo cáo này".');
    out.push('');

    /* 1. Thời gian và độ đúng */
    let sec = 0, n = 0, k = 0; const sk = {}; const perDay = [];
    for (let i = days - 1; i >= 0; i--) {
      const key = U.addDays(today, -i), d = allDays[key];
      if (!d) continue;
      sec += d.s || 0; n += d.n || 0; k += d.k || 0;
      for (const [s, v] of Object.entries(d.sk || {})) { const t = sk[s] = sk[s] || [0, 0]; t[0] += v[0] || 0; t[1] += v[1] || 0; }
      if ((d.s || 0) > 0 || d.n) perDay.push(`${U.viShort(key)}: ${U.mins(d.s)} phút, ${d.k || 0}/${d.n || 0} câu đúng`);
    }
    out.push('1. THỜI GIAN VÀ ĐỘ ĐÚNG');
    if (!n && !sec) out.push('- Chưa học trên app trong khoảng này.');
    else {
      out.push(`- Học ${U.mins(sec)} phút, làm ${n} câu, đúng ${k} (${pct(k, n)}%).`);
      const parts = Object.entries(sk).filter(([, v]) => v[0]).map(([s, v]) => `${SKILL_VI[s] || s} ${v[1]}/${v[0]}`);
      if (parts.length) out.push(`- Theo phần: ${parts.join('; ')}.`);
      if (days > 1 && perDay.length) out.push(`- Từng ngày: ${perDay.join(' | ')}.`);
    }
    out.push(`- Chuỗi ngày học liền: ${D.streak()} ngày.`);
    out.push('');

    /* 2. Từ vựng */
    const words = D.words();
    const newW = words.filter(c => inRangeT(first(c)));
    const revW = words.filter(c => c.srs && inRangeT(c.srs.last) && !newW.includes(c));
    out.push('2. TỪ VỰNG');
    out.push(newW.length ? `- Từ mới đã học (${newW.length}): ${newW.map(c => `${c.w} (${c.vi})`).join('; ')}.` : '- Chưa học từ mới nào.');
    if (revW.length) out.push(`- Từ đã ôn lại (${revW.length}): ${revW.map(c => c.w).join(', ')}.`);
    const ev = Store.allEvents().filter(e => inRange(e.d));
    const rv = ev.filter(e => e.kind === 'review' || e.kind === 'learn');
    if (rv.length) {
      const rn = rv.reduce((s, e) => s + (+e.n || 0), 0), rk = rv.reduce((s, e) => s + (+e.k || 0), 0);
      out.push(`- Các buổi ôn/học từ: ${rv.length} lần, đúng ${rk}/${rn}.`);
    }
    out.push(`- Trong app có ${words.length} từ; ${D.pendingWords().length} từ chờ AI soạn thẻ; ${D.newWords().length} từ chờ học.`);
    out.push('');

    /* 3. Ngữ pháp: dùng lịch sử từng bài (hist) */
    out.push('3. NGỮ PHÁP');
    let any = false;
    for (const u of C.UNITS) {
      const s = P.units[u.id];
      if (!s || !Array.isArray(s.hist)) continue;
      const h = s.hist.filter(x => inRange(x.d));
      if (!h.length) continue;
      any = true;
      const KIND = { mc: 'chọn', type: 'gõ', write: 'viết câu' };
      const rounds = h.map(x => `${x.k}/${x.n}${x.check ? ' (vòng kiểm tra)' : ''}${x.kind && x.kind !== 'mc' ? ' [' + (KIND[x.kind] || x.kind) + ']' : ''}`).join(', ');
      const st = C.STATUS[s.st] || C.STATUS.new;
      let change = '';
      if (s.st === 'pending' && inRange(s.passDay)) change = ' → đúng hết 2 vòng liền, chuyển sang "Chờ kiểm tra" (ngày khác làm vòng kiểm tra không có khung)';
      else if (s.st === 'mastered' && h.some(x => x.check && x.n && x.k === x.n)) change = ' → vòng kiểm tra đúng hết: "Đã đạt"';
      else if (s.st === 'review' && h.some(x => x.check && x.k < x.n)) change = ' → vòng kiểm tra còn sai: "Cần ôn"';
      out.push(`- ${u.title}: ${h.length} vòng (${rounds}). Trạng thái: ${st.name}${change}.${s.st === 'learning' || s.st === 'review' ? ` Đang có ${s.streak || 0}/2 vòng đúng hết liền.` : ''}`);
    }
    if (!any) out.push('- Chưa luyện vòng ngữ pháp nào.');
    out.push('');

    /* 4. Lỗi mới */
    /* Bỏ các lỗi chép sẵn từ file 02 (src 'File 02') vì file 02 đã có. */
    const ms = D.mistakes().filter(c => inRange(c.date) && c.src !== 'File 02').sort((a, b) => (a.upd || 0) - (b.upd || 0));
    out.push('4. LỖI SAI (đã vào Sổ lỗi)');
    if (!ms.length) out.push('- Không có lỗi mới.');
    for (const c of ms.slice(0, 25)) {
      const q = c.kind === 'write' ? `Dịch: "${c.vi}"` : `"${c.q}"`;
      const unit = c.unit && C.UNIT[c.unit] ? ` [${C.UNIT[c.unit].title}]` : (c.src ? ` [${c.src}]` : '');
      const why = c.why ? ` Vì: ${c.why}` : '';
      out.push(`- ${q}${unit}: Minh ${c.kind === 'mc' ? 'chọn' : 'viết'} "${c.given || '(bỏ trống)'}", đúng là "${ans(c.a)}"${c.fixedText && c.kind === 'write' ? ` (sửa: ${c.fixedText})` : ''}.${why}${c.times > 1 ? ` (sai ${c.times} lần)` : ''}`);
    }
    if (ms.length > 25) out.push(`- … và ${ms.length - 25} lỗi nữa (xem Sổ lỗi trong app).`);
    out.push('');

    /* 5. Nghe */
    const ls = ev.filter(e => e.kind === 'listen').sort((a, b) => a.t - b.t);
    out.push('5. NGHE (bài trong app, giọng AI đọc)');
    if (!ls.length) out.push('- Chưa làm bài nghe nào.');
    for (const e of ls) out.push(`- ${U.viShort(e.d)} "${e.title}": câu hỏi ${e.n ? `${e.k}/${e.n}` : '(không làm)'}${e.dn ? `, chép chính tả ${e.dk}/${e.dn}` : ''}.`);
    /* Chỉ bài nghe ngoài app Minh ghi trong app (task 'Ngoài app'); các dòng chép từ file 02 thì file 02 đã có. */
    const ext = (P.extLog || []).filter(r => inRange(r.d) && r.task === 'Ngoài app');
    for (const r of ext) out.push(`- ${U.viShort(r.d)} ${r.title} (ngoài app${r.task ? ', ' + r.task : ''}): lần 1 ${r.s1}; lần 2 ${r.s2}${r.note && r.note !== '—' ? `; chưa nghe ra: ${r.note}` : ''}.`);
    out.push('');

    /* 6. Sắp tới */
    const tmr = Date.now() + 864e5;
    const due = D.dueCards(tmr);
    const dw = due.filter(c => c.t === 'v').length, dm = due.filter(c => c.t === 'm').length;
    const checks = D.unitChecksDue(tmr);
    const fu = D.focusUnit();
    /* Bài kiểm tra trình độ trong khoảng ngày (v2 extras): Đọc, Nghe */
    const lts = (P.levelTests || []).filter(t => inRange(t.d) && t.r);
    if (lts.length) {
      const nm = x => x === 'A0' ? 'dưới A1' : x;
      const one = (name, R, k, t) => R ? `${name}: vững ${nm(R.passed)}, nên ra bài ${R.rec}${t.applied && t.applied[k] ? ' (đã áp dụng)' : ''} (điểm ${Object.entries(R.sc || {}).map(([lv, x]) => `${lv} ${x[0]}/${x[1]}`).join(', ')})` : `${name}: chưa làm`;
      out.push('KIỂM TRA TRÌNH ĐỘ (bài có sẵn trong app, không dùng AI)');
      for (const t of lts) out.push(`- ${U.viDate(t.d)}: ${one('Đọc', t.r, 'r', t)}; ${one('Nghe', t.l, 'l', t)}.`);
      out.push('');
    }
    out.push('6. SẮP TỚI');
    out.push(`- Đến hết ngày mai: ${dw} từ và ${dm} lỗi cũ cần ôn.`);
    if (checks.length) out.push(`- Vòng kiểm tra đến hạn: ${checks.map(u => u.title).join('; ')}.`);
    if (fu) out.push(`- Bài ngữ pháp chính: ${fu.title} (${(C.STATUS[D.unit(fu.id).st] || C.STATUS.new).name}).`);
    const notYet = (P.settings.examDate && P.settings.examDate >= today) ? `- ${P.settings.examLabel || 'Kỳ thi'}: ${U.viDate(P.settings.examDate)} (còn ${U.daysBetween(today, P.settings.examDate)} ngày).` : '';
    if (notYet) out.push(notYet);
    if (A.Level && A.Level.due() && A.Level.last()) out.push('- Đã khoảng 6 tuần từ lần kiểm tra trình độ trước: nên làm lại (Cài đặt → Kiểm tra trình độ).');
    return out.join('\n');
  };

  /* Hộp thoại báo cáo, có chọn số ngày và nút Sao chép. */
  A.showReport02 = async (days = 1) => {
    try { await Store.loadLogs(); } catch (e) { /* dùng phần đã có */ }
    let cur = days;
    const html = `<p class="muted small">Dán vào file 02 trên Google Drive, hoặc gửi cho AI kèm câu: <b>Cập nhật file 02 theo báo cáo này</b>.</p>
      <div class="seg" role="group" data-rdays>${[[1, 'Hôm nay'], [3, '3 ngày'], [7, '7 ngày']].map(([v, l]) => `<button type="button" data-v="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>
      <textarea class="report02" rows="14" readonly data-report aria-label="Báo cáo cho file 02"></textarea>`;
    return U.modal({
      title: 'Báo cáo cho file 02', wide: true, html,
      actions: [{ label: 'Đóng', value: null }, {
        label: 'Sao chép', value: 'copy', kind: 'primary', onClick: wrap => {
          const t = wrap.querySelector('[data-report]').value;
          U.copy(t).then(ok => U.toast(ok ? 'Đã sao chép báo cáo. Dán vào file 02 nhé.' : 'Không sao chép được: chọn hết chữ trong ô rồi chép tay.', ok ? '' : 'warn'));
          return false;
        }
      }],
      onOpen: wrap => {
        const ta = wrap.querySelector('[data-report]');
        const draw = () => { ta.value = A.report02({ days: cur }); };
        draw();
        wrap.querySelector('[data-rdays]').addEventListener('click', e => {
          const b = e.target.closest('button[data-v]'); if (!b) return;
          cur = +b.dataset.v;
          wrap.querySelectorAll('[data-rdays] button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
          draw();
        });
      }
    });
  };
})(window.App);
