import Link from 'next/link';
import { BellRing, Cloud, FolderHeart, MessageSquareHeart } from 'lucide-react';

interface AuthShellProps {
  badge: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}

const PERKS = [
  {
    icon: Cloud,
    title: 'Đồng bộ xuyên thiết bị',
    desc: 'Đang xem dở trên điện thoại, mở máy tính xem tiếp đúng từng giây.',
  },
  {
    icon: BellRing,
    title: 'Báo tập mới tự động',
    desc: 'Theo dõi phim bộ đang chiếu và nhận huy hiệu ngay khi lên sóng tập mới.',
  },
  {
    icon: FolderHeart,
    title: 'Bộ sưu tập & Playlist chia sẻ',
    desc: 'Tạo danh sách phim theo tâm trạng và chia sẻ công khai cho bạn bè.',
  },
  {
    icon: MessageSquareHeart,
    title: 'Chấm điểm & Bình luận chống Spoiler',
    desc: 'Đánh giá thang 10 sao và thảo luận văn minh ngay dưới từng tập phim.',
  },
];

/**
 * Khung bố cục điện ảnh dùng chung cho các trang Đăng nhập, Đăng ký và Khôi phục mật khẩu
 */
export default function AuthShell({
  badge,
  title,
  subtitle,
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-[#0A0A0D] px-4 pt-24 pb-16 md:px-8 md:pt-28">
      {/* Ánh sáng nền rạp phim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-36 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-[#E50914]/15 blur-[130px]"
      />
      <div className="cinema-grain pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative z-10 mx-auto grid max-w-[1120px] items-center gap-10 lg:grid-cols-[1.05fr_460px] lg:gap-14">
        {/* Cột giới thiệu đặc quyền thành viên trên màn hình lớn */}
        <div className="hidden lg:block">
          <Link
            href="/"
            className="font-display inline-block text-2xl font-bold tracking-wider text-[#E50914]"
          >
            PHIMHAY
          </Link>
          <h2 className="font-display mt-4 text-4xl leading-tight font-bold tracking-wide text-white uppercase xl:text-5xl">
            Rạp chiếu đêm mang dấu ấn của riêng bạn
          </h2>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#9A9AA8]">
            Tài khoản miễn phí giúp lưu giữ trọn vẹn lịch sử thưởng thức điện ảnh, đồng bộ tức thì
            giữa mọi trình duyệt mà không bao giờ sợ mất dữ liệu.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {PERKS.map((perk) => {
              const Icon = perk.icon;
              return (
                <div
                  key={perk.title}
                  className="rounded-xl border border-white/10 bg-[#14141A]/85 p-4 backdrop-blur-md"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#E50914]/15 text-[#E50914]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-2.5 text-sm font-semibold text-white">{perk.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#9A9AA8]">{perk.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Thẻ biểu mẫu xác thực */}
        <div className="mx-auto w-full max-w-[460px] rounded-2xl border border-white/12 bg-[#14141A]/95 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:p-8">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#E50914] uppercase">
            {badge}
          </p>
          <h1 className="font-display mt-1.5 text-2xl font-bold tracking-wide text-white uppercase sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#9A9AA8] sm:text-sm">{subtitle}</p>

          <div className="mt-6">{children}</div>

          <div className="mt-6 border-t border-white/10 pt-5 text-center text-xs text-[#9A9AA8]">
            {footer}
          </div>
        </div>
      </div>
    </div>
  );
}
