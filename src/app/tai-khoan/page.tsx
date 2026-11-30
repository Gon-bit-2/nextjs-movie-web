import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import AccountSettingsView from '@/components/auth/AccountSettingsView';

export const metadata: Metadata = {
  title: 'Quản lý tài khoản',
  description: 'Cập nhật hồ sơ cá nhân, ảnh đại diện, gu thể loại và cài đặt đồng bộ trên PHIMHAY.',
};

/**
 * Trang Quản lý Tài khoản (/tai-khoan): kiểm tra nghiêm ngặt phiên người dùng ở phía Server bằng getUser()
 */
export default async function AccountPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect('/dang-nhap?next=/tai-khoan');
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/dang-nhap?next=/tai-khoan');
  }

  return <AccountSettingsView />;
}
