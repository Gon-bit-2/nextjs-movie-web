'use client';

import { useAuthContext, type AuthContextValue } from '@/components/auth/AuthProvider';

/**
 * Hook chính thức để đọc thông tin người dùng, hồ sơ và thao tác đăng xuất ở mọi Client Component
 */
export function useAuth(): AuthContextValue {
  return useAuthContext();
}
