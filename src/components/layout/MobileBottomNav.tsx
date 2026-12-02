'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bookmark, Compass, Home, PlayCircle, User as UserIcon } from 'lucide-react';
import { buildAuthHref } from '@/lib/auth/redirect';
import { useAuth } from '@/hooks/useAuth';
import { useLatestWatchHref } from '@/hooks/usePersonalization';
import UserAvatar from '@/components/auth/UserAvatar';

/**
 * Nội dung thanh điều hướng di động tách riêng sau nhánh kiểm tra route:
 * Đảm bảo trang /xem-phim/[slug] tốn 0 listener & 0 lần re-render ngầm khi lưu tiến độ video
 */
function MobileBottomNavBar({ pathname }: { pathname: string }) {
  const latestWatchHref = useLatestWatchHref();
  const { user, displayName, avatarUrl } = useAuth();

  const watchHref = latestWatchHref ?? '/danh-sach/phim-chieu-rap';
  const accountHref = user ? '/tai-khoan' : buildAuthHref('/dang-nhap', pathname);
  const isAccountActive =
    pathname === '/tai-khoan' ||
    pathname === '/dang-nhap' ||
    pathname === '/dang-ky' ||
    pathname === '/quen-mat-khau';

  const items = [
    { href: '/', label: 'Trang chủ', icon: Home, active: pathname === '/' },
    {
      href: '/danh-sach/phim-moi',
      label: 'Khám phá',
      icon: Compass,
      active:
        pathname.startsWith('/danh-sach/') ||
        pathname.startsWith('/the-loai/') ||
        pathname.startsWith('/quoc-gia/') ||
        pathname.startsWith('/nam/'),
    },
    {
      href: watchHref,
      label: latestWatchHref ? 'Xem tiếp' : 'Chiếu rạp',
      icon: PlayCircle,
      active: false,
    },
    { href: '/cua-toi', label: 'Của tôi', icon: Bookmark, active: pathname === '/cua-toi' },
  ];

  return (
    <nav
      aria-label="Điều hướng nhanh di động"
      className="fixed right-0 bottom-0 left-0 z-50 border-t border-white/10 bg-[#0A0A0D]/92 backdrop-blur-xl lg:hidden"
    >
      <div className="grid h-16 grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                item.active ? 'text-[#E50914]' : 'text-[#9A9AA8] hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <Link
          href={accountHref}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
            isAccountActive ? 'text-[#E50914]' : 'text-[#9A9AA8] hover:text-white'
          }`}
        >
          {user ? (
            <UserAvatar name={displayName} avatarUrl={avatarUrl} size="xs" />
          ) : (
            <UserIcon className="h-5 w-5" />
          )}
          <span className="max-w-[64px] truncate">{user ? 'Tài khoản' : 'Đăng nhập'}</span>
        </Link>
      </div>
    </nav>
  );
}

/**
 * Thanh điều hướng dưới đáy màn hình dành riêng cho thiết bị di động (< 1024px) tích hợp tab Tài khoản
 */
export default function MobileBottomNav() {
  const pathname = usePathname();

  // Không gắn bất kỳ hook theo dõi store nào khi đang xem video toàn tập trung
  if (pathname.startsWith('/xem-phim/')) {
    return null;
  }

  return <MobileBottomNavBar pathname={pathname} />;
}
