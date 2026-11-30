export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Kiểm tra định dạng địa chỉ email hợp lệ, trả về chuỗi lỗi tiếng Việt hoặc null nếu đạt
 */
export function validateEmail(email: string): string | null {
  const clean = email.trim();
  if (!clean) {
    return 'Vui lòng nhập địa chỉ email.';
  }
  if (clean.length > 254 || !EMAIL_REGEX.test(clean)) {
    return 'Địa chỉ email không đúng định dạng.';
  }
  return null;
}

/**
 * Kiểm tra mật khẩu đạt yêu cầu tối thiểu (từ 8 đến 128 ký tự)
 */
export function validatePassword(password: string): string | null {
  if (!password) {
    return 'Vui lòng nhập mật khẩu.';
  }
  if (password.length < 8) {
    return 'Mật khẩu cần tối thiểu 8 ký tự.';
  }
  if (password.length > 128) {
    return 'Mật khẩu không được vượt quá 128 ký tự.';
  }
  return null;
}

/**
 * Đánh giá độ mạnh mật khẩu trên thang 0-4 để hiển thị thanh phản hồi trực quan khi đăng ký
 */
export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: 'Chưa nhập',
      barColor: 'bg-white/15',
      textColor: 'text-[#9A9AA8]',
    };
  }

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  const clamped = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;

  if (password.length < 8) {
    return {
      score: 1,
      label: 'Quá ngắn (tối thiểu 8 ký tự)',
      barColor: 'bg-[#E50914]',
      textColor: 'text-[#ffb4aa]',
    };
  }

  const map: Record<1 | 2 | 3 | 4, PasswordStrength> = {
    1: {
      score: 1,
      label: 'Yếu',
      barColor: 'bg-[#E50914]',
      textColor: 'text-[#ffb4aa]',
    },
    2: {
      score: 2,
      label: 'Trung bình',
      barColor: 'bg-[#F5C518]',
      textColor: 'text-[#F5C518]',
    },
    3: {
      score: 3,
      label: 'Khá mạnh',
      barColor: 'bg-emerald-400',
      textColor: 'text-emerald-300',
    },
    4: {
      score: 4,
      label: 'Rất mạnh',
      barColor: 'bg-emerald-500',
      textColor: 'text-emerald-300',
    },
  };

  return map[clamped];
}

/**
 * Kiểm tra tên hiển thị hợp lệ (1-60 ký tự)
 */
export function validateDisplayName(displayName: string): string | null {
  const clean = displayName.trim();
  if (!clean) {
    return 'Vui lòng nhập tên hiển thị.';
  }
  if (clean.length < 2) {
    return 'Tên hiển thị cần ít nhất 2 ký tự.';
  }
  if (clean.length > 60) {
    return 'Tên hiển thị tối đa 60 ký tự.';
  }
  return null;
}

/**
 * Kiểm tra mã xác thực OTP gồm 6-8 chữ số
 */
export function validateOtpCode(code: string): string | null {
  const clean = code.replace(/\s+/g, '');
  if (!clean) {
    return 'Vui lòng nhập mã xác thực từ email.';
  }
  if (!/^\d{6,8}$/.test(clean)) {
    return 'Mã xác thực gồm 6 đến 8 chữ số.';
  }
  return null;
}
