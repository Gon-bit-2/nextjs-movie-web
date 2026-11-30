'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import type { UserProfile } from '@/types/supabase';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { signOutAction } from '@/app/actions/auth';
import { resetAllLocalPersonalization } from '@/lib/storage/movie-personalization';
import {
  flushSyncQueueNow,
  startSyncEngineForUser,
  stopSyncEngine,
} from '@/lib/sync/engine';

export interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isConfigured: boolean;
  displayName: string;
  avatarUrl: string | null;
  favoriteGenres: string[];
  refreshAuth: () => Promise<void>;
  updateLocalProfile: (partial: Partial<UserProfile>) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  initialUser?: User | null;
  children: React.ReactNode;
}

/**
 * Trích xuất tên hiển thị ưu tiên từ bảng profiles -> user_metadata -> tiền tố email
 */
function resolveDisplayName(user: User | null, profile: UserProfile | null): string {
  if (profile?.display_name?.trim()) return profile.display_name.trim();
  const meta = user?.user_metadata;
  const metaName =
    (typeof meta?.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta?.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta?.name === 'string' && meta.name.trim());
  if (metaName) return metaName;
  if (user?.email) return user.email.split('@')[0] || 'Thành viên';
  return 'Thành viên';
}

/**
 * Trích xuất ảnh đại diện ưu tiên từ bảng profiles -> ảnh OAuth Google trong user_metadata
 */
function resolveAvatarUrl(user: User | null, profile: UserProfile | null): string | null {
  if (profile?.avatar_url) return profile.avatar_url;
  const meta = user?.user_metadata;
  if (typeof meta?.avatar_url === 'string' && meta.avatar_url) return meta.avatar_url;
  if (typeof meta?.picture === 'string' && meta.picture) return meta.picture;
  return null;
}

/**
 * Nhà cung cấp ngữ cảnh xác thực toàn ứng dụng, kết nối trực tiếp với bộ đồng bộ đám mây
 */
export function AuthProvider({ initialUser = null, children }: AuthProviderProps) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [user, setUser] = useState<User | null>(initialUser);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(supabase) && !initialUser);

  /**
   * Nạp hồ sơ người dùng từ bảng public.profiles (tự bỏ qua êm nếu chưa chạy SQL migration)
   */
  const loadUserProfile = useCallback(
    async (targetUser: User) => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', targetUser.id)
        .maybeSingle();

      if (!error && data) {
        setProfile(data as UserProfile);
      } else if (!error && !data) {
        // Tự khởi tạo dòng profile nếu tài khoản tạo trước thời điểm cài trigger
        const fallbackName = resolveDisplayName(targetUser, null);
        const fallbackAvatar = resolveAvatarUrl(targetUser, null);
        const { data: inserted } = await supabase
          .from('profiles')
          .upsert(
            {
              id: targetUser.id,
              display_name: fallbackName,
              avatar_url: fallbackAvatar,
            },
            { onConflict: 'id' },
          )
          .select('*')
          .maybeSingle();
        if (inserted) {
          setProfile(inserted as UserProfile);
        }
      }
    },
    [supabase],
  );

  /**
   * Làm mới trạng thái xác thực và hồ sơ sau khi đăng nhập hoặc cập nhật tài khoản
   */
  const refreshAuth = useCallback(async () => {
    if (!supabase) return;
    setIsLoading(true);
    try {
      const {
        data: { user: latestUser },
      } = await supabase.auth.getUser();
      setUser(latestUser);
      if (latestUser) {
        await loadUserProfile(latestUser);
        startSyncEngineForUser(latestUser.id);
      } else {
        setProfile(null);
        stopSyncEngine({ clearQueue: false });
      }
    } finally {
      setIsLoading(false);
    }
  }, [loadUserProfile, supabase]);

  /**
   * Cập nhật lạc quan hồ sơ trên client ngay sau khi lưu thành công
   */
  const updateLocalProfile = useCallback((partial: Partial<UserProfile>) => {
    setProfile((prev) =>
      prev
        ? { ...prev, ...partial }
        : {
            id: user?.id || '',
            display_name: partial.display_name || '',
            avatar_url: partial.avatar_url ?? null,
            favorite_genres: partial.favorite_genres || [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
    );
  }, [user?.id]);

  /**
   * Đăng xuất an toàn: đẩy nốt hàng đợi lên đám mây, xóa dữ liệu cá nhân trên máy và xóa cookie phiên
   */
  const signOut = useCallback(async () => {
    await flushSyncQueueNow();
    stopSyncEngine({ clearQueue: true });
    resetAllLocalPersonalization();
    setUser(null);
    setProfile(null);

    if (supabase) {
      await supabase.auth.signOut();
    }
    await signOutAction();
    router.refresh();
  }, [router, supabase]);

  // Khởi tạo phiên đăng nhập trên trình duyệt mà không phá bộ nhớ đệm ISR của RootLayout
  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    const bootstrap = async () => {
      if (initialUser) {
        startSyncEngineForUser(initialUser.id);
        await loadUserProfile(initialUser);
        if (!cancelled) setIsLoading(false);
        return;
      }

      const {
        data: { user: verifiedUser },
      } = await supabase.auth.getUser();

      if (cancelled) return;
      setUser(verifiedUser);
      if (verifiedUser) {
        startSyncEngineForUser(verifiedUser.id);
        await loadUserProfile(verifiedUser);
      }
      if (!cancelled) setIsLoading(false);
    };

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [initialUser, loadUserProfile, supabase]);

  useEffect(() => {
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);

      if (nextUser) {
        startSyncEngineForUser(nextUser.id);
        void loadUserProfile(nextUser);
      } else if (event === 'SIGNED_OUT') {
        stopSyncEngine({ clearQueue: true });
        resetAllLocalPersonalization();
        setProfile(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [loadUserProfile, supabase]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isLoading,
      isConfigured: Boolean(supabase),
      displayName: resolveDisplayName(user, profile),
      avatarUrl: resolveAvatarUrl(user, profile),
      favoriteGenres: profile?.favorite_genres || [],
      refreshAuth,
      updateLocalProfile,
      signOut,
    }),
    [isLoading, profile, refreshAuth, signOut, supabase, updateLocalProfile, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook truy cập trạng thái người dùng hiện tại và các thao tác tài khoản
 */
export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth phải được gọi bên trong AuthProvider');
  }
  return ctx;
}
