'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bookmark,
  CheckCircle2,
  Cloud,
  CloudOff,
  FolderHeart,
  History,
  Loader2,
  LogIn,
  LogOut,
  Settings,
} from 'lucide-react';
import { buildAuthHref } from '@/lib/auth/redirect';
import { useAuth } from '@/hooks/useAuth';
import { useSyncStatus } from '@/lib/sync/engine';
import UserAvatar from './UserAvatar';

/**
 * Nhãn ngắn gọn mô tả trạng thái đồng bộ đám mây hiện tại trong menu người dùng
 */
function renderSyncBadge(state: ReturnType<typeof useSyncStatus>['state']) {
  if (state === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#F5C518]">
        <Loader2 className="h-3 w-3 animate-spin" />
        Đang đồng bộ...
      </span>
    );
  }
  if (state === 'synced') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        Đã đồng bộ đám mây
      </span>
    );
  }
  if (state === 'offline') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#9A9AA8]">
        <CloudOff className="h-3 w-3" />
        Ngoại tuyến (lưu trên máy)
      </span>
    );
  }
  if (state === 'schema_missing') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#F5C518]">
        <Cloud className="h-3 w-3" />
        Chờ kích hoạt bảng Cloud
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-[#9A9AA8]">
      <Cloud className="h-3 w-3" />
      Tài khoản đám mây
    </span>
  );
}

/**
 * Cụm nút Đăng nhập (cho khách) hoặc Avatar + Dropdown quản lý nhanh (cho thành viên đã đăng nhập) trên Header
 */
export default function UserMenu() {
  const pathname = usePathname();
  const { user, displayName, avatarUrl, isLoading, signOut } = useAuth();
  const syncStatus = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (isLoading) {
    return (
      <div
        aria-hidden="true"
        className="h-8 w-20 animate-pulse rounded-full border border-white/10 bg-[#14141A]"
      />
    );
  }

  if (!user) {
    return (
      <Link
        href={buildAuthHref('/dang-nhap', pathname)}
        className="inline-flex items-center gap-1.5 rounded-full bg-[#E50914] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-[#E50914]/25 transition hover:bg-[#f40612]"
      >
        <LogIn className="h-3.5 w-3.5" />
        <span>Đăng nhập</span>
      </Link>
    );
  }

  /**
   * Xử lý đăng xuất và đóng menu thả xuống
   */
  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      setOpen(false);
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Mở menu tài khoản"
        className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#14141A]/90 p-1 pr-2.5 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-[#1E1E26]"
      >
        <UserAvatar name={displayName} avatarUrl={avatarUrl} size="sm" />
        <span className="hidden max-w-[110px] truncate md:inline">{displayName}</span>
      </button>

      {open && (
        <div className="absolute top-full right-0 mt-2.5 w-64 overflow-hidden rounded-2xl border border-white/12 bg-[#14141A]/98 shadow-2xl backdrop-blur-xl">
          <div className="border-b border-white/10 px-4 py-3.5">
            <p className="truncate text-sm font-semibold text-white">{displayName}</p>
            <p className="truncate text-xs text-[#9A9AA8]">{user.email}</p>
            <div className="mt-1.5">{renderSyncBadge(syncStatus.state)}</div>
          </div>

          <div className="p-1.5">
            <Link
              href="/cua-toi?tab=dang-xem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F2F2F5] transition hover:bg-white/10"
            >
              <History className="h-4 w-4 text-[#9A9AA8]" />
              Lịch sử đang xem
            </Link>
            <Link
              href="/cua-toi?tab=da-luu"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F2F2F5] transition hover:bg-white/10"
            >
              <Bookmark className="h-4 w-4 text-[#9A9AA8]" />
              Phim đã lưu & Tập mới
            </Link>
            <Link
              href="/cua-toi?tab=bo-suu-tap"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F2F2F5] transition hover:bg-white/10"
            >
              <FolderHeart className="h-4 w-4 text-[#E50914]" />
              Bộ sưu tập cá nhân
            </Link>
            <Link
              href="/tai-khoan"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F2F2F5] transition hover:bg-white/10"
            >
              <Settings className="h-4 w-4 text-[#9A9AA8]" />
              Quản lý tài khoản
            </Link>
          </div>

          <div className="border-t border-white/10 p-1.5">
            <button
              type="button"
              disabled={isSigningOut}
              onClick={handleSignOut}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#ffb4aa] transition hover:bg-[#E50914]/15 disabled:opacity-50"
            >
              {isSigningOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              <span>{isSigningOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
