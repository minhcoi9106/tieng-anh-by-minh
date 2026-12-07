/* views/connect.js — Màn "Khoá AI" (#connect): danh sách khoá (nhiều khoá, tự chuyển khi một khoá hết lượt),
   thêm khoá Gemini (hướng dẫn từng bước), dịch vụ kiểu OpenAI (thử nghiệm), mẫu Gemini, lưu ý an toàn.
   Khoá: A.Keys (keys.js). Trạng thái từng khoá trên máy này: A.Gemini.keyStatus(id). */
window.App = window.App || {};
(function (A) {
  const { U, Store } = A;
  A.Views = A.Views || {};
  const KEY_URL = 'https://aistudio.google.com/apikey';
  const OR_MODELS_URL = 'https://openrouter.ai/models?max_price=0';

  const secs = ms => (ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  const modelName = id => { const m = (A.Gemini.MODELS || []).find(x => x.id === id); return m ? m.vi : id; };

  /* Gợi ý thêm theo từng lỗi khi thử khoá. */
  const HINT = {
    bad_key: 'Kiểm tra lại: sao chép đủ cả dãy (thường bắt đầu bằng AIza hoặc AQ.), không thừa dấu cách. Nếu vẫn lỗi, tạo khoá mới ở bước 4.',
    denied: 'Thử tạo khoá mới ở bước 4 (chọn "Create API key in new project" nếu có).',
    quota: 'Khoá vẫn được lưu. Gói miễn phí giới hạn số lần hỏi mỗi phút và mỗi ngày, đợi một lúc là dùng tiếp được.',
    network: 'Khoá vẫn được lưu. Kiểm tra mạng rồi bấm "Thử lại kết nối".',
    busy: 'Khoá vẫn được lưu. Máy chủ Google đang bận, bấm "Thử lại kết nối" sau ít giây.',
    timeout: 'Khoá vẫn được lưu. Bấm "Thử lại kết nối".',
    location: 'Thử tắt VPN (nếu đang bật) rồi thử lại.'
  };

  let unsub = null;

  const provName = k => k.provider === 'gemini' ? 'Gemini' : (/openrouter\.ai/i.test(k.base || '') ? 'OpenRouter' : 'Dịch vụ khác');

  function statusChip(k) {
    const G = A.Gemini;
    const s = G.keyStatus(k.id) || { state: 'ready' };
    if (s.state === 'off') return '<span class="kx-st off">Tắt</span>';
    if (s.state === 'bad') return `<span class="kx-st bad">${s.bad && s.bad.code === 'denied' ? 'Bị chặn' : 'Sai khoá'}</span>`;
    if (s.state === 'cool') return `<span class="kx-st cool">Hết lượt ${k.provider === 'gemini' ? 'mẫu tốt ' : ''}tới ${U.esc(G.timeVi(s.until))}</span>`;
    const main = s.mainUntil ? ` <span class="muted small">(${U.esc(k.provider === 'gemini' ? modelName(s.mainModel || G.model()) : 'mẫu này')} hết lượt tới ${U.esc(G.timeVi(s.mainUntil))}${s.via ? ', chung hạn mức với khoá khác' : ''}, đang dùng mẫu tốt còn lại)</span>` : '';
    return `<span class="kx-st ok">Sẵn sàng</span>${main}`;
  }
  function useLine(k) {
    const s = A.Gemini.keyStatus(k.id) || {};
    const parts = [`Hôm nay đã dùng ${s.uses || 0} lần`];
    if (s.tts) parts.push(`đọc bài ${s.tts} lần`);
    return parts.join(', ');
  }

  function rowHTML(k, i, n) {
    const extra = k.provider === 'openai' ? `<span class="muted small kx-model">${U.esc(k.model || '')}</span>` : '';
    return `<li class="kx-row ${k.off ? 'is-off' : ''}" data-kid="${U.esc(k.id)}">
      <div class="kx-main">
        <span class="kx-n" aria-hidden="true">${i + 1}</span>
        <div class="kx-info">
          <div class="kx-title"><b class="kx-label">${U.esc(k.label)}</b> <span class="tag">${U.esc(provName(k))}</span> <code class="kx-tail" aria-label="khoá kết thúc bằng ${U.esc(k.key.slice(-4))}">${U.esc(A.Keys.mask(k.key))}</code> ${extra}</div>
          <div class="kx-state">${statusChip(k)}</div>
          <div class="muted small">${U.esc(useLine(k))}</div>
        </div>
      </div>
      <div class="kx-actions">
        <button class="btn small" data-act="test">Thử</button>
        <button class="btn small ghost" data-act="toggle">${k.off ? 'Bật' : 'Tắt'}</button>
        <button class="btn small ghost" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Đưa ${U.esc(k.label)} lên trên">Lên</button>
        <button class="btn small ghost" data-act="down" ${i === n - 1 ? 'disabled' : ''} aria-label="Đưa ${U.esc(k.label)} xuống dưới">Xuống</button>
        <button class="btn small ghost" data-act="rename">Đổi tên</button>
        <button class="btn small danger" data-act="del">Xoá</button>
      </div>
      <p class="kx-out small" data-kout aria-live="polite"></p>
    </li>`;
  }

  /* Lượt mẫu tốt + giọng đọc còn hôm nay (đếm trên máy này, theo nhóm hạn mức), giờ có lượt mới, khoá chung dự án. */
  function budgetHTML() {
    const G = A.Gemini;
    if (!G.budget) return '';
    const b = G.budget();
    if (!b.keys) return '';
    const rows = b.fams.map(f => {
      const pct = f.limit ? f.left / f.limit * 100 : 0;
      return `<li class="kx-meter" data-fam="${U.esc(f.id)}"><div class="row between"><span>${U.esc(f.vi)}</span>
        <span class="kx-mnum"><b data-left>${f.left}</b>/<span data-limit>${f.limit}</span></span></div>${U.bar(pct, pct < 20 ? 'low' : '')}</li>`;
    }).join('');
    let groups;
    if (b.shared.length) {
      groups = b.shared.map(g => g.ids.length === b.keys
        ? `<b>${g.ids.length} khoá này chung một hạn mức</b> (cùng một dự án Google): thêm khoá trong cùng dự án không có thêm lượt.`
        : `<b>${U.esc(g.labels.join(', '))} chung một hạn mức</b> (cùng một dự án Google).`).join(' ');
      if (b.groups > 1) groups += ` Tính ra có ${b.groups} hạn mức riêng.`;
    } else if (b.keys > 1) groups = `Chưa thấy khoá nào chung dự án: đang tính mỗi khoá một hạn mức riêng. App tự nhận ra khi một khoá hết lượt.`;
    else groups = '';
    return `<div class="card kx-budget" data-budget>
      <h2>Lượt AI còn hôm nay <span class="muted small">(ước tính trên máy này)</span></h2>
      <ul class="kx-meters">${rows}</ul>
      <p class="small">Lượt mới lúc <b data-reset>${U.esc(G.timeVi(b.reset).split(' ')[0])}</b> (giờ Việt Nam).</p>
      ${groups ? `<p class="small kx-shared" data-shared>${groups}</p>` : ''}
      <p class="muted small">Ra đề, soạn bài nghe, chấm câu viết, giải thích và soạn thẻ từ chỉ dùng hai mẫu tốt (Hydrogen trước, rồi 3.8 Flash). Mẫu nhẹ Flash-Lite chỉ dùng để thử khoá, hoặc khi Minh tự chọn lúc mẫu tốt hết lượt. Câu viết khớp đáp án mẫu được chấm ngay, không tốn lượt.</p>
    </div>`;
  }

  A.Views.connect = {
    title: 'Khoá AI',
    render(el) {
      const G = A.Gemini, KS = A.Keys;
      const s = Store.set();
      const keys = KS.list();
      const has = keys.length > 0;
      const nG = KS.count('gemini');
      const cur = (G.GOOD || []).includes(G.model()) ? G.model() : (G.GOOD || [G.model()])[0];
      const cloud = KS.where() !== 'local';
      const signedIn = !!(A.Cloud && typeof A.Cloud.user === 'function' && A.Cloud.user());

      el.innerHTML = `<div class="page v-connect v-keys">
        <div class="page-head"><h1 class="hand">Khoá AI</h1>
          <p class="sub">App dùng Gemini để tự ra đề, chấm bài và đọc bài nghe. Có 2–3 khoá thì khi một khoá hết lượt, app tự chuyển sang khoá khác.</p></div>

        <div class="card cn-status ${has ? 'on' : ''}" data-status>
          ${has ? `<p><b>Đang có ${keys.length} khoá.</b> <span class="muted small">App dùng khoá trên cùng trước; khoá nào hết lượt thì tự chuyển xuống khoá dưới.</span></p>
            <ul class="kx-list" data-list>${keys.map((k, i) => rowHTML(k, i, keys.length)).join('')}</ul>
            <div class="row"><button class="btn" data-retest>Thử lại kết nối</button><a class="btn primary" href="#today">Vào học</a></div>`
          : '<p><b>Chưa có khoá AI nào.</b> Làm theo các bước dưới đây, mất khoảng 2 phút.</p>'}
          <p class="cn-out" data-out aria-live="polite"></p>
        </div>
        ${nG ? budgetHTML() : ''}

        <section class="section card"><h2>${nG ? 'Thêm khoá Gemini khác' : 'Lấy khoá Gemini (miễn phí)'}</h2>
          ${nG ? `<p class="kx-tip"><b>Lưu ý:</b> lượt miễn phí tính theo từng <b>dự án</b> (project) của Google, không theo khoá. Hai khoá trong cùng một dự án dùng chung lượt, nên thêm khoá cùng dự án không có thêm lượt. App tự nhận ra khoá chung dự án và báo ở ô "Lượt AI còn hôm nay".</p>` : ''}
          <ol class="steps cn-steps">
            <li><p>Bấm nút dưới đây. Trang <b>Google AI Studio</b> mở ra ở thẻ mới.</p>
              <a class="btn primary" href="${KEY_URL}" target="_blank" rel="noopener">Mở trang lấy khoá</a></li>
            <li><p>Đăng nhập bằng tài khoản Google của bạn (tài khoản Gmail đang dùng).</p></li>
            <li><p>Lần đầu vào, Google hỏi đồng ý điều khoản: tích vào ô đồng ý rồi bấm <b>Continue</b> (Tiếp tục). Lần sau sẽ không hỏi nữa.</p></li>
            <li><p>Bấm nút <b>Create API key</b> (Tạo khoá API). Nếu trang hỏi chọn dự án (project), chọn dự án có sẵn, hoặc bấm tạo dự án mới, rồi bấm tạo khoá.</p></li>
            <li><p>Khoá hiện ra là một dãy chữ và số dài, thường bắt đầu bằng <b>AIza</b> hoặc <b>AQ.</b> Bấm nút sao chép (Copy) ngay cạnh khoá.</p></li>
            <li><p>Quay lại trang này, dán khoá vào ô dưới, bấm <b>Lưu và thử</b>.</p>
              <form class="cn-form kx-form" data-form>
                <label for="cn-key" class="sr-only">Khoá Gemini</label>
                <input id="cn-key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Dán khoá vào đây (AIza… hoặc AQ.…)" data-key>
                <label for="cn-label" class="sr-only">Tên gợi nhớ</label>
                <input id="cn-label" class="kx-label-in" type="text" maxlength="40" autocomplete="off" placeholder="Tên gợi nhớ (không bắt buộc), vd: Gmail phụ" data-label>
                <button class="btn primary" type="button">Lưu và thử</button>
              </form>
              <p class="err small" data-err role="alert" aria-live="assertive"></p></li>
          </ol>
        </section>

        <section class="section card"><details class="kx-more" ${KS.count('openai') ? 'open' : ''}>
          <summary><b>Dịch vụ AI khác (thử nghiệm)</b> <span class="muted small">· chỉ dùng khi Minh chọn mẫu nhẹ</span></summary>
          <p class="small">Đây là <b>mẫu nhẹ</b>: khi hai mẫu Gemini tốt hết lượt, app hỏi Minh trước; Minh chọn "Dùng mẫu nhẹ cho lần này" thì app mới dùng dịch vụ này (cùng Flash-Lite) để <b>ra đề và chấm bài</b> (không đọc bài nghe được). Hiện chỉ <b>OpenRouter</b> cho gọi thẳng từ trình duyệt; gói miễn phí khoảng 50 lần mỗi ngày, 20 lần mỗi phút, chỉ dùng các mẫu có chữ <b>:free</b>. Chất lượng mẫu miễn phí thường kém Gemini.</p>
          <ol class="steps small">
            <li>Vào <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>, đăng nhập, bấm <b>Create Key</b>, sao chép khoá (bắt đầu bằng sk-or-).</li>
            <li>Mở <a href="${OR_MODELS_URL}" target="_blank" rel="noopener">danh sách mẫu miễn phí</a>, chọn một mẫu, sao chép tên mẫu (có đuôi <b>:free</b>).</li>
            <li>Dán vào các ô dưới rồi bấm <b>Lưu và thử</b>. Không cần và đừng nạp tiền.</li>
          </ol>
          <form class="kx-oform" data-oform>
            <label class="field"><span>Địa chỉ dịch vụ</span><input type="url" data-obase value="https://openrouter.ai/api/v1" autocomplete="off" spellcheck="false"></label>
            <label class="field"><span>Tên mẫu</span><input type="text" data-omodel placeholder="vd: tên-hãng/tên-mẫu:free" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
            <label class="field"><span>Khoá</span><input type="text" data-okey placeholder="sk-or-…" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
            <label class="field"><span>Tên gợi nhớ (không bắt buộc)</span><input type="text" maxlength="40" data-olabel placeholder="vd: OpenRouter"></label>
            <button class="btn" type="button" data-osave>Lưu và thử</button>
          </form>
          <p class="err small" data-oerr role="alert" aria-live="assertive"></p>
        </details></section>

        <section class="section card"><h2>Giữ an toàn</h2>
          <ul class="cn-safe">
            <li><b>Khoá nằm ở đâu:</b> ${cloud
              ? 'trong tài khoản của bạn (chỉ bạn đăng nhập mới đọc được), để máy tính và điện thoại dùng chung. Khoá không nằm trong mã app và không nằm trong file sao lưu.'
              : 'chỉ trong trình duyệt trên máy này. Khoá không nằm trong mã app và không nằm trong file sao lưu.'} Khoá chỉ được gửi tới Google (hoặc dịch vụ bạn chọn) khi hỏi AI, và màn này chỉ hiện 4 ký tự cuối.</li>
            <li><b>Miễn phí:</b> không cần và đừng gắn thẻ ngân hàng (Billing) trong Google AI Studio. Không gắn thẻ thì không bao giờ mất tiền.</li>
            <li><b>Không đưa khoá cho ai:</b> đừng dán khoá vào nhóm chat hay lên mạng. Nếu lỡ lộ, vào trang lấy khoá, xoá khoá cũ và tạo khoá mới.</li>
            <li><b>Thông tin cá nhân:</b> với gói miễn phí, Google có thể dùng nội dung gửi lên để cải thiện sản phẩm. Vì vậy app chỉ gửi bài tập tiếng Anh và trình độ của bạn, không gửi tên, trường hay thông tin cá nhân.</li>
          </ul>
          ${nG ? '<button class="btn danger small" data-del>Xoá mọi khoá Gemini</button>' : ''}
        </section>

        <section class="section card"><h2>Mẫu Gemini cho bài học</h2>
          <div class="cn-models" role="radiogroup" aria-label="Mẫu Gemini">
            ${G.MODELS.filter(m => (G.GOOD || []).includes(m.id)).map(m => `<label class="cn-model"><input type="radio" name="cn-model" value="${U.esc(m.id)}" ${m.id === cur ? 'checked' : ''}>
              <span><b>${U.esc(m.vi)}</b><span class="muted small"> · ${U.esc(m.note)}</span></span></label>`).join('')}
          </div>
          <p class="muted small">App dùng mẫu đang chọn trên mọi khoá trước, hết lượt thì chuyển sang mẫu tốt còn lại. Khi cả hai hết lượt, app hỏi Minh (ôn tập không cần AI, dùng mẫu nhẹ cho lần đó, hoặc chờ), không tự đổi sang mẫu nhẹ. Lượt theo ngày được đặt lại lúc ${U.esc(G.timeVi(G.nextQuotaReset()).split(' ')[0])} hằng ngày (giờ Việt Nam).</p>
        </section>

        <section class="section card tint"><h2>Tiến độ của bạn nằm ở đâu?</h2>
          ${signedIn
            ? '<p>Tiến độ được lưu trong tài khoản của bạn và tự đồng bộ giữa máy tính và điện thoại.</p>'
            : `<p>Bản này lưu tiến độ ngay trong trình duyệt trên máy này. Hãy mở bằng cùng một trình duyệt (Chrome) và đừng xoá dữ liệu duyệt web.</p>
          <p><b>File 02 trên Google Drive vẫn là nơi ghi tiến độ chính.</b> Học xong, bấm <b>Báo cáo cho file 02</b> rồi dán vào file 02, hoặc gửi cho AI cập nhật như mọi khi.</p>`}
          <div class="row"><button class="btn" data-report>Báo cáo hôm nay cho file 02</button><a class="btn ghost" href="#options">Sao lưu dữ liệu</a></div>
        </section>
      </div>`;

      const root = el.querySelector('.v-connect');
      const out = root.querySelector('[data-out]');
      const err = root.querySelector('[data-err]');
      const input = root.querySelector('[data-key]');
      const labelIn = root.querySelector('[data-label]');
      const rerender = () => A.Views.connect.render(el);

      /* Danh sách đổi ở máy khác (đồng bộ) → vẽ lại nếu đang mở màn này. */
      if (unsub) unsub();
      const sig = list => JSON.stringify(list.map(k => [k.id, k.label, !!k.off]));
      const mySig = sig(keys);
      unsub = KS.onChange(list => {
        if (!root.isConnected) { if (unsub) { unsub(); unsub = null; } return; }
        if (sig(list) !== mySig && !root.contains(document.activeElement && document.activeElement.closest('form'))) rerender();
      });

      const showErr = (e, box) => {
        box.className = box === out ? 'cn-out bad' : 'err small';
        const hint = HINT[e && e.code] || '';
        box.textContent = G.errorVi(e) + (hint ? ' ' + hint : '');
      };
      const lightNote = r => (r.provider === 'gemini' && (G.LIGHT || []).includes(r.model) ? ' <span class="muted small">(Thử bằng mẫu nhẹ để không tốn lượt Hydrogen. Bài học vẫn dùng mẫu tốt.)</span>' : '');
      const okHtml = r => `Đã kết nối! ${U.esc(r.provider === 'openai' ? r.model : modelName(r.model))}${r.key ? ' (' + U.esc(r.key) + ')' : ''} trả lời sau ${secs(r.ms)} giây.${lightNote(r)} <a class="btn primary small" href="#today">Bắt đầu học</a>`;

      /* ----- thêm khoá Gemini ----- */
      const saveKey = async e => {
        if (e) e.preventDefault();
        const k = input.value.replace(/\s+/g, '');
        err.textContent = '';
        if (!k) { err.className = 'err small'; err.textContent = 'Chưa có khoá. Dán khoá vào ô rồi bấm Lưu và thử.'; input.focus(); return; }
        if (!G.looksLikeKey(k)) {
          err.className = 'err small';
          err.textContent = 'Khoá chưa đúng dạng: khoá là một dãy chữ và số dài, viết liền, thường bắt đầu bằng AIza hoặc AQ. Bấm nút Copy cạnh khoá để sao chép lại toàn bộ.'; input.focus();
          return;
        }
        const had = KS.findByKey(k);
        const btn = root.querySelector('[data-form] button'); btn.disabled = true;
        err.className = 'err small muted'; err.textContent = 'Đang hỏi thử Gemini…';
        let r = null, x = null;
        try { r = await G.test(k); } catch (e2) { x = e2; }
        btn.disabled = false;
        /* Khoá sai: không lưu, giữ câu báo ngay dưới ô dán. */
        if (x && (x.code === 'bad_key' || x.code === 'denied' || x.code === 'cancelled')) { showErr(x, err); return; }
        /* Kết nối được, hoặc tạm chưa hỏi được (hết lượt, mạng…): lưu khoá rồi báo ở ô trạng thái. */
        let saved;
        try { saved = KS.add({ provider: 'gemini', key: k, label: labelIn.value }); }
        catch (e3) { showErr(e3, err); return; }
        G.resetKey(saved.id);
        if (r && !had) G.countUse(saved.id, 'text', r.model);
        const msg = x ? (() => { showErr(x, err); return err.textContent; })() : '';
        rerender();
        const o = el.querySelector('[data-out]');
        if (!o) return;
        if (r) { o.className = 'cn-out ok'; o.innerHTML = okHtml(Object.assign({}, r, { key: saved.label })) + (had ? ' <span class="muted small">(Khoá này đã có trong danh sách.)</span>' : ''); }
        else { o.className = 'cn-out bad'; o.textContent = msg; }
      };
      /* Gọi trực tiếp khi bấm nút / Enter, không phụ thuộc trình duyệt cho gửi form. */
      const safe = fn => e => { fn(e).catch(x => { console.error(x && (x.message || x.code)); err.className = 'err small'; err.textContent = 'Có lỗi: ' + ((x && (x.message || x.code)) || x) + '. Chụp màn hình gửi Claude nhé.'; }); };
      const safeSave = safe(saveKey);
      root.querySelector('[data-form]').onsubmit = e => { e.preventDefault(); };
      root.querySelector('[data-form] button').onclick = safeSave;
      [input, labelIn].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') safeSave(e); }));

      /* ----- thử lại (xoay khoá như khi học) ----- */
      const re = root.querySelector('[data-retest]');
      if (re) re.onclick = async () => {
        re.disabled = true; out.className = 'cn-out'; out.textContent = 'Đang hỏi thử…';
        try { const r = await G.test(); rerender(); const o = el.querySelector('[data-out]'); o.className = 'cn-out ok'; o.innerHTML = okHtml(r); }
        catch (e) { showErr(e, out); re.disabled = false; }
      };

      /* ----- từng khoá ----- */
      const list = root.querySelector('[data-list]');
      if (list) list.addEventListener('click', async ev => {
        const b = ev.target.closest('button[data-act]'); if (!b) return;
        const row = b.closest('[data-kid]'); const id = row.dataset.kid;
        const k = KS.get(id); if (!k) return;
        const act = b.dataset.act;
        const say = (text, cls) => { const o = el.querySelector(`[data-kid="${CSS.escape(id)}"] [data-kout]`); if (o) { o.className = 'kx-out small ' + (cls || ''); o.innerHTML = text; } };
        if (act === 'up' || act === 'down') { KS.move(id, act === 'up' ? -1 : 1); rerender(); return; }
        if (act === 'toggle') { KS.update(id, { off: !k.off }); rerender(); U.toast(k.off ? `Đã bật ${k.label}.` : `Đã tắt ${k.label}. App sẽ bỏ qua khoá này.`); return; }
        if (act === 'del') {
          const ok = await U.confirm(`Xoá ${k.label}?`, `Khoá kết thúc bằng ${k.key.slice(-4)} sẽ bị xoá khỏi app${cloud ? ' trên mọi máy' : ''}. Khoá vẫn còn trên trang của ${k.provider === 'gemini' ? 'Google AI Studio' : 'dịch vụ'}, muốn huỷ hẳn thì xoá ở đó.`, 'Xoá khoá', true);
          if (!ok) return;
          KS.remove(id); G.resetKey(id); rerender(); U.toast('Đã xoá khoá.');
          return;
        }
        if (act === 'rename') {
          let name = null;
          const r = await U.modal({
            title: 'Đổi tên khoá',
            html: `<label class="field"><span>Tên gợi nhớ</span><input type="text" maxlength="40" data-newlabel value="${U.esc(k.label)}" autofocus></label>`,
            actions: [{ label: 'Thôi', value: null }, { label: 'Lưu', kind: 'primary', value: 'ok', onClick: w => { name = w.querySelector('[data-newlabel]').value; } }],
            onOpen: (w, close) => { const i = w.querySelector('[data-newlabel]'); i.focus(); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') { name = i.value; close('ok'); } }); }
          });
          if (r === 'ok' && name != null && name.trim()) { KS.update(id, { label: name }); rerender(); }
          return;
        }
        if (act === 'test') {
          b.disabled = true; say('Đang hỏi thử…');
          try {
            const r = await G.testKey(id);
            rerender();
            say(`Khoá dùng tốt: ${U.esc(r.provider === 'openai' ? r.model : modelName(r.model))} trả lời sau ${secs(r.ms)} giây.${lightNote(r)}`, 'ok');
          } catch (e) {
            rerender();
            const hint = e && (e.code === 'bad_key' || e.code === 'denied') ? ' Kiểm tra lại khoá trên trang lấy khoá, hoặc xoá khoá này và thêm khoá mới.' : '';
            say(U.esc(G.errorVi(e) + hint), 'bad');
          }
        }
      });

      /* ----- dịch vụ kiểu OpenAI ----- */
      const oerr = root.querySelector('[data-oerr]');
      root.querySelector('[data-oform]').onsubmit = e => e.preventDefault();
      root.querySelector('[data-osave]').onclick = safe(async () => {
        const cfg = {
          base: root.querySelector('[data-obase]').value.trim(),
          model: root.querySelector('[data-omodel]').value.trim(),
          key: root.querySelector('[data-okey]').value.replace(/\s+/g, ''),
          label: root.querySelector('[data-olabel]').value.trim()
        };
        oerr.className = 'err small';
        if (!/^https:\/\/[^\s/]+/i.test(cfg.base)) { oerr.textContent = G.ERR_VI.bad_base; return; }
        if (!cfg.model) { oerr.textContent = 'Chưa có tên mẫu. Chép tên mẫu (có đuôi :free) từ danh sách mẫu miễn phí.'; return; }
        if (cfg.key.length < 20) { oerr.textContent = 'Khoá chưa đúng: dán đủ cả dãy khoá.'; return; }
        const btn = root.querySelector('[data-osave]'); btn.disabled = true;
        oerr.className = 'err small muted'; oerr.textContent = 'Đang hỏi thử…';
        let r = null, x = null;
        try { r = await G.testOpenAI(cfg); } catch (e) { x = e; }
        btn.disabled = false;
        if (x && (x.code === 'bad_key' || x.code === 'model' || x.code === 'bad_request' || x.code === 'bad_base' || x.code === 'network')) {
          oerr.className = 'err small';
          oerr.textContent = (x.code === 'model' ? 'Không tìm thấy mẫu này. Kiểm tra lại tên mẫu.' : x.code === 'network' ? 'Không gọi được dịch vụ này từ trình duyệt (mạng hoặc dịch vụ không cho phép).' : G.errorVi(x)) + (x.message ? ' (' + x.message.slice(0, 120) + ')' : '');
          return;
        }
        const saved = KS.add({ provider: 'openai', base: cfg.base, model: cfg.model, key: cfg.key, label: cfg.label || (/openrouter\.ai/i.test(cfg.base) ? 'OpenRouter' : 'Dịch vụ khác') });
        G.resetKey(saved.id);
        if (r && !saved.dup) G.countUse(saved.id, 'text', r.model);
        rerender();
        const o = el.querySelector('[data-out]');
        if (r) { o.className = 'cn-out ok'; o.innerHTML = okHtml(r); }
        else { o.className = 'cn-out bad'; o.textContent = 'Đã lưu khoá. ' + G.errorVi(x); }
      });

      /* ----- xoá mọi khoá Gemini ----- */
      const del = root.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        const ok = await U.confirm('Xoá mọi khoá Gemini?', `App sẽ không tự ra đề được nữa cho tới khi thêm khoá mới${cloud ? ' (trên mọi máy)' : ''}. Tiến độ học không bị mất.`, 'Xoá hết', true);
        if (!ok) return;
        G.setKey('');
        rerender();
        U.toast('Đã xoá các khoá Gemini.');
      };

      root.querySelectorAll('input[name="cn-model"]').forEach(r => r.onchange = () => {
        s.gmodel = r.value; Store.saveProfile();
        U.toast('Đã chọn ' + modelName(r.value));
      });

      root.querySelector('[data-report]').onclick = () => A.showReport02 && A.showReport02(1);
    }
  };
})(window.App);
