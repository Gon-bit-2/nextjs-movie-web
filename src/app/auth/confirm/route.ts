import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import { mapAuthErrorToVietnamese } from '@/lib/auth/errors';

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'magiclink',
  'recovery',
  'invite',
  'email',
  'email_change',
]);

/**
 * Route Handler xác thực liên kết email dạng token_hash (?token_hash=...&type=...)
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type') as EmailOtpType | null;
  const rawNext = searchParams.get('next');

  if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType)) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: rawType,
      });

      if (!error) {
        if (rawType === 'recovery') {
          return NextResponse.redirect(`${origin}/dat-lai-mat-khau`);
        }
        const safeNext = sanitizeRedirectPath(rawNext, '/');
        return NextResponse.redirect(`${origin}${safeNext}`);
      }

      const friendly = mapAuthErrorToVietnamese(error.message, error.code);
      return NextResponse.redirect(
        `${origin}/dang-nhap?error=${encodeURIComponent(friendly)}`,
      );
    }
  }

  return NextResponse.redirect(
    `${origin}/dang-nhap?error=${encodeURIComponent('Liên kết xác nhận không hợp lệ hoặc đã hết hạn.')}`,
  );
}
