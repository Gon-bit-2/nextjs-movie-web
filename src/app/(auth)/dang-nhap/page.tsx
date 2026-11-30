import { Suspense } from 'react';
import type { Metadata } from 'next';
import LoginView from '@/components/auth/LoginView';

export const metadata: Metadata = {
  title: 'Đăng nhập',
  description: 'Đăng nhập PHIMHAY để đồng bộ lịch sử xem phim, danh sách lưu và bộ sưu tập cá nhân.',
};

/**
 * Trang Đăng nhập thành viên (/dang-nhap) bọc trong Suspense cho tham số ?next=
 */
export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto min-h-[75vh] max-w-[460px] px-4 pt-28">
          <div className="h-[460px] animate-pulse rounded-2xl bg-[#14141A]" />
        </div>
      }
    >
      <LoginView />
    </Suspense>
  );
}
