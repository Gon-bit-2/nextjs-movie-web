import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabaseEnv, getSupabaseSecretKey } from './env';

/**
 * Khởi tạo Supabase client cho Server Components, Server Actions và Route Handlers
 */
export async function createServerSupabaseClient(): Promise<SupabaseClient | null> {
  const env = getSupabaseEnv();
  if (!env) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Component chỉ đọc cookie; việc ghi mới đã do src/proxy.ts xử lý
        }
      },
    },
  });
}

/**
 * Khởi tạo Supabase Admin client ở phía Server (chỉ khi cấu hình SUPABASE_SECRET_KEY)
 */
export function createAdminSupabaseClient(): SupabaseClient | null {
  const env = getSupabaseEnv();
  const secretKey = getSupabaseSecretKey();
  if (!env || !secretKey) {
    return null;
  }

  return createClient(env.url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
