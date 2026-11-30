'use client';

import type { PersonalizationMutation } from '@/lib/storage/movie-personalization';
import { readStorageValue, removeStorageValue, writeStorageValue } from '@/lib/storage/client';

export const SYNC_QUEUE_KEY = 'movie-app:sync-queue:v1';

/**
 * Trả về khóa định danh duy nhất cho một thao tác đồng bộ để gộp trùng lặp
 */
export function getMutationDedupeKey(mutation: PersonalizationMutation): string {
  switch (mutation.kind) {
    case 'upsert_progress':
    case 'delete_progress_episode':
      return `progress:${mutation.kind === 'upsert_progress' ? mutation.item.slug : mutation.slug}:${mutation.kind === 'upsert_progress' ? mutation.item.episodeIndex : mutation.episodeIndex}`;
    case 'delete_progress_movie':
      return `progress_movie:${mutation.slug}`;
    case 'clear_all_progress':
      return 'progress_clear_all';
    case 'upsert_saved':
    case 'delete_saved':
      return `saved:${mutation.kind === 'upsert_saved' ? mutation.item.slug : mutation.slug}`;
    case 'upsert_like':
      return `like:${mutation.item.slug}`;
    case 'upsert_prefs':
      return 'prefs';
  }
}

/**
 * Hợp nhất một thao tác mới vào danh sách hàng đợi hiện có, tự loại bỏ các thao tác cũ bị ghi đè
 */
export function coalesceMutationIntoQueue(
  currentQueue: PersonalizationMutation[],
  incoming: PersonalizationMutation,
): PersonalizationMutation[] {
  // Xóa sạch lịch sử xem sẽ vô hiệu hóa toàn bộ thao tác tiến độ xem đang chờ trước đó
  if (incoming.kind === 'clear_all_progress') {
    const remaining = currentQueue.filter(
      (op) =>
        op.kind !== 'upsert_progress' &&
        op.kind !== 'delete_progress_episode' &&
        op.kind !== 'delete_progress_movie' &&
        op.kind !== 'clear_all_progress',
    );
    return [...remaining, incoming];
  }

  // Xóa tiến độ 1 bộ phim sẽ loại bỏ mọi upsert_progress / delete_progress_episode của cùng slug đó
  if (incoming.kind === 'delete_progress_movie') {
    const remaining = currentQueue.filter((op) => {
      if (op.kind === 'upsert_progress' && op.item.slug === incoming.slug) return false;
      if (op.kind === 'delete_progress_episode' && op.slug === incoming.slug) return false;
      if (op.kind === 'delete_progress_movie' && op.slug === incoming.slug) return false;
      return true;
    });
    return [...remaining, incoming];
  }

  const incomingKey = getMutationDedupeKey(incoming);
  const filtered = currentQueue.filter((op) => getMutationDedupeKey(op) !== incomingKey);
  return [...filtered, incoming];
}

/**
 * Đọc hàng đợi các thao tác chờ đồng bộ từ localStorage
 */
export function readSyncQueue(): PersonalizationMutation[] {
  return readStorageValue<PersonalizationMutation[]>(SYNC_QUEUE_KEY, []);
}

/**
 * Thêm một thao tác vào hàng đợi bền vững trong localStorage
 */
export function enqueueSyncMutation(mutation: PersonalizationMutation): PersonalizationMutation[] {
  const next = coalesceMutationIntoQueue(readSyncQueue(), mutation);
  writeStorageValue(SYNC_QUEUE_KEY, next);
  return next;
}

/**
 * Ghi đè lại danh sách hàng đợi sau khi đã xử lý thành công một phần hoặc toàn bộ
 */
export function replaceSyncQueue(queue: PersonalizationMutation[]): void {
  if (queue.length === 0) {
    removeStorageValue(SYNC_QUEUE_KEY);
    return;
  }
  writeStorageValue(SYNC_QUEUE_KEY, queue);
}

/**
 * Xóa toàn bộ hàng đợi đồng bộ
 */
export function clearSyncQueue(): void {
  removeStorageValue(SYNC_QUEUE_KEY);
}
