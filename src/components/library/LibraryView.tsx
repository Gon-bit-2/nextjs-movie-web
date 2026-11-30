'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BellRing,
  Bookmark,
  CheckCircle2,
  Cloud,
  Download,
  Film,
  FolderHeart,
  Heart,
  History,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Movie, MovieInteraction, MovieProgress, SavedMovie } from '@/types';
import { checkSavedMoviesNewEpisodesAction } from '@/app/actions/movie';
import { getImageUrl } from '@/lib/services/movie';
import { loadBrowserSupabaseClient } from '@/lib/supabase/lazy-client';
import { applyBackup, exportBackup, parseBackup } from '@/lib/storage/backup';
import { mergeWatchProgressList } from '@/lib/storage/merge';
import { syncWithCloudNow, useSyncStatus } from '@/lib/sync/engine';
import { useAuth } from '@/hooks/useAuth';
import { usePersonalization } from '@/hooks/usePersonalization';
import ImageWithFallback from '@/components/common/ImageWithFallback';
import MovieCard from '@/components/common/MovieCard';
import CollectionsTab from './CollectionsTab';

type LibraryTab = 'dang-xem' | 'da-luu' | 'da-thich' | 'bo-suu-tap';
type WatchFilter = 'all' | 'in-progress' | 'completed';

/**
 * Chuyển mục đã lưu sang kiểu Movie để tái sử dụng MovieCard
 */
function savedToMovie(movie: SavedMovie, latestEpisodeOverride?: string): Movie {
  return {
    _id: movie._id,
    name: movie.name,
    slug: movie.slug,
    origin_name: movie.origin_name ?? '',
    thumb_url: movie.thumb_url ?? '',
    poster_url: movie.poster_url ?? '',
    year: movie.year ?? 0,
    quality: movie.quality,
    lang: movie.lang,
    episode_current: latestEpisodeOverride ?? movie.episode_current,
    imdb: movie.imdbScore
      ? { id: '', vote_average: movie.imdbScore, vote_count: 0 }
      : undefined,
  };
}

/**
 * Chuyển mục đã thích có đủ metadata sang kiểu Movie để hiển thị dạng thẻ poster
 */
function likedToMovie(item: MovieInteraction): Movie | null {
  if (!item.name) return null;
  return {
    _id: item._id ?? item.slug,
    name: item.name,
    slug: item.slug,
    origin_name: item.origin_name ?? '',
    thumb_url: item.thumb_url ?? '',
    poster_url: item.poster_url ?? '',
    year: item.year ?? 0,
    quality: item.quality,
    lang: item.lang,
    episode_current: item.episode_current,
    imdb: item.imdbScore ? { id: '', vote_average: item.imdbScore, vote_count: 0 } : undefined,
  };
}

/**
 * Tính phần trăm tiến độ đã xem của một tập phim
 */
function getProgressPercent(progress: MovieProgress): number {
  if (!progress.duration || progress.duration <= 0) return 0;
  return Math.min(100, Math.max(0, (progress.currentTime / progress.duration) * 100));
}

/**
 * Tạo nhãn thời lượng còn lại cho thẻ đang xem
 */
function getRemainingLabel(progress: MovieProgress): string {
  if (progress.completed) return 'Đã xem xong';
  if (!progress.duration || progress.duration <= progress.currentTime) return '';
  const minsLeft = Math.max(1, Math.round((progress.duration - progress.currentTime) / 60));
  return `còn ${minsLeft} phút`;
}

/**
 * Giao diện Thư viện cá nhân (/cua-toi): Đang xem (không giới hạn trên Cloud) / Đã lưu (báo Tập mới) / Đã thích / Bộ sưu tập
 */
export default function LibraryView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { user, displayName } = useAuth();
  const syncStatus = useSyncStatus();

  const {
    watchProgress,
    myList,
    likes,
    removeProgress,
    clearAllProgress,
    removeSaved,
    acknowledgeEpisode,
    toggleLike,
  } = usePersonalization();

  const [cloudHistory, setCloudHistory] = useState<MovieProgress[]>([]);
  const [newEpisodeMap, setNewEpisodeMap] = useState<Record<string, string>>({});
  const [filterKeyword, setFilterKeyword] = useState('');
  const [watchFilter, setWatchFilter] = useState<WatchFilter>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const rawTab = searchParams.get('tab');
  const activeTab: LibraryTab =
    rawTab === 'da-luu' || rawTab === 'da-thich' || rawTab === 'bo-suu-tap'
      ? rawTab
      : 'dang-xem';

  // Khi đã đăng nhập, tải thêm lịch sử không giới hạn từ Cloud (vượt trần 36 mục localStorage)
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;

    const loadCloud = async () => {
      const [supabase, remote] = await Promise.all([
        loadBrowserSupabaseClient(),
        import('@/lib/sync/remote'),
      ]);
      if (!supabase) return;
      const full = await remote.fetchUnlimitedCloudWatchHistory(supabase, user.id);
      if (!cancelled) {
        setCloudHistory(full);
      }
    };

    void loadCloud();
    return () => {
      cancelled = true;
    };
  }, [syncStatus.lastSyncedAt, user]);

  const savedCandidatesSignature = useMemo(
    () =>
      myList
        .slice(0, 12)
        .map((m) => `${m.slug}:${m.lastKnownEpisode ?? m.episode_current ?? ''}`)
        .join('|'),
    [myList],
  );

  // Kiểm tra tập mới có bộ nhớ đệm phiên 15 phút & nhường luồng chính lúc khởi tạo trang /cua-toi
  useEffect(() => {
    if (!savedCandidatesSignature) return undefined;
    let cancelled = false;
    const cacheKey = 'movie-app:ep-updates-cache:v1';
    const ttlMs = 15 * 60 * 1000;

    const checkUpdates = async () => {
      try {
        const cachedRaw = window.sessionStorage.getItem(cacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            sig: string;
            ts: number;
            updates: Record<string, string>;
          };
          if (cached.sig === savedCandidatesSignature && Date.now() - cached.ts < ttlMs) {
            if (!cancelled) {
              setNewEpisodeMap(cached.updates);
            }
            return;
          }
        }
      } catch {
        // Bỏ qua nếu sessionStorage bị hạn chế
      }

      const payload = savedCandidatesSignature.split('|').map((entry) => {
        const [slug, ...rest] = entry.split(':');
        return { slug, knownEpisode: rest.join(':') || undefined };
      });
      const updates = await checkSavedMoviesNewEpisodesAction(payload);
      if (!cancelled) {
        setNewEpisodeMap(updates);
        try {
          window.sessionStorage.setItem(
            cacheKey,
            JSON.stringify({ sig: savedCandidatesSignature, ts: Date.now(), updates }),
          );
        } catch {
          // Bỏ qua lỗi quota sessionStorage
        }
      }
    };

    const timer = window.setTimeout(() => {
      void checkUpdates();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [savedCandidatesSignature]);

  // Hợp nhất lịch sử cục bộ và lịch sử không giới hạn từ đám mây
  const combinedWatchProgress = useMemo(
    () => mergeWatchProgressList(watchProgress, user ? cloudHistory : [], Infinity),
    [cloudHistory, user, watchProgress],
  );

  // Gom lịch sử theo từng phim, giữ tập gần nhất
  const uniqueWatching = useMemo(() => {
    const result: MovieProgress[] = [];
    const seenSlugs = new Set<string>();
    for (const item of combinedWatchProgress) {
      if (!seenSlugs.has(item.slug)) {
        seenSlugs.add(item.slug);
        result.push(item);
      }
    }
    return result;
  }, [combinedWatchProgress]);

  const likedItems = useMemo(() => likes.filter((item) => item.liked), [likes]);
  const newEpisodeCount = Object.keys(newEpisodeMap).length;
  const cleanQuery = filterKeyword.trim().toLowerCase();

  const filteredWatching = uniqueWatching.filter((item) => {
    if (watchFilter === 'in-progress' && item.completed) return false;
    if (watchFilter === 'completed' && !item.completed) return false;
    if (!cleanQuery) return true;
    return (
      item.name.toLowerCase().includes(cleanQuery) ||
      (item.origin_name || '').toLowerCase().includes(cleanQuery)
    );
  });

  const filteredSaved = myList.filter((movie) => {
    if (!cleanQuery) return true;
    return (
      movie.name.toLowerCase().includes(cleanQuery) ||
      (movie.origin_name || '').toLowerCase().includes(cleanQuery)
    );
  });

  const filteredLikes = likedItems.filter((item) => {
    if (!cleanQuery) return true;
    return (
      (item.name || item.slug).toLowerCase().includes(cleanQuery) ||
      (item.origin_name || '').toLowerCase().includes(cleanQuery)
    );
  });

  /**
   * Đổi tab và đồng bộ lên URL ?tab= để giữ trạng thái khi tải lại trang
   */
  const switchTab = (nextTab: LibraryTab) => {
    router.replace(`/cua-toi?tab=${nextTab}`, { scroll: false });
  };

  /**
   * Xuất toàn bộ dữ liệu cá nhân ra tệp JSON tải về máy
   */
  const handleExport = () => {
    const data = exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `phimhay-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setFeedback({
      type: 'success',
      message: 'Đã xuất tệp sao lưu thành công.',
    });
  };

  /**
   * Đọc tệp JSON người dùng chọn, kiểm tra hợp lệ, gộp vào dữ liệu hiện có và tự đồng bộ lên mây
   */
  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const backup = parseBackup(text);
      const summary = applyBackup(backup, 'merge');
      if (user) {
        void syncWithCloudNow({ pushMerged: true });
      }
      setFeedback({
        type: 'success',
        message: `Đã khôi phục: ${summary.watchCount} đang xem · ${summary.savedCount} đã lưu · ${summary.likedCount} đã thích.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Không thể đọc tệp sao lưu.',
      });
    }
  };

  const tabs: {
    key: LibraryTab;
    label: string;
    count?: number;
    badge?: number;
    icon: typeof History;
  }[] = [
    { key: 'dang-xem', label: 'Đang xem', count: uniqueWatching.length, icon: History },
    {
      key: 'da-luu',
      label: 'Đã lưu',
      count: myList.length,
      badge: newEpisodeCount,
      icon: Bookmark,
    },
    { key: 'da-thich', label: 'Đã thích', count: likedItems.length, icon: Heart },
    { key: 'bo-suu-tap', label: 'Bộ sưu tập', icon: FolderHeart },
  ];

  return (
    <div className="mx-auto min-h-[80vh] max-w-[1600px] px-4 pt-20 pb-16 md:px-8 md:pt-24 xl:px-12">
      {/* Banner trạng thái Đám mây cho thành viên hoặc lời mời đồng bộ cho khách */}
      {!user ? (
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#E50914]/30 bg-linear-to-r from-[#E50914]/15 via-[#14141A] to-[#14141A] p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E50914]/20 text-[#E50914]">
              <Cloud className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">
                Dữ liệu hiện chỉ lưu tạm trên trình duyệt này
              </p>
              <p className="mt-0.5 text-xs text-[#9A9AA8]">
                Đăng nhập miễn phí để tự động gộp và đồng bộ tiến độ xem trên mọi thiết bị, mở khóa
                lịch sử không giới hạn & Bộ sưu tập chia sẻ.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/dang-nhap?next=/cua-toi"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Đăng nhập đồng bộ</span>
            </Link>
            <Link
              href="/dang-ky?next=/cua-toi"
              className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/12"
            >
              Đăng ký
            </Link>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#14141A] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 text-[#9A9AA8]">
            {syncStatus.state === 'syncing' ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#F5C518]" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            <span>
              Xin chào <strong className="text-white">{displayName}</strong> ·{' '}
              {syncStatus.state === 'schema_missing'
                ? 'Đang lưu trên máy (chạy 0001_auth_personalization.sql để bật Cloud)'
                : syncStatus.state === 'syncing'
                  ? 'Đang đồng bộ đám mây...'
                  : 'Thư viện đang đồng bộ hai chiều với đám mây'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void syncWithCloudNow({ pushMerged: true })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/5 px-3 py-1.5 font-semibold text-white transition hover:bg-white/12"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Đồng bộ ngay</span>
          </button>
        </div>
      )}

      {/* Đầu trang + nút Xuất/Nhập sao lưu */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#E50914] uppercase">
            Cá nhân hóa
          </p>
          <h1 className="font-display text-3xl font-bold tracking-wide text-white uppercase md:text-4xl">
            Thư viện của tôi
          </h1>
          <p className="mt-1 text-xs text-[#9A9AA8]">
            {uniqueWatching.length} đang xem · {myList.length} đã lưu · {likedItems.length} đã thích
            {newEpisodeCount > 0 ? ` · ${newEpisodeCount} phim có tập mới` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== 'bo-suu-tap' && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9AA8]" />
              <input
                type="search"
                value={filterKeyword}
                onChange={(e) => setFilterKeyword(e.target.value)}
                placeholder="Lọc nhanh trong thư viện..."
                className="w-48 rounded-lg border border-white/15 bg-[#14141A] py-2 pr-3 pl-8 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none sm:w-56"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#14141A] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-[#1E1E26]"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#14141A] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-[#1E1E26]"
          >
            <Upload className="h-3.5 w-3.5" />
            Nhập sao lưu
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Thông báo kết quả xuất/nhập */}
      {feedback && (
        <div
          role="status"
          className={`mb-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-[#E50914]/40 bg-[#E50914]/15 text-[#ffb4aa]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="rounded p-1 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Thanh chuyển tab */}
      <div
        role="tablist"
        aria-label="Phân mục thư viện cá nhân"
        className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/10"
      >
        <div className="no-scrollbar flex gap-5 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => switchTab(tab.key)}
                className={`relative inline-flex shrink-0 items-center gap-2 pb-3 text-sm font-semibold transition ${
                  isActive ? 'text-white' : 'text-[#9A9AA8] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">
                    {tab.count}
                  </span>
                )}
                {Boolean(tab.badge && tab.badge > 0) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E50914] px-2 py-0.5 text-[10px] font-bold text-white">
                    <BellRing className="h-2.5 w-2.5" />
                    +{tab.badge} mới
                  </span>
                )}
                {isActive && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-[#E50914]" />
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'dang-xem' && uniqueWatching.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#14141A] p-0.5 text-[11px]">
              {(
                [
                  ['all', 'Tất cả'],
                  ['in-progress', 'Đang xem dở'],
                  ['completed', 'Đã xong'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setWatchFilter(key)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    watchFilter === key
                      ? 'bg-[#E50914] text-white'
                      : 'text-[#9A9AA8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-[#9A9AA8] transition hover:border-[#E50914]/50 hover:text-[#ffb4aa]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa toàn bộ lịch sử
            </button>
          </div>
        )}
      </div>

      {/* Tab Đang xem */}
      {activeTab === 'dang-xem' &&
        (filteredWatching.length === 0 ? (
          <EmptyState
            title={
              uniqueWatching.length === 0
                ? 'Bạn chưa xem bộ phim nào gần đây'
                : 'Không có mục nào khớp bộ lọc hiện tại'
            }
            description="Tiến độ xem phim của bạn sẽ tự động lưu lại tại đây để tiếp tục bất cứ lúc nào."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredWatching.map((progress) => {
              const remaining = getRemainingLabel(progress);
              const watchHref = `/xem-phim/${progress.slug}?tap=${progress.episodeIndex + 1}${
                progress.serverIndex !== undefined ? `&server=${progress.serverIndex + 1}` : ''
              }`;

              return (
                <article
                  key={`${progress.slug}-${progress.episodeIndex}`}
                  className="group relative overflow-hidden rounded-[10px] border border-white/10 bg-[#14141A] transition hover:border-white/25"
                >
                  <Link href={watchHref} className="block">
                    <div className="relative aspect-video bg-[#0A0A0D]">
                      <ImageWithFallback
                        src={getImageUrl(progress.thumb_url || progress.poster_url)}
                        alt={progress.name}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-linear-to-t from-[#0A0A0D]/90 via-black/15 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E50914]/90 text-white shadow-lg transition group-hover:scale-110">
                          <Play className="ml-0.5 h-5 w-5 fill-white" />
                        </span>
                      </div>
                    </div>
                    <div className="h-1 bg-white/15">
                      <div
                        className="h-full bg-[#E50914]"
                        style={{ width: `${getProgressPercent(progress)}%` }}
                      />
                    </div>
                    <div className="p-3.5">
                      <h2 className="line-clamp-1 text-sm font-semibold text-white">
                        {progress.name || progress.slug}
                      </h2>
                      <p className="mt-1 line-clamp-1 text-xs text-[#9A9AA8]">
                        {progress.episodeName || `Tập ${progress.episodeIndex + 1}`}
                        {remaining ? ` · ${remaining}` : ''}
                      </p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      removeProgress(progress.slug);
                      setCloudHistory((prev) => prev.filter((p) => p.slug !== progress.slug));
                    }}
                    aria-label={`Xóa ${progress.name} khỏi lịch sử`}
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white transition hover:bg-[#E50914]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </article>
              );
            })}
          </div>
        ))}

      {/* Tab Đã lưu (kèm huy hiệu Tập mới tự động) */}
      {activeTab === 'da-luu' &&
        (filteredSaved.length === 0 ? (
          <EmptyState
            title="Danh sách lưu của bạn đang trống"
            description="Nhấn nút + Danh sách trên phim bạn thích để lưu lại xem sau và tự động nhận báo tập mới."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filteredSaved.map((movie) => {
              const latestEp = newEpisodeMap[movie.slug];
              return (
                <div key={movie.slug} className="group/item relative">
                  <MovieCard movie={savedToMovie(movie, latestEp)} variant="poster" />

                  {latestEp && (
                    <button
                      type="button"
                      onClick={() => {
                        acknowledgeEpisode(movie.slug, latestEp);
                        setNewEpisodeMap((prev) => {
                          const next = { ...prev };
                          delete next[movie.slug];
                          return next;
                        });
                      }}
                      title="Đánh dấu đã biết tập mới"
                      className="absolute top-2 left-2 z-20 inline-flex items-center gap-1 rounded-full bg-[#E50914] px-2.5 py-1 text-[10px] font-bold text-white shadow-lg shadow-[#E50914]/40"
                    >
                      <BellRing className="h-3 w-3" />
                      <span>Mới: {latestEp}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => removeSaved(movie.slug)}
                    aria-label={`Bỏ lưu ${movie.name}`}
                    title="Bỏ khỏi danh sách"
                    className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-white opacity-90 transition hover:bg-[#E50914] md:opacity-0 md:group-hover/item:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {/* Tab Đã thích */}
      {activeTab === 'da-thich' &&
        (filteredLikes.length === 0 ? (
          <EmptyState
            title="Chưa có phim yêu thích"
            description="Thả tim những bộ phim ấn tượng để dễ tìm lại về sau."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filteredLikes.map((item) => {
              const movie = likedToMovie(item);
              if (movie) {
                return (
                  <div key={item.slug} className="group/item relative">
                    <MovieCard movie={movie} variant="poster" />
                    <button
                      type="button"
                      onClick={() => toggleLike(item.slug)}
                      aria-label={`Bỏ thích ${movie.name}`}
                      title="Bỏ thích"
                      className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-white opacity-90 transition hover:bg-[#E50914] md:opacity-0 md:group-hover/item:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={item.slug}
                  className="relative flex aspect-[2/3] flex-col items-center justify-center rounded-[10px] border border-white/10 bg-[#14141A] p-4 text-center"
                >
                  <Heart className="mb-2 h-6 w-6 fill-[#E50914] text-[#E50914]" />
                  <Link
                    href={`/phim/${item.slug}`}
                    className="line-clamp-2 text-sm font-semibold text-white hover:text-[#E50914]"
                  >
                    {item.slug.replace(/-/g, ' ')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => toggleLike(item.slug)}
                    aria-label="Bỏ thích phim này"
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white hover:bg-[#E50914]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ))}

      {/* Tab Bộ sưu tập cá nhân */}
      {activeTab === 'bo-suu-tap' && <CollectionsTab />}

      {/* Hộp thoại xác nhận xóa toàn bộ lịch sử */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa toàn bộ lịch sử xem"
          onClick={() => setConfirmClearOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#14141A] p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Xóa toàn bộ lịch sử?
            </h3>
            <p className="mt-2 text-sm text-[#9A9AA8]">
              Mọi tiến độ xem đang lưu trên trình duyệt {user ? 'và trên đám mây ' : ''}sẽ bị xóa.
              Danh sách đã lưu và yêu thích vẫn được giữ nguyên.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAllProgress();
                  setCloudHistory([]);
                  setConfirmClearOpen(false);
                }}
                className="rounded-lg bg-[#E50914] px-4 py-2 text-xs font-semibold text-white hover:bg-[#f40612]"
              >
                Xóa lịch sử
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Khối trạng thái trống dùng chung cho các tab trong trang Thư viện của tôi
 */
function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#14141A] px-6 py-16 text-center">
      <Film className="mx-auto mb-3 h-10 w-10 text-[#9A9AA8]" />
      <h2 className="text-base font-semibold text-white">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[#9A9AA8]">{description}</p>
      <Link
        href="/danh-sach/phim-moi"
        className="mt-5 inline-flex rounded-lg bg-[#E50914] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#f40612]"
      >
        Khám phá phim mới →
      </Link>
    </div>
  );
}
