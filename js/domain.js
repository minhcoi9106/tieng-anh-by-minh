/* domain.js — Quy tắc học dùng chung: thẻ từ, thẻ lỗi, trạng thái bài ngữ pháp.
   Các màn hình (Hôm nay, Từ vựng, Ngữ pháp, Nghe, Sổ lỗi) đều gọi vào đây. */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, SRS } = A;
  const D = A.D = {};

  /* ---------------- Thẻ ---------------- */
  D.words = () => Store.cards().filter(c => c.t === 'v');
  D.mistakes = () => Store.cards().filter(c => c.t === 'm');
  D.isDue = (c, now = Date.now()) => !c.sus && c.srs && c.srs.st > 0 && c.srs.due <= U.endOfDay(now);
  D.dueCards = (now = Date.now()) => Store.cards().filter(c => D.isDue(c, now)).sort((a, b) => a.srs.due - b.srs.due);
  /* Từ đã soạn xong (có nghĩa, câu mẫu) nhưng chưa học. */
  D.newWords = () => D.words().filter(c => c.ready && !c.sus && (!c.srs || c.srs.st === 0)).sort((a, b) => a.created - b.created);
  /* Từ Minh gõ vào nhưng AI chưa soạn thẻ. */
  D.pendingWords = () => D.words().filter(c => !c.ready && !c.sus);
  D.findWord = w => { const k = U.norm(w); return D.words().find(c => U.norm(c.w) === k); };
  D.newLearnedToday = () => Store.day().nw || 0;

  D.addWord = (data) => {
    const ex = D.findWord(data.w);
    if (ex) { Object.assign(ex, data, { id: ex.id, srs: ex.srs }); return Store.putCard(ex); }
    return Store.putCard(Object.assign({ t: 'v', srs: SRS.newState(), ready: false, src: 'tay' }, data));
  };

  /* Lưu một câu làm sai vào Sổ lỗi. it: câu hỏi của Runner; res: kết quả; meta: {unit, src} */
  D.addMistake = (it, res, meta = {}) => {
    const key = U.norm(it.kind === 'write' ? it.vi : it.q);
    const old = D.mistakes().find(c => U.norm(c.kind === 'write' ? c.vi : c.q) === key);
    const now = Date.now();
    if (old) {
      old.times = (old.times || 1) + 1; old.given = res.given || ''; old.date = U.dayKey(); old.fixed = false;
      old.srs = SRS.rate(old.srs && old.srs.st > 0 ? old.srs : SRS.newState(), 1, now);
      return Store.putCard(old);
    }
    const card = {
      t: 'm', kind: it.kind, q: it.q || '', opts: it.opts || null, a: it.a, vi: it.vi || '', why: res.aiWhy || it.why || '', hint: it.hint || '',
      given: res.given || '', fixedText: res.fixed || '', unit: meta.unit || '', src: meta.src || '', date: U.dayKey(), times: 1,
      srs: SRS.rate(SRS.newState(), 1, now)
    };
    return Store.putCard(card);
  };

  /* Chấm điểm một thẻ (1 sai, 2 khó, 3 nhớ, 4 dễ). */
  D.rateCard = (card, grade) => {
    card.srs = SRS.rate(card.srs, grade);
    if (card.t === 'm') card.fixed = card.srs.st === 2 && card.srs.s >= 21;
    Store.putCard(card);
    return card;
  };

  /* Nghĩa dự phòng khi Minh có ít từ (để làm đáp án nhiễu). */
  const FALLBACK = [['house', 'ngôi nhà'], ['water', 'nước'], ['teacher', 'giáo viên'], ['open', 'mở'], ['busy', 'bận'], ['cheap', 'rẻ'], ['buy', 'mua'], ['late', 'muộn'], ['machine', 'máy móc'], ['meeting', 'cuộc họp'], ['send', 'gửi'], ['tired', 'mệt'], ['early', 'sớm'], ['office', 'văn phòng'], ['repair', 'sửa chữa'], ['price', 'giá'], ['quiet', 'yên tĩnh'], ['customer', 'khách hàng']];
  function distract(card, field, n) {
    const pool = D.words().filter(c => c.id !== card.id && c[field] && U.norm(c[field]) !== U.norm(card[field])).map(c => c[field]);
    const fb = FALLBACK.map(f => field === 'w' ? f[0] : f[1]).filter(x => U.norm(x) !== U.norm(card[field]));
    const out = [...new Set(U.shuffle(pool))].slice(0, n);
    for (const x of U.shuffle(fb)) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
    return out;
  }

  /* Tạo câu ôn cho một thẻ từ. Kiểu câu đổi dần theo số lần đã ôn để học cách DÙNG từ. */
  D.vocabItem = (card, forceMode) => {
    const reps = (card.srs && card.srs.reps) || 0;
    const exs = (card.ex || []).filter(e => e.cloze && e.ans);
    let modes;
    if (reps === 0) modes = ['meaning'];
    else if (reps === 1) modes = ['recall'];
    else if (reps === 2) modes = exs.length ? ['cloze'] : ['recall'];
    else modes = exs.length ? ['cloze', 'cloze', 'listen', 'recall', 'meaning'] : ['listen', 'recall', 'meaning'];
    const mode = forceMode || U.pick(modes, 1)[0];
    const base = { ref: { type: 'card', id: card.id }, skill: 'w', mode };
    if (mode === 'meaning') return Object.assign(base, {
      kind: 'mc', prompt: 'Chọn nghĩa đúng', q: card.w + ' ___', opts: [card.vi, ...distract(card, 'vi', 3)], a: card.vi,
      say: card.w, autoSay: true, vi: '', why: card.note || '', showFull: false, extra: exampleHtml(card)
    });
    if (mode === 'recall') return Object.assign(base, {
      kind: 'mc', prompt: `Từ nào nghĩa là "${card.vi}"?`, q: '___', opts: [card.w, ...distract(card, 'w', 3)], a: card.w,
      why: '', showFull: false, extra: exampleHtml(card)
    });
    if (mode === 'cloze') {
      const e = U.pick(exs, 1)[0];
      return Object.assign(base, {
        kind: 'type', prompt: `Điền từ (nghĩa: ${card.vi}). Gợi ý: bắt đầu bằng "${e.ans.slice(0, 1)}"`, q: e.cloze, a: [e.ans], vi: e.vi,
        say: '', why: card.note || ''
      });
    }
    /* listen */
    return Object.assign(base, {
      kind: 'type', prompt: 'Nghe rồi gõ lại từ', q: '___', a: [card.w], say: card.w, autoSay: true, vi: card.vi,
      why: '', showFull: false, extra: `<p class="vi">${U.esc(card.w)}: ${U.esc(card.vi)}</p>`
    });
  };
  function exampleHtml(card) {
    const e = (card.ex || [])[0];
    return e ? `<p class="full">${U.esc(e.en)} ${A.UI.sayBtn(e.en)}</p><p class="vi">${U.esc(e.vi)}</p>` : '';
  }

  /* Câu ôn cho một thẻ lỗi: hỏi lại đúng câu đó (đáp án được xáo lại). */
  D.mistakeItem = card => ({
    kind: card.kind === 'show' ? 'mc' : card.kind, q: card.q, opts: card.opts, a: card.a, vi: card.vi, why: card.why, hint: card.hint,
    prompt: 'Ôn lỗi cũ' + (card.unit && C.UNIT[card.unit] ? ': ' + C.UNIT[card.unit].title : ''),
    ref: { type: 'card', id: card.id }, skill: 'm'
  });

  /* ---------------- Bài ngữ pháp ---------------- */
  D.unit = id => Store.P().units[id] || { st: 'new' };
  D.setUnit = (id, patch) => { const P = Store.P(); P.units[id] = Object.assign({ st: 'new' }, P.units[id] || {}, patch); Store.saveProfile(); return P.units[id]; };
  /* Bài đang học chính: bài Minh chọn, nếu không thì bài Cần ôn / Đang học đầu tiên, nếu không thì bài chưa học đầu tiên. */
  D.focusUnit = () => {
    const P = Store.P();
    const f = C.UNIT[P.focus];
    if (f && ['new', 'learning', 'review'].includes(D.unit(f.id).st)) return f;
    return C.UNITS.find(u => D.unit(u.id).st === 'review') || C.UNITS.find(u => D.unit(u.id).st === 'learning') || C.UNITS.find(u => D.unit(u.id).st === 'new') || C.UNITS[0];
  };
  /* Bài cần kiểm tra lại hôm nay (không có khung quy tắc). */
  D.unitChecksDue = (now = Date.now()) => C.UNITS.filter(u => {
    const s = D.unit(u.id);
    return ['pending', 'mastered'].includes(s.st) && s.srs && s.srs.due <= U.endOfDay(now);
  });
  D.unitsByStatus = st => C.UNITS.filter(u => D.unit(u.id).st === st);

  /* Gọi sau mỗi vòng ngữ pháp. check = vòng kiểm tra (không có khung quy tắc).
     Quy tắc qua bài: đúng hết 2 vòng liền → "Chờ kiểm tra"; hôm sau (ngày khác) đúng hết vòng kiểm tra → "Đã đạt".
     Sai trong vòng kiểm tra → "Cần ôn" (luyện lại có khung). */
  D.unitRoundDone = (id, { n, k, kind = 'mc', check = false }) => {
    const today = U.dayKey();
    const s = Object.assign({ st: 'new', rounds: 0, streak: 0, hist: [] }, D.unit(id));
    const perfect = n > 0 && k === n;
    let msg = '';
    s.rounds = (s.rounds || 0) + 1; s.last = today;
    s.hist = (s.hist || []).concat([{ d: today, n, k, kind, check }]).slice(-40);
    if (s.st === 'new') s.st = 'learning';
    if (!check) {
      s.streak = perfect ? (s.streak || 0) + 1 : 0;
      if (s.streak >= 2 && (s.st === 'learning' || s.st === 'review')) {
        s.st = 'pending'; s.passDay = today;
        const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(4, 0, 0, 0);
        s.srs = Object.assign(SRS.newState(), { st: 2, s: 1, d: 5, reps: 1, last: Date.now(), due: tomorrow.getTime() });
        msg = 'Đúng hết 2 vòng liền! Bài chuyển sang "Chờ kiểm tra". Ngày mai làm một vòng không có khung quy tắc, đúng hết là Đã đạt.';
      } else if (perfect) msg = 'Đúng hết! Thêm 1 vòng đúng hết nữa là qua bài.';
      else msg = 'Chưa đúng hết. Cần 2 vòng liền đúng hết để qua bài.';
    } else {
      if (perfect) {
        if (s.st === 'pending' && s.passDay !== today) { s.st = 'mastered'; msg = 'Đã đạt! Bài này sẽ thỉnh thoảng quay lại để ôn.'; }
        else msg = 'Đúng hết vòng kiểm tra.';
        s.srs = SRS.rate(s.srs || SRS.newState(), 3);
      } else {
        s.st = 'review'; s.streak = 0;
        s.srs = SRS.rate(s.srs || SRS.newState(), 1);
        msg = 'Vòng kiểm tra còn câu sai. Bài chuyển sang "Cần ôn": luyện lại có khung quy tắc, đúng hết 2 vòng liền là được.';
      }
    }
    Store.P().units[id] = s; Store.saveProfile(); Store.logUnit(id);
    return { state: s, msg };
  };

  /* Câu hỏi gần đây của một bài (để AI không lặp lại). */
  D.recentQs = unitId => {
    const P = Store.P();
    return ((P.recentQ || {})[unitId] || []);
  };
  D.rememberQs = (unitId, qs) => {
    const P = Store.P(); P.recentQ = P.recentQ || {};
    P.recentQ[unitId] = (P.recentQ[unitId] || []).concat(qs).slice(-40);
    Store.saveProfile();
  };
  D.noteAI = note => { const P = Store.P(); P.aiNotes = (P.aiNotes || []).concat([note]).slice(-20); Store.saveProfile(); };

  /* ---------------- Kế hoạch ôn mỗi ngày ---------------- */
  /* Ôn tối đa bao nhiêu thẻ mỗi ngày (Cài đặt; mặc định 150, 0 = không giới hạn). Nghỉ lâu quay lại có cả trăm
     thẻ đến hạn: app chỉ đưa phần của hôm nay, phần còn lại tự chia dần cho các ngày sau. */
  D.reviewCap = () => { const v = Store.set().reviewPerDay; return v == null || v === '' ? 150 : Math.max(0, Math.round(+v) || 0); };
  D.reviewedToday = () => (Store.allDays()[U.dayKey()] || {}).rv || 0;
  /* Số ngày từ lần học gần nhất trước hôm nay (1 = hôm qua có học, 0 = chưa từng học). */
  D.daysAway = (today = U.dayKey()) => {
    const days = Store.allDays();
    const keys = Object.keys(days).filter(k => k < today && D.studied(k)).sort();
    if (keys.length) return U.daysBetween(keys[keys.length - 1], today);
    const older = (Store.P().logMonths || []).filter(m => m < today.slice(0, 7) && !Store.S.logs[m]);
    if (older.length) return U.daysBetween((Object.keys(Store.S.logs).sort()[0] || today.slice(0, 7)) + '-01', today);
    return 0;
  };
  /* Khi thẻ tồn nhiều hơn sức ôn: thẻ đang học dở trước, rồi thẻ còn nhớ khá (cứu được nhiều nhất, ít sai đỡ nản). */
  D.reviewOrder = (cards, now = Date.now()) => cards.slice().sort((a, b) => {
    const la = a.srs.st === 2 ? 1 : 0, lb = b.srs.st === 2 ? 1 : 0;
    return la !== lb ? la - lb : SRS.recall(b.srs, now) - SRS.recall(a.srs, now);
  });
  D.reviewPlan = (now = Date.now()) => {
    const due = D.dueCards(now), cap = D.reviewCap(), done = D.reviewedToday();
    const room = cap ? Math.max(0, cap - done) : due.length;
    const cards = due.length > room ? D.reviewOrder(due, now).slice(0, room) : due;
    return {
      due: due.length, cards, left: due.length - cards.length, cap, done, back: D.daysAway(U.dayKey(new Date(now))),
      /* Thẻ tồn hơn 1,5 ngày ôn: tạm dừng từ mới (mỗi từ mới kéo theo nhiều lượt ôn sau này). */
      pauseNew: cap > 0 && due.length + done > cap * 1.5
    };
  };

  /* ---------------- Chuỗi ngày học ---------------- */
  D.studied = day => { const d = Store.allDays()[day]; return !!d && (d.n >= 5 || d.s >= 300); };
  D.streak = () => {
    let k = U.dayKey(), n = 0;
    if (!D.studied(k)) k = U.addDays(k, -1);
    while (D.studied(k)) { n++; k = U.addDays(k, -1); }
    return n;
  };
})(window.App);
