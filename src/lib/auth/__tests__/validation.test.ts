import { describe, expect, it } from 'vitest';
import {
  evaluatePasswordStrength,
  validateDisplayName,
  validateEmail,
  validateOtpCode,
  validatePassword,
} from '../validation';

describe('validateEmail', () => {
  it('chấp nhận email hợp lệ và từ chối định dạng sai', () => {
    expect(validateEmail('operator@phimhay.vn')).toBeNull();
    expect(validateEmail('')).toBeTruthy();
    expect(validateEmail('khong-co-domain@')).toBeTruthy();
  });
});

describe('validatePassword & evaluatePasswordStrength', () => {
  it('bắt buộc độ dài tối thiểu 8 ký tự', () => {
    expect(validatePassword('1234567')).toBeTruthy();
    expect(validatePassword('MatKhauManh2026!')).toBeNull();
  });

  it('chấm điểm độ mạnh mật khẩu tăng dần theo độ phức tạp', () => {
    expect(evaluatePasswordStrength('').score).toBe(0);
    expect(evaluatePasswordStrength('short').score).toBe(1);
    expect(evaluatePasswordStrength('abcdefgh').score).toBe(1);
    expect(evaluatePasswordStrength('alllowercase').score).toBe(2);
    expect(evaluatePasswordStrength('StrongPass2026!').score).toBe(4);
  });
});

describe('validateDisplayName & validateOtpCode', () => {
  it('kiểm tra tên hiển thị từ 2-60 ký tự', () => {
    expect(validateDisplayName('A')).toBeTruthy();
    expect(validateDisplayName('Minh Khôi')).toBeNull();
  });

  it('chấp nhận mã OTP 6-8 chữ số và bỏ khoảng trắng thừa', () => {
    expect(validateOtpCode('123 456')).toBeNull();
    expect(validateOtpCode('12345678')).toBeNull();
    expect(validateOtpCode('12ab56')).toBeTruthy();
  });
});
