import type { Metadata } from 'next';
import ForgotPasswordView from '@/components/auth/ForgotPasswordView';

export const metadata: Metadata = {
  title: 'Quên mật khẩu',
  description: 'Khôi phục mật khẩu tài khoản PHIMHAY qua địa chỉ email.',
};

/**
 * Trang yêu cầu đặt lại mật khẩu (/quen-mat-khau)
 */
export default function ForgotPasswordPage() {
  return <ForgotPasswordView />;
}
