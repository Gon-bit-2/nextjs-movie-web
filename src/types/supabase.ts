import type { PreferredServerLang } from './index';

/**
 * Bản ghi ảnh chụp thông tin phim lưu trong cột JSONB trên Supabase
 */
export interface MovieSnapshotJson {
  _id?: string;
  name: string;
  slug: string;
  origin_name?: string;
  thumb_url?: string;
  poster_url?: string;
  year?: number;
  quality?: string;
  lang?: string;
  episode_current?: string;
  imdbScore?: number;
}

/**
 * Hồ sơ người dùng từ bảng public.profiles
 */
export interface UserProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  favorite_genres: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Tùy chọn người dùng từ bảng public.user_preferences
 */
export interface UserPreferencesRow {
  user_id: string;
  auto_next: boolean;
  lights_off: boolean;
  preferred_lang: PreferredServerLang | null;
  recent_searches: string[];
  updated_at: string;
}

/**
 * Tiến độ xem phim trên đám mây từ bảng public.watch_progress
 */
export interface WatchProgressRow {
  user_id: string;
  slug: string;
  episode_index: number;
  name: string;
  origin_name: string | null;
  thumb_url: string | null;
  poster_url: string | null;
  episode_name: string | null;
  server_index: number | null;
  position_seconds: number;
  duration_seconds: number | null;
  completed: boolean;
  updated_at: string;
}

/**
 * Phim đã lưu trên đám mây từ bảng public.saved_movies
 */
export interface SavedMovieRow {
  user_id: string;
  slug: string;
  movie_snapshot: MovieSnapshotJson;
  last_known_episode: string | null;
  added_at: string;
}

/**
 * Lượt thích phim trên đám mây từ bảng public.movie_likes
 */
export interface MovieLikeRow {
  user_id: string;
  slug: string;
  liked: boolean;
  movie_snapshot: Partial<MovieSnapshotJson>;
  updated_at: string;
}

/**
 * Bộ sưu tập phim cá nhân (Playlist) từ bảng public.collections
 */
export interface MovieCollection {
  id: string;
  user_id: string;
  name: string;
  description: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
  item_count?: number;
  preview_posters?: string[];
}

/**
 * Một mục phim nằm trong bộ sưu tập từ bảng public.collection_items
 */
export interface CollectionItem {
  collection_id: string;
  slug: string;
  movie_snapshot: MovieSnapshotJson;
  note: string | null;
  added_at: string;
}

/**
 * Đánh giá sao & bình luận phim từ bảng public.movie_reviews kèm hồ sơ tác giả
 */
export interface MovieReview {
  id: string;
  user_id: string;
  movie_slug: string;
  movie_name: string;
  episode_label: string | null;
  rating: number | null;
  content: string;
  is_spoiler: boolean;
  created_at: string;
  updated_at: string;
  author?: {
    display_name: string;
    avatar_url: string | null;
  } | null;
}

/**
 * Thống kê điểm đánh giá cộng đồng của một bộ phim
 */
export interface MovieRatingStats {
  average_rating: number;
  rating_count: number;
  review_count: number;
}
