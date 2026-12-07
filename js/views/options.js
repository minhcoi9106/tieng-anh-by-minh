/* views/options.js — Màn "Cài đặt": cách dùng AI, người học, mục tiêu, giọng đọc, mốc thi, sao lưu,
   hồ sơ để dán sang AI khác. Định nghĩa A.profileText(). */
window.App = window.App || {};
(function (A) {
  const { U, C, Store, AI, Speech, D } = A;
  A.Views = A.Views || {};

  const STATUS_ORDER = [['mastered', 'Đã đạt'], ['pending', 'Chờ kiểm tra'], ['learning', 'Đang học'], ['review', 'Cần ôn']];
  const SKILL_VI = { w: 'Từ vựng', m: 'Ôn lỗi', g: 'Ngữ pháp', l: 'Nghe', r: 'Đọc', x: 'Viết' };

  /* ---------- Hồ sơ để dán sang AI khác ---------- */
  A.profileText = () => {
    const P = Store.P(), set = P.settings, today = U.dayKey();
    const out = [];
    out.push('HỒ SƠ HỌC TIẾNG ANH — ' + (P.name || 'Minh') + ` (xuất từ app Tiếng Anh by Minh ngày ${U.viDate(today)})`);
    out.push('');
    out.push('1. NGƯỜI HỌC');
    if (P.about) out.push(P.about);
    out.push(`Trình độ dùng để ra bài: ${set.level}. Giải thích bằng tiếng Việt đơn giản, ngắn.`);
    out.push(`Chuỗi ngày học liền: ${D.streak()} ngày.`);
    if (set.examDate && set.examDate >= today) out.push(`Mốc sắp tới: ${set.examLabel || 'Kỳ thi'} ngày ${U.viDate(set.examDate)} (còn ${U.daysBetween(today, set.examDate)} ngày).`);
    out.push('');
    out.push('2. NGỮ PHÁP');
    for (const [st, name] of STATUS_ORDER) {
      const us = D.unitsByStatus(st);
      if (us.length) out.push(`- ${name}: ${us.map(u => u.title).join('; ')}`);
    }
    const next = D.unitsByStatus('new').slice(0, 3);
    if (next.length) out.push(`- Chưa học (sắp tới): ${next.map(u => u.title).join('; ')}`);
    out.push('Chỉ dùng các cấu trúc ở mục Đã đạt / Chờ kiểm tra / Đang học / Cần ôn. KHÔNG dùng cấu trúc chưa học.');
    out.push('');
    const ms = D.mistakes().filter(c => !c.fixed).sort((a, b) => (b.upd || b.created || 0) - (a.upd || a.created || 0)).slice(0, 10);
    out.push('3. LỖI GẦN ĐÂY CHƯA SỬA XONG');
    if (!ms.length) out.push('- (chưa có)');
    for (const c of ms) {
      const q = c.kind === 'write' ? c.vi : c.q;
      const a = Array.isArray(c.a) ? c.a[0] : c.a;
      out.push(`- ${q} → ${a}${c.given ? ` (Minh đã chọn/viết: ${c.given})` : ''}`);
    }
    out.push('');
    const days = Store.allDays(), sum = {};
    for (let i = 0; i < 30; i++) {
      const d = days[U.addDays(today, -i)];
      if (d && d.sk) for (const [s, v] of Object.entries(d.sk)) { const t = sum[s] = sum[s] || [0, 0]; t[0] += v[0] || 0; t[1] += v[1] || 0; }
    }
    const acc = Object.entries(sum).filter(([, v]) => v[0] >= 3).map(([s, v]) => [s, Math.round(v[1] / v[0] * 100), v]).sort((a, b) => a[1] - b[1]);
    out.push('4. ĐỘ ĐÚNG 30 NGÀY QUA (thấp nhất trước)');
    if (!acc.length) out.push('- (chưa đủ dữ liệu)');
    for (const [s, p, v] of acc) out.push(`- ${SKILL_VI[s] || s}: ${p}% (${v[1]}/${v[0]})`);
    const words = D.words();
    out.push(`- Từ vựng trong app: ${words.length} từ, ${words.filter(c => c.srs && c.srs.st === 2).length} từ đã vào lịch ôn.`);
    out.push('');
    out.push('5. NHẬT KÝ NGHE GẦN ĐÂY');
    const lis = [];
    for (const it of Object.values(Store.S.lib || {})) {
      if (it.type !== 'listen') continue;
      for (const r of (it.runs || [])) lis.push({ d: r.d, text: `${it.title} (trong app): câu hỏi ${r.k}/${r.n}${r.dn ? `, chép chính tả ${r.dk}/${r.dn}` : ''}` });
    }
    for (const r of (P.extLog || [])) lis.push({ d: r.d, text: `${r.title}${r.task ? ' — ' + r.task : ''}: lần 1 ${r.s1}; lần 2 ${r.s2}${r.note && r.note !== '—' ? `; chưa nghe ra: ${r.note}` : ''}` });
    lis.sort((a, b) => String(b.d).localeCompare(String(a.d)));
    if (!lis.length) out.push('- (chưa có)');
    for (const r of lis.slice(0, 5)) out.push(`- ${r.d ? U.viShort(r.d) : ''} ${r.text}`);
    out.push('');
    out.push('6. CÁCH DẠY MINH MUỐN');
    [
      'Chỉ dùng ngữ pháp Minh đã học (mục 2). Không giải thích bằng thuật ngữ chưa học.',
      'Cho nghĩa tiếng Việt của các từ chính.',
      'Câu chỉ cần chọn thì cho bấm chọn đáp án (A/B/C/D); câu cần viết thì Minh gõ chữ.',
      'Trộn vị trí đáp án đúng, không dồn vào một chữ cái.',
      'Khi luyện quy tắc mới: dán khung quy tắc trên MỖI vòng, cho nhiều vòng đến khi đúng hết 2 vòng liền.',
      'Bài nghe: cho bảng từ (có nghĩa tiếng Việt) TRƯỚC khi nghe, sau đó dịch từng câu và chỉ chỗ nối âm.',
      'Không dùng câu trong bài đang làm để làm ví dụ giải thích (lộ đáp án).',
      'Mỗi câu chỉ có một đáp án đúng.'
    ].forEach(r => out.push('- ' + r));
    if ((P.aiNotes || []).length) {
      out.push('');
      out.push('7. LỖI AI ĐÃ MẮC, KHÔNG LẶP LẠI');
      for (const n of P.aiNotes) out.push('- ' + n);
    }
    return out.join('\n');
  };

  /* ---------- Màn Cài đặt ---------- */
  const seg = (key, cur, opts) => `<div class="seg" role="group" data-seg="${key}">${opts.map(([v, label]) =>
    `<button type="button" data-v="${U.esc(v)}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${U.esc(label)}</button>`).join('')}</div>`;
  const saved = U.debounce(() => U.toast('Đã lưu'), 500);

  /* ---------- ĐỒNG BỘ: tải file sao lưu (Blob + a[download]; chạy cả bản web lẫn bản 1 file) ---------- */
  A.downloadBackup = async () => {
    const data = await Store.exportAll();
    const json = JSON.stringify(data, null, 1);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `tieng-anh-by-minh-${U.dayKey()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    Store.P().lastBackup = Date.now(); Store.saveProfile();
    U.toast('Đã tải file sao lưu');
    return true;
  };

  /* ---------- ĐỒNG BỘ: mục "Tài khoản và đồng bộ" ---------- */
  const SYNC_VI = { synced: 'Đã đồng bộ', syncing: 'Đang đồng bộ…', offline: 'Mất mạng: đã lưu trên máy, có mạng sẽ tự đồng bộ', error: 'Lỗi đồng bộ', 'signed-out': 'Chưa đăng nhập', off: 'Không đồng bộ' };
  function accountHTML() {
    const C = A.Cloud;
    if (C && C.configured()) {
      const u = C.user();
      if (Store.backend === 'firebase' && u) {
        return `<section class="section card v-account"><h2>Tài khoản và đồng bộ</h2>
          <p>Đang đăng nhập: <b>${U.esc(u.name || 'Tài khoản Google')}</b>${u.email ? ` <span class="muted">(${U.esc(u.email)})</span>` : ''}</p>
          <p class="small sync-line" data-sync-line></p>
          <p class="muted small">Chỉ tài khoản này đọc và ghi được dữ liệu học của bạn. Máy lạ hoặc máy mượn: dùng xong nhớ đăng xuất.</p>
          <button class="btn" type="button" data-signout>Đăng xuất trên máy này</button>
          <p class="err small" data-signout-err role="alert"></p>
        </section>`;
      }
      return `<section class="section card v-account"><h2>Tài khoản và đồng bộ</h2>
        <p>Đang dùng thử trên máy này, <b>chưa đồng bộ</b>.</p>
        <p class="muted small">Đăng nhập bằng Google để dùng chung tiến độ trên điện thoại và máy tính. Dữ liệu đang có trên máy này vẫn chuyển vào tài khoản được.</p>
        <a class="btn primary" href="#login">Đăng nhập để đồng bộ</a>
      </section>`;
    }
    if (A.STANDALONE && C && !C.supported()) {
      return `<section class="section card v-account"><h2>Tài khoản và đồng bộ</h2>
        <p class="muted small">Bản một file này không đồng bộ. Bản web (có đăng nhập Google, dùng được trên cả điện thoại): <a href="https://minhcoi9106.github.io/tieng-anh-by-minh/" target="_blank" rel="noopener">minhcoi9106.github.io/tieng-anh-by-minh</a></p>
      </section>`;
    }
    return '';
  }
  function bindAccount(root) {
    const C = A.Cloud, line = root.querySelector('[data-sync-line]');
    if (line && C) {
      const draw = () => {
        if (!line.isConnected) return off && off();
        const st = C.status;
        line.textContent = 'Trạng thái: ' + (SYNC_VI[st] || st) + (st === 'error' && C.error ? ' — ' + C.error : '');
        line.dataset.state = st;
      };
      const off = C.onStatus(draw); draw();
    }
    const so = root.querySelector('[data-signout]');
    if (so) so.onclick = async () => {
      const ok = await U.confirm('Đăng xuất trên máy này?', 'Dữ liệu học vẫn nằm an toàn trong tài khoản. App sẽ xoá bản sao tạm trên máy này; lần sau đăng nhập lại là thấy đủ.', 'Đăng xuất');
      if (!ok) return;
      so.disabled = true; so.textContent = 'Đang đăng xuất…';
      try { await C.signOut(); location.reload(); }
      catch (e) { root.querySelector('[data-signout-err]').textContent = C.errorVi(e); so.disabled = false; so.textContent = 'Đăng xuất trên máy này'; }
    };
  }

  A.Views.options = {
    title: 'Cài đặt',
    render(el) {
      const P = Store.P(), s = P.settings;
      const nCards = Store.cards().length, nWords = D.words().length, nMist = D.mistakes().length;
      const hasLib = (P.libBuckets || []).length > 0;
      const SA = !!A.STANDALONE;
      /* ĐỒNG BỘ: lời giải thích nơi lưu theo từng bản (web đăng nhập / web dùng thử / claude.ai / 1 file). */
      const WEB = !!(A.Cloud && A.Cloud.configured());
      const where = Store.backend === 'firebase'
        ? 'Đang đồng bộ qua tài khoản Google: điện thoại và máy tính dùng chung dữ liệu. Gói miễn phí của Firebase không tự sao lưu, nên mỗi tuần hãy tải một file sao lưu và cất vào Google Drive.'
        : Store.mode === 'cloud' ? 'Lưu trên claude.ai: mở trên điện thoại hay máy tính đều thấy cùng dữ liệu.'
          : WEB ? 'Đang dùng thử trên máy này: dữ liệu chỉ nằm trong trình duyệt này. Đăng nhập (mục Tài khoản) để đồng bộ và đỡ lo mất dữ liệu.'
            : SA ? 'Bản thử: tiến độ chỉ lưu trong trình duyệt trên máy này. Thỉnh thoảng bấm "Tải file sao lưu" để giữ một bản. File 02 trên Drive vẫn là nơi ghi tiến độ chính.'
              : 'Chỉ lưu trong trình duyệt này. Nhớ sao lưu thường xuyên.';
      const lastBk = P.lastBackup ? `Lần tải file sao lưu gần nhất: ${U.viDate(U.dayKey(new Date(P.lastBackup)))} (${Math.max(0, Math.floor((Date.now() - P.lastBackup) / 864e5))} ngày trước).` : 'Chưa tải file sao lưu lần nào.';
      const aiVal = SA ? (s.ai === 'manual' ? 'manual' : 'gemini') : s.ai;
      const aiOpts = SA ? [['gemini', 'Gemini tự động'], ['manual', 'AI khác (dán)']] : [['claude', 'Claude tự động'], ['manual', 'AI khác (dán)']];
      el.innerHTML = `<div class="page v-options">
        <div class="page-head"><h1 class="hand">Cài đặt</h1><p class="sub">Mọi thay đổi được lưu ngay.</p></div>

        <section class="section card"><h2>AI ra đề và chấm bài</h2>
          <div class="field"><label>Cách dùng AI</label>
            ${seg('ai', aiVal, aiOpts)}
            <p class="muted small" data-ai-note></p></div>
          <div class="field" data-tier-field><label>Chất lượng</label>
            ${seg('tier', s.tier, [['quick', 'Nhanh'], ['default', 'Cân bằng'], ['complex', 'Kỹ']])}
            <p class="muted small">Nhanh: trả lời trong vài giây. Kỹ: chậm hơn nhưng ít sai hơn. ${SA ? 'Gemini miễn phí nhưng có giới hạn số lần hỏi mỗi phút và mỗi ngày.' : 'Claude dùng lượt trong gói Claude của Minh.'}</p></div>
          <div class="row"><button class="btn" data-test-ai>Thử kết nối ${SA ? 'Gemini' : 'Claude'}</button>${SA ? '<a class="btn ghost ai-link" href="#connect">Kết nối Gemini (khoá, mẫu)</a>' : ''}<span class="small" data-test-out aria-live="polite"></span></div>
        </section>

        <section class="section card"><h2>Người học</h2>
          <div class="field"><label>Trình độ dùng để ra bài</label>${seg('level', s.level, [['A1', 'A1'], ['A2', 'A2'], ['B1', 'B1'], ['B2', 'B2']])}
            <p class="muted small">Ngữ pháp vẫn chỉ dùng những bài Minh đã học. Trình độ quyết định độ dài bài và độ khó của từ.</p></div>
          <div class="field"><label>Trình độ bài nghe</label>${seg('levelListen', s.levelListen || '', [['', 'Như trên'], ['A1', 'A1'], ['A2', 'A2'], ['B1', 'B1'], ['B2', 'B2']])}
            <p class="muted small">Độ dài và độ khó của bài nghe AI soạn. Tốc độ đọc chỉnh ở mục Giọng đọc.</p>
            ${A.Level ? A.Level.optionsHTML() : ''}</div>
          <div class="field"><label for="opt-about">Giới thiệu bản thân cho AI</label>
            <textarea id="opt-about" rows="3" data-about placeholder="Ví dụ: Mình là sinh viên, thích bóng đá…">${U.esc(P.about || '')}</textarea></div>
          <div class="field"><label>Lỗi AI đã báo (app nhắc AI tránh lặp lại)</label><div data-notes></div></div>
        </section>

        <section class="section card"><h2>Mục tiêu mỗi ngày</h2>
          <div class="field"><label>Thời gian học</label>${seg('goalMin', s.goalMin, [10, 15, 20, 25, 30, 45, 60].map(n => [n, n + ' phút']))}</div>
          <div class="field"><label>Số từ mới mỗi ngày</label>${seg('newPerDay', s.newPerDay, [0, 3, 5, 8, 10, 15, 20].map(n => [n, String(n)]))}</div>
          <div class="field"><label>Số câu mỗi vòng ngữ pháp</label>${seg('roundSize', s.roundSize, [4, 5, 8, 10].map(n => [n, n + ' câu']))}</div>
          <div class="field"><label>Ôn tối đa mỗi ngày</label>${seg('reviewPerDay', s.reviewPerDay == null || s.reviewPerDay === '' ? 150 : s.reviewPerDay, [[50, '50 thẻ'], [100, '100'], [150, '150'], [200, '200'], [300, '300'], [0, 'Không giới hạn']])}
            <p class="muted small">Nghỉ lâu quay lại sẽ có nhiều thẻ đến hạn: app chỉ đưa ngần này mỗi ngày, phần còn lại chia dần, thẻ còn nhớ khá ôn trước.</p></div>
        </section>

        ${A.Theme ? A.Theme.settingsHTML(s) : ''}

        ${Speech.settingsHTML(s)}

        <section class="section card"><h2>Mốc thi (không bắt buộc)</h2>
          <p class="muted small">Màn Hôm nay sẽ đếm ngược đến ngày này. Qua ngày thì tự ẩn.</p>
          <div class="grid two">
            <div class="field"><label for="opt-exl">Tên mốc</label><input id="opt-exl" type="text" data-exl value="${U.esc(s.examLabel || '')}" placeholder="Ví dụ: Thi Tiếng Anh 4"></div>
            <div class="field"><label for="opt-exd">Ngày</label><input id="opt-exd" type="date" data-exd value="${U.esc(s.examDate || '')}"></div>
          </div>
          <button class="btn ghost small" data-exclear>Xóa mốc</button>
        </section>

        ${accountHTML()}

        <section class="section card"><h2>Sao lưu dữ liệu</h2>
          <p>${U.esc(where)}</p>
          <p class="muted small">Đang có ${nWords} từ, ${nMist} câu trong Sổ lỗi, ${nCards} thẻ tất cả${hasLib ? ', có bài nghe đã lưu' : ''}.</p>
          ${SA ? `<p class="muted small" data-last-backup>${U.esc(lastBk)} File sao lưu không chứa khoá AI.</p>` : ''}
          <div class="row wrap">
            <button class="btn" data-export>${A.UI.icon('copy')} Sao chép dữ liệu</button>
            <button class="btn" data-download hidden>Tải file sao lưu</button>
          </div>
          <p class="small" data-export-out aria-live="polite"></p>
          <details class="restore"><summary>Khôi phục từ bản sao lưu</summary>
            <p class="muted small">Dữ liệu hiện tại sẽ bị thay bằng bản sao lưu.</p>
            <div class="field"><label for="opt-file">Chọn file .json</label><input id="opt-file" type="file" accept=".json,application/json" data-file></div>
            <div class="field"><label for="opt-paste">Hoặc dán nội dung sao lưu</label><textarea id="opt-paste" rows="4" data-paste></textarea></div>
            <button class="btn danger" data-restore>Khôi phục</button>
            <p class="err small" data-restore-err></p>
          </details>
        </section>

        <section class="section card"><h2>Hồ sơ cho AI khác</h2>
          <p class="muted small">Khi học với ChatGPT, Gemini hay tài khoản AI khác: sao chép đoạn này, dán vào đầu cuộc trò chuyện.</p>
          <textarea rows="10" readonly data-profile aria-label="Hồ sơ học tập">${U.esc(A.profileText())}</textarea>
          <button class="btn primary" data-copy-profile>${A.UI.icon('copy')} Sao chép hồ sơ</button>
        </section>
      </div>`;

      const root = el.querySelector('.v-options');
      const aiNote = root.querySelector('[data-ai-note]');
      const syncAI = () => {
        aiNote.textContent = s.ai === 'manual'
          ? 'Mỗi lần soạn bài, app đưa lệnh để Minh dán sang AI khác rồi dán kết quả về.'
          : SA ? ('Gemini tự soạn bài và chấm bài bằng khoá của Minh, không phải dán qua lại. '
            + (A.Gemini && A.Gemini.hasKey() ? 'Máy này đã có khoá.' : 'Máy này CHƯA có khoá: bấm "Kết nối Gemini".'))
            : 'Claude tự soạn bài và chấm bài, Minh không phải làm gì thêm.';
        root.querySelector('[data-tier-field]').hidden = s.ai === 'manual';
      };
      syncAI();

      /* Nút chọn dạng nhóm */
      root.querySelectorAll('[data-seg]').forEach(g => g.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]'); if (!b) return;
        const key = g.dataset.seg; let v = b.dataset.v;
        if (['goalMin', 'newPerDay', 'roundSize', 'reviewPerDay'].includes(key)) v = +v;
        s[key] = v;
        g.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
        if (key === 'ai') { syncAI(); if (v === 'claude') AI.claudeBlocked = false; }
        Store.saveProfile(); saved();
      }));

      /* Thử Claude / Gemini */
      root.querySelector('[data-test-ai]').onclick = async ev => {
        const out = root.querySelector('[data-test-out]'); const btn = ev.currentTarget;
        if (s.ai === 'manual') { out.textContent = `Đang ở chế độ AI khác. Chọn "${SA ? 'Gemini' : 'Claude'} tự động" để thử.`; return; }
        if (SA) {
          if (!A.Gemini.hasKey()) { out.textContent = 'Chưa có khoá Gemini trên máy này. Bấm "Kết nối Gemini" để dán khoá.'; return; }
          btn.disabled = true; out.textContent = 'Đang hỏi Gemini…';
          try {
            const r = await A.Gemini.test();
            const m = (A.Gemini.MODELS.find(x => x.id === r.model) || { vi: r.model }).vi;
            out.textContent = `${m} trả lời sau ${(r.ms / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây — kết nối tốt.`;
          } catch (e) { out.textContent = A.Gemini.errorVi(e); }
          finally { btn.disabled = false; }
          return;
        }
        btn.disabled = true; out.textContent = 'Đang hỏi Claude…';
        try {
          const t = await AI.ask('Reply with exactly: OK');
          out.textContent = t == null ? 'Không dùng được Claude ở đây (cần mở app trên claude.ai và cho phép).' : 'Claude trả lời: ' + t.trim().slice(0, 40) + ' — kết nối tốt.';
        } catch (e) {
          const code = e && e.code;
          out.textContent = code === 'rate_limited' ? 'Claude đang hết lượt. Thử lại sau.' : code === 'not_granted' ? 'Minh chưa cho phép app dùng Claude.' : 'Chưa kết nối được' + (code ? ` (${code})` : '') + '.';
        } finally { btn.disabled = false; }
      };

      /* Giới thiệu bản thân */
      const about = root.querySelector('[data-about]');
      about.addEventListener('input', U.debounce(() => { P.about = about.value.trim(); Store.saveProfile(); saved(); }, 700));

      /* Lỗi AI đã báo */
      const notesEl = root.querySelector('[data-notes]');
      const drawNotes = () => {
        const notes = P.aiNotes || [];
        notesEl.innerHTML = notes.length
          ? `<ul class="list notes">${notes.map((n, i) => `<li class="li"><span class="grow">${U.esc(n)}</span><button class="icon-btn" data-del-note="${i}" aria-label="Xóa ghi chú">${A.UI.icon('x')}</button></li>`).join('')}</ul>`
          : '<p class="muted small">Chưa có. Khi gặp câu sai, bấm "Câu này sai?" trong bài tập.</p>';
      };
      drawNotes();
      notesEl.addEventListener('click', e => {
        const b = e.target.closest('[data-del-note]'); if (!b) return;
        P.aiNotes.splice(+b.dataset.delNote, 1); Store.saveProfile(); drawNotes(); saved();
      });

      /* Giọng (phần giao diện và sự kiện nằm trong speech.js) */
      Speech.bindSettings(root, s, saved);
      if (A.Theme) A.Theme.bindSettings(root, s, saved); /* GIAO DIỆN: mục "Giao diện" (theme.js) */

      /* Mốc thi */
      const exl = root.querySelector('[data-exl]'), exd = root.querySelector('[data-exd]');
      exl.addEventListener('input', U.debounce(() => { s.examLabel = exl.value.trim(); Store.saveProfile(); saved(); }, 700));
      exd.onchange = () => { s.examDate = exd.value || ''; Store.saveProfile(); saved(); };
      root.querySelector('[data-exclear]').onclick = () => { s.examDate = ''; s.examLabel = ''; exl.value = ''; exd.value = ''; Store.saveProfile(); saved(); };

      /* Sao lưu */
      const exOut = root.querySelector('[data-export-out]');
      root.querySelector('[data-export]').onclick = async ev => {
        const btn = ev.currentTarget; btn.disabled = true; exOut.textContent = 'Đang gom dữ liệu…';
        try {
          const json = JSON.stringify(await Store.exportAll());
          const ok = await U.copy(json);
          exOut.textContent = ok ? `Đã sao chép (${Math.round(json.length / 1024)} KB). Dán vào Ghi chú, Google Drive hoặc gửi cho chính mình để giữ.` : 'Không sao chép được trên máy này. Thử "Tải file sao lưu".';
        } catch (e) { exOut.textContent = 'Chưa sao lưu được: ' + ((e && (e.message || e.code)) || 'lỗi'); }
        finally { btn.disabled = false; }
      };
      const dlBtn = root.querySelector('[data-download]');
      /* Bản riêng: tải file bằng Blob + thẻ a[download] (chạy được cả khi mở file trên máy). */
      if (SA) {
        dlBtn.hidden = false;
        dlBtn.onclick = async () => {
          dlBtn.disabled = true;
          try {
            await A.downloadBackup();
            exOut.textContent = 'Đã tải file sao lưu (thường nằm trong thư mục Tải về / Downloads). Cất file vào Google Drive cho chắc.';
            const lb = root.querySelector('[data-last-backup]'); if (lb) lb.textContent = 'Lần tải file sao lưu gần nhất: hôm nay. File sao lưu không chứa khoá AI.';
          } catch (e) { exOut.textContent = 'Chưa tải được file. Dùng "Sao chép dữ liệu" thay thế.'; }
          finally { dlBtn.disabled = false; }
        };
      }
      bindAccount(root);
      if (!SA) (async () => {
        let dl = null;
        try { dl = (window.claude && typeof window.claude.use === 'function') ? await U.withTimeout(window.claude.use('downloads'), 12000) : null; } catch (e) { dl = null; }
        if (!dl || !root.isConnected) return;
        dlBtn.hidden = false;
        dlBtn.onclick = async () => {
          dlBtn.disabled = true;
          try {
            const json = JSON.stringify(await Store.exportAll(), null, 1);
            await dl.save({ filename: `vo-tieng-anh-${U.dayKey()}.json`, data: json });
            exOut.textContent = 'Đã tải file sao lưu.';
          } catch (e) { exOut.textContent = 'Chưa tải được file' + (e && e.code ? ` (${e.code})` : '') + '. Dùng "Sao chép dữ liệu" thay thế.'; }
          finally { dlBtn.disabled = false; }
        };
      })();

      /* Khôi phục */
      const fileIn = root.querySelector('[data-file]'), paste = root.querySelector('[data-paste]'), rErr = root.querySelector('[data-restore-err]');
      fileIn.onchange = async () => {
        const f = fileIn.files && fileIn.files[0]; if (!f) return;
        try { paste.value = await f.text(); rErr.textContent = ''; } catch (e) { rErr.textContent = 'Không đọc được file.'; }
      };
      root.querySelector('[data-restore]').onclick = async ev => {
        rErr.textContent = '';
        const data = U.parseJSONLoose(paste.value);
        if (!data) { rErr.textContent = 'Chưa có nội dung sao lưu hợp lệ. Chọn file hoặc dán nội dung.'; return; }
        if (data.app !== 'vo-tieng-anh' || !data.docs) { rErr.textContent = 'Đây không phải bản sao lưu của app Tiếng Anh by Minh.'; return; }
        const when = data.at ? new Date(data.at) : null;
        const ok = await U.confirm('Khôi phục dữ liệu?', `Toàn bộ dữ liệu hiện tại sẽ bị thay bằng bản sao lưu${when && !isNaN(when) ? ' ngày ' + U.viDate(U.dayKey(when)) : ''}. Không hoàn tác được.`, 'Khôi phục', true);
        if (!ok) return;
        const btn = ev.target; btn.disabled = true;
        try { await Store.importAll(data); U.toast('Đã khôi phục dữ liệu.'); A.refresh(); }
        catch (e) { rErr.textContent = 'Không khôi phục được: ' + ((e && (e.message || e.code)) || 'lỗi'); btn.disabled = false; }
      };

      /* Hồ sơ */
      const cpBtn = root.querySelector('[data-copy-profile]');
      cpBtn.onclick = async () => {
        const txt = A.profileText();
        root.querySelector('[data-profile]').value = txt;
        const ok = await U.copy(txt);
        cpBtn.lastChild.textContent = ok ? ' Đã sao chép' : ' Không sao chép được';
        if (ok) U.toast('Đã sao chép hồ sơ');
      };
      void C;
    }
  };
})(window.App);
