import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv } from './env';

const PROTECTED_PREFIXES = ['/tai-khoan'];
const GUEST_ONLY_PATHS = new Set(['/dang-nhap', '/dang-ky', '/quen-mat-khau']);

/**
 * Chuẩn hóa đường dẫn nội bộ an toàn cho chuyển hướng trong proxy
 */
function resolveSafeNextPath(rawNext: string | null): string {
  if (!rawNext) return '/';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  return trimmed;
}

/**
 * Sao chép toàn bộ cookie đã làm mới sang phản hồi redirect để không mất phiên
 */
function redirectWithCookies(targetUrl: URL, sourceResponse: NextResponse): NextResponse {
  const redirectRes = NextResponse.redirect(targetUrl);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectRes.cookies.set(cookie);
  });
  return redirectRes;
}

/**
 * Làm mới phiên đăng nhập Supabase và điều hướng bảo vệ route ở tầng Proxy (Next.js 16)
 */
export async function updateSupabaseSession(request: NextRequest): Promise<NextResponse> {
  const env = getSupabaseEnv();
  let supabaseResponse = NextResponse.next({ request });

  if (!env) {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const isGuestOnly = GUEST_ONLY_PATHS.has(pathname);
  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith('sb-'));

  // Tối ưu tốc độ: khách không có cookie sb-* truy cập trang công khai không tốn RTT tới Auth server
  if (!hasAuthCookie && !isProtected) {
    return supabaseResponse;
  }

  if (!hasAuthCookie && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/dang-nhap';
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/dang-nhap';
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return redirectWithCookies(loginUrl, supabaseResponse);
  }

  if (isGuestOnly && user) {
    const destination = resolveSafeNextPath(request.nextUrl.searchParams.get('next'));
    const targetUrl = new URL(destination, request.url);
    return redirectWithCookies(targetUrl, supabaseResponse);
  }

  return supabaseResponse;
}
