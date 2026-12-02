'use client';

export const STORAGE_EVENT = 'movie-app-storage-change';

interface MemoryCacheEntry {
  raw: string | null;
  parsed: unknown;
}

const memoryCache = new Map<string, MemoryCacheEntry>();
let storageRevision = 0;

/**
 * Trả về số thứ tự phiên bản thay đổi hiện tại trong RAM để so sánh O(1) không cần nối chuỗi JSON
 */
export function getStorageRevision(): number {
  return storageRevision;
}

/**
 * Xóa bộ đệm RAM và tăng phiên bản khi nhận sự kiện thay đổi từ tab trình duyệt khác
 */
export function bumpStorageRevisionFromExternal(): void {
  memoryCache.clear();
  storageRevision += 1;
}

/**
 * Đọc dữ liệu từ bộ nhớ đệm RAM O(1) (0 lần chạm localStorage.getItem sau lần nạp đầu tiên):
 * Tự động phát hiện khi localStorage bị xóa trắng (length === 0) để giữ an toàn cho kiểm thử và DevTools
 */
export function readStorageValue<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;

  try {
    if (window.localStorage.length === 0) {
      if (memoryCache.size > 0) {
        memoryCache.clear();
      }
      return fallback;
    }

    const cached = memoryCache.get(key);
    if (cached !== undefined) {
      return cached.raw === null ? fallback : (cached.parsed as T);
    }

    const rawValue = window.localStorage.getItem(key);
    if (rawValue === null) {
      memoryCache.set(key, { raw: null, parsed: null });
      return fallback;
    }

    const parsed = JSON.parse(rawValue) as T;
    memoryCache.set(key, { raw: rawValue, parsed });
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Ghi giá trị xuống localStorage, cập nhật ngay bộ nhớ đệm O(1) và phát thông báo kèm tên khóa vừa đổi
 */
export function writeStorageValue<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;

  try {
    const serialized = JSON.stringify(value);
    window.localStorage.setItem(key, serialized);
    memoryCache.set(key, { raw: serialized, parsed: value });
    storageRevision += 1;
    window.dispatchEvent(
      new CustomEvent(STORAGE_EVENT, { detail: { key, revision: storageRevision } }),
    );
  } catch {
    // Bỏ qua nếu bộ nhớ trình duyệt đầy hoặc bị chặn quyền ghi ở chế độ ẩn danh nghiêm ngặt
  }
}

/**
 * Xóa một khóa khỏi localStorage và làm sạch bản ghi tương ứng trong bộ nhớ đệm RAM
 */
export function removeStorageValue(key: string): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(key);
    memoryCache.set(key, { raw: null, parsed: null });
    storageRevision += 1;
    window.dispatchEvent(
      new CustomEvent(STORAGE_EVENT, { detail: { key, revision: storageRevision } }),
    );
  } catch {
    // Bỏ qua lỗi quyền truy cập storage
  }
}
