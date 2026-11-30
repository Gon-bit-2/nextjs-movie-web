import { describe, expect, it } from 'vitest';
import { buildAuthHref, sanitizeRedirectPath } from '../redirect';

describe('sanitizeRedirectPath', () => {
  it('giữ nguyên đường dẫn nội bộ hợp lệ kèm query và hash', () => {
    expect(sanitizeRedirectPath('/xem-phim/dao-hai-tac?tap=12&server=1#binh-luan')).toBe(
      '/xem-phim/dao-hai-tac?tap=12&server=1#binh-luan',
    );
    expect(sanitizeRedirectPath('/cua-toi?tab=bo-suu-tap')).toBe('/cua-toi?tab=bo-suu-tap');
  });

  it('chặn triệt để các vector tấn công Open Redirect', () => {
    expect(sanitizeRedirectPath('https://evil.example.com')).toBe('/');
    expect(sanitizeRedirectPath('//evil.example.com/phishing')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.example.com')).toBe('/');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeRedirectPath('/phim/abc\r\nSet-Cookie: hacked=1')).toBe('/');
  });

  it('ngăn vòng lặp chuyển hướng ngược về các trang xác thực', () => {
    expect(sanitizeRedirectPath('/dang-nhap?next=/cua-toi')).toBe('/');
    expect(sanitizeRedirectPath('/dang-ky')).toBe('/');
    expect(sanitizeRedirectPath('/auth/callback')).toBe('/');
  });
});

describe('buildAuthHref', () => {
  it('bỏ qua tham số ?next khi đang ở trang chủ hoặc trang đăng nhập', () => {
    expect(buildAuthHref('/dang-nhap', '/')).toBe('/dang-nhap');
    expect(buildAuthHref('/dang-ky', '/dang-nhap')).toBe('/dang-ky');
  });

  it('mã hóa an toàn đường dẫn hiện tại vào tham số ?next', () => {
    expect(buildAuthHref('/dang-nhap', '/phim/mai-2024')).toBe(
      '/dang-nhap?next=%2Fphim%2Fmai-2024',
    );
  });
});
