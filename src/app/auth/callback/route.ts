import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import { mapAuthErrorToVietnamese } from '@/lib/auth/errors';

/**
 * Route Handler trao đổi mã PKCE (?code=...) lấy phiên đăng nhập cookie từ OAuth Google hoặc Email Link
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const errorDescription = searchParams.get('error_description') || searchParams.get('error');
  const nextPath = sanitizeRedirectPath(searchParams.get('next'), '/');

  if (errorDescription) {
    const friendly = mapAuthErrorToVietnamese(errorDescription);
    return NextResponse.redirect(
      `${origin}/dang-nhap?error=${encodeURIComponent(friendly)}&next=${encodeURIComponent(nextPath)}`,
    );
  }

  if (code) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        // Cho phép chuyển đến /dat-lai-mat-khau khi luồng khôi phục mật khẩu chỉ định rõ
        const rawNext = searchParams.get('next');
        const target =
          rawNext === '/dat-lai-mat-khau' ? '/dat-lai-mat-khau' : nextPath;
        return NextResponse.redirect(`${origin}${target}`);
      }

      const friendly = mapAuthErrorToVietnamese(error.message, error.code);
      return NextResponse.redirect(
        `${origin}/dang-nhap?error=${encodeURIComponent(friendly)}`,
      );
    }
  }

  return NextResponse.redirect(
    `${origin}/dang-nhap?error=${encodeURIComponent('Liên kết xác thực không hợp lệ hoặc đã hết hạn.')}`,
  );
}
