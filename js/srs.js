/* srs.js — Lịch ôn ngắt quãng theo thuật toán FSRS-5 (rút gọn).
   Điểm: 1 = Quên (sai), 2 = Khó (đúng nhưng chật vật / sai chính tả nhỏ), 3 = Nhớ (đúng), 4 = Dễ.
   Trạng thái thẻ: 0 mới, 1 đang học, 2 ôn, 3 học lại. */
window.App = window.App || {};
(function (A) {
  const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
    1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  const DECAY = -0.5, FACTOR = 19 / 81, DAY = 864e5, MIN = 6e4;
  const RETAIN = 0.9, MAX_IVL = 3650;

  const clampD = d => Math.min(10, Math.max(1, d));
  const s0 = g => W[g - 1];
  const d0 = g => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
  const retr = (t, s) => Math.pow(1 + FACTOR * t / s, DECAY);
  const nextD = (d, g) => {
    const dd = -W[6] * (g - 3);
    const d1 = d + dd * (10 - d) / 9;
    return clampD(W[7] * d0(4) + (1 - W[7]) * d1);
  };
  const recallS = (d, s, r, g) => s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  const forgetS = (d, s, r) => Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]));
  const shortS = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));
  const ivlDays = s => {
    const raw = s / FACTOR * (Math.pow(RETAIN, 1 / DECAY) - 1);
    const fuzz = raw > 2.5 ? 1 + (Math.random() - 0.5) * 0.1 : 1;
    return Math.min(MAX_IVL, Math.max(1, Math.round(raw * fuzz)));
  };
  /* Hạn ôn theo ngày: đặt vào 4 giờ sáng của ngày đến hạn để "đến hạn hôm nay" tính theo ngày. */
  const dueOnDay = (now, days) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(4, 0, 0, 0); return d.getTime(); };

  const SRS = A.SRS = {};
  SRS.newState = () => ({ st: 0, s: 0, d: 0, due: 0, last: 0, reps: 0, lapses: 0 });

  /* Trả về trạng thái mới (không sửa trạng thái cũ). */
  SRS.rate = (prev, g, now = Date.now()) => {
    const c = Object.assign(SRS.newState(), prev || {});
    g = Math.min(4, Math.max(1, Math.round(g)));
    if (c.st === 0) {
      c.s = s0(g); c.d = d0(g);
      if (g === 1) { c.st = 1; c.due = now + MIN; }
      else if (g === 2) { c.st = 1; c.due = now + 5 * MIN; }
      else if (g === 3) { c.st = 1; c.due = now + 10 * MIN; }
      else { c.st = 2; c.due = dueOnDay(now, ivlDays(c.s)); }
    } else if (c.st === 1 || c.st === 3) {
      c.s = Math.max(0.1, shortS(c.s, g)); c.d = nextD(c.d, g);
      if (g === 1) c.due = now + MIN;
      else if (g === 2) c.due = now + 5 * MIN;
      else { c.st = 2; c.due = dueOnDay(now, ivlDays(c.s)); }
    } else {
      const t = Math.max(0, (now - c.last) / DAY);
      if (t < 0.5) { /* ôn lại trong cùng ngày */
        c.s = Math.max(0.1, shortS(c.s, g)); c.d = nextD(c.d, g);
        if (g === 1) { c.st = 3; c.lapses++; c.due = now + MIN; } else c.due = dueOnDay(now, ivlDays(c.s));
      } else {
        const r = retr(t, c.s);
        if (g === 1) { c.s = Math.max(0.1, forgetS(c.d, c.s, r)); c.st = 3; c.lapses++; c.due = now + MIN; }
        else { c.s = recallS(c.d, c.s, r, g); c.due = dueOnDay(now, ivlDays(c.s)); }
        c.d = nextD(c.d, g);
      }
    }
    c.reps++; c.last = now;
    return c;
  };

  SRS.isDue = (c, now = Date.now()) => !!c && c.st > 0 && c.due <= now;
  SRS.isDueToday = (c, now = Date.now()) => !!c && c.st > 0 && c.due <= Math.max(now, U_endOfDay(now));
  function U_endOfDay(t) { const x = new Date(t); x.setHours(23, 59, 59, 999); return x.getTime(); }
  /* Độ nhớ hiện tại 0..1 (để vẽ thanh "độ nhớ"). */
  SRS.recall = (c, now = Date.now()) => (!c || c.st === 0 || !c.s) ? 0 : retr(Math.max(0, (now - c.last) / DAY), c.s);
  /* Nhãn mức thuộc. */
  SRS.level = c => {
    if (!c || c.st === 0) return { id: 'new', vi: 'Chưa học' };
    if (c.st === 1 || c.st === 3) return { id: 'learning', vi: 'Đang học' };
    if (c.s < 21) return { id: 'young', vi: 'Đang nhớ' };
    return { id: 'mature', vi: 'Nhớ lâu' };
  };
})(window.App);
