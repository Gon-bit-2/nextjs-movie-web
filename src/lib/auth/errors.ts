/**
 * Chuyển đổi mã lỗi và thông điệp tiếng Anh từ Supabase Auth sang tiếng Việt rõ ràng, thân thiện
 */
export function mapAuthErrorToVietnamese(
  rawMessage?: string | null,
  errorCode?: string | null,
): string {
  const code = (errorCode || '').toLowerCase();
  const msg = (rawMessage || '').toLowerCase();

  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu không chính xác.';
  }

  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Tài khoản chưa xác nhận email. Vui lòng kiểm tra hộp thư hoặc đăng nhập bằng Mã OTP.';
  }

  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    msg.includes('already registered')
  ) {
    return 'Email này đã được đăng ký. Hãy chuyển sang Đăng nhập hoặc Quên mật khẩu.';
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('for security purposes, you can only request this after')
  ) {
    return 'Bạn thao tác quá nhanh. Vui lòng đợi khoảng 60 giây rồi thử lại.';
  }

  if (
    code === 'otp_expired' ||
    code === 'flow_state_expired' ||
    msg.includes('token has expired or is invalid') ||
    msg.includes('expired')
  ) {
    return 'Mã xác thực hoặc liên kết đã hết hạn. Vui lòng yêu cầu gửi mã mới.';
  }

  if (code === 'same_password' || msg.includes('different from the old password')) {
    return 'Mật khẩu mới phải khác với mật khẩu đang sử dụng.';
  }

  if (code === 'weak_password' || msg.includes('password should be at least')) {
    return 'Mật khẩu chưa đủ mạnh (cần tối thiểu 8 ký tự).';
  }

  if (msg.includes('unsupported provider') || msg.includes('provider is not enabled')) {
    return 'Đăng nhập Google chưa được bật trên Supabase Dashboard (Authentication → Providers → Google). Bạn có thể dùng Email hoặc Mã OTP ngay lúc này.';
  }

  if (msg.includes('fetch') || msg.includes('network')) {
    return 'Không thể kết nối máy chủ xác thực. Vui lòng kiểm tra mạng Internet.';
  }

  return 'Không thể hoàn tất thao tác xác thực lúc này. Vui lòng thử lại.';
}
