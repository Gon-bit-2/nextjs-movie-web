'use client';

import { useSyncExternalStore } from 'react';
import { loadBrowserSupabaseClient } from '@/lib/supabase/lazy-client';
import { mergePersonalizationBundles } from '@/lib/storage/merge';
import {
  MAX_PROGRESS_ITEMS,
  getLikes,
  getMyList,
  getPlayerPreferences,
  getRecentSearches,
  getWatchProgress,
  hydratePersonalizationFromCloud,
  subscribePersonalizationMutations,
  type PersonalizationMutation,
} from '@/lib/storage/movie-personalization';
import { clearSyncQueue, enqueueSyncMutation, readSyncQueue, replaceSyncQueue } from './queue';

export type SyncStateKind = 'idle' | 'syncing' | 'synced' | 'offline' | 'schema_missing' | 'error';

export interface SyncStatusSnapshot {
  state: SyncStateKind;
  lastSyncedAt: number | null;
  pendingCount: number;
  cloudWatchCount: number;
}

const SERVER_SNAPSHOT: SyncStatusSnapshot = {
  state: 'idle',
  lastSyncedAt: null,
  pendingCount: 0,
  cloudWatchCount: 0,
};

let currentSnapshot: SyncStatusSnapshot = { ...SERVER_SNAPSHOT };
const statusSubscribers = new Set<() => void>();

let activeUserId: string | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushScheduledForAt: number = 0;
let isFlushing = false;
let isPulling = false;
let engineCleanup: (() => void) | null = null;

export const URGENT_FLUSH_DELAY_MS = 2000;
export const PROGRESS_SYNC_WINDOW_MS = 35_000;
const MIN_VISIBILITY_PULL_INTERVAL_MS = 60_000;

/**
 * Cập nhật snapshot trạng thái đồng bộ có kiểm tra trùng lặp nông (chống re-render thừa mỗi 5s lưu tiến độ)
 */
function updateStatus(partial: Partial<SyncStatusSnapshot>): void {
  const nextState = partial.state ?? currentSnapshot.state;
  const nextLastSynced =
    partial.lastSyncedAt !== undefined ? partial.lastSyncedAt : currentSnapshot.lastSyncedAt;
  const nextPending = partial.pendingCount ?? currentSnapshot.pendingCount;
  const nextCloudCount = partial.cloudWatchCount ?? currentSnapshot.cloudWatchCount;

  if (
    nextState === currentSnapshot.state &&
    nextLastSynced === currentSnapshot.lastSyncedAt &&
    nextPending === currentSnapshot.pendingCount &&
    nextCloudCount === currentSnapshot.cloudWatchCount
  ) {
    return;
  }

  currentSnapshot = {
    state: nextState,
    lastSyncedAt: nextLastSynced,
    pendingCount: nextPending,
    cloudWatchCount: nextCloudCount,
  };
  statusSubscribers.forEach((cb) => cb());
}

/**
 * Xác định độ trễ đẩy Cloud phù hợp cho từng loại thao tác:
 * - Nhịp xem phim tự động mỗi 5s được gom vào cửa sổ 35s/lần (giảm ~90% request mạng tranh chấp với HLS)
 * - Thao tác chủ động (Lưu, Thích, Cài đặt, Tạm dừng, Xem xong) được đẩy nhanh sau 2s
 */
export function resolveMutationFlushDelayMs(mutation: PersonalizationMutation): number {
  if (mutation.kind === 'upsert_progress' && !mutation.urgent && !mutation.item.completed) {
    return PROGRESS_SYNC_WINDOW_MS;
  }
  return URGENT_FLUSH_DELAY_MS;
}

/**
 * Đẩy toàn bộ các thao tác trong hàng đợi lên Supabase theo lô tối ưu
 */
export async function flushSyncQueueNow(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
    flushScheduledForAt = 0;
  }

  if (!activeUserId || isFlushing) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateStatus({ state: 'offline', pendingCount: readSyncQueue().length });
    return;
  }

  const queue = readSyncQueue();
  if (queue.length === 0) return;

  const [supabase, remote] = await Promise.all([loadBrowserSupabaseClient(), import('./remote')]);
  if (!supabase) return;

  isFlushing = true;
  updateStatus({ state: 'syncing', pendingCount: queue.length });

  try {
    const { remaining, schemaMissing: hitSchemaMissing } =
      await remote.executeRemoteMutationsBatch(supabase, activeUserId, queue);

    replaceSyncQueue(remaining);

    if (hitSchemaMissing) {
      updateStatus({ state: 'schema_missing', pendingCount: remaining.length });
    } else if (remaining.length > 0) {
      updateStatus({ state: 'error', pendingCount: remaining.length });
    } else {
      updateStatus({
        state: 'synced',
        lastSyncedAt: Date.now(),
        pendingCount: 0,
      });
    }
  } finally {
    isFlushing = false;
  }
}

/**
 * Đặt lịch đẩy hàng đợi thông minh theo cửa sổ tối đa (Max-Wait Window):
 * Không lùi vô hạn khi video chạy liên tục, nhưng tự rút ngắn ngay lập tức nếu có thao tác ưu tiên cao (2s)
 */
function scheduleFlush(delayMs: number): void {
  if (!activeUserId) return;
  const targetAt = Date.now() + delayMs;

  // Giữ nguyên bộ hẹn giờ hiện tại nếu nó sắp nổ sớm hơn mốc mới
  if (flushTimer && flushScheduledForAt > 0 && flushScheduledForAt <= targetAt) {
    return;
  }

  if (flushTimer) {
    clearTimeout(flushTimer);
  }

  flushScheduledForAt = targetAt;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushScheduledForAt = 0;
    void flushSyncQueueNow();
  }, delayMs);
}

/**
 * Kéo dữ liệu mới nhất từ đám mây, gộp hai chiều với dữ liệu cục bộ và đẩy phần chênh lệch lên Supabase
 */
export async function syncWithCloudNow(options: { pushMerged?: boolean } = {}): Promise<void> {
  if (!activeUserId || isPulling) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateStatus({ state: 'offline', pendingCount: readSyncQueue().length });
    return;
  }

  const [supabase, remote] = await Promise.all([loadBrowserSupabaseClient(), import('./remote')]);
  if (!supabase) return;

  isPulling = true;
  updateStatus({ state: 'syncing' });

  try {
    // Xả hàng đợi cục bộ trước để đám mây nhận các thao tác xóa/cập nhật mới nhất
    await flushSyncQueueNow();

    const userIdSnapshot = activeUserId;
    if (!userIdSnapshot) return;

    const pulled = await remote.pullCloudPersonalization(supabase, userIdSnapshot);
    if (pulled.status === 'schema_missing') {
      updateStatus({ state: 'schema_missing', pendingCount: readSyncQueue().length });
      return;
    }

    if (pulled.status === 'error') {
      updateStatus({ state: 'error', pendingCount: readSyncQueue().length });
      return;
    }

    const localBundle = {
      watchProgress: getWatchProgress(),
      myList: getMyList(),
      likes: getLikes(),
      recentSearches: getRecentSearches(),
      playerPrefs: getPlayerPreferences(),
    };

    // Gộp giữ không giới hạn để đẩy đầy đủ lên Cloud, còn localStorage giữ tối đa 36 tiến độ
    const fullMerged = mergePersonalizationBundles(localBundle, pulled.bundle, {
      maxProgressItems: Infinity,
      maxRecentSearches: 8,
      preferIncomingPrefs: true,
    });

    hydratePersonalizationFromCloud({
      ...fullMerged,
      watchProgress: fullMerged.watchProgress.slice(0, MAX_PROGRESS_ITEMS),
    });

    if (options.pushMerged) {
      await remote.pushBundleToCloud(supabase, userIdSnapshot, fullMerged);
    }

    updateStatus({
      state: 'synced',
      lastSyncedAt: Date.now(),
      pendingCount: readSyncQueue().length,
      cloudWatchCount: Math.max(pulled.totalCloudWatchCount, fullMerged.watchProgress.length),
    });
  } finally {
    isPulling = false;
  }
}

/**
 * Khởi động bộ đồng bộ cho một userId cụ thể (tự hủy đăng ký phiên trước nếu có)
 */
export function startSyncEngineForUser(userId: string): void {
  if (activeUserId === userId && engineCleanup) {
    return;
  }

  stopSyncEngine({ clearQueue: false });
  activeUserId = userId;
  updateStatus({ pendingCount: readSyncQueue().length });

  const unsubscribeMutations = subscribePersonalizationMutations((mutation) => {
    if (!activeUserId) return;
    const queue = enqueueSyncMutation(mutation);
    updateStatus({ pendingCount: queue.length });
    scheduleFlush(resolveMutationFlushDelayMs(mutation));
  });

  const handleOnline = () => {
    void syncWithCloudNow({ pushMerged: false });
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      const lastSync = currentSnapshot.lastSyncedAt;
      if (!lastSync || Date.now() - lastSync >= MIN_VISIBILITY_PULL_INTERVAL_MS) {
        void syncWithCloudNow({ pushMerged: false });
      }
    } else if (document.visibilityState === 'hidden') {
      void flushSyncQueueNow();
    }
  };

  const handlePageHide = () => {
    void flushSyncQueueNow();
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('pagehide', handlePageHide);
  document.addEventListener('visibilitychange', handleVisibility);

  engineCleanup = () => {
    unsubscribeMutations();
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('pagehide', handlePageHide);
    document.removeEventListener('visibilitychange', handleVisibility);
  };

  // Đồng bộ hai chiều ngay khi bắt đầu phiên để gộp cả dữ liệu khách đã xem trước khi đăng nhập
  void syncWithCloudNow({ pushMerged: true });
}

/**
 * Dừng bộ đồng bộ khi người dùng đăng xuất
 */
export function stopSyncEngine(options: { clearQueue?: boolean } = { clearQueue: true }): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
    flushScheduledForAt = 0;
  }
  if (engineCleanup) {
    engineCleanup();
    engineCleanup = null;
  }
  activeUserId = null;
  if (options.clearQueue) {
    clearSyncQueue();
  }
  updateStatus({
    state: 'idle',
    lastSyncedAt: null,
    pendingCount: 0,
    cloudWatchCount: 0,
  });
}

/**
 * Hook theo dõi trạng thái đồng bộ đám mây thời gian thực cho giao diện Thư viện & Menu người dùng
 */
export function useSyncStatus(): SyncStatusSnapshot {
  return useSyncExternalStore(
    (onStoreChange) => {
      statusSubscribers.add(onStoreChange);
      return () => {
        statusSubscribers.delete(onStoreChange);
      };
    },
    () => currentSnapshot,
    () => SERVER_SNAPSHOT,
  );
}
