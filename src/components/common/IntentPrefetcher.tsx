'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const PREFETCHED_HREFS = new Map<string, number>();
const HOVER_INTENT_DELAY_MS = 65;
const PREFETCH_TTL_MS = 60_000;
export const STALE_TAB_REFRESH_MS = 15 * 60 * 1000;
export const MOVIE_CACHE_INVALIDATE_EVENT = 'phimhay:invalidate-movie-cache';

type PrefetchOptions = NonNullable<Parameters<ReturnType<typeof useRouter>['prefetch']>[1]>;
const FULL_PREFETCH_OPTIONS = { kind: 'full' } as unknown as PrefetchOptions;

const NON_REFRESHABLE_PREFIXES = [
  '/xem-phim',
  '/dang-nhap',
  '/dang-ky',
  '/quen-mat-khau',
  '/dat-lai-mat-khau',
  '/tai-khoan',
  '/cua-toi',
];

/**
 * Tạo khóa ngày dương lịch theo múi giờ địa phương (YYYY-MM-DD) để phát hiện tab mở qua ngày mới
 */
export function getLocalCalendarDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Quyết định có cần tự động làm mới dữ liệu RSC khi người dùng quay lại tab/PWA cũ hay không:
 * - Bỏ qua hoàn toàn trang đang phát video (/xem-phim/*) và các trang biểu mẫu cá nhân
 * - Kích hoạt khi bước sang ngày mới hoặc khi tab bị treo nền / khôi phục từ BFCache quá 15 phút
 */
export function shouldRefreshIdleCatalogSession(params: {
  pathname: string;
  lastFreshAt: number;
  now: number;
  staleThresholdMs?: number;
}): boolean {
  const { pathname, lastFreshAt, now, staleThresholdMs = STALE_TAB_REFRESH_MS } = params;
  if (!pathname) return false;

  const isBlocked = NON_REFRESHABLE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (isBlocked) return false;

  if (now - lastFreshAt >= staleThresholdMs) {
    return true;
  }

  return getLocalCalendarDateKey(now) !== getLocalCalendarDateKey(lastFreshAt);
}

/**
 * Bộ điều phối Prefetch theo ý định (Intent Prefetcher) & Tự làm mới phiên danh mục qua ngày:
 * - Nạp trước đầy đủ (PrefetchKind.FULL) có TTL 60s cho mọi thẻ <a data-prefetch="intent"> khi rê chuột / chạm tay
 * - Tự động gọi router.refresh() êm tại chỗ khi tab hoặc ứng dụng PWA mở lại ở ngày mới mà không làm giật trang
 */
export default function IntentPrefetcher() {
  const router = useRouter();
  const pathname = usePathname();
  const lastFreshAtRef = useRef<number>(0);

  // Ghi nhận mốc thời gian dữ liệu tươi mỗi khi người dùng chuyển sang đường dẫn mới
  useEffect(() => {
    lastFreshAtRef.current = Date.now();
  }, [pathname]);

  useEffect(() => {
    if (lastFreshAtRef.current === 0) {
      lastFreshAtRef.current = Date.now();
    }

    let hoverTimer: number | null = null;
    let activeAnchor: HTMLAnchorElement | null = null;

    /**
     * Thực hiện nạp trước đầy đủ đường dẫn nội bộ kèm kiểm tra hạn TTL 60 giây
     */
    const triggerPrefetch = (anchor: HTMLAnchorElement) => {
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || !rawHref.startsWith('/')) {
        return;
      }

      const now = Date.now();
      const prevAt = PREFETCHED_HREFS.get(rawHref);
      if (prevAt !== undefined && now - prevAt < PREFETCH_TTL_MS) {
        return;
      }

      // Tôn trọng chế độ tiết kiệm dữ liệu (Data Saver) trên mạng di động yếu
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (conn?.saveData) {
        return;
      }

      PREFETCHED_HREFS.set(rawHref, now);
      router.prefetch(rawHref, FULL_PREFETCH_OPTIONS);
    };

    /**
     * Kích hoạt hẹn giờ ngắn khi con trỏ đi vào thẻ link để bỏ qua các cú vẩy chuột lướt ngang màn hình
     */
    const handlePointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[data-prefetch="intent"]') as HTMLAnchorElement | null;
      if (!anchor || anchor === activeAnchor) return;

      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
      }

      activeAnchor = anchor;
      hoverTimer = window.setTimeout(() => {
        if (activeAnchor === anchor) {
          triggerPrefetch(anchor);
        }
      }, HOVER_INTENT_DELAY_MS);
    };

    /**
     * Hủy hẹn giờ nếu con trỏ rời khỏi thẻ link trước ngưỡng 65ms
     */
    const handlePointerOut = (event: PointerEvent) => {
      if (!activeAnchor) return;
      const related = event.relatedTarget as Node | null;
      if (related && activeAnchor.contains(related)) return;

      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      activeAnchor = null;
    };

    /**
     * Trên thiết bị cảm ứng hoặc điều hướng bàn phím, nạp trước ngay lập tức khi chạm hoặc focus (~100-150ms trước sự kiện click)
     */
    const handleImmediateIntent = (event: Event) => {
      const target = event.target as Element | null;
      const anchor = target?.closest?.('a[data-prefetch="intent"]') as HTMLAnchorElement | null;
      if (anchor) {
        triggerPrefetch(anchor);
      }
    };

    /**
     * Kiểm tra và làm mới danh sách phim êm tại chỗ khi tab hoặc PWA thức dậy ở ngày mới / sau khi nghỉ dài
     */
    const checkAndRefreshStaleSession = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const currentPath = window.location.pathname || '/';

      if (
        shouldRefreshIdleCatalogSession({
          pathname: currentPath,
          lastFreshAt: lastFreshAtRef.current,
          now,
        })
      ) {
        lastFreshAtRef.current = now;
        PREFETCHED_HREFS.clear();
        window.dispatchEvent(new CustomEvent(MOVIE_CACHE_INVALIDATE_EVENT));
        router.refresh();
      }
    };

    /**
     * Bắt sự kiện khôi phục trang từ BFCache của trình duyệt (nút Back hoặc khôi phục phiên trình duyệt)
     */
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        checkAndRefreshStaleSession();
      }
    };

    document.addEventListener('pointerover', handlePointerOver, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    document.addEventListener('touchstart', handleImmediateIntent, { passive: true });
    document.addEventListener('focusin', handleImmediateIntent, { passive: true });
    document.addEventListener('visibilitychange', checkAndRefreshStaleSession);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
      }
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('touchstart', handleImmediateIntent);
      document.removeEventListener('focusin', handleImmediateIntent);
      document.removeEventListener('visibilitychange', checkAndRefreshStaleSession);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [router]);

  return null;
}
