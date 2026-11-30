'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Film,
  FolderHeart,
  Globe,
  Loader2,
  Lock,
  Share2,
  X,
} from 'lucide-react';
import type { CollectionItem, MovieCollection } from '@/types/supabase';
import {
  fetchCollectionWithItems,
  snapshotToMovie,
  toggleMovieInCollection,
  updateMovieCollection,
} from '@/lib/services/community';
import { useAuth } from '@/hooks/useAuth';
import UserAvatar from '@/components/auth/UserAvatar';
import MovieCard from '@/components/common/MovieCard';

interface CollectionDetailViewProps {
  collectionId: string;
}

/**
 * Trang xem chi tiết một Bộ sưu tập (Playlist) — hỗ trợ cả chủ sở hữu chỉnh sửa lẫn người xem qua liên kết chia sẻ công khai
 */
export default function CollectionDetailView({ collectionId }: CollectionDetailViewProps) {
  const { user } = useAuth();

  const [collection, setCollection] = useState<MovieCollection | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [ownerName, setOwnerName] = useState('Thành viên PHIMHAY');
  const [ownerAvatar, setOwnerAvatar] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    const res = await fetchCollectionWithItems(collectionId);
    setCollection(res.collection);
    setItems(res.items);
    setOwnerName(res.ownerName);
    setOwnerAvatar(res.ownerAvatar);
    setIsLoading(false);
  }, [collectionId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const isOwner = Boolean(user && collection && user.id === collection.user_id);

  /**
   * Chuyển đổi nhanh trạng thái Công khai / Riêng tư cho chủ sở hữu bộ sưu tập
   */
  const handleTogglePublic = async () => {
    if (!collection || !isOwner) return;
    const nextPublic = !collection.is_public;
    const ok = await updateMovieCollection(collection.id, { is_public: nextPublic });
    if (ok) {
      setCollection({ ...collection, is_public: nextPublic });
    }
  };

  /**
   * Sao chép liên kết chia sẻ bộ sưu tập vào clipboard
   */
  const handleShareLink = async () => {
    if (!collection) return;
    const url = `${window.location.origin}/bo-suu-tap/${collection.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt('Sao chép liên kết bộ sưu tập:', url);
    }
  };

  /**
   * Gỡ một bộ phim khỏi bộ sưu tập (chỉ chủ sở hữu)
   */
  const handleRemoveItem = async (item: CollectionItem) => {
    if (!collection || !isOwner) return;
    const ok = await toggleMovieInCollection(
      collection.id,
      snapshotToMovie(item.movie_snapshot),
      false,
    );
    if (ok) {
      setItems((prev) => prev.filter((x) => x.slug !== item.slug));
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-[1600px] items-center justify-center px-4 pt-24">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#E50914]" />
        <span className="text-sm text-[#9A9AA8]">Đang mở bộ sưu tập...</span>
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-32 pb-20 text-center">
        <FolderHeart className="mx-auto mb-3 h-12 w-12 text-[#9A9AA8]" />
        <h1 className="font-display text-2xl font-bold tracking-wide text-white uppercase">
          Không tìm thấy bộ sưu tập
        </h1>
        <p className="mt-2 text-sm text-[#9A9AA8]">
          Bộ sưu tập này đang ở chế độ riêng tư hoặc không còn tồn tại.
        </p>
        <Link
          href="/cua-toi?tab=bo-suu-tap"
          className="mt-6 inline-flex rounded-xl bg-[#E50914] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#f40612]"
        >
          Về Thư viện của tôi
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-[80vh] max-w-[1600px] px-4 pt-20 pb-16 md:px-8 md:pt-24 xl:px-12">
      <Link
        href="/cua-toi?tab=bo-suu-tap"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A9AA8] transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay lại Bộ sưu tập
      </Link>

      <div className="mt-4 mb-8 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#14141A] p-6 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E50914]/15 px-2.5 py-0.5 font-semibold text-[#ffb4aa]">
              Playlist điện ảnh
            </span>
            <span className="inline-flex items-center gap-1 text-[#9A9AA8]">
              {collection.is_public ? (
                <>
                  <Globe className="h-3.5 w-3.5 text-emerald-400" />
                  Công khai
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Riêng tư
                </>
              )}
            </span>
          </div>

          <h1 className="font-display mt-2 text-3xl font-bold tracking-wide text-white uppercase md:text-4xl">
            {collection.name}
          </h1>
          {collection.description && (
            <p className="mt-1.5 max-w-2xl text-sm text-[#9A9AA8]">{collection.description}</p>
          )}

          <div className="mt-3 flex items-center gap-2 text-xs text-[#9A9AA8]">
            <UserAvatar name={ownerName} avatarUrl={ownerAvatar} size="xs" />
            <span>Tạo bởi {ownerName}</span>
            <span>· {items.length} bộ phim</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <button
              type="button"
              onClick={handleTogglePublic}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/12"
            >
              {collection.is_public ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Đặt thành Riêng tư
                </>
              ) : (
                <>
                  <Globe className="h-3.5 w-3.5 text-emerald-400" />
                  Bật chia sẻ Công khai
                </>
              )}
            </button>
          )}

          {collection.is_public && (
            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>{copied ? 'Đã chép link chia sẻ' : 'Chia sẻ Playlist'}</span>
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#14141A] px-6 py-16 text-center">
          <Film className="mx-auto mb-3 h-10 w-10 text-[#9A9AA8]" />
          <p className="text-sm font-semibold text-white">Bộ sưu tập chưa có bộ phim nào</p>
          <p className="mt-1 text-xs text-[#9A9AA8]">
            Mở bất kỳ trang phim nào và nhấn nút &ldquo;Bộ sưu tập&rdquo; để thêm phim vào đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((item) => (
            <div key={item.slug} className="group/item relative">
              <MovieCard movie={snapshotToMovie(item.movie_snapshot)} variant="poster" />
              {isOwner && (
                <button
                  type="button"
                  onClick={() => void handleRemoveItem(item)}
                  aria-label={`Gỡ ${item.movie_snapshot.name} khỏi bộ sưu tập`}
                  title="Gỡ khỏi bộ sưu tập"
                  className="absolute top-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/80 text-white opacity-90 transition hover:bg-[#E50914] md:opacity-0 md:group-hover/item:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
