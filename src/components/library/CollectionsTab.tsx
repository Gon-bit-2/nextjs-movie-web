'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  FolderHeart,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import type { MovieCollection } from '@/types/supabase';
import { getImageUrl } from '@/lib/services/movie';
import {
  createMovieCollection,
  deleteMovieCollection,
  fetchUserCollections,
} from '@/lib/services/community';
import { useAuth } from '@/hooks/useAuth';
import ImageWithFallback from '@/components/common/ImageWithFallback';

/**
 * Phân mục Quản lý Bộ sưu tập cá nhân (Playlists) bên trong trang /cua-toi
 */
export default function CollectionsTab() {
  const { user } = useAuth();
  const [collections, setCollections] = useState<MovieCollection[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    const res = await fetchUserCollections(user.id);
    setCollections(res.collections);
    setSchemaMissing(res.schemaMissing);
    setIsLoading(false);
  }, [user]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (!user) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#14141A] px-6 py-14 text-center">
        <FolderHeart className="mx-auto mb-3 h-10 w-10 text-[#E50914]" />
        <h2 className="text-base font-semibold text-white">
          Bộ sưu tập & Playlist chia sẻ dành cho thành viên
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#9A9AA8]">
          Đăng nhập để tạo không giới hạn các bộ sưu tập theo chủ đề và gửi đường dẫn chia sẻ cho bạn
          bè.
        </p>
        <Link
          href="/dang-nhap?next=/cua-toi?tab=bo-suu-tap"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#f40612]"
        >
          <LogIn className="h-3.5 w-3.5" />
          <span>Đăng nhập mở khóa ngay</span>
        </Link>
      </div>
    );
  }

  if (schemaMissing) {
    return (
      <div className="rounded-2xl border border-[#F5C518]/35 bg-[#F5C518]/10 p-6 text-xs leading-relaxed text-[#F5C518]">
        Chưa khởi tạo bảng <code>collections</code> trên Supabase. Hãy mở Supabase Dashboard → SQL
        Editor và chạy file <code>supabase/migrations/0001_auth_personalization.sql</code>.
      </div>
    );
  }

  /**
   * Xử lý tạo bộ sưu tập mới
   */
  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setIsCreating(true);
    setErrorMsg(null);

    const { collection, error } = await createMovieCollection(user.id, {
      name,
      description,
      isPublic,
    });

    if (!collection) {
      setErrorMsg(error || 'Không thể tạo bộ sưu tập.');
      setIsCreating(false);
      return;
    }

    setCollections((prev) => [collection, ...prev]);
    setName('');
    setDescription('');
    setIsPublic(false);
    setIsCreating(false);
  };

  /**
   * Xóa một bộ sưu tập khỏi danh sách
   */
  const handleDelete = async (id: string) => {
    const ok = await deleteMovieCollection(id);
    if (ok) {
      setCollections((prev) => prev.filter((c) => c.id !== id));
    }
  };

  /**
   * Sao chép liên kết chia sẻ công khai của một bộ sưu tập
   */
  const handleCopyShare = async (id: string) => {
    const url = `${window.location.origin}/bo-suu-tap/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      window.prompt('Liên kết chia sẻ:', url);
    }
  };

  return (
    <div className="space-y-6">
      {/* Khối tạo nhanh bộ sưu tập */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-white/10 bg-[#14141A] p-5"
      >
        <h2 className="font-display text-base font-bold tracking-wide text-white uppercase">
          Tạo bộ sưu tập mới
        </h2>
        {errorMsg && <p className="mt-2 text-xs text-[#ffb4aa]">{errorMsg}</p>}
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1.3fr_auto]">
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên bộ sưu tập (VD: Phim hay xem cùng gia đình)"
            className="rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
          />
          <input
            type="text"
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả ngắn (tùy chọn)"
            className="rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isCreating || !name.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#f40612] disabled:opacity-50"
          >
            {isCreating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Tạo Playlist</span>
          </button>
        </div>

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-[#9A9AA8] hover:text-white">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#E50914]"
          />
          <span>Công khai (ai có liên kết đều xem được danh sách phim này)</span>
        </label>
      </form>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#9A9AA8]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E50914]" />
          Đang tải bộ sưu tập...
        </div>
      ) : collections.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#14141A] px-6 py-12 text-center text-xs text-[#9A9AA8]">
          Chưa có bộ sưu tập nào. Hãy đặt tên cho Playlist đầu tiên ở khung phía trên!
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((col) => (
            <article
              key={col.id}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#14141A] transition hover:border-white/25"
            >
              <Link href={`/bo-suu-tap/${col.id}`} className="block">
                <div className="grid aspect-video grid-cols-4 gap-0.5 bg-[#0A0A0D]">
                  {[0, 1, 2, 3].map((idx) => {
                    const poster = col.preview_posters?.[idx];
                    return (
                      <div key={idx} className="relative h-full w-full bg-[#111116]">
                        {poster ? (
                          <ImageWithFallback
                            src={getImageUrl(poster)}
                            alt={col.name}
                            fill
                            sizes="120px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-white/10">
                            <FolderHeart className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-semibold text-white">{col.name}</h3>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-[#9A9AA8]">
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
                    </span>
                  </div>
                  {col.description && (
                    <p className="mt-1 line-clamp-1 text-xs text-[#9A9AA8]">{col.description}</p>
                  )}
                  <p className="mt-2 text-xs font-medium text-[#E50914]">
                    {col.item_count || 0} bộ phim
                  </p>
                </div>
              </Link>

              <div className="flex items-center justify-between border-t border-white/8 px-4 py-2.5 text-xs">
                {col.is_public ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyShare(col.id)}
                    className="inline-flex items-center gap-1 font-medium text-[#F2F2F5] hover:text-[#E50914]"
                  >
                    {copiedId === col.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Đã chép link
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" />
                        Chép link chia sẻ
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] text-[#6E6E7A]">Chỉ mình bạn thấy</span>
                )}

                <button
                  type="button"
                  onClick={() => void handleDelete(col.id)}
                  aria-label={`Xóa bộ sưu tập ${col.name}`}
                  className="rounded p-1 text-[#9A9AA8] hover:bg-[#E50914]/15 hover:text-[#ffb4aa]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
