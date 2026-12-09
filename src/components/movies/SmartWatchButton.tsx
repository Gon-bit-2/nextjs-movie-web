'use client';

import { useCallback, useEffect, useRef } from 'react';
import { preconnect } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play } from 'lucide-react';
import { useLatestMovieProgress } from '@/hooks/usePersonalization';
import {
  formatDurationTime,
  getStreamOrigin,
  warmNextEpisodeManifest,
} from '@/components/player/useVidstackHls';

interface SmartWatchButtonProps {
  slug: string;
  firstEpisodeName?: string;
  firstEpisodeM3u8?: string;
}

type PrefetchOptions = NonNullable<Parameters<ReturnType<typeof useRouter>['prefetch']>[1]>;
const FULL_PREFETCH_OPTIONS = { kind: 'full' } as unknown as PrefetchOptions;

/**
 * Nút Xem phim thông minh:
 * - Tự động hiển thị "Tiếp tục Tập X (mm:ss)" bằng tra cứu Map O(1)
 * - Nạp trước route /xem-phim/[slug] khi luồng chính rảnh
 * - Làm ấm luồng HLS (.m3u8) + nạp song song gói VideoPlayer & hls.js ngay khi người dùng rê chuột/chạm nút
 */
export default function SmartWatchButton({
  slug,
  firstEpisodeName,
  firstEpisodeM3u8,
}: SmartWatchButtonProps) {
  const router = useRouter();
  const saved = useLatestMovieProgress(slug);
  const warmedRef = useRef(false);

  const baseWatchPath = `/xem-phim/${slug}`;
  const href = saved
    ? `${baseWatchPath}?tap=${saved.episodeIndex + 1}${
        saved.serverIndex !== undefined ? `&server=${saved.serverIndex + 1}` : ''
      }`
    : baseWatchPath;

  // Nạp trước gói RSC của trang xem phim ngay khi trình duyệt rảnh để cú bấm chuyển trang đạt 0ms
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return undefined;

    const idleApi = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof idleApi.requestIdleCallback === 'function') {
      const id = idleApi.requestIdleCallback(
        () => router.prefetch(baseWatchPath, FULL_PREFETCH_OPTIONS),
        {
          timeout: 1200,
        },
      );
      return () => idleApi.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(
      () => router.prefetch(baseWatchPath, FULL_PREFETCH_OPTIONS),
      150,
    );
    return () => window.clearTimeout(timer);
  }, [baseWatchPath, router]);

  /**
   * Khởi động song song kết nối TLS, manifest .m3u8 tập đầu và các gói mã trình phát ngay trước khi nhả click
   */
  const handleWarmIntent = useCallback(() => {
    if (warmedRef.current) return;
    warmedRef.current = true;

    router.prefetch(baseWatchPath, FULL_PREFETCH_OPTIONS);
    void import('@/components/player/VideoPlayer');
    void import('hls.js');

    if (firstEpisodeM3u8 && (!saved || saved.episodeIndex === 0)) {
      const origin = getStreamOrigin(firstEpisodeM3u8);
      if (origin) {
        preconnect(origin, { crossOrigin: 'anonymous' });
      }
      void warmNextEpisodeManifest(firstEpisodeM3u8);
    }
  }, [baseWatchPath, firstEpisodeM3u8, router, saved]);

  const label = saved
    ? `Tiếp tục ${saved.episodeName || `Tập ${saved.episodeIndex + 1}`}${
        saved.currentTime > 10 && !saved.completed
          ? ` (${formatDurationTime(saved.currentTime)})`
          : ''
      }`
    : firstEpisodeName
      ? `Xem ngay · ${firstEpisodeName}`
      : 'Xem phim ngay';

  return (
    <Link
      href={href}
      prefetch={false}
      onPointerEnter={handleWarmIntent}
      onTouchStart={handleWarmIntent}
      onFocus={handleWarmIntent}
      className="font-display inline-flex items-center justify-center gap-2.5 rounded-lg bg-[#E50914] px-6 py-3 text-base font-semibold tracking-wider text-white uppercase shadow-[0_8px_28px_rgba(229,9,20,0.45)] transition hover:bg-[#f40612] hover:shadow-[0_10px_34px_rgba(229,9,20,0.6)]"
    >
      <Play className="h-5 w-5 fill-white" />
      <span>{label}</span>
    </Link>
  );
}
