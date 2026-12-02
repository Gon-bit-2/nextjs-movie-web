import type { Movie, MovieDetail } from '@/types';

const BAYESIAN_PRIOR_MEAN = 6.5;
const BAYESIAN_MIN_VOTES = 50;
const FALLBACK_VOTES_WHEN_UNSPECIFIED = 15;
const BASELINE_UNRATED_SCORE = 5.0;

export interface WatchRecommendationInput {
  currentMovie: Pick<MovieDetail, 'slug' | 'type' | 'year' | 'category' | 'country'>;
  genreMovies: Movie[];
  extraRelatedMovies?: Movie[];
  similarLimit?: number;
  relatedLimit?: number;
}

export interface WatchRecommendationResult {
  similarMovies: Movie[];
  relatedMovies: Movie[];
}

/**
 * Loại bỏ các bộ phim trùng slug, giữ lại bản ghi xuất hiện đầu tiên
 */
export function dedupeMoviesBySlug(movies: Movie[]): Movie[] {
  const seen = new Set<string>();
  const result: Movie[] = [];

  for (const movie of movies) {
    if (!movie?.slug || seen.has(movie.slug)) continue;
    seen.add(movie.slug);
    result.push(movie);
  }

  return result;
}

/**
 * Tính điểm đánh giá có trọng số Bayesian từ IMDb/TMDB để tránh phim 1 lượt chấm điểm ảo vượt mặt phim phổ biến
 */
export function calculateWeightedRating(movie: Pick<Movie, 'imdb' | 'tmdb'>): number {
  const candidates: Array<{ average: number; votes: number }> = [];

  if (movie.imdb && movie.imdb.vote_average > 0) {
    candidates.push({
      average: movie.imdb.vote_average,
      votes: movie.imdb.vote_count > 0 ? movie.imdb.vote_count : FALLBACK_VOTES_WHEN_UNSPECIFIED,
    });
  }

  if (movie.tmdb && movie.tmdb.vote_average > 0) {
    candidates.push({
      average: movie.tmdb.vote_average,
      votes: movie.tmdb.vote_count > 0 ? movie.tmdb.vote_count : FALLBACK_VOTES_WHEN_UNSPECIFIED,
    });
  }

  if (candidates.length === 0) {
    return BASELINE_UNRATED_SCORE;
  }

  let bestScore = BASELINE_UNRATED_SCORE;

  for (const { average, votes } of candidates) {
    const bayesian =
      (votes / (votes + BAYESIAN_MIN_VOTES)) * average +
      (BAYESIAN_MIN_VOTES / (votes + BAYESIAN_MIN_VOTES)) * BAYESIAN_PRIOR_MEAN;
    const popularityBoost = Math.min(1.5, Math.log10(votes + 1) * 0.3);
    const total = bayesian + popularityBoost;
    if (total > bestScore) {
      bestScore = total;
    }
  }

  return bestScore;
}

/**
 * Tính điểm thưởng độ mới theo mốc thời gian cập nhật (modified.time) của phim
 */
function getFreshnessBonus(modifiedTime?: string, nowMs: number = Date.now()): number {
  if (!modifiedTime) return 0;
  const parsed = Date.parse(modifiedTime);
  if (!Number.isFinite(parsed)) return 0;

  const hoursElapsed = Math.max(0, (nowMs - parsed) / 3_600_000);
  if (hoursElapsed <= 24) return 2.2;
  if (hoursElapsed <= 48) return 1.5;
  if (hoursElapsed <= 168) return 0.8;
  if (hoursElapsed <= 720) return 0.3;
  return 0;
}

/**
 * Tính điểm thưởng/phạt theo chất lượng bản phát (ưu tiên 4K/FHD, hạ bậc bản CAM)
 */
function getQualityBonus(quality?: string): number {
  if (!quality) return 0;
  const upper = quality.toUpperCase();
  if (upper.includes('4K') || upper.includes('UHD')) return 0.4;
  if (upper.includes('FHD') || upper.includes('1080')) return 0.25;
  if (upper.includes('CAM') || upper.includes('TS')) return -0.8;
  if (upper.includes('HD')) return 0.1;
  return 0;
}

/**
 * Tính điểm thưởng theo năm phát hành gần hiện tại
 */
function getReleaseYearBonus(year: number, nowMs: number = Date.now()): number {
  if (!year || year <= 0) return 0;
  const currentYear = new Date(nowMs).getFullYear();
  const diff = Math.max(0, currentYear - year);
  if (diff <= 1) return 0.6;
  if (diff <= 3) return 0.3;
  return 0;
}

/**
 * Xếp hạng Top 10 bộ phim hot hôm nay dựa trên độ nóng cập nhật 24h-48h kết hợp điểm đánh giá và độ phổ biến
 */
export function rankHotMoviesToday(
  sources: Movie[][],
  limit: number = 10,
  nowMs: number = Date.now(),
): Movie[] {
  const merged = dedupeMoviesBySlug(sources.flat());

  return merged
    .map((movie, index) => {
      const score =
        calculateWeightedRating(movie) +
        getFreshnessBonus(movie.modified?.time, nowMs) * 1.35 +
        (movie.chieurap ? 0.6 : 0) +
        (movie.sub_docquyen ? 0.35 : 0) +
        getQualityBonus(movie.quality) -
        index * 0.001;
      return { movie, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.movie);
}

/**
 * Xếp hạng Top 10 phim bộ nổi bật nhất từ nguồn phim bộ dựa trên chất lượng IMDb/TMDB, lượt bình chọn và độ mới
 */
export function rankFeaturedSeries(
  seriesPool: Movie[],
  limit: number = 10,
  nowMs: number = Date.now(),
): Movie[] {
  const candidates = dedupeMoviesBySlug(seriesPool).filter((movie) => movie.type !== 'single');

  return candidates
    .map((movie, index) => {
      const score =
        calculateWeightedRating(movie) * 1.25 +
        getFreshnessBonus(movie.modified?.time, nowMs) * 0.5 +
        getReleaseYearBonus(movie.year, nowMs) +
        (movie.sub_docquyen ? 0.3 : 0) +
        getQualityBonus(movie.quality) -
        index * 0.001;
      return { movie, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.movie);
}

/**
 * Xếp hạng Top 10 phim lẻ nổi bật từ nguồn phim lẻ kết hợp phim chiếu rạp định dạng lẻ
 */
export function rankFeaturedSingles(
  singlePool: Movie[],
  cinemaPool: Movie[] = [],
  limit: number = 10,
  nowMs: number = Date.now(),
): Movie[] {
  const singleSlugs = new Set(singlePool.map((m) => m.slug));
  const filteredCinema = cinemaPool.filter(
    (m) => singleSlugs.has(m.slug) || !m.type || m.type === 'single' || m.tmdb?.type === 'movie',
  );
  const candidates = dedupeMoviesBySlug([...singlePool, ...filteredCinema]).filter(
    (movie) => movie.type !== 'series' && movie.type !== 'tvshows',
  );

  return candidates
    .map((movie, index) => {
      const score =
        calculateWeightedRating(movie) * 1.25 +
        (movie.chieurap ? 0.75 : 0) +
        getFreshnessBonus(movie.modified?.time, nowMs) * 0.45 +
        getReleaseYearBonus(movie.year, nowMs) +
        getQualityBonus(movie.quality) -
        index * 0.001;
      return { movie, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.movie);
}

/**
 * Chấm điểm mức độ tương đồng giữa một phim ứng viên và bộ phim người dùng đang xem
 */
function scoreMovieSimilarity(
  candidate: Movie,
  currentMovie: Pick<MovieDetail, 'type' | 'year' | 'category' | 'country'>,
  genreSlugSet: Set<string>,
  countrySlugSet: Set<string>,
  isFromGenreSource: boolean,
): number {
  let sharedGenres = 0;
  for (const cat of candidate.category || []) {
    if (genreSlugSet.has(cat.slug)) {
      sharedGenres += 1;
    }
  }
  if (sharedGenres === 0 && isFromGenreSource && genreSlugSet.size > 0) {
    sharedGenres = 1;
  }

  const sameType =
    Boolean(currentMovie.type && candidate.type) && currentMovie.type === candidate.type;
  const sameCountry = Boolean(
    candidate.country?.some((country) => countrySlugSet.has(country.slug)),
  );
  const closeYear =
    currentMovie.year > 0 &&
    candidate.year > 0 &&
    Math.abs(candidate.year - currentMovie.year) <= 2;

  return (
    sharedGenres * 3.0 +
    (sameType ? 2.0 : 0) +
    (sameCountry ? 1.5 : 0) +
    (closeYear ? 0.5 : 0) +
    calculateWeightedRating(candidate) * 0.25
  );
}

/**
 * Tách danh sách gợi ý cho trang xem phim thành 2 phần không trùng lặp:
 * - similarMovies (mặc định 5 phim): độ tương đồng thể loại + định dạng cao nhất cho cột bên phải
 * - relatedMovies (mặc định 12 phim): danh sách phim có liên quan mở rộng cho khu vực bên dưới
 */
export function selectWatchRecommendations({
  currentMovie,
  genreMovies,
  extraRelatedMovies = [],
  similarLimit = 5,
  relatedLimit = 12,
}: WatchRecommendationInput): WatchRecommendationResult {
  const genreSlugSet = new Set((currentMovie.category || []).map((c) => c.slug));
  const countrySlugSet = new Set((currentMovie.country || []).map((c) => c.slug));

  const cleanGenrePool = dedupeMoviesBySlug(genreMovies).filter(
    (m) => m.slug !== currentMovie.slug,
  );
  const genreMovieSlugSet = new Set(cleanGenrePool.map((m) => m.slug));

  const scoredGenrePool = cleanGenrePool
    .map((movie, idx) => ({
      movie,
      score:
        scoreMovieSimilarity(movie, currentMovie, genreSlugSet, countrySlugSet, true) -
        idx * 0.001,
    }))
    .sort((a, b) => b.score - a.score);

  const similarMovies = scoredGenrePool.slice(0, similarLimit).map((entry) => entry.movie);
  const usedSlugs = new Set<string>([
    currentMovie.slug,
    ...similarMovies.map((movie) => movie.slug),
  ]);

  // Nếu nguồn cùng thể loại có ít hơn 5 phim, bù thêm từ nguồn mở rộng trước khi chia xuống phần liên quan
  const allRemainingCandidates = dedupeMoviesBySlug([
    ...cleanGenrePool,
    ...extraRelatedMovies,
  ]).filter((movie) => !usedSlugs.has(movie.slug));

  const scoredRemaining = allRemainingCandidates
    .map((movie, idx) => ({
      movie,
      score:
        scoreMovieSimilarity(
          movie,
          currentMovie,
          genreSlugSet,
          countrySlugSet,
          genreMovieSlugSet.has(movie.slug),
        ) -
        idx * 0.001,
    }))
    .sort((a, b) => b.score - a.score);

  if (similarMovies.length < similarLimit) {
    const needed = similarLimit - similarMovies.length;
    const topUp = scoredRemaining.splice(0, needed).map((entry) => entry.movie);
    similarMovies.push(...topUp);
  }

  const relatedMovies = scoredRemaining.slice(0, relatedLimit).map((entry) => entry.movie);

  return { similarMovies, relatedMovies };
}

/**
 * Chuyển chuỗi thời lượng từ API (ví dụ "127 phút", "150 phút") sang dạng ngắn gọn "2h 7m" cho thẻ đề xuất
 */
export function formatCompactDuration(rawTime?: string): string {
  if (!rawTime) return '';
  const clean = rawTime.trim();
  if (!clean) return '';

  const lower = clean.toLowerCase();
  if (
    lower.includes('cập nhật') ||
    lower.includes('undefined') ||
    lower === '?' ||
    lower === 'n/a'
  ) {
    return '';
  }

  const minuteMatch = /^(\d+)\s*(?:phút|phut|min|mins|p)$/i.exec(clean);
  if (minuteMatch) {
    const totalMinutes = parseInt(minuteMatch[1], 10);
    if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '';
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h`;
    return `${minutes}m`;
  }

  return clean;
}
