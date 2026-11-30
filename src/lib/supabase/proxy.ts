import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv } from './env';

const PROTECTED_PREFIXES = ['/tai-khoan'];
const GUEST_ONLY_PATHS = new Set(['/dang-nhap', '/dang-ky', '/quen-mat-khau']);
const TOKEN_REFRESH_BUFFER_SECONDS = 90;

/**
 * Giải mã chuỗi Base64URL an toàn trên cả môi trường Edge và Node.js
 */
function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return atob(padded);
  } catch {
    return null;
  }
}

/**
 * Ghép nối và đọc thời điểm hết hạn (expires_at) từ cookie phiên sb-*-auth-token của @supabase/ssr mà không tốn mạng
 */
export function extractSessionExpiryFromCookies(
  cookies: { name: string; value: string }[],
): number | null {
  const tokenCookies = cookies.filter(
    (c) =>
      c.name.startsWith('sb-') &&
      (c.name.endsWith('-auth-token') || /-auth-token\.\d+$/.test(c.name)),
  );

  if (tokenCookies.length === 0) return null;

  const exact = tokenCookies.find((c) => c.name.endsWith('-auth-token'));
  let combined = '';

  if (exact) {
    combined = exact.value;
  } else {
    const sortedChunks = [...tokenCookies].sort((a, b) => {
      const idxA = Number(a.name.split('.').pop() ?? 0);
      const idxB = Number(b.name.split('.').pop() ?? 0);
      return idxA - idxB;
    });
    combined = sortedChunks.map((c) => c.value).join('');
  }

  if (!combined) return null;

  const rawJson = combined.startsWith('base64-')
    ? decodeBase64Url(combined.slice('base64-'.length))
    : decodeURIComponent(combined);

  if (!rawJson) return null;

  try {
    const parsed = JSON.parse(rawJson) as {
      expires_at?: number;
      access_token?: string;
    };

    if (typeof parsed.expires_at === 'number' && Number.isFinite(parsed.expires_at)) {
      return parsed.expires_at;
    }

    if (typeof parsed.access_token === 'string') {
      const parts = parsed.access_token.split('.');
      if (parts.length === 3) {
        const payloadJson = decodeBase64Url(parts[1]);
        if (payloadJson) {
          const payload = JSON.parse(payloadJson) as { exp?: number };
          if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
            return payload.exp;
          }
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Kiểm tra nhanh phiên đăng nhập trong cookie còn hạn an toàn hay cần gọi Auth server làm mới
 */
export function hasFreshSessionToken(
  cookies: { name: string; value: string }[],
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const expiresAt = extractSessionExpiryFromCookies(cookies);
  if (!expiresAt) return false;
  return expiresAt - nowSeconds > TOKEN_REFRESH_BUFFER_SECONDS;
}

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
  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some((cookie) => cookie.name.startsWith('sb-'));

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

  // Tối ưu 0-RTT cho thành viên đã đăng nhập: bỏ qua gọi mạng getUser() trên các trang công khai
  // hoặc request prefetch RSC khi access_token hiện tại vẫn còn hạn > 90 giây
  if (!isProtected && !isGuestOnly) {
    const isPrefetch =
      request.headers.get('next-router-prefetch') === '1' ||
      request.headers.get('purpose') === 'prefetch';
    if (isPrefetch || hasFreshSessionToken(allCookies)) {
      return supabaseResponse;
    }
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
