import { describe, expect, it } from 'vitest';
import type { Movie, MovieDetail } from '@/types';
import {
  calculateWeightedRating,
  dedupeMoviesBySlug,
  formatCompactDuration,
  rankFeaturedSeries,
  rankFeaturedSingles,
  rankHotMoviesToday,
  selectWatchRecommendations,
} from '@/lib/services/ranking';

const FIXED_NOW = Date.parse('2026-12-01T12:00:00.000Z');

/**
 * Tạo nhanh một đối tượng Movie mẫu phục vụ kiểm thử đơn vị
 */
function makeMovie(overrides: Partial<Movie> & { slug: string }): Movie {
  return {
    _id: overrides._id ?? `id-${overrides.slug}`,
    name: overrides.name ?? `Phim ${overrides.slug}`,
    slug: overrides.slug,
    origin_name: overrides.origin_name ?? `Origin ${overrides.slug}`,
    thumb_url: overrides.thumb_url ?? 'https://phimimg.com/thumb.jpg',
    poster_url: overrides.poster_url ?? 'https://phimimg.com/poster.jpg',
    year: overrides.year ?? 2026,
    type: overrides.type ?? 'series',
    quality: overrides.quality ?? 'FHD',
    lang: overrides.lang ?? 'Vietsub',
    episode_current: overrides.episode_current ?? 'Tập 1',
    time: overrides.time ?? '45 phút/tập',
    chieurap: overrides.chieurap ?? false,
    sub_docquyen: overrides.sub_docquyen ?? false,
    tmdb: overrides.tmdb,
    imdb: overrides.imdb,
    category: overrides.category ?? [],
    country: overrides.country ?? [],
    modified: overrides.modified,
  };
}

describe('ranking — xếp hạng Top 10 và đề xuất trang xem phim', () => {
  it('khử trùng danh sách phim theo slug và giữ nguyên thứ tự đầu tiên', () => {
    const list = [
      makeMovie({ slug: 'a', name: 'Bản 1' }),
      makeMovie({ slug: 'b', name: 'Bản B' }),
      makeMovie({ slug: 'a', name: 'Bản 2 trùng' }),
    ];
    const deduped = dedupeMoviesBySlug(list);
    expect(deduped.map((m) => m.slug)).toEqual(['a', 'b']);
    expect(deduped[0].name).toBe('Bản 1');
  });

  it('ưu tiên phim nhiều lượt bình chọn thật hơn phim 1 lượt chấm 10 điểm ảo', () => {
    const oneVotePerfect = makeMovie({
      slug: 'one-vote',
      tmdb: { id: '1', type: 'movie', vote_average: 10, vote_count: 1 },
    });
    const blockbuster = makeMovie({
      slug: 'blockbuster',
      imdb: { id: 'tt1', vote_average: 8.1, vote_count: 180_000 },
    });

    expect(calculateWeightedRating(blockbuster)).toBeGreaterThan(
      calculateWeightedRating(oneVotePerfect),
    );
  });

  it('xếp hạng Top 10 bộ phim hot hôm nay: giới hạn đúng số lượng, ưu tiên phim mới cập nhật 24h và hạ bậc bản CAM', () => {
    const freshHit = makeMovie({
      slug: 'fresh-hit',
      quality: 'FHD',
      modified: { time: '2026-12-01T08:00:00.000Z' },
      imdb: { id: 'tt1', vote_average: 7.8, vote_count: 500 },
    });
    const staleCam = makeMovie({
      slug: 'stale-cam',
      quality: 'CAM',
      modified: { time: '2026-06-01T08:00:00.000Z' },
      imdb: { id: 'tt2', vote_average: 7.8, vote_count: 500 },
    });
    const extras = Array.from({ length: 12 }, (_, idx) =>
      makeMovie({
        slug: `extra-${idx}`,
        modified: { time: '2026-10-01T00:00:00.000Z' },
      }),
    );

    const ranked = rankHotMoviesToday([[staleCam, freshHit], [freshHit, ...extras]], 10, FIXED_NOW);
    expect(ranked).toHaveLength(10);
    expect(ranked[0].slug).toBe('fresh-hit');
    expect(new Set(ranked.map((m) => m.slug)).size).toBe(10);
  });

  it('lọc bỏ phim lẻ khỏi Top 10 phim bộ nổi bật nhất và lọc bỏ phim bộ khỏi Top 10 phim lẻ nổi bật', () => {
    const mixedPool = [
      makeMovie({
        slug: 'bo-1',
        type: 'series',
        imdb: { id: 'tt1', vote_average: 8.6, vote_count: 4000 },
      }),
      makeMovie({
        slug: 'le-1',
        type: 'single',
        imdb: { id: 'tt2', vote_average: 8.9, vote_count: 9000 },
      }),
    ];

    const seriesTop = rankFeaturedSeries(mixedPool, 10, FIXED_NOW);
    expect(seriesTop.map((m) => m.slug)).toEqual(['bo-1']);

    const singleTop = rankFeaturedSingles(
      [mixedPool[1]],
      mixedPool,
      10,
      FIXED_NOW,
    );
    expect(singleTop.map((m) => m.slug)).toEqual(['le-1']);
  });

  it('tách riêng 5 phim tương tự ở cột phải và danh sách phim có liên quan bên dưới không trùng nhau', () => {
    const currentMovie: Pick<MovieDetail, 'slug' | 'type' | 'year' | 'category' | 'country'> = {
      slug: 'dang-xem',
      type: 'series',
      year: 2026,
      category: [
        { name: 'Tâm Lý', slug: 'tam-ly' },
        { name: 'Tình Cảm', slug: 'tinh-cam' },
      ],
      country: [{ name: 'Hàn Quốc', slug: 'han-quoc' }],
    };

    const genreMovies: Movie[] = [
      makeMovie({ slug: 'dang-xem' }),
      // Ứng viên trùng cả 2 thể loại + cùng series + cùng Hàn Quốc -> phải đứng đầu cột phải
      makeMovie({
        slug: 'best-match',
        type: 'series',
        category: [
          { name: 'Tâm Lý', slug: 'tam-ly' },
          { name: 'Tình Cảm', slug: 'tinh-cam' },
        ],
        country: [{ name: 'Hàn Quốc', slug: 'han-quoc' }],
      }),
      ...Array.from({ length: 7 }, (_, idx) =>
        makeMovie({
          slug: `genre-item-${idx + 1}`,
          type: idx < 4 ? 'series' : 'single',
          category: [{ name: 'Tâm Lý', slug: 'tam-ly' }],
        }),
      ),
    ];

    const extraRelatedMovies: Movie[] = Array.from({ length: 6 }, (_, idx) =>
      makeMovie({
        slug: `country-item-${idx + 1}`,
        country: [{ name: 'Hàn Quốc', slug: 'han-quoc' }],
      }),
    );

    const { similarMovies, relatedMovies } = selectWatchRecommendations({
      currentMovie,
      genreMovies,
      extraRelatedMovies,
      similarLimit: 5,
      relatedLimit: 12,
    });

    expect(similarMovies).toHaveLength(5);
    expect(similarMovies[0].slug).toBe('best-match');
    expect(similarMovies.some((m) => m.slug === 'dang-xem')).toBe(false);
    expect(relatedMovies.some((m) => m.slug === 'dang-xem')).toBe(false);

    const similarSlugSet = new Set(similarMovies.map((m) => m.slug));
    for (const item of relatedMovies) {
      expect(similarSlugSet.has(item.slug)).toBe(false);
    }
    expect(relatedMovies.length).toBeGreaterThan(0);
  });

  it('tự bù đủ 5 phim đề xuất từ nguồn mở rộng khi nguồn thể loại có ít phim nhưng vẫn không trùng lặp', () => {
    const currentMovie: Pick<MovieDetail, 'slug' | 'type' | 'year' | 'category' | 'country'> = {
      slug: 'phim-hiem',
      type: 'single',
      year: 2025,
      category: [{ name: 'Tài Liệu', slug: 'tai-lieu' }],
      country: [{ name: 'Âu Mỹ', slug: 'au-my' }],
    };

    const genreMovies = [
      makeMovie({ slug: 'g-1', type: 'single' }),
      makeMovie({ slug: 'g-2', type: 'single' }),
    ];
    const extraRelatedMovies = Array.from({ length: 6 }, (_, idx) =>
      makeMovie({ slug: `extra-${idx + 1}`, type: 'single' }),
    );

    const { similarMovies, relatedMovies } = selectWatchRecommendations({
      currentMovie,
      genreMovies,
      extraRelatedMovies,
      similarLimit: 5,
      relatedLimit: 12,
    });

    expect(similarMovies).toHaveLength(5);
    expect(relatedMovies).toHaveLength(3);
    const overlap = relatedMovies.filter((r) => similarMovies.some((s) => s.slug === r.slug));
    expect(overlap).toHaveLength(0);
  });

  it('định dạng thời lượng ngắn gọn chuẩn cho thẻ phim đề xuất', () => {
    expect(formatCompactDuration('127 phút')).toBe('2h 7m');
    expect(formatCompactDuration('120 phút')).toBe('2h');
    expect(formatCompactDuration('45 phút')).toBe('45m');
    expect(formatCompactDuration('45 phút/tập')).toBe('45 phút/tập');
    expect(formatCompactDuration('Đang cập nhật')).toBe('');
    expect(formatCompactDuration('')).toBe('');
  });
});
