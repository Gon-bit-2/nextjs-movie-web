'use server';

import {
  getMovieDetail,
  getMoviesByCategory,
  getMoviesByCountry,
  getMoviesByGenre,
  getMoviesByYear,
  searchMovies,
} from '@/lib/services/movie';
import type { ListFilters, Movie } from '@/types';

export type LoadMoreType = 'category' | 'genre' | 'country' | 'year' | 'search';

/**
 * Server Action tải thêm trang phim cho danh sách vô hạn, giữ nguyên bộ lọc đang chọn
 */
export async function loadMoreMovies(
  type: LoadMoreType,
  slugOrKeyword: string,
  page: number,
  filters: ListFilters = {},
): Promise<{ items: Movie[]; hasMore: boolean }> {
  try {
    let data = null;

    if (type === 'category') {
      data = await getMoviesByCategory(slugOrKeyword, page, filters);
    } else if (type === 'genre') {
      data = await getMoviesByGenre(slugOrKeyword, page, filters);
    } else if (type === 'country') {
      data = await getMoviesByCountry(slugOrKeyword, page, filters);
    } else if (type === 'year') {
      data = await getMoviesByYear(slugOrKeyword, page, filters);
    } else if (type === 'search') {
      data = await searchMovies(slugOrKeyword, filters.limit ?? 24, page, filters);
    }

    const items = data?.items || [];
    const pagination = data?.pagination;
    const hasMore = pagination
      ? pagination.currentPage < pagination.totalPages
      : items.length > 0;

    return { items, hasMore };
  } catch (error) {
    console.error('Lỗi khi tải thêm danh sách phim:', error);
    return { items: [], hasMore: false };
  }
}

/**
 * Server Action gợi ý tìm kiếm nhanh tức thì cho thanh Command Palette
 */
export async function searchMoviesAction(keyword: string, limit: number = 8): Promise<Movie[]> {
  try {
    const data = await searchMovies(keyword, limit, 1);
    return data?.items || [];
  } catch (error) {
    console.error('Lỗi khi tìm kiếm gợi ý phim:', error);
    return [];
  }
}

/**
 * Kiểm tra một chuỗi trạng thái tập có phải phim đã phát hành trọn bộ hay chưa
 */
function isCompletedEpisodeLabel(label?: string): boolean {
  if (!label) return false;
  const lower = label.toLowerCase();
  return lower.includes('hoàn tất') || lower.includes('full') || lower.includes('trọn bộ');
}

/**
 * Server Action kiểm tra tập mới cho danh sách phim bộ đang theo dõi của người dùng
 */
export async function checkSavedMoviesNewEpisodesAction(
  savedItems: { slug: string; knownEpisode?: string }[],
): Promise<Record<string, string>> {
  const candidates = savedItems
    .filter((item) => item.slug && !isCompletedEpisodeLabel(item.knownEpisode))
    .slice(0, 12);

  if (candidates.length === 0) return {};

  const updates: Record<string, string> = {};

  await Promise.all(
    candidates.map(async (item) => {
      try {
        const detail = await getMovieDetail(item.slug);
        const currentEp = detail?.movie?.episode_current?.trim();
        if (currentEp && item.knownEpisode && currentEp !== item.knownEpisode.trim()) {
          updates[item.slug] = currentEp;
        }
      } catch {
        // Bỏ qua từng phim lỗi mạng riêng lẻ
      }
    }),
  );

  return updates;
}

/**
 * Server Action tải danh sách phim gợi ý theo các thể loại yêu thích trong hồ sơ thành viên
 */
export async function getPersonalizedGenreMoviesAction(
  genreSlugs: string[],
  excludeSlugs: string[] = [],
): Promise<Movie[]> {
  const cleanGenres = genreSlugs.filter(Boolean).slice(0, 2);
  if (cleanGenres.length === 0) return [];

  try {
    const responses = await Promise.all(
      cleanGenres.map((slug) => getMoviesByGenre(slug, 1, { limit: 12 })),
    );

    const excluded = new Set(excludeSlugs);
    const seen = new Set<string>();
    const combined: Movie[] = [];

    for (const res of responses) {
      for (const movie of res?.items || []) {
        if (!excluded.has(movie.slug) && !seen.has(movie.slug)) {
          seen.add(movie.slug);
          combined.push(movie);
        }
      }
    }

    return combined.slice(0, 14);
  } catch {
    return [];
  }
}
