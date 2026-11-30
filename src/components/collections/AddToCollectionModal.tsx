'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Check,
  FolderHeart,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Plus,
  X,
} from 'lucide-react';
import type { Movie } from '@/types';
import type { MovieCollection } from '@/types/supabase';
import { buildAuthHref } from '@/lib/auth/redirect';
import {
  createMovieCollection,
  fetchCollectionIdsContainingMovie,
  fetchUserCollections,
  toggleMovieInCollection,
} from '@/lib/services/community';
import { useAuth } from '@/hooks/useAuth';

interface AddToCollectionModalProps {
  movie: Movie;
  onClose: () => void;
}

/**
 * Hộp thoại thêm nhanh một bộ phim vào các Bộ sưu tập (Playlist) cá nhân hoặc tạo mới ngay tại chỗ
 */
export default function AddToCollectionModal({
  movie,
  onClose,
}: AddToCollectionModalProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  const [collections, setCollections] = useState<MovieCollection[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [newName, setNewName] = useState('');
  const [newIsPublic, setNewIsPublic] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      const { collections: cols, schemaMissing: missing } = await fetchUserCollections(user.id);
      if (cancelled) return;
      setCollections(cols);
      setSchemaMissing(missing);

      if (cols.length > 0) {
        const memberSet = await fetchCollectionIdsContainingMovie(
          cols.map((c) => c.id),
          movie.slug,
        );
        if (!cancelled) setSelectedIds(memberSet);
      }
      setIsLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [movie.slug, user]);

  /**
   * Bật/tắt sự có mặt của phim hiện tại trong một bộ sưu tập
   */
  const handleToggleCollection = async (collectionId: string) => {
    const currentlyIn = selectedIds.has(collectionId);
    const nextIn = !currentlyIn;

    setSelectedIds((prev) => {
      const copy = new Set(prev);
      if (nextIn) copy.add(collectionId);
      else copy.delete(collectionId);
      return copy;
    });

    const ok = await toggleMovieInCollection(collectionId, movie, nextIn);
    if (!ok) {
      setErrorMsg('Không thể cập nhật bộ sưu tập lúc này.');
    }
  };

  /**
   * Tạo bộ sưu tập mới và tự động thêm bộ phim hiện tại vào đó
   */
  const handleCreateAndAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !newName.trim()) return;

    setIsCreating(true);
    setErrorMsg(null);
    const { collection, error } = await createMovieCollection(user.id, {
      name: newName,
      isPublic: newIsPublic,
    });

    if (!collection) {
      setErrorMsg(error || 'Không thể tạo bộ sưu tập.');
      setIsCreating(false);
      return;
    }

    await toggleMovieInCollection(collection.id, movie, true);
    setCollections((prev) => [{ ...collection, item_count: 1 }, ...prev]);
    setSelectedIds((prev) => new Set(prev).add(collection.id));
    setNewName('');
    setIsCreating(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lưu vào bộ sưu tập"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#14141A] p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[#E50914] uppercase">
              Playlist cá nhân
            </p>
            <h3 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Thêm vào bộ sưu tập
            </h3>
            <p className="mt-0.5 line-clamp-1 text-xs text-[#9A9AA8]">{movie.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-lg p-1 text-[#9A9AA8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!user ? (
          <div className="rounded-xl border border-white/10 bg-[#0A0A0D] p-5 text-center">
            <FolderHeart className="mx-auto mb-2.5 h-9 w-9 text-[#E50914]" />
            <p className="text-sm font-semibold text-white">
              Đăng nhập để tạo Bộ sưu tập riêng
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#9A9AA8]">
              Phân loại phim theo từng chủ đề yêu thích và bật chia sẻ liên kết Playlist công khai
              cho bạn bè.
            </p>
            <Link
              href={buildAuthHref('/dang-nhap', pathname)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#f40612]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Đăng nhập ngay</span>
            </Link>
          </div>
        ) : schemaMissing ? (
          <p className="rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 p-4 text-xs leading-relaxed text-[#F5C518]">
            Cơ sở dữ liệu chưa có bảng <code>collections</code>. Hãy chạy tệp{' '}
            <code>supabase/migrations/0001_auth_personalization.sql</code> trong Supabase SQL Editor
            để mở khóa Bộ sưu tập.
          </p>
        ) : (
          <>
            {errorMsg && (
              <p className="mb-3 rounded-lg border border-[#E50914]/40 bg-[#E50914]/12 px-3 py-2 text-xs text-[#ffb4aa]">
                {errorMsg}
              </p>
            )}

            {isLoading ? (
              <div className="flex items-center justify-center py-8 text-xs text-[#9A9AA8]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E50914]" />
                Đang tải bộ sưu tập...
              </div>
            ) : collections.length === 0 ? (
              <p className="mb-4 rounded-xl border border-white/10 bg-[#0A0A0D] p-3.5 text-center text-xs text-[#9A9AA8]">
                Bạn chưa có bộ sưu tập nào. Hãy tạo bộ sưu tập đầu tiên bên dưới!
              </p>
            ) : (
              <div className="mb-4 max-h-52 space-y-2 overflow-y-auto pr-1">
                {collections.map((col) => {
                  const checked = selectedIds.has(col.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => void handleToggleCollection(col.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                        checked
                          ? 'border-[#E50914]/60 bg-[#E50914]/15 text-white'
                          : 'border-white/10 bg-[#0A0A0D] text-[#F2F2F5] hover:border-white/25'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{col.name}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#9A9AA8]">
                          {col.is_public ? (
                            <>
                              <Globe className="h-3 w-3 text-emerald-400" />
                              Công khai
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" />
                              Riêng tư
                            </>
                          )}
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[#E50914] bg-[#E50914] text-white'
                            : 'border-white/20 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleCreateAndAdd} className="border-t border-white/10 pt-4">
              <p className="mb-2 text-xs font-semibold text-white">Tạo bộ sưu tập mới</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="VD: Cày cuối tuần, Sci-Fi đỉnh..."
                  className="min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0A0A0D] px-3 py-2 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isCreating || !newName.trim()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#E50914] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#f40612] disabled:opacity-50"
                >
                  {isCreating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>Tạo</span>
                </button>
              </div>
              <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-[#9A9AA8]">
                <input
                  type="checkbox"
                  checked={newIsPublic}
                  onChange={(e) => setNewIsPublic(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#E50914]"
                />
                <span>Cho phép chia sẻ công khai bằng đường dẫn</span>
              </label>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
