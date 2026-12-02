import type { NextRequest, ProxyConfig } from 'next/server';
import { updateSupabaseSession } from '@/lib/supabase/proxy';

/**
 * Proxy trung tâm của Next.js 16: tự động làm mới JWT cookie Supabase và bảo vệ các trang yêu cầu đăng nhập
 */
export async function proxy(request: NextRequest) {
  return updateSupabaseSession(request);
}

export const config: ProxyConfig = {
  matcher: [
    '/((?!api/movies|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
