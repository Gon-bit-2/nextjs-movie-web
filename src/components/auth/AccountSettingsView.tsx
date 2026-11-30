'use client';

import { useActionState, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Heart,
  Loader2,
  LogOut,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { PreferredServerLang } from '@/types';
import { FALLBACK_GENRES } from '@/config/navigation';
import {
  deleteMyAccountAction,
  updatePasswordAction,
  type AuthActionResult,
} from '@/app/actions/auth';
import { validateDisplayName } from '@/lib/auth/validation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { resetAllLocalPersonalization } from '@/lib/storage/movie-personalization';
import { syncWithCloudNow, useSyncStatus } from '@/lib/sync/engine';
import { wipeCloudPersonalization } from '@/lib/sync/remote';
import { useAuth } from '@/hooks/useAuth';
import { usePersonalization } from '@/hooks/usePersonalization';
import UserAvatar from './UserAvatar';

/**
 * Tạo ảnh đại diện SVG Data URI theo chủ đề điện ảnh để chọn nhanh không cần tải ảnh lên
 */
function buildPresetAvatar(bgA: string, bgB: string, symbol: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgA}"/><stop offset="100%" stop-color="${bgB}"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="52">${symbol}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const PRESET_AVATARS = [
  { label: 'Rạp Đêm', url: buildPresetAvatar('#E50914', '#450a0a', '🎬') },
  { label: 'Bắp Rang', url: buildPresetAvatar('#d97706', '#78350f', '🍿') },
  { label: 'Sci-Fi', url: buildPresetAvatar('#2563eb', '#1e1b4b', '🚀') },
  { label: 'Anime', url: buildPresetAvatar('#db2777', '#4c1d95', '⚡') },
  { label: 'Kiếm Hiệp', url: buildPresetAvatar('#059669', '#064e3b', '⚔️') },
  { label: 'Bí Ẩn', url: buildPresetAvatar('#52525b', '#09090b', '🕵️') },
];

/**
 * Cắt vuông và nén ảnh đại diện sang định dạng WebP nhẹ (< 80KB) ngay trên trình duyệt bằng Canvas
 */
async function compressAvatarToWebp(file: File, targetSize = 256): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - side) / 2);
  const sy = Math.floor((bitmap.height - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  }

  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, targetSize, targetSize);
  bitmap.close();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể nén ảnh đại diện.'));
      },
      'image/webp',
      0.86,
    );
  });
}

/**
 * Trang Quản lý Tài khoản & Hồ sơ cá nhân (/tai-khoan)
 */
export default function AccountSettingsView() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    user,
    profile,
    displayName,
    avatarUrl,
    favoriteGenres,
    updateLocalProfile,
    signOut,
  } = useAuth();
  const { watchProgress, myList, likes, playerPrefs, updatePlayerPrefs } = usePersonalization();
  const syncStatus = useSyncStatus();

  const [nameInput, setNameInput] = useState(displayName);
  const [selectedAvatar, setSelectedAvatar] = useState<string | null>(avatarUrl);
  const [selectedGenres, setSelectedGenres] = useState<string[]>(
    favoriteGenres.length > 0
      ? favoriteGenres
      : Array.isArray(user?.user_metadata?.favorite_genres)
        ? (user?.user_metadata?.favorite_genres as string[])
        : [],
  );

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [pwdState, pwdAction, isPwdPending] = useActionState<AuthActionResult | null, FormData>(
    updatePasswordAction,
    null,
  );

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isWipingData, setIsWipingData] = useState(false);

  // Thống kê thời lượng thưởng thức từ tiến độ xem
  const totalSecondsWatched = watchProgress.reduce(
    (acc, item) => acc + (Number.isFinite(item.currentTime) ? item.currentTime : 0),
    0,
  );
  const watchedHours = Math.floor(totalSecondsWatched / 3600);
  const watchedMinutes = Math.max(0, Math.round((totalSecondsWatched % 3600) / 60));
  const completedEpisodes = watchProgress.filter((p) => p.completed).length;
  const likedCount = likes.filter((l) => l.liked).length;

  /**
   * Bật/tắt một thể loại yêu thích (giới hạn tối đa 5 thể loại để gợi ý tập trung)
   */
  const toggleGenre = (slug: string) => {
    setSelectedGenres((prev) => {
      if (prev.includes(slug)) {
        return prev.filter((g) => g !== slug);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), slug];
      }
      return [...prev, slug];
    });
  };

  /**
   * Nén và tải ảnh đại diện lên bucket avatars của Supabase Storage
   */
  const handleUploadAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      setProfileNotice({ type: 'error', text: 'Vui lòng chọn tệp hình ảnh hợp lệ.' });
      return;
    }

    setIsUploadingAvatar(true);
    setProfileNotice(null);

    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) throw new Error('Chưa kết nối Supabase.');

      const webpBlob = await compressAvatarToWebp(file, 256);
      const objectPath = `${user.id}/avatar-${Date.now()}.webp`;

      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(objectPath, webpBlob, {
          contentType: 'image/webp',
          upsert: true,
        });

      if (uploadErr) {
        throw new Error(
          'Chưa khởi tạo bucket "avatars" trên Supabase Storage (hãy chạy file 0001_auth_personalization.sql) hoặc chọn một Avatar có sẵn bên dưới.',
        );
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(objectPath);

      setSelectedAvatar(publicUrl);
      setProfileNotice({
        type: 'success',
        text: 'Đã tải ảnh lên thành công. Nhấn "Lưu hồ sơ" để áp dụng.',
      });
    } catch (err) {
      setProfileNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể tải ảnh đại diện lên.',
      });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  /**
   * Lưu tên hiển thị, ảnh đại diện và thể loại yêu thích lên cả bảng profiles và user_metadata
   */
  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const nameErr = validateDisplayName(nameInput);
    if (nameErr) {
      setProfileNotice({ type: 'error', text: nameErr });
      return;
    }

    setIsSavingProfile(true);
    setProfileNotice(null);

    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) throw new Error('Chưa kết nối Supabase.');

      const cleanName = nameInput.trim();
      const nextAvatar = selectedAvatar ?? null;

      // Lưu đồng thời vào user_metadata (luôn hoạt động) và bảng public.profiles
      await Promise.all([
        supabase.auth.updateUser({
          data: {
            display_name: cleanName,
            full_name: cleanName,
            avatar_url: nextAvatar,
            favorite_genres: selectedGenres,
          },
        }),
        supabase.from('profiles').upsert(
          {
            id: user.id,
            display_name: cleanName,
            avatar_url: nextAvatar,
            favorite_genres: selectedGenres,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' },
        ),
      ]);

      updateLocalProfile({
        display_name: cleanName,
        avatar_url: nextAvatar,
        favorite_genres: selectedGenres,
      });

      setProfileNotice({
        type: 'success',
        text: 'Đã lưu hồ sơ và gu điện ảnh cá nhân thành công.',
      });
    } catch {
      setProfileNotice({
        type: 'error',
        text: 'Không thể lưu hồ sơ lúc này. Vui lòng thử lại.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  /**
   * Xóa toàn bộ lịch sử xem, danh sách lưu và yêu thích trên cả đám mây và thiết bị hiện tại
   */
  const handleWipeCloudData = async () => {
    if (!user) return;
    setIsWipingData(true);
    try {
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        await wipeCloudPersonalization(supabase, user.id);
      }
      resetAllLocalPersonalization();
      setProfileNotice({
        type: 'success',
        text: 'Đã xóa sạch lịch sử xem, danh sách lưu và lượt thích trên đám mây.',
      });
    } finally {
      setIsWipingData(false);
    }
  };

  /**
   * Thực thi xóa vĩnh viễn tài khoản sau khi người dùng xác nhận
   */
  const handleConfirmDeleteAccount = async () => {
    setIsDeletingAccount(true);
    setDeleteError(null);
    const res = await deleteMyAccountAction(deleteConfirmText);
    if (!res.ok) {
      setDeleteError(res.error || 'Không thể xóa tài khoản.');
      setIsDeletingAccount(false);
      return;
    }

    resetAllLocalPersonalization();
    router.push('/');
    router.refresh();
  };

  const langOptions: { value: PreferredServerLang | 'auto'; label: string }[] = [
    { value: 'auto', label: 'Tự động theo phim' },
    { value: 'vietsub', label: 'Ưu tiên Vietsub' },
    { value: 'thuyet-minh', label: 'Ưu tiên Thuyết minh' },
    { value: 'long-tieng', label: 'Ưu tiên Lồng tiếng' },
  ];

  return (
    <div className="mx-auto min-h-[82vh] max-w-[1160px] px-4 pt-20 pb-16 md:px-8 md:pt-24">
      {/* Đầu trang Hồ sơ + nút Đồng bộ & Đăng xuất */}
      <div className="mb-8 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#14141A] p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <UserAvatar name={nameInput || displayName} avatarUrl={selectedAvatar} size="lg" />
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E50914]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffb4aa]">
              Thành viên PHIMHAY
            </span>
            <h1 className="font-display mt-1 text-2xl font-bold tracking-wide text-white uppercase md:text-3xl">
              {displayName}
            </h1>
            <p className="text-xs text-[#9A9AA8]">{user?.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void syncWithCloudNow({ pushMerged: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/12"
          >
            {syncStatus.state === 'syncing' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F5C518]" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>Đồng bộ ngay</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await signOut();
              router.push('/');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2 text-xs font-semibold text-[#ffb4aa] transition hover:border-[#E50914]/50 hover:bg-[#E50914]/15"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {/* 4 thẻ thống kê hành trình xem phim */}
      <div className="mb-8 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#14141A] p-4">
          <Clock className="h-4 w-4 text-[#E50914]" />
          <p className="font-display mt-2 text-2xl font-bold text-white">
            {watchedHours > 0 ? `${watchedHours}h ${watchedMinutes}p` : `${watchedMinutes} phút`}
          </p>
          <p className="text-xs text-[#9A9AA8]">Thời lượng thưởng thức</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141A] p-4">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <p className="font-display mt-2 text-2xl font-bold text-white">
            {Math.max(completedEpisodes, syncStatus.cloudWatchCount)}
          </p>
          <p className="text-xs text-[#9A9AA8]">Tập phim lưu trên mây</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141A] p-4">
          <Bookmark className="h-4 w-4 text-[#F5C518]" />
          <p className="font-display mt-2 text-2xl font-bold text-white">{myList.length}</p>
          <p className="text-xs text-[#9A9AA8]">Phim đang theo dõi</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#14141A] p-4">
          <Heart className="h-4 w-4 text-[#E50914]" />
          <p className="font-display mt-2 text-2xl font-bold text-white">{likedCount}</p>
          <p className="text-xs text-[#9A9AA8]">Phim yêu thích</p>
        </div>
      </div>

      {profileNotice && (
        <div
          role="status"
          className={`mb-6 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
            profileNotice.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-[#E50914]/40 bg-[#E50914]/15 text-[#ffb4aa]'
          }`}
        >
          {profileNotice.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {/* Cột trái: Hồ sơ, Avatar & Gu điện ảnh */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-6 rounded-2xl border border-white/10 bg-[#14141A] p-6"
        >
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-white uppercase">
              Hồ sơ & Ảnh đại diện
            </h2>
            <p className="mt-1 text-xs text-[#9A9AA8]">
              Tên và ảnh đại diện hiển thị khi bạn chia sẻ bộ sưu tập hoặc viết đánh giá phim.
            </p>
          </div>

          {/* Tải ảnh lên hoặc chọn Avatar điện ảnh có sẵn */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <UserAvatar name={nameInput || displayName} avatarUrl={selectedAvatar} size="xl" />
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isUploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/12 disabled:opacity-50"
                >
                  {isUploadingAvatar ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-[#E50914]" />
                  )}
                  <span>{isUploadingAvatar ? 'Đang xử lý WebP...' : 'Tải ảnh từ máy'}</span>
                </button>
                {selectedAvatar && (
                  <button
                    type="button"
                    onClick={() => setSelectedAvatar(null)}
                    className="rounded-xl border border-white/10 px-3 py-2 text-xs text-[#9A9AA8] hover:text-white"
                  >
                    Dùng chữ cái đầu
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleUploadAvatar}
                  className="hidden"
                />
              </div>

              <div>
                <p className="mb-1.5 text-[11px] text-[#9A9AA8]">Hoặc chọn nhanh biểu tượng:</p>
                <div className="flex flex-wrap gap-2">
                  {PRESET_AVATARS.map((preset) => {
                    const active = selectedAvatar === preset.url;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setSelectedAvatar(preset.url)}
                        title={preset.label}
                        className={`rounded-full p-0.5 transition ${
                          active ? 'ring-2 ring-[#E50914]' : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        <UserAvatar name={preset.label} avatarUrl={preset.url} size="sm" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="account-display-name"
              className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
            >
              Tên hiển thị
            </label>
            <input
              id="account-display-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-sm text-white focus:border-[#E50914] focus:outline-none"
            />
          </div>

          {/* Bộ chọn thể loại yêu thích phục vụ kệ phim Gợi ý riêng trên Trang chủ */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-[#E50914]" />
                Gu thể loại yêu thích (tối đa 5)
              </span>
              <span className="text-[11px] text-[#9A9AA8]">{selectedGenres.length}/5 đã chọn</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FALLBACK_GENRES.map((genre) => {
                const isSelected = selectedGenres.includes(genre.slug);
                return (
                  <button
                    key={genre.slug}
                    type="button"
                    onClick={() => toggleGenre(genre.slug)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                        : 'border-white/10 bg-[#0A0A0D] text-[#9A9AA8] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 text-[#E50914]" />}
                    {genre.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-[#9A9AA8]">
              Trang chủ sẽ hiển thị riêng kệ phim tuyển chọn theo đúng các thể loại bạn đánh dấu.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSavingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E50914] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#f40612] disabled:opacity-60"
          >
            {isSavingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{isSavingProfile ? 'Đang lưu...' : 'Lưu hồ sơ & Gu xem phim'}</span>
          </button>

          {profile?.created_at && (
            <p className="text-[11px] text-[#6E6E7A]">
              Gia nhập PHIMHAY ngày {new Date(profile.created_at).toLocaleDateString('vi-VN')}
            </p>
          )}
        </form>

        {/* Cột phải: Tùy chọn Trình phát + Đổi mật khẩu + Khu vực nguy hiểm */}
        <div className="space-y-6">
          {/* Khối tùy chọn trình phát đồng bộ đám mây */}
          <section className="rounded-2xl border border-white/10 bg-[#14141A] p-6">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold tracking-wide text-white uppercase">
              <Sliders className="h-4 w-4 text-[#E50914]" />
              Tùy chọn trình phát đồng bộ
            </h2>

            <div className="mt-4 space-y-3.5 text-xs">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0A0D] p-3">
                <div>
                  <p className="font-semibold text-white">Tự động chuyển tập kế tiếp</p>
                  <p className="mt-0.5 text-[#9A9AA8]">
                    Chuyển mượt sang tập mới khi tập hiện tại kết thúc.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={playerPrefs.autoNext}
                  onChange={(e) => updatePlayerPrefs({ autoNext: e.target.checked })}
                  className="h-4 w-4 accent-[#E50914]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0A0D] p-3">
                <div>
                  <p className="font-semibold text-white">Chế độ tắt đèn rạp mặc định</p>
                  <p className="mt-0.5 text-[#9A9AA8]">
                    Làm dịu vùng xung quanh trình phát khi video đang chạy.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={playerPrefs.lightsOff}
                  onChange={(e) => updatePlayerPrefs({ lightsOff: e.target.checked })}
                  className="h-4 w-4 accent-[#E50914]"
                />
              </label>

              <div>
                <label
                  htmlFor="pref-server-lang"
                  className="mb-1.5 block font-semibold text-white"
                >
                  Ngôn ngữ Server ưu tiên
                </label>
                <select
                  id="pref-server-lang"
                  value={playerPrefs.preferredLang ?? 'auto'}
                  onChange={(e) => {
                    const val = e.target.value;
                    updatePlayerPrefs({
                      preferredLang: val === 'auto' ? null : (val as PreferredServerLang),
                    });
                  }}
                  className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] px-3 py-2.5 text-xs text-white focus:border-[#E50914] focus:outline-none"
                >
                  {langOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Khối đổi mật khẩu */}
          <section className="rounded-2xl border border-white/10 bg-[#14141A] p-6">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold tracking-wide text-white uppercase">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Đổi mật khẩu
            </h2>

            {pwdState?.error && (
              <p className="mt-3 rounded-lg border border-[#E50914]/40 bg-[#E50914]/12 px-3 py-2 text-xs text-[#ffb4aa]">
                {pwdState.error}
              </p>
            )}
            {pwdState?.ok && (
              <p className="mt-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {pwdState.message}
              </p>
            )}

            <form action={pwdAction} className="mt-4 space-y-3">
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Mật khẩu mới (≥ 8 ký tự)"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
              />
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu mới"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-xs text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isPwdPending}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/12 disabled:opacity-50"
              >
                {isPwdPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Cập nhật mật khẩu</span>
              </button>
            </form>
          </section>

          {/* Khu vực nguy hiểm */}
          <section className="rounded-2xl border border-[#E50914]/30 bg-[#14141A] p-6">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold tracking-wide text-[#ffb4aa] uppercase">
              <AlertTriangle className="h-4 w-4 text-[#E50914]" />
              Quyền riêng tư & Xóa tài khoản
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9A9AA8]">
              Bạn toàn quyền làm sạch lịch sử đám mây hoặc xóa vĩnh viễn tài khoản bất cứ lúc nào.
            </p>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={isWipingData}
                onClick={handleWipeCloudData}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A0A0D] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/30 disabled:opacity-50"
              >
                {isWipingData ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5 text-[#9A9AA8]" />
                )}
                <span>Làm sạch dữ liệu xem</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914]/15 px-3.5 py-2 text-xs font-semibold text-[#ffb4aa] transition hover:bg-[#E50914] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa vĩnh viễn tài khoản</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Hộp thoại xác nhận xóa vĩnh viễn tài khoản */}
      {deleteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa vĩnh viễn tài khoản"
          onClick={() => setDeleteModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#E50914]/40 bg-[#14141A] p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-bold tracking-wide text-white uppercase">
              Xóa vĩnh viễn tài khoản?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#9A9AA8]">
              Hành động này không thể hoàn tác. Hồ sơ, lịch sử xem, danh sách lưu, bộ sưu tập và
              mọi bình luận của bạn sẽ bị xóa sạch khỏi hệ thống.
            </p>
            <p className="mt-3 text-xs text-[#F2F2F5]">
              Nhập chính xác <code className="rounded bg-black px-1.5 py-0.5 text-[#E50914]">XOA TAI KHOAN</code> để xác nhận:
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="XOA TAI KHOAN"
              className="mt-2 w-full rounded-xl border border-white/15 bg-[#0A0A0D] px-3.5 py-2.5 font-mono text-xs text-white focus:border-[#E50914] focus:outline-none"
            />
            {deleteError && <p className="mt-2 text-xs text-[#ffb4aa]">{deleteError}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'XOA TAI KHOAN'}
                onClick={handleConfirmDeleteAccount}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeletingAccount && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Xóa vĩnh viễn</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
