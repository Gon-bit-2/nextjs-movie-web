/**
 * Cấu hình biến môi trường Supabase an toàn cho cả Client và Server
 */
export interface SupabasePublicEnv {
  url: string;
  publishableKey: string;
}

/**
 * Đọc URL và Publishable/Anon Key của Supabase, trả về null nếu chưa cấu hình
 */
export function getSupabaseEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!url || !publishableKey) {
    return null;
  }

  return { url, publishableKey };
}

/**
 * Kiểm tra dự án đã cấu hình đầy đủ biến môi trường Supabase công khai hay chưa
 */
export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

/**
 * Đọc Secret / Service Role Key chỉ dành riêng cho môi trường Server (nếu có)
 */
export function getSupabaseSecretKey(): string | null {
  if (typeof window !== 'undefined') {
    return null;
  }

  const secret = (
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();

  return secret || null;
}
