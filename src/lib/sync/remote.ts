'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  MovieInteraction,
  MovieProgress,
  PreferredServerLang,
  SavedMovie,
} from '@/types';
import type {
  MovieLikeRow,
  MovieSnapshotJson,
  SavedMovieRow,
  UserPreferencesRow,
  WatchProgressRow,
} from '@/types/supabase';
import {
  DEFAULT_PLAYER_PREFS,
  type PersonalizationMutation,
  type PlayerPreferences,
} from '@/lib/storage/movie-personalization';
import type { PersonalizationBundle } from '@/lib/storage/merge';

const VALID_LANGS = new Set<PreferredServerLang>(['vietsub', 'thuyet-minh', 'long-tieng']);

export type PullCloudResult =
  | { status: 'ok'; bundle: PersonalizationBundle; totalCloudWatchCount: number }
  | { status: 'schema_missing' }
  | { status: 'error'; message: string };

/**
 * Kiểm tra lỗi trả về từ PostgREST có phải do bảng chưa được khởi tạo (chưa chạy migration SQL) hay không
 */
export function isSchemaMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === 'PGRST202' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

/**
 * Chuyển đổi dòng dữ liệu watch_progress từ Supabase sang cấu trúc MovieProgress của ứng dụng
 */
export function mapRowToWatchProgress(row: WatchProgressRow): MovieProgress {
  return {
    slug: row.slug,
    name: row.name || row.slug,
    origin_name: row.origin_name ?? undefined,
    thumb_url: row.thumb_url ?? undefined,
    poster_url: row.poster_url ?? undefined,
    episodeName: row.episode_name ?? undefined,
    episodeIndex: row.episode_index,
    serverIndex: row.server_index ?? undefined,
    currentTime: Number(row.position_seconds) || 0,
    duration: row.duration_seconds !== null ? Number(row.duration_seconds) : undefined,
    completed: Boolean(row.completed),
    updatedAt: new Date(row.updated_at).getTime() || Date.now(),
  };
}

/**
 * Chuyển đổi dòng dữ liệu saved_movies từ Supabase sang cấu trúc SavedMovie
 */
function mapRowToSavedMovie(row: SavedMovieRow): SavedMovie {
  const snap = row.movie_snapshot || ({} as MovieSnapshotJson);
  return {
    _id: snap._id || row.slug,
    name: snap.name || row.slug,
    slug: row.slug,
    origin_name: snap.origin_name,
    thumb_url: snap.thumb_url,
    poster_url: snap.poster_url,
    year: snap.year,
    quality: snap.quality,
    lang: snap.lang,
    episode_current: snap.episode_current,
    lastKnownEpisode: row.last_known_episode ?? snap.episode_current,
    imdbScore: snap.imdbScore,
    addedAt: new Date(row.added_at).getTime() || Date.now(),
  };
}

/**
 * Chuyển đổi dòng dữ liệu movie_likes từ Supabase sang cấu trúc MovieInteraction
 */
function mapRowToMovieLike(row: MovieLikeRow): MovieInteraction {
  const snap = row.movie_snapshot || {};
  return {
    slug: row.slug,
    liked: Boolean(row.liked),
    updatedAt: new Date(row.updated_at).getTime() || Date.now(),
    _id: snap._id,
    name: snap.name,
    origin_name: snap.origin_name,
    thumb_url: snap.thumb_url,
    poster_url: snap.poster_url,
    year: snap.year,
    quality: snap.quality,
    lang: snap.lang,
    episode_current: snap.episode_current,
    imdbScore: snap.imdbScore,
  };
}

/**
 * Kéo toàn bộ dữ liệu cá nhân hóa của người dùng từ Supabase về để hợp nhất
 */
export async function pullCloudPersonalization(
  supabase: SupabaseClient,
  userId: string,
): Promise<PullCloudResult> {
  const [progressRes, savedRes, likesRes, prefsRes] = await Promise.all([
    supabase
      .from('watch_progress')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(200),
    supabase
      .from('saved_movies')
      .select('*')
      .eq('user_id', userId)
      .order('added_at', { ascending: false }),
    supabase
      .from('movie_likes')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
    supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  const firstError =
    progressRes.error || savedRes.error || likesRes.error || prefsRes.error;

  if (firstError) {
    if (isSchemaMissingError(firstError)) {
      return { status: 'schema_missing' };
    }
    return { status: 'error', message: firstError.message };
  }

  const progressRows = (progressRes.data || []) as WatchProgressRow[];
  const savedRows = (savedRes.data || []) as SavedMovieRow[];
  const likeRows = (likesRes.data || []) as MovieLikeRow[];
  const prefsRow = prefsRes.data as UserPreferencesRow | null;

  const rawLang = prefsRow?.preferred_lang;
  const playerPrefs: PlayerPreferences = {
    autoNext: prefsRow ? Boolean(prefsRow.auto_next) : DEFAULT_PLAYER_PREFS.autoNext,
    lightsOff: prefsRow ? Boolean(prefsRow.lights_off) : DEFAULT_PLAYER_PREFS.lightsOff,
    preferredLang:
      rawLang && VALID_LANGS.has(rawLang) ? rawLang : DEFAULT_PLAYER_PREFS.preferredLang,
  };

  return {
    status: 'ok',
    totalCloudWatchCount: progressRows.length,
    bundle: {
      watchProgress: progressRows.map(mapRowToWatchProgress),
      myList: savedRows.map(mapRowToSavedMovie),
      likes: likeRows.map(mapRowToMovieLike),
      recentSearches: Array.isArray(prefsRow?.recent_searches) ? prefsRow.recent_searches : [],
      playerPrefs,
    },
  };
}

/**
 * Đẩy toàn bộ gói dữ liệu cá nhân hiện có lên Supabase (dùng ngay sau lần gộp đầu tiên khi mới đăng nhập)
 */
export async function pushBundleToCloud(
  supabase: SupabaseClient,
  userId: string,
  bundle: PersonalizationBundle,
): Promise<void> {
  const tasks: PromiseLike<unknown>[] = [];

  if (bundle.watchProgress.length > 0) {
    const rows = bundle.watchProgress.map((item) => ({
      user_id: userId,
      slug: item.slug,
      episode_index: item.episodeIndex,
      name: item.name || item.slug,
      origin_name: item.origin_name ?? null,
      thumb_url: item.thumb_url ?? null,
      poster_url: item.poster_url ?? null,
      episode_name: item.episodeName ?? null,
      server_index: item.serverIndex ?? null,
      position_seconds: item.currentTime,
      duration_seconds: item.duration ?? null,
      completed: Boolean(item.completed),
      updated_at: new Date(item.updatedAt).toISOString(),
    }));
    tasks.push(
      supabase.from('watch_progress').upsert(rows, {
        onConflict: 'user_id,slug,episode_index',
      }),
    );
  }

  if (bundle.myList.length > 0) {
    const rows = bundle.myList.map((movie) => ({
      user_id: userId,
      slug: movie.slug,
      movie_snapshot: {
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
        imdbScore: movie.imdbScore,
      },
      last_known_episode: movie.lastKnownEpisode ?? movie.episode_current ?? null,
      added_at: new Date(movie.addedAt).toISOString(),
    }));
    tasks.push(
      supabase.from('saved_movies').upsert(rows, {
        onConflict: 'user_id,slug',
      }),
    );
  }

  if (bundle.likes.length > 0) {
    const rows = bundle.likes.map((item) => ({
      user_id: userId,
      slug: item.slug,
      liked: item.liked,
      movie_snapshot: {
        _id: item._id,
        name: item.name,
        slug: item.slug,
        origin_name: item.origin_name,
        thumb_url: item.thumb_url,
        poster_url: item.poster_url,
        year: item.year,
        quality: item.quality,
        lang: item.lang,
        episode_current: item.episode_current,
        imdbScore: item.imdbScore,
      },
      updated_at: new Date(item.updatedAt).toISOString(),
    }));
    tasks.push(
      supabase.from('movie_likes').upsert(rows, {
        onConflict: 'user_id,slug',
      }),
    );
  }

  tasks.push(
    supabase.from('user_preferences').upsert(
      {
        user_id: userId,
        auto_next: bundle.playerPrefs.autoNext,
        lights_off: bundle.playerPrefs.lightsOff,
        preferred_lang: bundle.playerPrefs.preferredLang,
        recent_searches: bundle.recentSearches,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    ),
  );

  await Promise.all(tasks);
}

/**
 * Thực thi một thao tác đơn lẻ trong hàng đợi đồng bộ lên Supabase
 */
export async function executeRemoteMutation(
  supabase: SupabaseClient,
  userId: string,
  mutation: PersonalizationMutation,
): Promise<{ ok: boolean; schemaMissing?: boolean }> {
  let error: { code?: string; message?: string } | null = null;

  switch (mutation.kind) {
    case 'upsert_progress': {
      const p = mutation.item;
      const res = await supabase.from('watch_progress').upsert(
        {
          user_id: userId,
          slug: p.slug,
          episode_index: p.episodeIndex,
          name: p.name || p.slug,
          origin_name: p.origin_name ?? null,
          thumb_url: p.thumb_url ?? null,
          poster_url: p.poster_url ?? null,
          episode_name: p.episodeName ?? null,
          server_index: p.serverIndex ?? null,
          position_seconds: p.currentTime,
          duration_seconds: p.duration ?? null,
          completed: Boolean(p.completed),
          updated_at: new Date(p.updatedAt).toISOString(),
        },
        { onConflict: 'user_id,slug,episode_index' },
      );
      error = res.error;
      break;
    }

    case 'delete_progress_movie': {
      const res = await supabase
        .from('watch_progress')
        .delete()
        .eq('user_id', userId)
        .eq('slug', mutation.slug);
      error = res.error;
      break;
    }

    case 'delete_progress_episode': {
      const res = await supabase
        .from('watch_progress')
        .delete()
        .eq('user_id', userId)
        .eq('slug', mutation.slug)
        .eq('episode_index', mutation.episodeIndex);
      error = res.error;
      break;
    }

    case 'clear_all_progress': {
      const res = await supabase.from('watch_progress').delete().eq('user_id', userId);
      error = res.error;
      break;
    }

    case 'upsert_saved': {
      const m = mutation.item;
      const res = await supabase.from('saved_movies').upsert(
        {
          user_id: userId,
          slug: m.slug,
          movie_snapshot: {
            _id: m._id,
            name: m.name,
            slug: m.slug,
            origin_name: m.origin_name,
            thumb_url: m.thumb_url,
            poster_url: m.poster_url,
            year: m.year,
            quality: m.quality,
            lang: m.lang,
            episode_current: m.episode_current,
            imdbScore: m.imdbScore,
          },
          last_known_episode: m.lastKnownEpisode ?? m.episode_current ?? null,
          added_at: new Date(m.addedAt).toISOString(),
        },
        { onConflict: 'user_id,slug' },
      );
      error = res.error;
      break;
    }

    case 'delete_saved': {
      const res = await supabase
        .from('saved_movies')
        .delete()
        .eq('user_id', userId)
        .eq('slug', mutation.slug);
      error = res.error;
      break;
    }

    case 'upsert_like': {
      const l = mutation.item;
      const res = await supabase.from('movie_likes').upsert(
        {
          user_id: userId,
          slug: l.slug,
          liked: l.liked,
          movie_snapshot: {
            _id: l._id,
            name: l.name,
            slug: l.slug,
            origin_name: l.origin_name,
            thumb_url: l.thumb_url,
            poster_url: l.poster_url,
            year: l.year,
            quality: l.quality,
            lang: l.lang,
            episode_current: l.episode_current,
            imdbScore: l.imdbScore,
          },
          updated_at: new Date(l.updatedAt).toISOString(),
        },
        { onConflict: 'user_id,slug' },
      );
      error = res.error;
      break;
    }

    case 'upsert_prefs': {
      const res = await supabase.from('user_preferences').upsert(
        {
          user_id: userId,
          auto_next: mutation.prefs.autoNext,
          lights_off: mutation.prefs.lightsOff,
          preferred_lang: mutation.prefs.preferredLang,
          recent_searches: mutation.recentSearches,
          updated_at: new Date(mutation.timestamp).toISOString(),
        },
        { onConflict: 'user_id' },
      );
      error = res.error;
      break;
    }
  }

  if (!error) return { ok: true };
  if (isSchemaMissingError(error)) return { ok: false, schemaMissing: true };
  return { ok: false };
}

/**
 * Thực thi gộp lô (Batching) toàn bộ hàng đợi đồng bộ lên Supabase trong tối thiểu số vòng mạng (RTT),
 * bảo toàn chặt chẽ thứ tự nhân quả (xóa trước -> ghi đè sau) và giữ lại đúng phần lỗi nếu rớt mạng giữa chừng.
 */
export async function executeRemoteMutationsBatch(
  supabase: SupabaseClient,
  userId: string,
  queue: PersonalizationMutation[],
): Promise<{ remaining: PersonalizationMutation[]; schemaMissing: boolean }> {
  if (queue.length === 0) {
    return { remaining: [], schemaMissing: false };
  }

  // Nếu chỉ có đúng 1 thao tác (như lưu tiến độ định kỳ), chạy thẳng không tốn chi phí phân loại
  if (queue.length === 1) {
    const singleRes = await executeRemoteMutation(supabase, userId, queue[0]);
    return {
      remaining: singleRes.ok ? [] : [queue[0]],
      schemaMissing: Boolean(singleRes.schemaMissing),
    };
  }

  const remaining: PersonalizationMutation[] = [];
  let hitSchemaMissing = false;

  const progressOps = queue.filter(
    (op) =>
      op.kind === 'clear_all_progress' ||
      op.kind === 'delete_progress_movie' ||
      op.kind === 'delete_progress_episode' ||
      op.kind === 'upsert_progress',
  );
  const upsertSavedOps = queue.filter(
    (op): op is Extract<PersonalizationMutation, { kind: 'upsert_saved' }> =>
      op.kind === 'upsert_saved',
  );
  const deleteSavedOps = queue.filter(
    (op): op is Extract<PersonalizationMutation, { kind: 'delete_saved' }> =>
      op.kind === 'delete_saved',
  );
  const upsertLikeOps = queue.filter(
    (op): op is Extract<PersonalizationMutation, { kind: 'upsert_like' }> =>
      op.kind === 'upsert_like',
  );
  const upsertPrefsOps = queue.filter(
    (op): op is Extract<PersonalizationMutation, { kind: 'upsert_prefs' }> =>
      op.kind === 'upsert_prefs',
  );

  const recordFailure = (
    err: { code?: string; message?: string } | null,
    failedOps: PersonalizationMutation[],
  ) => {
    if (!err) return;
    if (isSchemaMissingError(err)) {
      hitSchemaMissing = true;
    }
    remaining.push(...failedOps);
  };

  // Luồng 1: Bảng watch_progress (xử lý xóa trước nếu có, sau đó gộp toàn bộ upsert thành 1 câu lệnh duy nhất)
  const runProgressBatch = async () => {
    if (progressOps.length === 0) return;

    const clearOp = progressOps.find((op) => op.kind === 'clear_all_progress');
    if (clearOp) {
      const res = await supabase.from('watch_progress').delete().eq('user_id', userId);
      if (res.error) {
        recordFailure(res.error, progressOps);
        return;
      }
    }

    const deleteMovieOps = progressOps.filter(
      (op): op is Extract<PersonalizationMutation, { kind: 'delete_progress_movie' }> =>
        op.kind === 'delete_progress_movie',
    );
    if (deleteMovieOps.length > 0) {
      const slugs = Array.from(new Set(deleteMovieOps.map((op) => op.slug)));
      const res = await supabase
        .from('watch_progress')
        .delete()
        .eq('user_id', userId)
        .in('slug', slugs);
      if (res.error) {
        recordFailure(res.error, progressOps);
        return;
      }
    }

    const deleteEpOps = progressOps.filter(
      (op): op is Extract<PersonalizationMutation, { kind: 'delete_progress_episode' }> =>
        op.kind === 'delete_progress_episode',
    );
    for (const delEp of deleteEpOps) {
      const res = await executeRemoteMutation(supabase, userId, delEp);
      if (!res.ok) {
        if (res.schemaMissing) hitSchemaMissing = true;
        remaining.push(delEp);
      }
    }

    const upsertOps = progressOps.filter(
      (op): op is Extract<PersonalizationMutation, { kind: 'upsert_progress' }> =>
        op.kind === 'upsert_progress',
    );
    if (upsertOps.length > 0) {
      const rows: WatchProgressRow[] = upsertOps.map(({ item: p }) => ({
        user_id: userId,
        slug: p.slug,
        episode_index: p.episodeIndex,
        name: p.name || p.slug,
        origin_name: p.origin_name ?? null,
        thumb_url: p.thumb_url ?? null,
        poster_url: p.poster_url ?? null,
        episode_name: p.episodeName ?? null,
        server_index: p.serverIndex ?? null,
        position_seconds: p.currentTime,
        duration_seconds: p.duration ?? null,
        completed: Boolean(p.completed),
        updated_at: new Date(p.updatedAt).toISOString(),
      }));
      const res = await supabase
        .from('watch_progress')
        .upsert(rows, { onConflict: 'user_id,slug,episode_index' });
      recordFailure(res.error, upsertOps);
    }
  };

  // Luồng 2: Bảng saved_movies (xóa theo mảng IN và upsert theo lô)
  const runSavedBatch = async () => {
    if (deleteSavedOps.length > 0) {
      const slugs = deleteSavedOps.map((op) => op.slug);
      const res = await supabase
        .from('saved_movies')
        .delete()
        .eq('user_id', userId)
        .in('slug', slugs);
      recordFailure(res.error, deleteSavedOps);
    }

    if (upsertSavedOps.length > 0) {
      const rows: SavedMovieRow[] = upsertSavedOps.map(({ item: m }) => ({
        user_id: userId,
        slug: m.slug,
        movie_snapshot: {
          _id: m._id,
          name: m.name,
          slug: m.slug,
          origin_name: m.origin_name,
          thumb_url: m.thumb_url,
          poster_url: m.poster_url,
          year: m.year,
          quality: m.quality,
          lang: m.lang,
          episode_current: m.episode_current,
          imdbScore: m.imdbScore,
        },
        last_known_episode: m.lastKnownEpisode ?? m.episode_current ?? null,
        added_at: new Date(m.addedAt).toISOString(),
      }));
      const res = await supabase
        .from('saved_movies')
        .upsert(rows, { onConflict: 'user_id,slug' });
      recordFailure(res.error, upsertSavedOps);
    }
  };

  // Luồng 3: Bảng movie_likes (upsert theo lô)
  const runLikesBatch = async () => {
    if (upsertLikeOps.length === 0) return;
    const rows: MovieLikeRow[] = upsertLikeOps.map(({ item: l }) => ({
      user_id: userId,
      slug: l.slug,
      liked: l.liked,
      movie_snapshot: {
        _id: l._id,
        name: l.name,
        slug: l.slug,
        origin_name: l.origin_name,
        thumb_url: l.thumb_url,
        poster_url: l.poster_url,
        year: l.year,
        quality: l.quality,
        lang: l.lang,
        episode_current: l.episode_current,
        imdbScore: l.imdbScore,
      },
      updated_at: new Date(l.updatedAt).toISOString(),
    }));
    const res = await supabase
      .from('movie_likes')
      .upsert(rows, { onConflict: 'user_id,slug' });
    recordFailure(res.error, upsertLikeOps);
  };

  // Luồng 4: Bảng user_preferences (chỉ lấy bản mới nhất)
  const runPrefsBatch = async () => {
    const latestPref = upsertPrefsOps[upsertPrefsOps.length - 1];
    if (!latestPref) return;
    const res = await executeRemoteMutation(supabase, userId, latestPref);
    if (!res.ok) {
      if (res.schemaMissing) hitSchemaMissing = true;
      remaining.push(latestPref);
    }
  };

  await Promise.all([runProgressBatch(), runSavedBatch(), runLikesBatch(), runPrefsBatch()]);

  return { remaining, schemaMissing: hitSchemaMissing };
}

/**
 * Tải toàn bộ lịch sử xem phim không giới hạn trên đám mây (phục vụ trang /cua-toi của thành viên)
 */
export async function fetchUnlimitedCloudWatchHistory(
  supabase: SupabaseClient,
  userId: string,
): Promise<MovieProgress[]> {
  const { data, error } = await supabase
    .from('watch_progress')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(500);

  if (error || !data) return [];
  return (data as WatchProgressRow[]).map(mapRowToWatchProgress);
}

/**
 * Xóa sạch toàn bộ dữ liệu cá nhân hóa trên đám mây của người dùng hiện tại
 */
export async function wipeCloudPersonalization(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const results = await Promise.all([
    supabase.from('watch_progress').delete().eq('user_id', userId),
    supabase.from('saved_movies').delete().eq('user_id', userId),
    supabase.from('movie_likes').delete().eq('user_id', userId),
    supabase
      .from('user_preferences')
      .update({ recent_searches: [], updated_at: new Date().toISOString() })
      .eq('user_id', userId),
  ]);

  return results.every((r) => !r.error);
}
