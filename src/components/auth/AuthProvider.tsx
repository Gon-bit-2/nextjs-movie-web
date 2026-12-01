'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import type { UserProfile } from '@/types/supabase';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import {
  loadBrowserSupabaseClient,
  shouldBootstrapAuthOnMount,
} from '@/lib/supabase/lazy-client';
import { signOutAction } from '@/app/actions/auth';
import { resetAllLocalPersonalization } from '@/lib/storage/movie-personalization';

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
  const isConfigured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(initialUser);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  // Khởi tạo isLoading = false đồng nhất giữa Server và Client để tránh lỗi Hydration #418
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const authUnsubRef = useRef<(() => void) | null>(null);

  /**
   * Nạp hồ sơ người dùng từ bảng public.profiles (tự bỏ qua êm nếu chưa chạy SQL migration)
   */
  const loadUserProfile = useCallback(async (supabase: SupabaseClient, targetUser: User) => {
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
  }, []);

  /**
   * Gắn bộ lắng nghe thay đổi phiên của Supabase đúng 1 lần khi gói SDK đã được nạp động
   */
  const ensureAuthSubscription = useCallback(
    (supabase: SupabaseClient) => {
      if (authUnsubRef.current) return;
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        const nextUser = session?.user ?? null;
        setUser(nextUser);

        if (nextUser) {
          void import('@/lib/sync/engine').then((m) => m.startSyncEngineForUser(nextUser.id));
          void loadUserProfile(supabase, nextUser);
        } else if (event === 'SIGNED_OUT') {
          void import('@/lib/sync/engine').then((m) => m.stopSyncEngine({ clearQueue: true }));
          resetAllLocalPersonalization();
          setProfile(null);
        }
      });

      authUnsubRef.current = () => {
        subscription.unsubscribe();
      };
    },
    [loadUserProfile],
  );

  /**
   * Làm mới trạng thái xác thực và hồ sơ sau khi đăng nhập hoặc cập nhật tài khoản
   */
  const refreshAuth = useCallback(async () => {
    if (!isConfigured) return;
    setIsLoading(true);
    try {
      const supabase = await loadBrowserSupabaseClient();
      if (!supabase) return;
      ensureAuthSubscription(supabase);

      const {
        data: { user: latestUser },
      } = await supabase.auth.getUser();
      setUser(latestUser);

      const syncEngine = await import('@/lib/sync/engine');
      if (latestUser) {
        await loadUserProfile(supabase, latestUser);
        syncEngine.startSyncEngineForUser(latestUser.id);
      } else {
        setProfile(null);
        syncEngine.stopSyncEngine({ clearQueue: false });
      }
    } finally {
      setIsLoading(false);
    }
  }, [ensureAuthSubscription, isConfigured, loadUserProfile]);

  /**
   * Cập nhật lạc quan hồ sơ trên client ngay sau khi lưu thành công
   */
  const updateLocalProfile = useCallback(
    (partial: Partial<UserProfile>) => {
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
    },
    [user?.id],
  );

  /**
   * Đăng xuất an toàn: đẩy nốt hàng đợi lên đám mây, xóa dữ liệu cá nhân trên máy và xóa cookie phiên
   */
  const signOut = useCallback(async () => {
    const syncEngine = await import('@/lib/sync/engine');
    await syncEngine.flushSyncQueueNow();
    syncEngine.stopSyncEngine({ clearQueue: true });
    resetAllLocalPersonalization();
    setUser(null);
    setProfile(null);

    const supabase = await loadBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    await signOutAction();
    router.refresh();
  }, [router]);

  // Khởi tạo phiên thông minh: khách không có cookie sb-* bỏ qua hoàn toàn việc tải gói SDK 277KB
  useEffect(() => {
    if (!isConfigured) return undefined;
    if (!initialUser && !shouldBootstrapAuthOnMount()) {
      return undefined;
    }

    let cancelled = false;

    const bootstrap = async () => {
      if (!initialUser) {
        setIsLoading(true);
      }
      try {
        const [supabase, syncEngine] = await Promise.all([
          loadBrowserSupabaseClient(),
          import('@/lib/sync/engine'),
        ]);

        if (cancelled || !supabase) {
          return;
        }

        ensureAuthSubscription(supabase);

        if (initialUser) {
          syncEngine.startSyncEngineForUser(initialUser.id);
          await loadUserProfile(supabase, initialUser);
          return;
        }

        const {
          data: { user: verifiedUser },
        } = await supabase.auth.getUser();

        if (cancelled) return;
        setUser(verifiedUser);
        if (verifiedUser) {
          syncEngine.startSyncEngineForUser(verifiedUser.id);
          await loadUserProfile(supabase, verifiedUser);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    // Nhường luồng chính hoàn tất First Paint / Hydration trước khi nạp SDK xác thực
    const idleApi = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleHandle: number | null = null;
    let timerHandle: number | null = null;

    if (typeof idleApi.requestIdleCallback === 'function') {
      idleHandle = idleApi.requestIdleCallback(() => void bootstrap(), { timeout: 1000 });
    } else {
      timerHandle = window.setTimeout(() => void bootstrap(), 32);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== null && typeof idleApi.cancelIdleCallback === 'function') {
        idleApi.cancelIdleCallback(idleHandle);
      }
      if (timerHandle !== null) {
        window.clearTimeout(timerHandle);
      }
    };
  }, [ensureAuthSubscription, initialUser, isConfigured, loadUserProfile]);

  useEffect(() => {
    return () => {
      authUnsubRef.current?.();
      authUnsubRef.current = null;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isLoading,
      isConfigured,
      displayName: resolveDisplayName(user, profile),
      avatarUrl: resolveAvatarUrl(user, profile),
      favoriteGenres: profile?.favorite_genres || [],
      refreshAuth,
      updateLocalProfile,
      signOut,
    }),
    [isConfigured, isLoading, profile, refreshAuth, signOut, updateLocalProfile, user],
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
