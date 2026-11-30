'use client';

import { useSyncExternalStore } from 'react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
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
import {
  clearSyncQueue,
  enqueueSyncMutation,
  readSyncQueue,
  replaceSyncQueue,
} from './queue';
import {
  executeRemoteMutation,
  pullCloudPersonalization,
  pushBundleToCloud,
} from './remote';

export type SyncStateKind =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'schema_missing'
  | 'error';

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
let isFlushing = false;
let isPulling = false;
let engineCleanup: (() => void) | null = null;

const DEBOUNCE_FLUSH_MS = 2000;

/**
 * Cập nhật snapshot trạng thái đồng bộ và thông báo cho mọi component đang theo dõi
 */
function updateStatus(partial: Partial<SyncStatusSnapshot>): void {
  currentSnapshot = {
    ...currentSnapshot,
    ...partial,
  };
  statusSubscribers.forEach((cb) => cb());
}

/**
 * Đẩy toàn bộ các thao tác trong hàng đợi lên Supabase tuần tự theo thứ tự nhân quả
 */
export async function flushSyncQueueNow(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }

  if (!activeUserId || isFlushing) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateStatus({ state: 'offline', pendingCount: readSyncQueue().length });
    return;
  }

  const supabase = createBrowserSupabaseClient();
  if (!supabase) return;

  const queue = readSyncQueue();
  if (queue.length === 0) return;

  isFlushing = true;
  updateStatus({ state: 'syncing', pendingCount: queue.length });

  const remaining: PersonalizationMutation[] = [];
  let hitSchemaMissing = false;

  try {
    for (let i = 0; i < queue.length; i += 1) {
      const op = queue[i];
      if (!activeUserId) break;

      const res = await executeRemoteMutation(supabase, activeUserId, op);
      if (!res.ok) {
        if (res.schemaMissing) {
          hitSchemaMissing = true;
          remaining.push(...queue.slice(i));
          break;
        }
        remaining.push(op);
      }
    }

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
 * Đặt lịch đẩy hàng đợi sau khoảng trễ ngắn (debounce 2 giây) để gom nhiều thao tác liên tiếp
 */
function scheduleFlush(): void {
  if (!activeUserId) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    void flushSyncQueueNow();
  }, DEBOUNCE_FLUSH_MS);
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

  const supabase = createBrowserSupabaseClient();
  if (!supabase) return;

  isPulling = true;
  updateStatus({ state: 'syncing' });

  try {
    // Xả hàng đợi cục bộ trước để đám mây nhận các thao tác xóa/cập nhật mới nhất
    await flushSyncQueueNow();

    const userIdSnapshot = activeUserId;
    if (!userIdSnapshot) return;

    const pulled = await pullCloudPersonalization(supabase, userIdSnapshot);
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
      await pushBundleToCloud(supabase, userIdSnapshot, fullMerged);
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
    scheduleFlush();
  });

  const handleOnline = () => {
    void syncWithCloudNow({ pushMerged: false });
  };

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      void syncWithCloudNow({ pushMerged: false });
    } else if (document.visibilityState === 'hidden') {
      void flushSyncQueueNow();
    }
  };

  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);

  engineCleanup = () => {
    unsubscribeMutations();
    window.removeEventListener('online', handleOnline);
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
