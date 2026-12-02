'use client';

import type {
  Movie,
  MovieInteraction,
  MovieProgress,
  PreferredServerLang,
  SavedMovie,
} from '@/types';
import { readStorageValue, removeStorageValue, writeStorageValue } from './client';
import type { PersonalizationBundle } from './merge';

export const WATCH_PROGRESS_KEY = 'movie-app:watch-progress:v1';
export const MY_LIST_KEY = 'movie-app:my-list:v1';
export const LIKES_KEY = 'movie-app:likes:v1';
export const RECENT_SEARCHES_KEY = 'movie-app:recent-searches:v1';
export const PLAYER_PREFS_KEY = 'movie-app:player-prefs:v1';

export const MAX_PROGRESS_ITEMS = 36;
const MAX_RECENT_SEARCHES = 8;

export interface PlayerPreferences {
  autoNext: boolean;
  lightsOff: boolean;
  preferredLang: PreferredServerLang | null;
}

export const DEFAULT_PLAYER_PREFS: PlayerPreferences = {
  autoNext: true,
  lightsOff: false,
  preferredLang: null,
};

export type PersonalizationMutation =
  | { kind: 'upsert_progress'; item: MovieProgress; urgent?: boolean }
  | { kind: 'delete_progress_movie'; slug: string; timestamp: number }
  | { kind: 'delete_progress_episode'; slug: string; episodeIndex: number; timestamp: number }
  | { kind: 'clear_all_progress'; timestamp: number }
  | { kind: 'upsert_saved'; item: SavedMovie }
  | { kind: 'delete_saved'; slug: string; timestamp: number }
  | { kind: 'upsert_like'; item: MovieInteraction }
  | {
      kind: 'upsert_prefs';
      prefs: PlayerPreferences;
      recentSearches: string[];
      timestamp: number;
    };

type MutationListener = (mutation: PersonalizationMutation) => void;

const mutationListeners = new Set<MutationListener>();
let isHydratingCloud = false;

/**
 * Đăng ký listener nhận thông báo mỗi khi dữ liệu cá nhân thay đổi từ thao tác người dùng
 */
export function subscribePersonalizationMutations(listener: MutationListener): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

/**
 * Phát thông báo thay đổi cho lớp đồng bộ đám mây (bỏ qua nếu đang ghi dữ liệu kéo từ Cloud về)
 */
function notifyMutation(mutation: PersonalizationMutation): void {
  if (isHydratingCloud) return;
  mutationListeners.forEach((listener) => {
    listener(mutation);
  });
}

/**
 * Ghi toàn bộ gói dữ liệu đã hợp nhất từ đám mây xuống localStorage mà không kích hoạt ngược hàng đợi đẩy lên
 */
export function hydratePersonalizationFromCloud(bundle: PersonalizationBundle): void {
  isHydratingCloud = true;
  try {
    writeStorageValue(WATCH_PROGRESS_KEY, bundle.watchProgress.slice(0, MAX_PROGRESS_ITEMS));
    writeStorageValue(MY_LIST_KEY, bundle.myList);
    writeStorageValue(LIKES_KEY, bundle.likes);
    writeStorageValue(PLAYER_PREFS_KEY, bundle.playerPrefs);
    writeStorageValue(RECENT_SEARCHES_KEY, bundle.recentSearches.slice(0, MAX_RECENT_SEARCHES));
  } finally {
    isHydratingCloud = false;
  }
}

/**
 * Xóa sạch dữ liệu cá nhân lưu cục bộ khi người dùng đăng xuất để bảo vệ quyền riêng tư trên máy dùng chung
 */
export function resetAllLocalPersonalization(): void {
  isHydratingCloud = true;
  try {
    removeStorageValue(WATCH_PROGRESS_KEY);
    removeStorageValue(MY_LIST_KEY);
    removeStorageValue(LIKES_KEY);
    removeStorageValue(RECENT_SEARCHES_KEY);
    removeStorageValue(PLAYER_PREFS_KEY);
  } finally {
    isHydratingCloud = false;
  }
}

// Bộ chỉ mục O(1) trong RAM tự đồng bộ theo tham chiếu mảng gốc từ memoryCache của client.ts
const EMPTY_PROGRESS_LIST: MovieProgress[] = [];
const EMPTY_MY_LIST: SavedMovie[] = [];
const EMPTY_LIKES_LIST: MovieInteraction[] = [];
const EMPTY_RECENT_SEARCHES: string[] = [];
const EMPTY_PARTIAL_PREFS: Partial<PlayerPreferences> = {};

let lastProgressRawRef: MovieProgress[] | null = null;
let cachedSortedProgress: MovieProgress[] = [];
let cachedLatestProgressBySlug = new Map<string, MovieProgress>();
let cachedProgressBySlugEp = new Map<string, MovieProgress>();

let lastMyListRawRef: SavedMovie[] | null = null;
let cachedSortedMyList: SavedMovie[] = [];
let cachedSavedSlugs = new Set<string>();

let lastLikesRawRef: MovieInteraction[] | null = null;
let cachedSortedLikes: MovieInteraction[] = [];
let cachedLikedSlugs = new Set<string>();

let lastPrefsRawRef: Partial<PlayerPreferences> | null = null;
let cachedResolvedPrefs: PlayerPreferences = DEFAULT_PLAYER_PREFS;

/**
 * Đảm bảo chỉ mục tiến độ xem trong RAM luôn khớp với mảng hiện hành (O(1) khi không có ghi mới)
 */
function ensureProgressIndex(): void {
  const raw = readStorageValue<MovieProgress[]>(WATCH_PROGRESS_KEY, EMPTY_PROGRESS_LIST);
  if (raw === lastProgressRawRef) return;

  lastProgressRawRef = raw;
  cachedSortedProgress = [...raw].sort((a, b) => b.updatedAt - a.updatedAt);
  cachedLatestProgressBySlug = new Map();
  cachedProgressBySlugEp = new Map();

  for (const item of cachedSortedProgress) {
    if (!cachedLatestProgressBySlug.has(item.slug)) {
      cachedLatestProgressBySlug.set(item.slug, item);
    }
    cachedProgressBySlugEp.set(`${item.slug}:${item.episodeIndex}`, item);
  }
}

/**
 * Đảm bảo chỉ mục Set O(1) cho Danh sách của tôi luôn đồng bộ
 */
function ensureMyListIndex(): void {
  const raw = readStorageValue<SavedMovie[]>(MY_LIST_KEY, EMPTY_MY_LIST);
  if (raw === lastMyListRawRef) return;

  lastMyListRawRef = raw;
  cachedSortedMyList = [...raw].sort((a, b) => b.addedAt - a.addedAt);
  cachedSavedSlugs = new Set(cachedSortedMyList.map((item) => item.slug));
}

/**
 * Đảm bảo chỉ mục Set O(1) cho danh sách Yêu thích luôn đồng bộ
 */
function ensureLikesIndex(): void {
  const raw = readStorageValue<MovieInteraction[]>(LIKES_KEY, EMPTY_LIKES_LIST);
  if (raw === lastLikesRawRef) return;

  lastLikesRawRef = raw;
  cachedSortedLikes = [...raw].sort((a, b) => b.updatedAt - a.updatedAt);
  cachedLikedSlugs = new Set(
    cachedSortedLikes.filter((item) => item.liked).map((item) => item.slug),
  );
}

/**
 * Đọc toàn bộ danh sách tiến độ xem phim, sắp xếp mới xem nhất lên đầu (O(1) từ bộ nhớ đệm)
 */
export function getWatchProgress(): MovieProgress[] {
  ensureProgressIndex();
  return cachedSortedProgress;
}

/**
 * Lấy tiến độ mới nhất của một bộ phim theo slug bằng tra cứu Map O(1)
 */
export function getLatestMovieProgress(slug: string): MovieProgress | null {
  ensureProgressIndex();
  return cachedLatestProgressBySlug.get(slug) ?? null;
}

/**
 * Lấy thời điểm đã lưu của đúng một tập phim qua Map O(1) (tự đọc cả key cũ watch-progress-* để không mất dữ liệu cũ)
 */
export function getEpisodeProgress(slug: string, episodeIndex: number): MovieProgress | null {
  ensureProgressIndex();
  const existing = cachedProgressBySlugEp.get(`${slug}:${episodeIndex}`);
  if (existing) return existing;

  // Hỗ trợ tương thích ngược với key localStorage phiên bản trước
  if (typeof window !== 'undefined') {
    const legacyKey = `watch-progress-${slug}-${episodeIndex}`;
    const legacyRaw = window.localStorage.getItem(legacyKey);
    const legacyTime = legacyRaw ? Number(legacyRaw) : NaN;
    if (!Number.isNaN(legacyTime) && legacyTime > 5) {
      return {
        slug,
        name: '',
        episodeIndex,
        currentTime: legacyTime,
        updatedAt: Date.now(),
      };
    }
  }

  return null;
}

/**
 * Trả về tập hợp các chỉ số tập đã từng xem xong hoặc đang xem của một bộ phim
 */
export function getWatchedEpisodeMap(slug: string): Record<number, MovieProgress> {
  const map: Record<number, MovieProgress> = {};
  for (const item of getWatchProgress()) {
    if (item.slug === slug) {
      map[item.episodeIndex] = item;
    }
  }
  return map;
}

const cleanedLegacyProgressKeys = new Set<string>();

/**
 * Lưu tiến độ xem của một tập phim vào một nguồn duy nhất và đẩy vào hàng đợi đồng bộ
 */
export function saveWatchProgress(
  progress: MovieProgress,
  options?: { urgent?: boolean },
): void {
  const isCompleted =
    Boolean(progress.completed) ||
    Boolean(
      progress.duration &&
        progress.duration > 0 &&
        progress.currentTime / progress.duration >= 0.92,
    );

  const normalized: MovieProgress = {
    ...progress,
    completed: isCompleted,
    updatedAt: progress.updatedAt || Date.now(),
  };

  const next = [
    normalized,
    ...getWatchProgress().filter(
      (item) => !(item.slug === progress.slug && item.episodeIndex === progress.episodeIndex),
    ),
  ].slice(0, MAX_PROGRESS_ITEMS);

  writeStorageValue(WATCH_PROGRESS_KEY, next);
  notifyMutation({
    kind: 'upsert_progress',
    item: normalized,
    urgent: Boolean(options?.urgent || isCompleted),
  });

  // Dọn key cũ tối đa 1 lần mỗi tập trong phiên để tránh gọi removeItem lặp lại mỗi 5 giây
  if (typeof window !== 'undefined') {
    const legacyKey = `watch-progress-${progress.slug}-${progress.episodeIndex}`;
    if (window.localStorage.length === 0) {
      cleanedLegacyProgressKeys.clear();
    }
    if (!cleanedLegacyProgressKeys.has(legacyKey)) {
      cleanedLegacyProgressKeys.add(legacyKey);
      try {
        window.localStorage.removeItem(legacyKey);
      } catch {
        // Bỏ qua nếu trình duyệt chặn storage
      }
    }
  }
}

/**
 * Xóa toàn bộ lịch sử xem của một bộ phim khỏi mục Tiếp tục xem
 */
export function removeWatchProgress(slug: string): void {
  writeStorageValue(
    WATCH_PROGRESS_KEY,
    getWatchProgress().filter((item) => item.slug !== slug),
  );
  notifyMutation({ kind: 'delete_progress_movie', slug, timestamp: Date.now() });
}

/**
 * Xóa toàn bộ lịch sử xem phim của người dùng
 */
export function clearAllWatchProgress(): void {
  writeStorageValue(WATCH_PROGRESS_KEY, []);
  notifyMutation({ kind: 'clear_all_progress', timestamp: Date.now() });
}

/**
 * Xóa tiến độ của riêng một tập phim khi người dùng chọn Xem lại từ đầu
 */
export function clearEpisodeProgress(slug: string, episodeIndex: number): void {
  writeStorageValue(
    WATCH_PROGRESS_KEY,
    getWatchProgress().filter(
      (item) => !(item.slug === slug && item.episodeIndex === episodeIndex),
    ),
  );
  notifyMutation({
    kind: 'delete_progress_episode',
    slug,
    episodeIndex,
    timestamp: Date.now(),
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(`watch-progress-${slug}-${episodeIndex}`);
    } catch {
      // Bỏ qua lỗi storage
    }
  }
}

/**
 * Đọc tùy chọn trình phát (tự chuyển tập, tắt đèn, ngôn ngữ server ưa thích) từ bộ đệm O(1)
 */
export function getPlayerPreferences(): PlayerPreferences {
  const raw = readStorageValue<Partial<PlayerPreferences>>(PLAYER_PREFS_KEY, EMPTY_PARTIAL_PREFS);
  if (raw !== lastPrefsRawRef) {
    lastPrefsRawRef = raw;
    cachedResolvedPrefs = {
      ...DEFAULT_PLAYER_PREFS,
      ...raw,
    };
  }
  return cachedResolvedPrefs;
}

/**
 * Cập nhật một phần tùy chọn trình phát và đồng bộ lên đám mây
 */
export function savePlayerPreferences(partial: Partial<PlayerPreferences>): PlayerPreferences {
  const next = { ...getPlayerPreferences(), ...partial };
  writeStorageValue(PLAYER_PREFS_KEY, next);
  notifyMutation({
    kind: 'upsert_prefs',
    prefs: next,
    recentSearches: getRecentSearches(),
    timestamp: Date.now(),
  });
  return next;
}

/**
 * Lấy danh sách phim người dùng đã lưu (đã sắp xếp sẵn trong RAM)
 */
export function getMyList(): SavedMovie[] {
  ensureMyListIndex();
  return cachedSortedMyList;
}

/**
 * Kiểm tra một phim đã có trong Danh sách của tôi hay chưa bằng tra cứu Set O(1)
 */
export function isMovieSaved(slug: string): boolean {
  ensureMyListIndex();
  return cachedSavedSlugs.has(slug);
}

/**
 * Thêm hoặc bỏ một phim khỏi Danh sách của tôi (kèm ghi nhận tập hiện tại để phát hiện tập mới)
 */
export function toggleSavedMovie(movie: Movie): boolean {
  const currentList = getMyList();
  const exists = currentList.some((item) => item.slug === movie.slug);

  if (exists) {
    writeStorageValue(
      MY_LIST_KEY,
      currentList.filter((item) => item.slug !== movie.slug),
    );
    notifyMutation({ kind: 'delete_saved', slug: movie.slug, timestamp: Date.now() });
    return false;
  }

  const savedMovie: SavedMovie = {
    _id: movie._id,
    name: movie.name,
    slug: movie.slug,
    origin_name: movie.origin_name,
    thumb_url: movie.thumb_url,
    poster_url: movie.poster_url,
    year: movie.year,
    quality: movie.quality,
    lang: movie.lang,
    episode_current: movie.episode_current,
    lastKnownEpisode: movie.episode_current,
    imdbScore: movie.imdb?.vote_average || movie.tmdb?.vote_average,
    addedAt: Date.now(),
  };

  writeStorageValue(MY_LIST_KEY, [savedMovie, ...currentList]);
  notifyMutation({ kind: 'upsert_saved', item: savedMovie });
  return true;
}

/**
 * Cập nhật mốc tập đã biết của một bộ phim đã lưu sau khi người dùng đã xem thông báo tập mới
 */
export function acknowledgeSavedMovieEpisode(slug: string, latestEpisode: string): void {
  const currentList = getMyList();
  const target = currentList.find((item) => item.slug === slug);
  if (!target) return;

  const updated: SavedMovie = {
    ...target,
    episode_current: latestEpisode,
    lastKnownEpisode: latestEpisode,
  };

  const next = currentList.map((item) => (item.slug === slug ? updated : item));
  writeStorageValue(MY_LIST_KEY, next);
  notifyMutation({ kind: 'upsert_saved', item: updated });
}

/**
 * Xóa một phim khỏi Danh sách của tôi theo slug
 */
export function removeSavedMovie(slug: string): void {
  writeStorageValue(
    MY_LIST_KEY,
    getMyList().filter((item) => item.slug !== slug),
  );
  notifyMutation({ kind: 'delete_saved', slug, timestamp: Date.now() });
}

/**
 * Lấy danh sách trạng thái yêu thích (đã sắp xếp sẵn trong RAM)
 */
export function getLikes(): MovieInteraction[] {
  ensureLikesIndex();
  return cachedSortedLikes;
}

/**
 * Kiểm tra người dùng đã thích bộ phim hay chưa bằng tra cứu Set O(1)
 */
export function isMovieLiked(slug: string): boolean {
  ensureLikesIndex();
  return cachedLikedSlugs.has(slug);
}

/**
 * Bật hoặc tắt trạng thái yêu thích của một phim (lưu kèm metadata khi truyền đầy đủ đối tượng Movie)
 */
export function toggleMovieLike(movieOrSlug: Movie | string): boolean {
  const slug = typeof movieOrSlug === 'string' ? movieOrSlug : movieOrSlug.slug;
  const movie = typeof movieOrSlug === 'string' ? null : movieOrSlug;

  const interactions = getLikes();
  const current = interactions.find((item) => item.slug === slug);
  const nextLiked = !current?.liked;

  const entry: MovieInteraction = {
    ...(current ?? {}),
    slug,
    liked: nextLiked,
    updatedAt: Date.now(),
    ...(movie
      ? {
          _id: movie._id,
          name: movie.name,
          origin_name: movie.origin_name,
          thumb_url: movie.thumb_url,
          poster_url: movie.poster_url,
          year: movie.year,
          quality: movie.quality,
          lang: movie.lang,
          episode_current: movie.episode_current,
          imdbScore: movie.imdb?.vote_average || movie.tmdb?.vote_average,
        }
      : {}),
  };

  const next = [entry, ...interactions.filter((item) => item.slug !== slug)];

  writeStorageValue(LIKES_KEY, next);
  notifyMutation({ kind: 'upsert_like', item: entry });
  return nextLiked;
}

/**
 * Lấy danh sách từ khóa tìm kiếm gần đây
 */
export function getRecentSearches(): string[] {
  return readStorageValue<string[]>(RECENT_SEARCHES_KEY, EMPTY_RECENT_SEARCHES);
}

/**
 * Lưu một từ khóa vào lịch sử tìm kiếm gần đây
 */
export function saveRecentSearch(keyword: string): void {
  const cleanKeyword = keyword.trim();
  if (!cleanKeyword) return;

  const next = [
    cleanKeyword,
    ...getRecentSearches().filter((item) => item.toLowerCase() !== cleanKeyword.toLowerCase()),
  ].slice(0, MAX_RECENT_SEARCHES);

  writeStorageValue(RECENT_SEARCHES_KEY, next);
  notifyMutation({
    kind: 'upsert_prefs',
    prefs: getPlayerPreferences(),
    recentSearches: next,
    timestamp: Date.now(),
  });
}

/**
 * Xóa toàn bộ lịch sử tìm kiếm gần đây
 */
export function clearRecentSearches(): void {
  writeStorageValue(RECENT_SEARCHES_KEY, []);
  notifyMutation({
    kind: 'upsert_prefs',
    prefs: getPlayerPreferences(),
    recentSearches: [],
    timestamp: Date.now(),
  });
}
