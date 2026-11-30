'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';

let browserClient: SupabaseClient | null = null;

/**
 * Khởi tạo (hoặc tái sử dụng singleton) Supabase client trên trình duyệt
 */
export function createBrowserSupabaseClient(): SupabaseClient | null {
  const env = getSupabaseEnv();
  if (!env) {
    return null;
  }

  if (!browserClient) {
    browserClient = createBrowserClient(env.url, env.publishableKey);
  }

  return browserClient;
}
