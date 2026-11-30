'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { loadBrowserSupabaseClient } from '@/lib/supabase/lazy-client';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { mapAuthErrorToVietnamese } from '@/lib/auth/errors';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';

interface GoogleOAuthButtonProps {
  nextPath?: string;
  label?: string;
  onError?: (message: string) => void;
}

/**
 * Kiểm tra nhanh trạng thái bật Google Provider trên Supabase để tránh chuyển hướng sang trang JSON lỗi 400
 */
async function checkGoogleProviderEnabled(): Promise<boolean> {
  const env = getSupabaseEnv();
  if (!env) return false;

  try {
    const res = await fetch(`${env.url}/auth/v1/settings`, {
      headers: { apikey: env.publishableKey },
    });
    if (!res.ok) return true;
    const json = (await res.json()) as { external?: { google?: boolean } };
    return Boolean(json.external?.google);
  } catch {
    return true;
  }
}

/**
 * Nút đăng nhập / đăng ký một chạm với Google OAuth (chuẩn PKCE)
 */
export default function GoogleOAuthButton({
  nextPath = '/',
  label = 'Tiếp tục với Google',
  onError,
}: GoogleOAuthButtonProps) {
  const [isPending, setIsPending] = useState(false);

  /**
   * Khởi chạy luồng xác thực Google OAuth và chuyển hướng về /auth/callback
   */
  const handleGoogleSignIn = async () => {
    setIsPending(true);
    try {
      const supabase = await loadBrowserSupabaseClient();
      if (!supabase) {
        onError?.('Chưa cấu hình kết nối Supabase trong biến môi trường.');
        setIsPending(false);
        return;
      }

      const isEnabled = await checkGoogleProviderEnabled();
      if (!isEnabled) {
        onError?.(mapAuthErrorToVietnamese('Unsupported provider: provider is not enabled'));
        setIsPending(false);
        return;
      }

      const safeNext = sanitizeRedirectPath(nextPath, '/');
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        onError?.(mapAuthErrorToVietnamese(error.message, error.code));
        setIsPending(false);
      }
    } catch {
      onError?.('Không thể kết nối tới Google lúc này. Vui lòng thử lại.');
      setIsPending(false);
    }
  };

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={handleGoogleSignIn}
      className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#1B1B23] px-4 py-3 text-sm font-semibold text-white transition hover:border-white/30 hover:bg-[#24242F] disabled:cursor-not-allowed disabled:opacity-60"
    >
      {isPending ? (
        <Loader2 className="h-4 w-4 animate-spin text-[#E50914]" />
      ) : (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M12 10.2v3.9h5.4c-.2 1.3-1.6 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
          />
          <path
            fill="#34A853"
            d="M3.6 7.4l3.2 2.4C7.7 7.8 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z"
          />
          <path
            fill="#FBBC05"
            d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1.1-3.4 1.1-3.8 0-5.2-2.5-5.4-3.8l-3.2 2.5c1.5 2.9 4.7 4.9 8.6 4.9z"
          />
          <path
            fill="#4285F4"
            d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.3-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.9-4.1 2.9-7.8z"
          />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
}
