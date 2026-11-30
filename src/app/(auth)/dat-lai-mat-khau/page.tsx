import type { Metadata } from 'next';
import ResetPasswordView from '@/components/auth/ResetPasswordView';

export const metadata: Metadata = {
  title: 'Đặt mật khẩu mới',
  description: 'Cập nhật mật khẩu mới cho tài khoản PHIMHAY của bạn.',
};

/**
 * Trang cập nhật mật khẩu mới (/dat-lai-mat-khau)
 */
export default function ResetPasswordPage() {
  return <ResetPasswordView />;
}
