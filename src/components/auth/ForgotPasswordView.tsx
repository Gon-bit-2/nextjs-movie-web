'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { requestPasswordResetAction, type AuthActionResult } from '@/app/actions/auth';
import AuthShell from './AuthShell';

/**
 * Biểu mẫu yêu cầu gửi liên kết đặt lại mật khẩu qua Email
 */
export default function ForgotPasswordView() {
  const [state, formAction, isPending] = useActionState<AuthActionResult | null, FormData>(
    requestPasswordResetAction,
    null,
  );

  return (
    <AuthShell
      badge="Khôi phục tài khoản"
      title="Quên mật khẩu"
      subtitle="Nhập địa chỉ email đăng ký để nhận liên kết tạo mật khẩu mới."
      footer={
        <p>
          Nhớ mật khẩu rồi?{' '}
          <Link
            href="/dang-nhap"
            className="font-semibold text-white transition hover:text-[#E50914]"
          >
            Quay lại Đăng nhập →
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
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>{state.message}</p>
          </div>
          <Link
            href="/dang-nhap"
            className="inline-flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
          >
            Về trang Đăng nhập
          </Link>
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          <div>
            <label
              htmlFor="reset-email"
              className="mb-1.5 block text-xs font-medium text-[#F2F2F5]"
            >
              Địa chỉ Email của bạn
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9A9AA8]" />
              <input
                id="reset-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                defaultValue={state?.email || ''}
                placeholder="ban@example.com"
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0D] py-2.5 pr-3.5 pl-10 text-sm text-white placeholder-[#6E6E7A] transition focus:border-[#E50914] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isPending ? 'Đang gửi yêu cầu...' : 'Gửi liên kết khôi phục'}</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}
