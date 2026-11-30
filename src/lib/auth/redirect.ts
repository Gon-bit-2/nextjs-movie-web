const AUTH_PATH_PREFIXES = ['/dang-nhap', '/dang-ky', '/quen-mat-khau', '/auth/'];

/**
 * Làm sạch đường dẫn chuyển hướng nội bộ để chống lỗ hổng Open Redirect tuyệt đối
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback: string = '/',
): string {
  if (!rawPath || typeof rawPath !== 'string') {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (!trimmed) {
    return fallback;
  }

  // Chặn ký tự điều khiển, đường dẫn không bắt đầu bằng /, //evil.com hoặc /\evil.com
  if (
    /[\u0000-\u001F\u007F]/.test(trimmed) ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\')
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'http://phimhay.internal');
    if (parsed.origin !== 'http://phimhay.internal') {
      return fallback;
    }

    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;

    // Không chuyển hướng vòng lặp ngược lại trang đăng nhập/đăng ký
    if (AUTH_PATH_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))) {
      return fallback;
    }

    return normalized;
  } catch {
    return fallback;
  }
}

/**
 * Tạo đường dẫn sang trang đăng nhập hoặc đăng ký kèm tham số ?next= an toàn
 */
export function buildAuthHref(
  authRoute: '/dang-nhap' | '/dang-ky',
  currentPath?: string | null,
): string {
  const safeNext = sanitizeRedirectPath(currentPath, '/');
  if (safeNext === '/') {
    return authRoute;
  }
  return `${authRoute}?next=${encodeURIComponent(safeNext)}`;
}
