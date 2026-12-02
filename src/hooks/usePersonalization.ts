'use client';

import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import type { Movie, MovieInteraction, MovieProgress, SavedMovie } from '@/types';
import {
  STORAGE_EVENT,
  bumpStorageRevisionFromExternal,
  getStorageRevision,
} from '@/lib/storage/client';
import {
  DEFAULT_PLAYER_PREFS,
  acknowledgeSavedMovieEpisode,
  clearAllWatchProgress,
  clearRecentSearches,
  getLatestMovieProgress,
  getLikes,
  getMyList,
  getPlayerPreferences,
  getRecentSearches,
  getWatchProgress,
  getWatchedEpisodeMap,
  isMovieLiked,
  isMovieSaved,
  removeSavedMovie,
  removeWatchProgress,
  savePlayerPreferences,
  saveRecentSearch,
  toggleMovieLike,
  toggleSavedMovie,
  type PlayerPreferences,
} from '@/lib/storage/movie-personalization';

interface PersonalizationState {
  myList: SavedMovie[];
  watchProgress: MovieProgress[];
  likes: MovieInteraction[];
  recentSearches: string[];
  playerPrefs: PlayerPreferences;
}

const EMPTY_STATE: PersonalizationState = {
  myList: [],
  watchProgress: [],
  likes: [],
  recentSearches: [],
  playerPrefs: DEFAULT_PLAYER_PREFS,
};

const EMPTY_WATCHED_MAP: Record<number, MovieProgress> = {};

let cachedRevision = -1;
let cachedSnapshot: PersonalizationState = EMPTY_STATE;

/**
 * Đọc snapshot cá nhân hóa với kiểm tra phiên bản số nguyên O(1) thay vì đọc và nối chuỗi JSON mỗi lần render
 */
function getSnapshot(): PersonalizationState {
  if (typeof window === 'undefined') {
    return EMPTY_STATE;
  }

  const rev = getStorageRevision();
  if (rev === cachedRevision) {
    return cachedSnapshot;
  }

  cachedRevision = rev;
  cachedSnapshot = {
    myList: getMyList(),
    watchProgress: getWatchProgress(),
    likes: getLikes(),
    recentSearches: getRecentSearches(),
    playerPrefs: getPlayerPreferences(),
  };

  return cachedSnapshot;
}

/**
 * Đăng ký lắng nghe thay đổi dữ liệu cá nhân hóa giữa các tab và sự kiện nội bộ
 */
function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const handleCrossTabStorage = () => {
    bumpStorageRevisionFromExternal();
    onStoreChange();
  };

  window.addEventListener('storage', handleCrossTabStorage);
  window.addEventListener(STORAGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener('storage', handleCrossTabStorage);
    window.removeEventListener(STORAGE_EVENT, onStoreChange);
  };
}

const EMPTY_RECENT_SEARCHES_FALLBACK: string[] = [];

/**
 * Hook chuyên biệt O(1) chỉ theo dõi lịch sử từ khóa tìm kiếm gần đây cho thanh HeaderSearch
 */
export function useRecentSearches(): {
  recentSearches: string[];
  rememberSearch: (keyword: string) => void;
  clearSearches: () => void;
} {
  const recentSearches = useSyncExternalStore(
    subscribe,
    getRecentSearches,
    () => EMPTY_RECENT_SEARCHES_FALLBACK,
  );
  const rememberSearch = useCallback((keyword: string) => {
    saveRecentSearch(keyword);
  }, []);
  const clearSearches = useCallback(() => {
    clearRecentSearches();
  }, []);

  return { recentSearches, rememberSearch, clearSearches };
}

/**
 * Hook chuyên biệt O(1) chỉ theo dõi tùy chọn trình phát (chống re-render toàn khung xem phim mỗi 5 giây lưu tiến độ)
 */
export function usePlayerPreferences(): {
  playerPrefs: PlayerPreferences;
  updatePlayerPrefs: (partial: Partial<PlayerPreferences>) => PlayerPreferences;
} {
  const playerPrefs = useSyncExternalStore(
    subscribe,
    getPlayerPreferences,
    () => DEFAULT_PLAYER_PREFS,
  );

  const updatePlayerPrefs = useCallback(
    (partial: Partial<PlayerPreferences>) => savePlayerPreferences(partial),
    [],
  );

  return { playerPrefs, updatePlayerPrefs };
}

/**
 * Hook chuyên biệt O(1) chỉ re-render đúng nút hành động khi trạng thái Lưu / Thích của riêng bộ phim đó đổi
 */
export function useMovieFlags(slug: string): {
  saved: boolean;
  liked: boolean;
  toggleSaved: (movie: Movie) => boolean;
  toggleLike: (movieOrSlug: Movie | string) => boolean;
} {
  const mask = useSyncExternalStore(
    subscribe,
    () => (isMovieSaved(slug) ? 1 : 0) | (isMovieLiked(slug) ? 2 : 0),
    () => 0,
  );

  const toggleSaved = useCallback((movie: Movie) => toggleSavedMovie(movie), []);
  const toggleLike = useCallback((movieOrSlug: Movie | string) => toggleMovieLike(movieOrSlug), []);

  return {
    saved: (mask & 1) === 1,
    liked: (mask & 2) === 2,
    toggleSaved,
    toggleLike,
  };
}

/**
 * Hook chuyên biệt O(1) lấy tiến độ tập gần nhất của một bộ phim cho nút Xem ngay thông minh
 */
export function useLatestMovieProgress(slug: string): MovieProgress | null {
  return useSyncExternalStore(
    subscribe,
    () => getLatestMovieProgress(slug),
    () => null,
  );
}

/**
 * Hook chuyên biệt O(1) trả về đường dẫn Xem tiếp cho thanh điều hướng di động:
 * So sánh chuỗi nguyên thủy nên KHÔNG bao giờ gây re-render khi giây xem (currentTime) nhích mỗi 5 giây
 */
export function useLatestWatchHref(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      const latest = getWatchProgress()[0];
      if (!latest) return null;
      return `/xem-phim/${latest.slug}?tap=${latest.episodeIndex + 1}${
        latest.serverIndex !== undefined ? `&server=${latest.serverIndex + 1}` : ''
      }`;
    },
    () => null,
  );
}

/**
 * Hook chuyên biệt cho bảng tập phim: chỉ kích hoạt cập nhật giao diện khi đổi tập đã xem hoặc thanh tiến độ nhích >= 5%
 */
export function useWatchedEpisodesMap(movieSlug: string): Record<number, MovieProgress> {
  const cacheRef = useRef<{ sig: string; map: Record<number, MovieProgress> }>({
    sig: '',
    map: EMPTY_WATCHED_MAP,
  });

  const getMovieMapSnapshot = useCallback(() => {
    if (typeof window === 'undefined') return EMPTY_WATCHED_MAP;
    const nextMap = getWatchedEpisodeMap(movieSlug);
    const keys = Object.keys(nextMap);
    if (keys.length === 0) {
      if (cacheRef.current.sig === '') return cacheRef.current.map;
      cacheRef.current = { sig: '', map: EMPTY_WATCHED_MAP };
      return EMPTY_WATCHED_MAP;
    }

    const sig = keys
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => {
        const item = nextMap[Number(k)];
        const bucket =
          item.duration && item.duration > 0
            ? Math.round((item.currentTime / item.duration) * 20)
            : 0;
        return `${k}:${item.completed ? 1 : 0}:${bucket}`;
      })
      .join('|');

    if (sig === cacheRef.current.sig) {
      return cacheRef.current.map;
    }

    cacheRef.current = { sig, map: nextMap };
    return nextMap;
  }, [movieSlug]);

  return useSyncExternalStore(subscribe, getMovieMapSnapshot, () => EMPTY_WATCHED_MAP);
}

/**
 * Hook tổng hợp quản lý danh sách cá nhân, lịch sử xem, lượt thích, tìm kiếm gần đây và tùy chọn trình phát
 */
export function usePersonalization(): PersonalizationState & {
  toggleSaved: (movie: Movie) => boolean;
  removeSaved: (slug: string) => void;
  acknowledgeEpisode: (slug: string, latestEpisode: string) => void;
  toggleLike: (movieOrSlug: Movie | string) => boolean;
  removeProgress: (slug: string) => void;
  clearAllProgress: () => void;
  rememberSearch: (keyword: string) => void;
  clearSearches: () => void;
  updatePlayerPrefs: (partial: Partial<PlayerPreferences>) => PlayerPreferences;
  isSaved: (slug: string) => boolean;
  isLiked: (slug: string) => boolean;
} {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_STATE);

  const toggleSaved = useCallback((movie: Movie) => toggleSavedMovie(movie), []);
  const removeSaved = useCallback((slug: string) => {
    removeSavedMovie(slug);
  }, []);
  const acknowledgeEpisode = useCallback((slug: string, latestEpisode: string) => {
    acknowledgeSavedMovieEpisode(slug, latestEpisode);
  }, []);
  const toggleLike = useCallback((movieOrSlug: Movie | string) => toggleMovieLike(movieOrSlug), []);
  const removeProgress = useCallback((slug: string) => {
    removeWatchProgress(slug);
  }, []);
  const clearAllProgress = useCallback(() => {
    clearAllWatchProgress();
  }, []);
  const rememberSearch = useCallback((keyword: string) => {
    saveRecentSearch(keyword);
  }, []);
  const clearSearches = useCallback(() => {
    clearRecentSearches();
  }, []);
  const updatePlayerPrefs = useCallback(
    (partial: Partial<PlayerPreferences>) => savePlayerPreferences(partial),
    [],
  );

  return useMemo(
    () => ({
      ...state,
      toggleSaved,
      removeSaved,
      acknowledgeEpisode,
      toggleLike,
      removeProgress,
      clearAllProgress,
      rememberSearch,
      clearSearches,
      updatePlayerPrefs,
      isSaved: isMovieSaved,
      isLiked: isMovieLiked,
    }),
    [
      acknowledgeEpisode,
      clearAllProgress,
      clearSearches,
      rememberSearch,
      removeProgress,
      removeSaved,
      state,
      toggleLike,
      toggleSaved,
      updatePlayerPrefs,
    ],
  );
}
