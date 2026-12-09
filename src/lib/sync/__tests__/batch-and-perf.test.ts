// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  extractSessionExpiryFromCookies,
  hasFreshSessionToken,
} from '@/lib/supabase/proxy';
import {
  getLatestMovieProgress,
  getMyList,
  getWatchProgress,
  isMovieLiked,
  isMovieSaved,
  saveWatchProgress,
  toggleMovieLike,
  toggleSavedMovie,
} from '@/lib/storage/movie-personalization';
import { executeRemoteMutationsBatch } from '@/lib/sync/remote';
import {
  PROGRESS_SYNC_WINDOW_MS,
  URGENT_FLUSH_DELAY_MS,
  resolveMutationFlushDelayMs,
} from '@/lib/sync/engine';
import {
  preloadHlsLibrary,
  resolveAdaptiveInitialBitrate,
} from '@/components/player/useVidstackHls';
import {
  createExtensionCleanupInlineScript,
  installExtensionAttributeCleaner,
} from '@/lib/dom/extension-attributes';
import { createBoundedSwrFetcher } from '@/lib/services/movie';
import { shouldRefreshIdleCatalogSession } from '@/components/common/IntentPrefetcher';
import type { Movie } from '@/types';

const SAMPLE_MOVIE: Movie = {
  _id: 'perf-1',
  name: 'Đêm Trắng Sài Gòn',
  slug: 'dem-trang-sai-gon',
  origin_name: 'White Night',
  thumb_url: 'https://phimimg.com/thumb.webp',
  poster_url: 'https://phimimg.com/poster.webp',
  year: 2026,
};

/**
 * Mã hóa chuỗi sang định dạng base64- của @supabase/ssr để phục vụ kiểm thử cookie phiên
 */
function encodeSupabaseBase64Cookie(obj: unknown): string {
  const raw = JSON.stringify(obj);
  const b64 = btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `base64-${b64}`;
}

describe('Kiểm thử tối ưu hiệu năng: Proxy 0-RTT, Store O(1) & Batch Sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('đọc chính xác hạn token từ cả cookie đơn và cookie phân mảnh sb-*-auth-token.0/.1', () => {
    const nowSec = 1_800_000_000;
    const encoded = encodeSupabaseBase64Cookie({
      access_token: 'header.payload.sig',
      expires_at: nowSec + 3600,
    });

    expect(
      hasFreshSessionToken([{ name: 'sb-demo-auth-token', value: encoded }], nowSec),
    ).toBe(true);

    // Kiểm tra trường hợp sắp hết hạn (< 90 giây) bắt buộc làm mới
    expect(
      hasFreshSessionToken([{ name: 'sb-demo-auth-token', value: encoded }], nowSec + 3550),
    ).toBe(false);

    // Kiểm tra trường hợp cookie bị chia nhỏ thành nhiều mảnh .0 và .1
    const mid = Math.floor(encoded.length / 2);
    const chunkedCookies = [
      { name: 'sb-demo-auth-token.1', value: encoded.slice(mid) },
      { name: 'sb-demo-auth-token.0', value: encoded.slice(0, mid) },
    ];
    expect(extractSessionExpiryFromCookies(chunkedCookies)).toBe(nowSec + 3600);
  });

  it('giữ nguyên tham chiếu mảng O(1) không parse/sort lại khi dữ liệu không thay đổi', () => {
    toggleSavedMovie(SAMPLE_MOVIE);
    toggleMovieLike(SAMPLE_MOVIE);
    saveWatchProgress({
      slug: SAMPLE_MOVIE.slug,
      name: SAMPLE_MOVIE.name,
      episodeIndex: 4,
      currentTime: 320,
      duration: 2400,
      updatedAt: 5000,
    });

    const firstListRef = getMyList();
    const secondListRef = getMyList();
    expect(firstListRef).toBe(secondListRef);

    const firstProgressRef = getWatchProgress();
    const secondProgressRef = getWatchProgress();
    expect(firstProgressRef).toBe(secondProgressRef);

    expect(isMovieSaved(SAMPLE_MOVIE.slug)).toBe(true);
    expect(isMovieLiked(SAMPLE_MOVIE.slug)).toBe(true);
    expect(getLatestMovieProgress(SAMPLE_MOVIE.slug)?.episodeIndex).toBe(4);
  });

  it('gộp nhiều thao tác cùng bảng thành 1 lệnh upsert lô duy nhất trên Supabase', async () => {
    const upsertCalls: { table: string; count: number }[] = [];

    const mockSupabase = {
      from: vi.fn((table: string) => ({
        upsert: vi.fn(async (payload: unknown) => {
          const count = Array.isArray(payload) ? payload.length : 1;
          upsertCalls.push({ table, count });
          return { error: null };
        }),
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({
            in: vi.fn(async () => ({ error: null })),
          })),
        })),
      })),
    } as unknown as SupabaseClient;

    const result = await executeRemoteMutationsBatch(mockSupabase, 'user-123', [
      {
        kind: 'upsert_progress',
        item: { slug: 'phim-a', name: 'Phim A', episodeIndex: 0, currentTime: 120, updatedAt: 100 },
      },
      {
        kind: 'upsert_progress',
        item: { slug: 'phim-b', name: 'Phim B', episodeIndex: 2, currentTime: 450, updatedAt: 200 },
      },
      {
        kind: 'upsert_saved',
        item: { ...SAMPLE_MOVIE, slug: 'phim-a', addedAt: 300 },
      },
      {
        kind: 'upsert_saved',
        item: { ...SAMPLE_MOVIE, slug: 'phim-b', addedAt: 400 },
      },
    ]);

    expect(result.remaining).toHaveLength(0);
    expect(upsertCalls).toContainEqual({ table: 'watch_progress', count: 2 });
    expect(upsertCalls).toContainEqual({ table: 'saved_movies', count: 2 });
    // Tổng cộng chỉ đúng 2 lần gọi upsert thay vì 4 vòng mạng tuần tự
    expect(upsertCalls).toHaveLength(2);
  });

  it('không gọi lại window.localStorage.getItem sau khi khóa đã nạp vào memoryCache O(1)', () => {
    toggleSavedMovie(SAMPLE_MOVIE);
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem');

    // Gọi đọc liên tiếp 50 lần như các selector useSyncExternalStore khi video đang chạy
    for (let i = 0; i < 50; i += 1) {
      expect(isMovieSaved(SAMPLE_MOVIE.slug)).toBe(true);
      expect(getMyList()).toHaveLength(1);
    }

    expect(getItemSpy).toHaveBeenCalledTimes(0);
    getItemSpy.mockRestore();
  });

  it('phân tách nhịp đồng bộ Cloud 35s cho tiến độ nền và 2s cho thao tác khẩn cấp / hoàn tất tập', () => {
    expect(
      resolveMutationFlushDelayMs({
        kind: 'upsert_progress',
        item: { slug: 'a', name: 'A', episodeIndex: 0, currentTime: 30, updatedAt: 1 },
        urgent: false,
      }),
    ).toBe(PROGRESS_SYNC_WINDOW_MS);

    // Nhấn tạm dừng (urgent: true) hoặc xem xong tập (completed: true) phải đẩy nhanh 2s
    expect(
      resolveMutationFlushDelayMs({
        kind: 'upsert_progress',
        item: { slug: 'a', name: 'A', episodeIndex: 0, currentTime: 30, updatedAt: 1 },
        urgent: true,
      }),
    ).toBe(URGENT_FLUSH_DELAY_MS);

    expect(
      resolveMutationFlushDelayMs({
        kind: 'upsert_progress',
        item: {
          slug: 'a',
          name: 'A',
          episodeIndex: 0,
          currentTime: 2300,
          completed: true,
          updatedAt: 2,
        },
      }),
    ).toBe(URGENT_FLUSH_DELAY_MS);
  });

  it('ước lượng bitrate khởi đầu HLS thích ứng an toàn theo chất lượng mạng thiết bị', () => {
    expect(resolveAdaptiveInitialBitrate({ connection: { saveData: true, downlink: 20 } })).toBe(
      800_000,
    );
    expect(resolveAdaptiveInitialBitrate({ connection: { effectiveType: '3g' } })).toBe(1_100_000);
    expect(resolveAdaptiveInitialBitrate({ connection: { downlink: 4 } })).toBe(1_800_000);
    expect(resolveAdaptiveInitialBitrate({ connection: { downlink: 50 } })).toBe(3_400_000);
  });

  it('preloadHlsLibrary phải là arrow function (prototype === undefined) để Vidstack importHLS không nhầm với class Hls', () => {
    expect((preloadHlsLibrary as { prototype?: unknown }).prototype).toBeUndefined();
    const arrowLoader = () => preloadHlsLibrary();
    expect((arrowLoader as { prototype?: unknown }).prototype).toBeUndefined();
  });

  it('gỡ sạch bis_skin_checked của extension trước và trong quá trình stream DOM mà không chạm thuộc tính hợp lệ', async () => {
    const container = document.createElement('div');
    container.setAttribute('bis_skin_checked', '1');
    container.innerHTML =
      '<a href="/quoc-gia/anh" data-prefetch="intent" class="pill" bis_skin_checked="1">Anh</a>';
    document.body.appendChild(container);

    const cleanup = installExtensionAttributeCleaner(document, 60_000);
    const link = container.querySelector('a')!;

    // Đã quét sạch thuộc tính có sẵn ngay khi khởi tạo nhưng giữ nguyên href, data-prefetch và text
    expect(container.hasAttribute('bis_skin_checked')).toBe(false);
    expect(link.hasAttribute('bis_skin_checked')).toBe(false);
    expect(link.getAttribute('href')).toBe('/quoc-gia/anh');
    expect(link.getAttribute('data-prefetch')).toBe('intent');
    expect(link.textContent).toBe('Anh');

    // Khi extension chèn lại bis_skin_checked hoặc thêm node mới trước khi React hydrate, MutationObserver gỡ trong microtask
    link.setAttribute('bis_skin_checked', '1');
    const dynamicCard = document.createElement('div');
    dynamicCard.setAttribute('bis_skin_checked', '1');
    container.appendChild(dynamicCard);

    await Promise.resolve();
    expect(link.hasAttribute('bis_skin_checked')).toBe(false);
    expect(dynamicCard.hasAttribute('bis_skin_checked')).toBe(false);

    // Chốt chặn chống vòng lặp vô hạn: sau 4 lần gỡ trên cùng 1 phần tử thì dừng can thiệp
    for (let i = 0; i < 6; i += 1) {
      dynamicCard.setAttribute('bis_skin_checked', '1');
      await Promise.resolve();
    }
    expect(dynamicCard.hasAttribute('bis_skin_checked')).toBe(true);

    cleanup();
    container.remove();
  });

  it('inline script trên <head> thực thi không lỗi cú pháp và dọn sạch bis_skin_checked tự động', async () => {
    delete (window as Window & { __phExtClean?: number }).__phExtClean;
    const anchor = document.createElement('a');
    anchor.setAttribute('href', '/phim/vitoria');
    anchor.setAttribute('bis_skin_checked', '1');
    document.body.appendChild(anchor);

    const inlineCode = createExtensionCleanupInlineScript();
    new Function(inlineCode)();

    expect(anchor.hasAttribute('bis_skin_checked')).toBe(false);
    expect(anchor.getAttribute('href')).toBe('/phim/vitoria');

    anchor.setAttribute('bis_skin_checked', '1');
    await Promise.resolve();
    expect(anchor.hasAttribute('bis_skin_checked')).toBe(false);

    anchor.remove();
  });

  it('bộ đệm 2 ngưỡng trả 0ms khi tươi, làm mới ngầm khi ấm, và BẮT BUỘC tải danh sách mới ở lần truy cập đầu tiên ngày hôm sau', async () => {
    let fakeNow = 1_000_000_000;
    let version = 1;
    let shouldFail = false;

    const loader = vi.fn(async (url: string) => {
      if (shouldFail) return null;
      const current = version;
      version += 1;
      return { url, batch: `day-${current}` };
    });

    const swr = createBoundedSwrFetcher(loader, () => fakeNow, 50);
    const policy = { freshSeconds: 180, maxStaleSeconds: 900 };

    // Lần 1 (Ngày hôm trước): nạp mới từ mạng
    const first = await swr.getOrFetch<{ batch: string }>('https://phimapi.com/v1/api/home', policy);
    expect(first?.batch).toBe('day-1');
    expect(loader).toHaveBeenCalledTimes(1);

    // Sau 60 giây (vẫn trong vùng Tươi <= 180s): trả ngay từ RAM, không gọi mạng
    fakeNow += 60_000;
    const withinFresh = await swr.getOrFetch<{ batch: string }>(
      'https://phimapi.com/v1/api/home',
      policy,
    );
    expect(withinFresh?.batch).toBe('day-1');
    expect(loader).toHaveBeenCalledTimes(1);

    // Sau thêm 200 giây (tổng 260s: vùng Ấm SWR 180s < age <= 900s): trả tức thì bản hiện có và cập nhật ngầm lên day-2
    fakeNow += 200_000;
    const warmHit = await swr.getOrFetch<{ batch: string }>(
      'https://phimapi.com/v1/api/home',
      policy,
    );
    expect(warmHit?.batch).toBe('day-1');
    await Promise.resolve();
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(2);

    // Qua ngày hôm sau (+24 giờ >> maxStaleSeconds 900s):
    // Lần truy cập ĐẦU TIÊN trong ngày mới KHÔNG ĐƯỢC trả day-2 cũ mà phải đợi và trả ngay day-3 mới nhất
    fakeNow += 24 * 3600 * 1000;
    const nextDayFirstVisit = await swr.getOrFetch<{ batch: string }>(
      'https://phimapi.com/v1/api/home',
      policy,
    );
    expect(nextDayFirstVisit?.batch).toBe('day-3');
    expect(loader).toHaveBeenCalledTimes(3);

    // Dự phòng an toàn: nếu qua thêm 24 giờ nữa nhưng API thượng nguồn sập tạm thời, vẫn giữ trang sống bằng bản gần nhất
    fakeNow += 24 * 3600 * 1000;
    shouldFail = true;
    const resilientFallback = await swr.getOrFetch<{ batch: string }>(
      'https://phimapi.com/v1/api/home',
      policy,
    );
    expect(resilientFallback?.batch).toBe('day-3');
  });

  it('tự động làm mới tab/PWA danh mục khi bước sang ngày mới nhưng tuyệt đối không làm gián đoạn trang đang phát video', () => {
    const lateNight = new Date(2026, 11, 8, 23, 58, 0).getTime();
    const earlyNextMorning = new Date(2026, 11, 9, 0, 2, 0).getTime();

    // Chỉ mới 4 phút trôi qua nhưng đã bước sang ngày mới trên Trang chủ -> bắt buộc làm mới
    expect(
      shouldRefreshIdleCatalogSession({
        pathname: '/',
        lastFreshAt: lateNight,
        now: earlyNextMorning,
      }),
    ).toBe(true);

    // Trong cùng ngày và mới mở 3 phút -> không làm mới thừa
    const sameDay3Min = new Date(2026, 11, 9, 0, 5, 0).getTime();
    expect(
      shouldRefreshIdleCatalogSession({
        pathname: '/danh-sach/phim-moi',
        lastFreshAt: earlyNextMorning,
        now: sameDay3Min,
      }),
    ).toBe(false);

    // Đang xem phim (/xem-phim/*) dù qua ngày mới cũng tuyệt đối không tự refresh làm ngắt luồng phát
    expect(
      shouldRefreshIdleCatalogSession({
        pathname: '/xem-phim/thon-phe-tinh-khong',
        lastFreshAt: lateNight,
        now: earlyNextMorning + 10 * 3600 * 1000,
      }),
    ).toBe(false);
  });
});
