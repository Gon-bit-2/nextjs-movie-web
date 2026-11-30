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
});
