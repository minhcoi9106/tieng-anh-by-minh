/* sw.js — giúp bản web mở được khi mất mạng và cập nhật gọn.
   tools/build-web.py thay BUILD và PRECACHE khi gộp bản web (dist-web/).
   - Chỉ lo các file của chính app (cùng trang). KHÔNG đụng tới yêu cầu gửi Google/Firebase/Gemini.
   - Trang chính: lấy bản mới trên mạng trước, mất mạng thì dùng bản đã lưu.
   - File js/css/phông/ảnh (có ?v=mã riêng): dùng bản đã lưu, chưa có thì tải rồi lưu.
   - Có bản mới: chờ app bấm "Tải lại" (gửi 'skip-waiting') rồi mới thay. */
const BUILD = "fe050342e794";
const PRECACHE = ["./", "index.html", "manifest.webmanifest", "icons/icon.svg?v=27bed66044", "icons/icon-192.png?v=ca0874ed33", "icons/apple-touch-icon.png?v=5cbf2d8b34", "js/theme.js?v=949356ebf2", "css/fonts.css?v=d1f8b9ba03", "css/app.css?v=161e7de17a", "css/words.css?v=5a63fd233a", "css/grammar.css?v=fcc318aa53", "css/listen.css?v=d53d34a794", "css/stats.css?v=218c6f5363", "css/keys.css?v=eb198ab537", "css/cloud.css?v=a691aaed97", "css/extras.css?v=521c534f0b", "css/level.css?v=b9daa2e8b9", "js/util.js?v=5cd2a052af", "js/content.js?v=26ad68ba75", "js/keys.js?v=b21768201c", "js/gemini.js?v=482019d42b", "js/store.js?v=f9039f34ff", "js/firebase-config.js?v=59559725e7", "js/cloud.js?v=fea12758c9", "js/srs.js?v=77d3c992e1", "js/ai.js?v=dffe41d141", "js/audio-cache.js?v=5a69f4b9e3", "js/speech.js?v=9d25ed9648", "js/domain.js?v=b053ff9c5b", "js/runner.js?v=e2c26508f2", "js/views/today.js?v=c363d7846a", "js/views/words.js?v=d5dc063d81", "js/views/mistakes.js?v=d7628f755f", "js/views/grammar.js?v=c4902c328e", "js/views/listen.js?v=1564af6d03", "js/views/stats.js?v=f1bcb6cf9e", "js/views/options.js?v=06a686de1d", "js/report.js?v=e8c45e212f", "js/views/connect.js?v=21026ff7a7", "js/views/login.js?v=18f2e8928a", "js/extras.js?v=f1b344638a", "js/level.js?v=63dd7d7b58", "js/main.js?v=980e90f3d3", "vendor/firebase/firebase-app-compat.js?v=fe050342e794", "vendor/firebase/firebase-auth-compat.js?v=fe050342e794", "vendor/firebase/firebase-firestore-compat.js?v=fe050342e794", "fonts/be-vietnam-pro-latin-400-italic.woff2", "fonts/be-vietnam-pro-latin-400-normal.woff2", "fonts/be-vietnam-pro-latin-500-normal.woff2", "fonts/be-vietnam-pro-latin-600-normal.woff2", "fonts/be-vietnam-pro-latin-700-normal.woff2", "fonts/be-vietnam-pro-vietnamese-400-italic.woff2", "fonts/be-vietnam-pro-vietnamese-400-normal.woff2", "fonts/be-vietnam-pro-vietnamese-500-normal.woff2", "fonts/be-vietnam-pro-vietnamese-600-normal.woff2", "fonts/be-vietnam-pro-vietnamese-700-normal.woff2", "fonts/patrick-hand-latin-400-normal.woff2", "fonts/patrick-hand-vietnamese-400-normal.woff2", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon.svg"];
const CACHE = 'tabm-' + BUILD;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.filter(u => u && u !== '__PRECACHE__'))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('tabm-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // Google, Firebase, Gemini…: để trình duyệt tự lo
  if (url.pathname.includes('/__/')) return;                 // trang xử lý đăng nhập của Firebase (nếu có)
  if (req.mode === 'navigate') { e.respondWith(page(req)); return; }
  e.respondWith(asset(req));
});

async function page(req) {
  const cache = await caches.open(CACHE);
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const res = await fetch(req, { signal: ctl.signal });
    clearTimeout(t);
    if (res && res.ok && res.type === 'basic') cache.put('index.html', res.clone());
    return res;
  } catch (err) {
    return (await cache.match('index.html')) || (await cache.match(req)) || new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><p style="font:16px system-ui;padding:24px">Chưa có mạng và máy chưa lưu app. Có mạng thì mở lại nhé.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function asset(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
  return res;
}
