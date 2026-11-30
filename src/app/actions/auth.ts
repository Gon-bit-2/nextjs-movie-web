'use server';

import type { EmailOtpType } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { getSiteUrl } from '@/lib/config/site';
import { mapAuthErrorToVietnamese } from '@/lib/auth/errors';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import {
  validateDisplayName,
  validateEmail,
  validateOtpCode,
  validatePassword,
} from '@/lib/auth/validation';
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from '@/lib/supabase/server';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  redirectTo?: string;
  needsEmailConfirmation?: boolean;
  email?: string;
}

/**
 * Xác định origin hiện tại từ request header để tạo URL callback chính xác trên cả localhost và production
 */
async function resolveRequestOrigin(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
    const proto = hdrs.get('x-forwarded-proto') || (host?.includes('localhost') ? 'http' : 'https');
    if (host) {
      return `${proto}://${host}`;
    }
  } catch {
    // Dự phòng về cấu hình tĩnh
  }
  return getSiteUrl();
}

/**
 * Server Action đăng nhập bằng Email và Mật khẩu
 */
export async function signInWithPasswordAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const nextPath = sanitizeRedirectPath(String(formData.get('next') || '/'), '/');

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, error: emailErr, email };

  if (!password) {
    return { ok: false, error: 'Vui lòng nhập mật khẩu.', email };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      error: 'Chưa cấu hình kết nối Supabase trong biến môi trường.',
      email,
    };
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
      email,
      needsEmailConfirmation: error.code === 'email_not_confirmed',
    };
  }

  revalidatePath('/', 'layout');
  return { ok: true, redirectTo: nextPath };
}

/**
 * Server Action đăng ký tài khoản mới bằng Email, Mật khẩu và Tên hiển thị
 */
export async function signUpWithPasswordAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const displayName = String(formData.get('displayName') || '').trim();
  const email = String(formData.get('email') || '').trim();
  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');
  const nextPath = sanitizeRedirectPath(String(formData.get('next') || '/'), '/');

  const nameErr = validateDisplayName(displayName);
  if (nameErr) return { ok: false, error: nameErr, email };

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, error: emailErr, email };

  const passErr = validatePassword(password);
  if (passErr) return { ok: false, error: passErr, email };

  if (password !== confirmPassword) {
    return { ok: false, error: 'Mật khẩu nhập lại không khớp.', email };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.', email };
  }

  const origin = await resolveRequestOrigin();
  const callbackUrl = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: callbackUrl,
      data: {
        display_name: displayName,
        full_name: displayName,
      },
    },
  });

  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
      email,
    };
  }

  // Supabase trả về identities rỗng khi email đã tồn tại và bật chế độ chống dò tài khoản
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      ok: false,
      error: 'Email này đã được đăng ký. Hãy chuyển sang Đăng nhập hoặc Quên mật khẩu.',
      email,
    };
  }

  if (data.session) {
    revalidatePath('/', 'layout');
    return { ok: true, redirectTo: nextPath, email };
  }

  return {
    ok: true,
    needsEmailConfirmation: true,
    email,
    message:
      'Đã gửi mã xác nhận và liên kết kích hoạt tới hộp thư của bạn. Nhập mã OTP bên dưới hoặc bấm liên kết trong email.',
  };
}

/**
 * Server Action gửi mã OTP 6 số / Magic Link đăng nhập không mật khẩu qua Email
 */
export async function sendEmailOtpAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim();
  const nextPath = sanitizeRedirectPath(String(formData.get('next') || '/'), '/');

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, error: emailErr, email };

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.', email };
  }

  const origin = await resolveRequestOrigin();
  const callbackUrl = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: callbackUrl,
    },
  });

  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
      email,
    };
  }

  return {
    ok: true,
    email,
    message: 'Mã đăng nhập đã được gửi tới email của bạn.',
  };
}

/**
 * Server Action xác thực mã OTP 6-8 chữ số gửi qua email (dùng cho cả kích hoạt đăng ký & đăng nhập nhanh)
 */
export async function verifyEmailOtpAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim();
  const token = String(formData.get('token') || '').replace(/\s+/g, '');
  const otpTypeRaw = String(formData.get('otpType') || 'email');
  const nextPath = sanitizeRedirectPath(String(formData.get('next') || '/'), '/');

  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, error: emailErr, email };

  const otpErr = validateOtpCode(token);
  if (otpErr) return { ok: false, error: otpErr, email };

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.', email };
  }

  const primaryType: EmailOtpType = otpTypeRaw === 'signup' ? 'signup' : 'email';
  let { error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: primaryType,
  });

  // Nếu người dùng nhập mã ở màn đăng nhập nhưng tài khoản đang chờ signup (hoặc ngược lại), thử loại còn lại
  if (error && (primaryType === 'email' || primaryType === 'signup')) {
    const fallbackType: EmailOtpType = primaryType === 'email' ? 'signup' : 'email';
    const retry = await supabase.auth.verifyOtp({
      email,
      token,
      type: fallbackType,
    });
    error = retry.error;
  }

  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
      email,
    };
  }

  revalidatePath('/', 'layout');
  return { ok: true, redirectTo: nextPath, email };
}

/**
 * Server Action gửi lại email xác nhận đăng ký khi người dùng chưa nhận được thư
 */
export async function resendConfirmationEmailAction(email: string): Promise<AuthActionResult> {
  const cleanEmail = email.trim();
  const emailErr = validateEmail(cleanEmail);
  if (emailErr) return { ok: false, error: emailErr };

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
  }

  const origin = await resolveRequestOrigin();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });

  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
    };
  }

  return {
    ok: true,
    message: 'Đã gửi lại mã xác nhận mới tới hộp thư của bạn.',
  };
}

/**
 * Server Action yêu cầu đặt lại mật khẩu (luôn trả thông điệp trung tính để chống dò email tồn tại)
 */
export async function requestPasswordResetAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim();
  const emailErr = validateEmail(email);
  if (emailErr) return { ok: false, error: emailErr, email };

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.', email };
  }

  const origin = await resolveRequestOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/dat-lai-mat-khau`,
  });

  // Chỉ báo lỗi khi vượt giới hạn tần suất (rate limit), còn lại luôn trả thông báo trung tính
  if (error && error.code?.includes('rate_limit')) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
      email,
    };
  }

  return {
    ok: true,
    email,
    message:
      'Nếu địa chỉ email này đã đăng ký trên PHIMHAY, liên kết đặt lại mật khẩu đã được gửi tới hộp thư của bạn.',
  };
}

/**
 * Server Action cập nhật mật khẩu mới (dùng cho cả trang Đặt lại mật khẩu và trang Tài khoản)
 */
export async function updatePasswordAction(
  _prevState: AuthActionResult | null,
  formData: FormData,
): Promise<AuthActionResult> {
  const password = String(formData.get('password') || '');
  const confirmPassword = String(formData.get('confirmPassword') || '');

  const passErr = validatePassword(password);
  if (passErr) return { ok: false, error: passErr };

  if (password !== confirmPassword) {
    return { ok: false, error: 'Mật khẩu xác nhận không khớp.' };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      error: 'Phiên đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu lại liên kết mới.',
    };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return {
      ok: false,
      error: mapAuthErrorToVietnamese(error.message, error.code),
    };
  }

  revalidatePath('/', 'layout');
  return {
    ok: true,
    message: 'Đã cập nhật mật khẩu mới thành công.',
    redirectTo: '/tai-khoan',
  };
}

/**
 * Server Action đăng xuất và xóa cookie phiên phía máy chủ
 */
export async function signOutAction(): Promise<AuthActionResult> {
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  revalidatePath('/', 'layout');
  return { ok: true, redirectTo: '/' };
}

/**
 * Server Action xóa vĩnh viễn tài khoản chính chủ qua hàm RPC bảo mật hoặc Admin key dự phòng
 */
export async function deleteMyAccountAction(confirmationText: string): Promise<AuthActionResult> {
  if (confirmationText.trim().toUpperCase() !== 'XOA TAI KHOAN') {
    return {
      ok: false,
      error: 'Vui lòng nhập chính xác cụm từ XOA TAI KHOAN để xác nhận.',
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: 'Phiên đăng nhập không hợp lệ.' };
  }

  // Ưu tiên gọi RPC security definer delete_my_account() không cần giữ SUPABASE_SECRET_KEY trên web server
  const { error: rpcError } = await supabase.rpc('delete_my_account');

  if (rpcError) {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      return {
        ok: false,
        error:
          'Chưa kích hoạt hàm delete_my_account trên cơ sở dữ liệu. Hãy chạy file migration 0001_auth_personalization.sql trong Supabase SQL Editor.',
      };
    }

    const { error: adminError } = await admin.auth.admin.deleteUser(user.id);
    if (adminError) {
      return {
        ok: false,
        error: 'Không thể xóa tài khoản lúc này. Vui lòng thử lại sau.',
      };
    }
  }

  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  return { ok: true, redirectTo: '/' };
}
