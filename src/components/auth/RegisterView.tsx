'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  RefreshCw,
  User as UserIcon,
} from 'lucide-react';
import {
  resendConfirmationEmailAction,
  signUpWithPasswordAction,
  verifyEmailOtpAction,
  type AuthActionResult,
} from '@/app/actions/auth';
import { buildAuthHref, sanitizeRedirectPath } from '@/lib/auth/redirect';
import { evaluatePasswordStrength } from '@/lib/auth/validation';
import { useAuth } from '@/hooks/useAuth';
import AuthShell from './AuthShell';
import GoogleOAuthButton from './GoogleOAuthButton';

/**
 * Biểu mẫu Đăng ký thành viên kèm thước đo độ mạnh mật khẩu và xác thực OTP trực tiếp
 */
export default function RegisterView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuth } = useAuth();

  const nextPath = sanitizeRedirectPath(searchParams.get('next'), '/');

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);

  const [signUpState, signUpAction, isSignUpPending] = useActionState<
    AuthActionResult | null,
    FormData
  >(signUpWithPasswordAction, null);

  const [verifyState, verifyAction, isVerifyPending] = useActionState<
    AuthActionResult | null,
    FormData
  >(verifyEmailOtpAction, null);

  const strength = evaluatePasswordStrength(password);

  // Bộ đếm ngược 60 giây cho nút gửi lại mã xác nhận
  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Chuyển hướng ngay khi đăng ký tự động đăng nhập hoặc xác nhận OTP thành công
  useEffect(() => {
    const redirectTarget =
      signUpState?.ok && signUpState.redirectTo
        ? signUpState.redirectTo
        : verifyState?.ok
          ? verifyState.redirectTo
          : undefined;

    if (!redirectTarget) return;

    let cancelled = false;
    const finish = async () => {
      await refreshAuth();
      if (!cancelled) {
        router.push(redirectTarget);
        router.refresh();
      }
    };
    void finish();
    return () => {
      cancelled = true;
    };
  }, [refreshAuth, router, signUpState, verifyState]);

  /**
   * Gửi lại email chứa mã xác nhận đăng ký với giới hạn chống spam 60 giây
   */
  const handleResend = async () => {
    if (!signUpState?.email || resendCooldown > 0) return;
    setResendFeedback(null);
    const res = await resendConfirmationEmailAction(signUpState.email);
    if (res.ok) {
      setResendCooldown(60);
      setResendFeedback(res.message || 'Đã gửi lại mã xác nhận.');
    } else {
      setOauthError(res.error || 'Không thể gửi lại email lúc này.');
    }
  };

  const awaitingConfirmation = Boolean(signUpState?.ok && signUpState.needsEmailConfirmation);
  const activeError =
    oauthError || (awaitingConfirmation ? verifyState?.error : signUpState?.error);

  return (
    <AuthShell
      badge="Tạo tài khoản mới"
      title={awaitingConfirmation ? 'Xác nhận Email' : 'Đăng ký thành viên'}
      subtitle={
        awaitingConfirmation
          ? 'Chỉ còn một bước cuối để kích hoạt rạp phim cá nhân của bạn.'
          : 'Hoàn toàn miễn phí. Dữ liệu phim bạn đang xem trên máy sẽ được tự động gộp lên đám mây.'
      }
      footer={
        <p>
          Đã có tài khoản?{' '}
          <Link
            href={buildAuthHref('/dang-nhap', nextPath)}
            className="font-semibold text-white transition hover:text-[#E50914]"
          >
            Đăng nhập ngay →
          </Link>
        </p>
      }
    >
      {activeError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#E50914]/40 bg-[#E50914]/12 px-3.5 py-3 text-xs leading-relaxed text-[#ffb4aa]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E50914]" />
          <span>{activeError}</span>
        </div>
      )}

      {awaitingConfirmation ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              Chúng tôi đã gửi thư kích hoạt tới{' '}
              <strong className="text-white">{signUpState?.email}</strong>. Hãy bấm liên kết trong
              thư hoặc nhập trực tiếp mã OTP bên dưới.
            </div>
          </div>

          {resendFeedback && (
            <p className="text-center text-xs text-emerald-300">{resendFeedback}</p>
          )}

          <form action={verifyAction} className="space-y-4">
            <input type="hidden" name="next" value={nextPath} />
            <input type="hidden" name="email" value={signUpState?.email || ''} />
            <input type="hidden" name="otpType" value="signup" />

            <div>
              <label
                htmlFor="signup-otp"
                className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
              >
                Mã kích hoạt từ Email (nếu có)
              </label>
              <input
                id="signup-otp"
                name="token"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                placeholder="Nhập 6 - 8 chữ số"
                className="w-full rounded-xl border border-white/15 bg-[#0A0A0D] px-4 py-3 text-center font-mono text-lg tracking-[0.35em] text-white placeholder:tracking-normal placeholder:text-xs placeholder:text-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isVerifyPending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isVerifyPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isVerifyPending ? 'Đang kích hoạt...' : 'Kích hoạt tài khoản'}</span>
            </button>
          </form>

          <button
            type="button"
            disabled={resendCooldown > 0}
            onClick={handleResend}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-4 py-2.5 text-xs font-semibold text-[#F2F2F5] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>
              {resendCooldown > 0
                ? `Gửi lại mã sau ${resendCooldown}s`
                : 'Chưa nhận được thư? Gửi lại'}
            </span>
          </button>
        </div>
      ) : (
        <>
          <GoogleOAuthButton
            nextPath={nextPath}
            label="Đăng ký nhanh bằng Google"
            onError={(msg) => setOauthError(msg)}
          />

          <div className="my-5 flex items-center gap-3 text-[11px] tracking-wider text-[#9A9AA8] uppercase">
            <span className="h-px flex-1 bg-white/10" />
            <span>Hoặc tạo bằng Email</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <form action={signUpAction} className="space-y-4">
            <input type="hidden" name="next" value={nextPath} />

            <div>
              <label
                htmlFor="reg-name"
                className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
              >
                Tên hiển thị
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A9AA8]" />
                <input
                  id="reg-name"
                  name="displayName"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  autoComplete="name"
                  placeholder="Ví dụ: Minh Khôi"
                  className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
              >
                Địa chỉ Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A9AA8]" />
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  defaultValue={signUpState?.email || ''}
                  placeholder="ban@example.com"
                  className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
              >
                Mật khẩu (tối thiểu 8 ký tự)
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Kết hợp chữ hoa, chữ thường & số"
                  className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-10 pl-3.5 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-[#9A9AA8] hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {/* Thanh đo độ mạnh mật khẩu 4 nấc */}
              {password.length > 0 && (
                <div className="mt-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`h-1 rounded-full transition-colors ${
                          strength.score >= level ? strength.barColor : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                  <p className={`mt-1 text-[11px] font-medium ${strength.textColor}`}>
                    Độ mạnh: {strength.label}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="reg-confirm"
                className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
              >
                Nhập lại mật khẩu
              </label>
              <input
                id="reg-confirm"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] px-3.5 py-2.5 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSignUpPending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#E50914]/20 transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSignUpPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isSignUpPending ? 'Đang tạo tài khoản...' : 'Tạo tài khoản miễn phí'}</span>
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
