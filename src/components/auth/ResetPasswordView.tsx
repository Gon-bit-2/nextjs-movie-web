'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { updatePasswordAction, type AuthActionResult } from '@/app/actions/auth';
import { evaluatePasswordStrength } from '@/lib/auth/validation';
import AuthShell from './AuthShell';

/**
 * Biểu mẫu đặt mật khẩu mới sau khi bấm liên kết khôi phục từ Email
 */
export default function ResetPasswordView() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [state, formAction, isPending] = useActionState<AuthActionResult | null, FormData>(
    updatePasswordAction,
    null,
  );

  const strength = evaluatePasswordStrength(password);

  useEffect(() => {
    if (!state?.ok) return undefined;
    const timer = window.setTimeout(() => {
      router.push('/tai-khoan');
      router.refresh();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [router, state]);

  return (
    <AuthShell
      badge="Bảo mật tài khoản"
      title="Đặt mật khẩu mới"
      subtitle="Nhập mật khẩu mới an toàn cho tài khoản PHIMHAY của bạn."
      footer={
        <p>
          <Link
            href="/dang-nhap"
            className="font-semibold text-white transition hover:text-[#E50914]"
          >
            Quay lại trang Đăng nhập
          </Link>
        </p>
      }
    >
      {state?.error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#E50914]/40 bg-[#E50914]/12 px-3.5 py-3 text-xs text-[#ffb4aa]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E50914]" />
          <span>{state.error}</span>
        </div>
      )}

      {state?.ok ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div>
            <p className="font-semibold text-white">{state.message}</p>
            <p className="mt-1">Đang chuyển bạn về trang Quản lý tài khoản...</p>
          </div>
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          <div>
            <label
              htmlFor="new-password"
              className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
            >
              Mật khẩu mới (tối thiểu 8 ký tự)
            </label>
            <div className="relative">
              <input
                id="new-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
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

            {password.length > 0 && (
              <div className="mt-2">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((level) => (
                    <div
                      key={level}
                      className={`h-1 rounded-full ${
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
              htmlFor="confirm-new-password"
              className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
            >
              Xác nhận mật khẩu mới
            </label>
            <input
              id="confirm-new-password"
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
            disabled={isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isPending ? 'Đang lưu mật khẩu...' : 'Cập nhật mật khẩu'}</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}
