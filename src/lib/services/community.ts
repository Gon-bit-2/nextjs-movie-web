'use client';

import type { Movie } from '@/types';
import type {
  CollectionItem,
  MovieCollection,
  MovieRatingStats,
  MovieReview,
  MovieSnapshotJson,
} from '@/types/supabase';
import { loadBrowserSupabaseClient } from '@/lib/supabase/lazy-client';
import { isSchemaMissingError } from '@/lib/sync/remote';

/**
 * Chuyển đối tượng Movie sang ảnh chụp JSON gọn để lưu vào collection_items
 */
export function movieToSnapshot(movie: Movie): MovieSnapshotJson {
  return {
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
    imdbScore: movie.imdb?.vote_average || movie.tmdb?.vote_average,
  };
}

/**
 * Khôi phục đối tượng Movie từ ảnh chụp JSON lưu trong Supabase để tái sử dụng MovieCard
 */
export function snapshotToMovie(snap: MovieSnapshotJson): Movie {
  return {
    _id: snap._id || snap.slug,
    name: snap.name || snap.slug,
    slug: snap.slug,
    origin_name: snap.origin_name || '',
    thumb_url: snap.thumb_url || '',
    poster_url: snap.poster_url || '',
    year: snap.year || 0,
    quality: snap.quality,
    lang: snap.lang,
    episode_current: snap.episode_current,
    imdb: snap.imdbScore ? { id: '', vote_average: snap.imdbScore, vote_count: 0 } : undefined,
  };
}

/**
 * Lấy danh sách bộ sưu tập cá nhân của người dùng kèm số lượng phim và ảnh bìa xem trước
 */
export async function fetchUserCollections(userId: string): Promise<{
  collections: MovieCollection[];
  schemaMissing: boolean;
}> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return { collections: [], schemaMissing: false };

  const { data: cols, error } = await supabase
    .from('collections')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) {
    return { collections: [], schemaMissing: isSchemaMissingError(error) };
  }

  const list = (cols || []) as MovieCollection[];
  if (list.length === 0) {
    return { collections: [], schemaMissing: false };
  }

  const ids = list.map((c) => c.id);
  const { data: items } = await supabase
    .from('collection_items')
    .select('collection_id, movie_snapshot, added_at')
    .in('collection_id', ids)
    .order('added_at', { ascending: false });

  const countMap = new Map<string, number>();
  const postersMap = new Map<string, string[]>();

  for (const row of (items || []) as Pick<
    CollectionItem,
    'collection_id' | 'movie_snapshot'
  >[]) {
    countMap.set(row.collection_id, (countMap.get(row.collection_id) || 0) + 1);
    const poster = row.movie_snapshot?.poster_url || row.movie_snapshot?.thumb_url;
    if (poster) {
      const arr = postersMap.get(row.collection_id) || [];
      if (arr.length < 4) {
        arr.push(poster);
        postersMap.set(row.collection_id, arr);
      }
    }
  }

  return {
    schemaMissing: false,
    collections: list.map((col) => ({
      ...col,
      item_count: countMap.get(col.id) || 0,
      preview_posters: postersMap.get(col.id) || [],
    })),
  };
}

/**
 * Tạo mới một bộ sưu tập phim cá nhân
 */
export async function createMovieCollection(
  userId: string,
  params: { name: string; description?: string; isPublic?: boolean },
): Promise<{ collection: MovieCollection | null; error?: string }> {
  const cleanName = params.name.trim();
  if (!cleanName) {
    return { collection: null, error: 'Vui lòng nhập tên bộ sưu tập.' };
  }

  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) {
    return { collection: null, error: 'Chưa kết nối Supabase.' };
  }

  const { data, error } = await supabase
    .from('collections')
    .insert({
      user_id: userId,
      name: cleanName.slice(0, 80),
      description: (params.description || '').trim().slice(0, 300),
      is_public: Boolean(params.isPublic),
    })
    .select('*')
    .single();

  if (error) {
    if (isSchemaMissingError(error)) {
      return {
        collection: null,
        error:
          'Chưa khởi tạo bảng collections trên Supabase (hãy chạy file 0001_auth_personalization.sql).',
      };
    }
    return { collection: null, error: 'Không thể tạo bộ sưu tập lúc này.' };
  }

  return {
    collection: { ...(data as MovieCollection), item_count: 0, preview_posters: [] },
  };
}

/**
 * Cập nhật chế độ công khai hoặc tên/mô tả của một bộ sưu tập
 */
export async function updateMovieCollection(
  collectionId: string,
  patch: { name?: string; description?: string; is_public?: boolean },
): Promise<boolean> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return false;

  const { error } = await supabase
    .from('collections')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', collectionId);

  return !error;
}

/**
 * Xóa một bộ sưu tập cá nhân
 */
export async function deleteMovieCollection(collectionId: string): Promise<boolean> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return false;

  const { error } = await supabase.from('collections').delete().eq('id', collectionId);
  return !error;
}

/**
 * Kiểm tra một bộ phim đang nằm trong những bộ sưu tập nào của người dùng
 */
export async function fetchCollectionIdsContainingMovie(
  collectionIds: string[],
  movieSlug: string,
): Promise<Set<string>> {
  if (collectionIds.length === 0) return new Set();
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return new Set();

  const { data } = await supabase
    .from('collection_items')
    .select('collection_id')
    .in('collection_id', collectionIds)
    .eq('slug', movieSlug);

  return new Set((data || []).map((r: { collection_id: string }) => r.collection_id));
}

/**
 * Thêm hoặc gỡ một bộ phim khỏi bộ sưu tập cá nhân
 */
export async function toggleMovieInCollection(
  collectionId: string,
  movie: Movie,
  shouldAdd: boolean,
): Promise<boolean> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return false;

  if (shouldAdd) {
    const { error } = await supabase.from('collection_items').upsert(
      {
        collection_id: collectionId,
        slug: movie.slug,
        movie_snapshot: movieToSnapshot(movie),
        added_at: new Date().toISOString(),
      },
      { onConflict: 'collection_id,slug' },
    );
    if (!error) {
      await supabase
        .from('collections')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', collectionId);
    }
    return !error;
  }

  const { error } = await supabase
    .from('collection_items')
    .delete()
    .eq('collection_id', collectionId)
    .eq('slug', movie.slug);

  return !error;
}

/**
 * Tải chi tiết một bộ sưu tập cùng danh sách phim và thông tin người tạo (hỗ trợ cả link công khai)
 */
export async function fetchCollectionWithItems(collectionId: string): Promise<{
  collection: MovieCollection | null;
  items: CollectionItem[];
  ownerName: string;
  ownerAvatar: string | null;
}> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) {
    return { collection: null, items: [], ownerName: 'Thành viên', ownerAvatar: null };
  }

  const { data: col, error } = await supabase
    .from('collections')
    .select('*')
    .eq('id', collectionId)
    .maybeSingle();

  if (error || !col) {
    return { collection: null, items: [], ownerName: 'Thành viên', ownerAvatar: null };
  }

  const typedCol = col as MovieCollection;

  const [itemsRes, ownerRes] = await Promise.all([
    supabase
      .from('collection_items')
      .select('*')
      .eq('collection_id', collectionId)
      .order('added_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('display_name, avatar_url')
      .eq('id', typedCol.user_id)
      .maybeSingle(),
  ]);

  return {
    collection: typedCol,
    items: (itemsRes.data || []) as CollectionItem[],
    ownerName: ownerRes.data?.display_name || 'Thành viên PHIMHAY',
    ownerAvatar: ownerRes.data?.avatar_url ?? null,
  };
}

let reviewsRpcSupported: boolean | null = null;

/**
 * Tải danh sách đánh giá/bình luận của một bộ phim kèm điểm trung bình và hồ sơ người viết.
 * Ưu tiên gọi RPC 1-RTT (get_movie_reviews_bundle), tự động dự phòng về truy vấn 2 bước nếu chưa chạy migration 0002.
 */
export async function fetchMovieReviewsBundle(movieSlug: string): Promise<{
  reviews: MovieReview[];
  stats: MovieRatingStats;
  schemaMissing: boolean;
}> {
  const emptyStats: MovieRatingStats = {
    average_rating: 0,
    rating_count: 0,
    review_count: 0,
  };

  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) {
    return { reviews: [], stats: emptyStats, schemaMissing: false };
  }

  // Đường cao tốc 1-RTT qua hàm SQL gộp bảng profiles và tính AVG toàn cục trên Postgres
  if (reviewsRpcSupported !== false) {
    const { data: rpcData, error: rpcError } = await supabase.rpc('get_movie_reviews_bundle', {
      p_movie_slug: movieSlug,
      p_limit: 60,
    });

    if (!rpcError && rpcData && typeof rpcData === 'object') {
      reviewsRpcSupported = true;
      const payload = rpcData as {
        stats?: Partial<MovieRatingStats>;
        reviews?: MovieReview[];
      };
      return {
        schemaMissing: false,
        stats: {
          average_rating: Number(payload.stats?.average_rating) || 0,
          rating_count: Number(payload.stats?.rating_count) || 0,
          review_count: Number(payload.stats?.review_count) || 0,
        },
        reviews: Array.isArray(payload.reviews) ? payload.reviews : [],
      };
    }

    // Nếu hàm RPC chưa tồn tại (PGRST202 / 42883), ghi nhớ để không gọi lại ở các lần chuyển phim kế tiếp
    if (rpcError) {
      reviewsRpcSupported = false;
    }
  }

  const { data: rawReviews, error } = await supabase
    .from('movie_reviews')
    .select('*')
    .eq('movie_slug', movieSlug)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) {
    return {
      reviews: [],
      stats: emptyStats,
      schemaMissing: isSchemaMissingError(error),
    };
  }

  const rows = (rawReviews || []) as MovieReview[];
  if (rows.length === 0) {
    return { reviews: [], stats: emptyStats, schemaMissing: false };
  }

  // Truy vấn gộp bảng profiles theo danh sách user_id không phụ thuộc khóa ngoại PostgREST
  const uniqueUserIds = Array.from(new Set(rows.map((r) => r.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url')
    .in('id', uniqueUserIds);

  const profileMap = new Map<string, { display_name: string; avatar_url: string | null }>();
  for (const p of (profiles || []) as {
    id: string;
    display_name: string;
    avatar_url: string | null;
  }[]) {
    profileMap.set(p.id, { display_name: p.display_name, avatar_url: p.avatar_url });
  }

  const ratedRows = rows.filter((r) => typeof r.rating === 'number' && r.rating > 0);
  const avg =
    ratedRows.length > 0
      ? Number(
          (
            ratedRows.reduce((sum, r) => sum + (r.rating || 0), 0) / ratedRows.length
          ).toFixed(1),
        )
      : 0;

  return {
    schemaMissing: false,
    stats: {
      average_rating: avg,
      rating_count: ratedRows.length,
      review_count: rows.length,
    },
    reviews: rows.map((r) => ({
      ...r,
      author: profileMap.get(r.user_id) || {
        display_name: 'Thành viên PHIMHAY',
        avatar_url: null,
      },
    })),
  };
}

/**
 * Gửi đánh giá sao và bình luận mới cho một bộ phim hoặc tập phim
 */
export async function submitMovieReview(params: {
  userId: string;
  movieSlug: string;
  movieName: string;
  episodeLabel?: string | null;
  rating: number | null;
  content: string;
  isSpoiler: boolean;
}): Promise<{ review: MovieReview | null; error?: string }> {
  const cleanContent = params.content.trim();
  if (cleanContent.length < 2) {
    return { review: null, error: 'Nội dung cảm nhận cần tối thiểu 2 ký tự.' };
  }
  if (cleanContent.length > 1500) {
    return { review: null, error: 'Nội dung bình luận tối đa 1500 ký tự.' };
  }

  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) {
    return { review: null, error: 'Chưa kết nối Supabase.' };
  }

  const { data, error } = await supabase
    .from('movie_reviews')
    .insert({
      user_id: params.userId,
      movie_slug: params.movieSlug,
      movie_name: params.movieName,
      episode_label: params.episodeLabel || null,
      rating: params.rating,
      content: cleanContent,
      is_spoiler: params.isSpoiler,
    })
    .select('*')
    .single();

  if (error) {
    if (isSchemaMissingError(error)) {
      return {
        review: null,
        error:
          'Chưa khởi tạo bảng movie_reviews trên Supabase (hãy chạy file 0001_auth_personalization.sql).',
      };
    }
    return { review: null, error: 'Không thể đăng bình luận lúc này. Vui lòng thử lại.' };
  }

  return { review: data as MovieReview };
}

/**
 * Xóa bình luận của chính người dùng đang đăng nhập
 */
export async function removeMovieReview(reviewId: string, userId: string): Promise<boolean> {
  const supabase = await loadBrowserSupabaseClient();
  if (!supabase) return false;

  const { error } = await supabase
    .from('movie_reviews')
    .delete()
    .eq('id', reviewId)
    .eq('user_id', userId);

  return !error;
}
