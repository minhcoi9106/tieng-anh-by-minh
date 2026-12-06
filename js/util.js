/* util.js — các hàm dùng chung: DOM, ngày tháng, xáo trộn, so sánh câu trả lời, hộp thoại, thông báo. */
window.App = window.App || {};
(function (A) {
  const U = A.U = {};

  U.$ = (s, r = document) => r.querySelector(s);
  U.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  U.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.pad = n => String(n).padStart(2, '0');

  /* Ngày theo giờ máy (không dùng toISOString vì lệch múi giờ). */
  U.dayKey = (d = new Date()) => `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`;
  U.monthKey = (d = new Date()) => U.dayKey(d).slice(0, 7);
  U.parseDay = k => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d || 1); };
  U.endOfDay = (t = Date.now()) => { const x = new Date(t); x.setHours(23, 59, 59, 999); return x.getTime(); };
  U.daysBetween = (a, b) => Math.round((U.parseDay(b) - U.parseDay(a)) / 864e5);
  U.addDays = (k, n) => { const d = U.parseDay(k); d.setDate(d.getDate() + n); return U.dayKey(d); };
  U.viDate = k => { const d = U.parseDay(k); return `${U.pad(d.getDate())}/${U.pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  U.viShort = k => { const d = U.parseDay(k); return `${U.pad(d.getDate())}/${U.pad(d.getMonth() + 1)}`; };
  U.WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  U.relDue = due => {
    if (!due) return 'chưa học';
    const days = U.daysBetween(U.dayKey(), U.dayKey(new Date(due)));
    if (days <= 0) return 'hôm nay';
    if (days === 1) return 'ngày mai';
    if (days < 30) return `sau ${days} ngày`;
    if (days < 365) return `sau ${Math.round(days / 30)} tháng`;
    return `sau ${(days / 365).toFixed(1)} năm`;
  };
  U.mins = sec => Math.round((sec || 0) / 60);

  U.uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  U.shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  U.pick = (arr, n) => U.shuffle(arr).slice(0, n);
  U.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  U.sleep = ms => new Promise(r => setTimeout(r, ms));
  U.withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* So sánh câu trả lời gõ tay: bỏ hoa thường, dấu cách thừa, dấu câu cuối, nháy cong. */
  U.norm = s => String(s ?? '').toLowerCase()
    .replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/\s*([,.!?;:])\s*/g, '$1 ')
    .replace(/^[\s"']+|[\s.!?,;:"']+$/g, '')
    .trim();
  U.expand = s => U.norm(s)
    .replace(/\bi'm\b/g, 'i am').replace(/\b(he|she|it|that|there|what|where|who)'s\b/g, '$1 is')
    .replace(/\b(you|we|they)'re\b/g, '$1 are').replace(/\bisn't\b/g, 'is not').replace(/\baren't\b/g, 'are not')
    .replace(/\bdoesn't\b/g, 'does not').replace(/\bdon't\b/g, 'do not').replace(/\bdidn't\b/g, 'did not')
    .replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/\b(i|you|we|they|he|she|it)'ll\b/g, '$1 will')
    .replace(/\b(i|you|we|they)'ve\b/g, '$1 have').replace(/\b(i|you|we|they|he|she)'d\b/g, '$1 would');
  U.lev = (a, b) => {
    if (a === b) return 0;
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  };
  /* Trả về 'exact' | 'close' (sai 1 chữ cái) | 'wrong' */
  U.matchAnswer = (given, accepted) => {
    const g = U.expand(given);
    const list = (Array.isArray(accepted) ? accepted : [accepted]).map(U.expand).filter(Boolean);
    if (!g) return 'wrong';
    if (list.includes(g)) return 'exact';
    if (list.some(x => x.length >= 5 && U.lev(x, g) === 1)) return 'close';
    return 'wrong';
  };

  /* Đọc JSON từ câu trả lời của AI (có thể kèm ```json hoặc câu chữ ở đầu/cuối). */
  U.parseJSONLoose = text => {
    const t = String(text || '').trim();
    try { return JSON.parse(t); } catch (e) { /* thử cách khác */ }
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* tiếp */ } }
    const a = t.search(/[[{]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* hết cách */ } }
    return null;
  };

  /* Sao chép: phải gọi trong lúc người dùng bấm. */
  U.copy = async text => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      try {
        const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy'); ta.remove(); return ok;
      } catch (e2) { return false; }
    }
  };

  /* Thông báo nhỏ ở góc màn hình. */
  U.toast = (msg, kind = '') => {
    let box = U.$('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg; box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 3200); setTimeout(() => el.remove(), 3700);
  };

  /* Hộp thoại tự làm (alert/confirm bị chặn trong khung artifact).
     actions: [{label, value, kind}] → trả về value của nút được bấm (hoặc null khi đóng). */
  U.modal = ({ title = '', html = '', actions = [{ label: 'Đóng', value: null }], wide = false, onOpen } = {}) => new Promise(resolve => {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${U.esc(title)}">
      <div class="modal-head"><h3>${U.esc(title)}</h3><button class="icon-btn" data-x aria-label="Đóng"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="modal-body">${html}</div>
      <div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-i="${i}">${U.esc(a.label)}</button>`).join('')}</div></div>`;
    const close = v => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('[data-x]')) return close(null);
      const b = e.target.closest('[data-i]');
      if (b) { const a = actions[+b.dataset.i]; if (a.onClick) { const r = a.onClick(wrap); if (r === false) return; } close(a.value); }
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    if (onOpen) onOpen(wrap, close);
    const f = wrap.querySelector('[autofocus]') || wrap.querySelector('.modal-foot .btn.primary'); if (f) f.focus();
  });
  U.confirm = (title, text, yes = 'Đồng ý', danger = false) =>
    U.modal({ title, html: `<p>${U.esc(text)}</p>`, actions: [{ label: 'Thôi', value: false }, { label: yes, value: true, kind: danger ? 'danger' : 'primary' }] });

  /* Thanh tiến trình nhỏ dạng HTML. */
  U.bar = (pct, cls = '') => `<div class="bar ${cls}"><i style="width:${U.clamp(Math.round(pct), 0, 100)}%"></i></div>`;

  /* Đánh dấu chỗ trống ___ trong câu hỏi (đã escape). */
  U.blank = s => U.esc(s).replace(/_{2,}/g, '<span class="gap">_____</span>');
})(window.App);
