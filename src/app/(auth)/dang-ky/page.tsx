import { Suspense } from 'react';
import type { Metadata } from 'next';
import RegisterView from '@/components/auth/RegisterView';

export const metadata: Metadata = {
  title: 'Đăng ký thành viên',
  description: 'Tạo tài khoản PHIMHAY miễn phí để đồng bộ tiến độ xem, tạo playlist và nhận thông báo tập mới.',
};

/**
 * Trang Đăng ký tài khoản mới (/dang-ky) bọc trong Suspense cho tham số ?next=
 */
export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto min-h-[75vh] max-w-[460px] px-4 pt-28">
          <div className="h-[520px] animate-pulse rounded-2xl bg-[#14141A]" />
        </div>
      }
    >
      <RegisterView />
    </Suspense>
  );
}
