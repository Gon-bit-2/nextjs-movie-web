# PHIMHAY — Rạp chiếu đêm trực tuyến

Ứng dụng xem phim trực tuyến xây dựng trên **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, dữ liệu **KKPhim API v1** và trình phát **Vidstack + hls.js** tối ưu cho phim theo yêu cầu (VOD).

## Tính năng chính

- **Trình phát phim mượt (Vidstack + hls.js VOD):**
  - Tắt `lowLatencyMode`, bật Web Worker, `capLevelToPlayerSize`, đệm trước `30–120s`, mở sẵn kết nối (`preconnect`) và tải trước playlist `.m3u8` tập kế tiếp ở mốc 85%.
  - Đổi tập / đổi server **không tải lại trang**, tự nhớ tốc độ phát & âm lượng (`storage="phimhay-player"`), tự nhớ ngôn ngữ server ưa thích (Vietsub / Thuyết minh / Lồng tiếng).
  - Nút **Bỏ qua intro (+85s)**, **Chia sẻ mốc thời gian** (`?t=...`), **Tự chuyển tập**, **Tắt đèn**, **Chế độ rạp**, phím tắt (`?`), và tự dự phòng sang trình phát nhúng (`player.phimapi.com`) khi luồng HLS gặp sự cố.
- **Dữ liệu KKPhim API v1:** Trang chủ `/v1/api/home`, chi tiết `/v1/api/phim/{slug}`, diễn viên TMDB `/peoples`, ảnh nền HD `/images`, từ khóa `/keywords`, lọc đa tiêu chí phía server (Thể loại, Quốc gia, Năm đơn & Khoảng năm, Ngôn ngữ, Sắp xếp).
- **Thư viện cá nhân & Đồng bộ Đám mây (`/cua-toi`, Supabase Auth):**
  - Kiến trúc **Local-first + Cloud Sync 2 chiều**: khách chưa đăng nhập dùng tức thì trên `localStorage`, khi đăng nhập tự động hợp nhất tiến độ xem (bản mới hơn thắng) lên đám mây qua hàng đợi bền vững chống mất mạng (`src/lib/sync/`).
  - Xác thực đa phương thức: **Email + Mật khẩu**, **Mã OTP 1 lần không mật khẩu** (Magic Link / OTP), **Google OAuth (PKCE)** và tự xóa tài khoản chính chủ không cần lộ Secret Key trên web server.
  - **Đặc quyền thành viên:** Lịch sử xem không giới hạn, tự động báo huy hiệu **Tập mới!** cho phim bộ đang theo dõi, **Bộ sưu tập / Playlist chia sẻ công khai** (`/bo-suu-tap/[id]`), **Đánh giá sao 1–10 & Bình luận theo tập có lá chắn chống Spoiler**, và kệ phim **Gợi ý theo Gu thể loại** trên Trang chủ.
- **PWA & SEO:** Hỗ trợ cài đặt lên màn hình chính điện thoại (`manifest.ts`, `icon.tsx`, `apple-icon.tsx`), JSON-LD `Movie`/`TVSeries` cho Google Rich Results, `sitemap.xml` và `robots.txt` động.

## Biến môi trường & Khởi tạo Cơ sở dữ liệu Supabase

Khai báo trong `.env` hoặc `.env.local`:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<sb_publishable_or_anon_key>
```

1. Mở **Supabase Dashboard → SQL Editor**, dán và chạy toàn bộ nội dung tệp `supabase/migrations/0001_auth_personalization.sql` (tự tạo bảng, chỉ mục, RLS, trigger hồ sơ, hàm RPC và bucket `avatars`).
2. Trong **Authentication → URL Configuration**, thêm Redirect URLs:
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/confirm`
   - (Cùng đường dẫn tương ứng trên tên miền production của bạn).
3. *(Tùy chọn)* Để bật nút Google: vào **Authentication → Sign In / Providers → Google** và điền Client ID / Secret.

## Lệnh phát triển

```bash
npm install        # Cài đặt phụ thuộc
npm run dev        # Chạy server phát triển tại http://localhost:3000
npm run lint       # Kiểm tra ESLint
npm run lint:strict # Kiểm tra ESLint nghiêm ngặt (0 cảnh báo)
npm test           # Chạy toàn bộ unit test (Vitest)
npm run test:watch # Chạy Vitest ở chế độ theo dõi thay đổi
npm run build      # Biên dịch bản production
```

## Cấu trúc thư mục chính

```text
src/
├── app/                   # App Router pages, API sitemap/robots/manifest/icons, server actions
├── components/
│   ├── common/            # MovieCard, HorizontalRail (kéo chuột + nút mũi tên), LoadMore, Breadcrumb
│   ├── layout/            # Header (mega-menu + Command Palette), MobileBottomNav, Footer
│   ├── library/           # LibraryView cho trang /cua-toi
│   ├── movies/            # HeroBanner, TopTenRow, MovieRow, FilterBar, CastList, LiteYouTube...
│   ├── player/            # Toàn bộ mã trình phát Vidstack & WatchExperience (cô lập gọn trong 1 thư mục)
│   └── seo/               # MovieJsonLd (Schema.org)
├── config/                # Danh mục điều hướng và tùy chọn lọc/sắp xếp
├── hooks/                 # usePersonalization (useSyncExternalStore)
├── lib/
│   ├── config/            # getSiteUrl()
│   ├── player/            # Chuẩn hóa và chọn server theo ngôn ngữ ưa thích
│   ├── services/          # movie.ts, normalize.ts, filters.ts + unit tests
│   └── storage/           # movie-personalization.ts, backup.ts + unit tests
└── types/                 # Định nghĩa TypeScript cho API v1 và dữ liệu cá nhân hóa
```

## Lưu ý kỹ thuật

- **Trình phát `@vidstack/react`:** Phiên bản `1.15.7` hiện ở chế độ bảo trì vá lỗi bảo mật đến **tháng 01/2028**; hướng nâng cấp dài hạn được tác giả khuyến nghị là **Video.js 10**. Toàn bộ logic trình phát đã được cô lập trong thư mục `src/components/player/` nên khi cần chuyển đổi về sau sẽ không ảnh hưởng các trang khác.
