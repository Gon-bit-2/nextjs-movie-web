'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const PREFETCHED_HREFS = new Set<string>();
const HOVER_INTENT_DELAY_MS = 65;

/**
 * Bộ điều phối Prefetch theo ý định (Intent Prefetcher) toàn cục duy nhất:
 * - Lắng nghe ủy quyền sự kiện (event delegation) cho mọi thẻ <a data-prefetch="intent">
 * - Giữ nguyên toàn bộ MovieCard / TopTenRow là Server Component thuần (0 byte JS trên từng thẻ)
 * - Ngăn bão prefetch 130+ link khi cuộn trang, nhưng nạp trước tức thì ngay khi rê chuột (65ms) hoặc chạm tay (touchstart)
 */
export default function IntentPrefetcher() {
  const router = useRouter();

  useEffect(() => {
    let hoverTimer: number | null = null;
    let activeAnchor: HTMLAnchorElement | null = null;

    /**
     * Thực hiện nạp trước đường dẫn nội bộ đúng 1 lần duy nhất trong phiên duyệt web
     */
    const triggerPrefetch = (anchor: HTMLAnchorElement) => {
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || !rawHref.startsWith('/') || PREFETCHED_HREFS.has(rawHref)) {
        return;
      }

      // Tôn trọng chế độ tiết kiệm dữ liệu (Data Saver) trên mạng di động yếu
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (conn?.saveData) {
        return;
      }

      PREFETCHED_HREFS.add(rawHref);
      router.prefetch(rawHref);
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

    document.addEventListener('pointerover', handlePointerOver, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    document.addEventListener('touchstart', handleImmediateIntent, { passive: true });
    document.addEventListener('focusin', handleImmediateIntent, { passive: true });

    return () => {
      if (hoverTimer !== null) {
        window.clearTimeout(hoverTimer);
      }
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('touchstart', handleImmediateIntent);
      document.removeEventListener('focusin', handleImmediateIntent);
    };
  }, [router]);

  return null;
}
