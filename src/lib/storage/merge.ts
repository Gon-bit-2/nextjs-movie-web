import type { MovieInteraction, MovieProgress, SavedMovie } from '@/types';

export interface PersonalizationBundle {
  watchProgress: MovieProgress[];
  myList: SavedMovie[];
  likes: MovieInteraction[];
  recentSearches: string[];
  playerPrefs: {
    autoNext: boolean;
    lightsOff: boolean;
    preferredLang: 'vietsub' | 'thuyet-minh' | 'long-tieng' | null;
  };
}

/**
 * Gộp hai danh sách tiến độ xem theo khóa (slug + episodeIndex), bản ghi có updatedAt mới hơn thắng
 */
export function mergeWatchProgressList(
  first: MovieProgress[],
  second: MovieProgress[],
  maxItems: number = Infinity,
): MovieProgress[] {
  const progressMap = new Map<string, MovieProgress>();

  for (const item of [...first, ...second]) {
    if (!item.slug || typeof item.episodeIndex !== 'number') continue;
    const key = `${item.slug}::${item.episodeIndex}`;
    const existing = progressMap.get(key);
    if (!existing || item.updatedAt > existing.updatedAt) {
      progressMap.set(key, item);
    }
  }

  const sorted = Array.from(progressMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  return Number.isFinite(maxItems) ? sorted.slice(0, maxItems) : sorted;
}

/**
 * Gộp hai danh sách phim đã lưu theo slug, giữ bản ghi có addedAt mới hơn và bảo toàn lastKnownEpisode
 */
export function mergeSavedMoviesList(first: SavedMovie[], second: SavedMovie[]): SavedMovie[] {
  const listMap = new Map<string, SavedMovie>();

  for (const item of [...first, ...second]) {
    if (!item.slug) continue;
    const existing = listMap.get(item.slug);
    if (!existing) {
      listMap.set(item.slug, item);
      continue;
    }

    const newer = item.addedAt > existing.addedAt ? item : existing;
    const older = item.addedAt > existing.addedAt ? existing : item;

    listMap.set(item.slug, {
      ...older,
      ...newer,
      lastKnownEpisode:
        newer.lastKnownEpisode ??
        older.lastKnownEpisode ??
        newer.episode_current ??
        older.episode_current,
    });
  }

  return Array.from(listMap.values()).sort((a, b) => b.addedAt - a.addedAt);
}

/**
 * Gộp hai danh sách lượt thích theo slug, bản ghi có updatedAt mới hơn thắng (giữ đúng cả trạng thái bỏ thích)
 */
export function mergeMovieLikesList(
  first: MovieInteraction[],
  second: MovieInteraction[],
): MovieInteraction[] {
  const likesMap = new Map<string, MovieInteraction>();

  for (const item of [...first, ...second]) {
    if (!item.slug) continue;
    const existing = likesMap.get(item.slug);
    if (!existing) {
      likesMap.set(item.slug, item);
      continue;
    }

    if (item.updatedAt > existing.updatedAt) {
      // Bảo toàn metadata poster nếu bản mới chỉ mang trạng thái liked=false
      likesMap.set(item.slug, {
        ...existing,
        ...item,
      });
    }
  }

  return Array.from(likesMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Gộp hai danh sách từ khóa tìm kiếm gần đây không trùng lặp (không phân biệt hoa thường)
 */
export function mergeRecentSearchTerms(
  primary: string[],
  secondary: string[],
  maxItems: number = 8,
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();

  for (const raw of [...primary, ...secondary]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(clean);
    }
    if (merged.length >= maxItems) break;
  }

  return merged;
}

/**
 * Gộp toàn bộ gói dữ liệu cá nhân hóa giữa máy cục bộ và bản sao lưu / đám mây
 */
export function mergePersonalizationBundles(
  local: PersonalizationBundle,
  incoming: PersonalizationBundle,
  options: { maxProgressItems?: number; maxRecentSearches?: number; preferIncomingPrefs?: boolean } = {},
): PersonalizationBundle {
  const {
    maxProgressItems = 36,
    maxRecentSearches = 8,
    preferIncomingPrefs = false,
  } = options;

  const playerPrefs = preferIncomingPrefs
    ? {
        autoNext: incoming.playerPrefs.autoNext,
        lightsOff: incoming.playerPrefs.lightsOff,
        preferredLang: incoming.playerPrefs.preferredLang ?? local.playerPrefs.preferredLang,
      }
    : {
        ...local.playerPrefs,
        preferredLang: local.playerPrefs.preferredLang ?? incoming.playerPrefs.preferredLang,
      };

  return {
    watchProgress: mergeWatchProgressList(
      local.watchProgress,
      incoming.watchProgress,
      maxProgressItems,
    ),
    myList: mergeSavedMoviesList(local.myList, incoming.myList),
    likes: mergeMovieLikesList(local.likes, incoming.likes),
    recentSearches: mergeRecentSearchTerms(
      preferIncomingPrefs ? incoming.recentSearches : local.recentSearches,
      preferIncomingPrefs ? local.recentSearches : incoming.recentSearches,
      maxRecentSearches,
    ),
    playerPrefs,
  };
}
