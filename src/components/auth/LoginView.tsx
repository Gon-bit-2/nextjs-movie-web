'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Sparkles,
} from 'lucide-react';
import {
  sendEmailOtpAction,
  signInWithPasswordAction,
  verifyEmailOtpAction,
  type AuthActionResult,
} from '@/app/actions/auth';
import { buildAuthHref, sanitizeRedirectPath } from '@/lib/auth/redirect';
import { useAuth } from '@/hooks/useAuth';
import AuthShell from './AuthShell';
import GoogleOAuthButton from './GoogleOAuthButton';

type LoginMethod = 'password' | 'otp';

/**
 * Biểu mẫu Đăng nhập đa phương thức: Mật khẩu truyền thống, Mã OTP Email không mật khẩu và Google OAuth
 */
export default function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshAuth } = useAuth();

  const nextPath = sanitizeRedirectPath(searchParams.get('next'), '/');
  const urlError = searchParams.get('error');

  const [method, setMethod] = useState<LoginMethod>('password');
  const [showPassword, setShowPassword] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpStepSent, setOtpStepSent] = useState(false);

  const [pwdState, pwdAction, isPwdPending] = useActionState<AuthActionResult | null, FormData>(
    signInWithPasswordAction,
    null,
  );
  const [sendOtpState, sendOtpAction, isSendOtpPending] = useActionState<
    AuthActionResult | null,
    FormData
  >(sendEmailOtpAction, null);
  const [verifyOtpState, verifyOtpAction, isVerifyOtpPending] = useActionState<
    AuthActionResult | null,
    FormData
  >(verifyEmailOtpAction, null);

  // Chuyển hướng ngay sau khi đăng nhập mật khẩu hoặc OTP thành công
  useEffect(() => {
    const redirectTarget = pwdState?.ok
      ? pwdState.redirectTo
      : verifyOtpState?.ok
        ? verifyOtpState.redirectTo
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
  }, [pwdState, refreshAuth, router, verifyOtpState]);

  const activeError =
    oauthError ||
    (method === 'password'
      ? pwdState?.error
      : otpStepSent
        ? verifyOtpState?.error
        : sendOtpState?.error) ||
    urlError;

  const isOtpReady = otpStepSent || Boolean(sendOtpState?.ok);
  const resolvedOtpEmail = sendOtpState?.email || otpEmail;

  return (
    <AuthShell
      badge="Thành viên PHIMHAY"
      title="Đăng nhập"
      subtitle="Tiếp tục hành trình điện ảnh và đồng bộ thư viện cá nhân của bạn."
      footer={
        <p>
          Chưa có tài khoản?{' '}
          <Link
            href={buildAuthHref('/dang-ky', nextPath)}
            className="font-semibold text-white transition hover:text-[#E50914]"
          >
            Đăng ký miễn phí ngay →
          </Link>
        </p>
      }
    >
      <GoogleOAuthButton
        nextPath={nextPath}
        label="Đăng nhập nhanh bằng Google"
        onError={(msg) => setOauthError(msg)}
      />

      <div className="my-5 flex items-center gap-3 text-[11px] tracking-wider text-[#9A9AA8] uppercase">
        <span className="h-px flex-1 bg-white/10" />
        <span>Hoặc dùng Email</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      {/* Bộ chuyển phương thức Mật khẩu vs Mã OTP */}
      <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#0A0A0D] p-1">
        <button
          type="button"
          onClick={() => {
            setMethod('password');
            setOauthError(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            method === 'password'
              ? 'bg-[#1E1E28] text-white shadow'
              : 'text-[#9A9AA8] hover:text-white'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          Mật khẩu
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod('otp');
            setOauthError(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            method === 'otp'
              ? 'bg-[#1E1E28] text-white shadow'
              : 'text-[#9A9AA8] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-[#E50914]" />
          Mã OTP 1 lần
        </button>
      </div>

      {activeError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#E50914]/40 bg-[#E50914]/12 px-3.5 py-3 text-xs leading-relaxed text-[#ffb4aa]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E50914]" />
          <div className="flex-1">
            <p>{activeError}</p>
            {pwdState?.needsEmailConfirmation && pwdState.email && (
              <button
                type="button"
                onClick={() => {
                  setOtpEmail(pwdState.email || '');
                  setMethod('otp');
                }}
                className="mt-1.5 font-semibold text-white underline hover:text-[#E50914]"
              >
                Xác thực ngay bằng Mã OTP →
              </button>
            )}
          </div>
        </div>
      )}

      {method === 'password' ? (
        <form action={pwdAction} className="space-y-4">
          <input type="hidden" name="next" value={nextPath} />

          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[#F2F2F5]">
              Địa chỉ Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A9AA8]" />
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                defaultValue={pwdState?.email || ''}
                placeholder="ban@example.com"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#F2F2F5]"
              >
                Mật khẩu
              </label>
              <Link
                href="/quen-mat-khau"
                className="text-xs font-medium text-[#9A9AA8] transition hover:text-[#E50914]"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="••••••••"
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
          </div>

          <button
            type="submit"
            disabled={isPwdPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#E50914]/20 transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPwdPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isPwdPending ? 'Đang xác thực...' : 'Đăng nhập'}</span>
          </button>
        </form>
      ) : !isOtpReady ? (
        <form action={sendOtpAction} className="space-y-4">
          <input type="hidden" name="next" value={nextPath} />
          <div>
            <label htmlFor="otp-email" className="mb-1.5 block text-xs font-medium text-[#F2F2F5]">
              Nhận mã đăng nhập qua Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A9AA8]" />
              <input
                id="otp-email"
                name="email"
                type="email"
                required
                value={otpEmail}
                onChange={(e) => setOtpEmail(e.target.value)}
                placeholder="ban@example.com"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#9A9AA8]">
              Hệ thống gửi mã số dùng 1 lần (và Magic Link) về hộp thư, không cần nhớ mật khẩu.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSendOtpPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSendOtpPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isSendOtpPending ? 'Đang gửi mã...' : 'Gửi mã OTP tới Email'}</span>
          </button>
        </form>
      ) : (
        <form action={verifyOtpAction} className="space-y-4">
          <input type="hidden" name="next" value={nextPath} />
          <input type="hidden" name="email" value={resolvedOtpEmail} />
          <input type="hidden" name="otpType" value="email" />

          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              Đã gửi mã đăng nhập tới <strong className="text-white">{resolvedOtpEmail}</strong>.
              Bạn có thể nhập mã số bên dưới hoặc bấm trực tiếp liên kết trong email.
            </div>
          </div>

          <div>
            <label htmlFor="otp-token" className="mb-1.5 block text-xs font-medium text-[#F2F2F5]">
              Mã xác thực OTP
            </label>
            <input
              id="otp-token"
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
            disabled={isVerifyOtpPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isVerifyOtpPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isVerifyOtpPending ? 'Đang kiểm tra mã...' : 'Xác nhận & Đăng nhập'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOtpStepSent(false);
              window.location.reload();
            }}
            className="w-full text-center text-xs text-[#9A9AA8] hover:text-white"
          >
            ← Đổi địa chỉ email khác
          </button>
        </form>
      )}
    </AuthShell>
  );
}
