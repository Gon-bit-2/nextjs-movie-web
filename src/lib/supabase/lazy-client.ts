'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './env';

let lazyClientPromise: Promise<SupabaseClient | null> | null = null;

/**
 * Kiểm tra nhanh trên trình duyệt xem người dùng có cookie phiên sb-* của Supabase hay không.
 * Giúp khách vãng lai không phải tải và parse gói SDK ~277KB trên mọi trang công khai.
 */
export function hasBrowserSupabaseCookie(): boolean {
  if (typeof document === 'undefined') return false;
  const raw = document.cookie;
  if (!raw) return false;
  return raw.split(';').some((part) => part.trim().startsWith('sb-'));
}

/**
 * Kiểm tra trình duyệt có dấu hiệu cần khởi tạo phiên xác thực ngay (cookie sb-* hoặc hash OAuth/khôi phục)
 */
export function shouldBootstrapAuthOnMount(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasBrowserSupabaseCookie()) return true;
  if (window.location.hash.includes('access_token')) return true;
  if (window.location.pathname === '/dat-lai-mat-khau') return true;
  return false;
}

/**
 * Nạp động (dynamic import) Supabase Browser Client chỉ khi thực sự cần dùng tới xác thực hoặc dữ liệu Cloud
 */
export async function loadBrowserSupabaseClient(): Promise<SupabaseClient | null> {
  if (!getSupabaseEnv()) return null;
  if (!lazyClientPromise) {
    lazyClientPromise = import('./client').then((mod) => mod.createBrowserSupabaseClient());
  }
  return lazyClientPromise;
}
