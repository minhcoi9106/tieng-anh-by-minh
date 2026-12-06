# Tiếng Anh by Minh

App học tiếng Anh cá nhân (web app, cài được lên điện thoại và máy tính).

Kho này **chỉ chứa mã giao diện đã đóng gói** để GitHub Pages phục vụ. Không có dữ liệu học, không có khoá AI, không có thông tin cá nhân.

- Dữ liệu học nằm trong tài khoản Firebase của chủ app, được quy tắc bảo mật khoá theo tài khoản.
- Khoá AI do người dùng tự nhập, lưu trong tài khoản của họ, không bao giờ nằm trong mã.
- Cấu hình Firebase trong `js/firebase-config.js` là công khai theo thiết kế của Firebase.
- Thư viện Firebase được lưu sẵn trong `vendor/firebase/` (không tải từ CDN). Phông chữ Be Vietnam Pro và Patrick Hand theo giấy phép OFL (`fonts/OFL-*.txt`).

Mã nguồn đầy đủ và bộ kiểm thử được giữ riêng; thư mục này được tạo bằng `tools/build-web.py`.
