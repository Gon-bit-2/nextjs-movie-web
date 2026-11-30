import { describe, expect, it } from 'vitest';
import { mapAuthErrorToVietnamese } from '../errors';

describe('mapAuthErrorToVietnamese', () => {
  it('dịch chính xác các mã lỗi phổ biến của Supabase sang tiếng Việt', () => {
    expect(mapAuthErrorToVietnamese('Invalid login credentials', 'invalid_credentials')).toContain(
      'không chính xác',
    );
    expect(mapAuthErrorToVietnamese('Email not confirmed', 'email_not_confirmed')).toContain(
      'chưa xác nhận email',
    );
    expect(mapAuthErrorToVietnamese('User already registered', 'user_already_exists')).toContain(
      'đã được đăng ký',
    );
    expect(
      mapAuthErrorToVietnamese('Unsupported provider: provider is not enabled'),
    ).toContain('Google chưa được bật');
    expect(mapAuthErrorToVietnamese('Token has expired', 'otp_expired')).toContain('hết hạn');
  });
});
