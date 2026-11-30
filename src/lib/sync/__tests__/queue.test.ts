// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSyncQueue,
  coalesceMutationIntoQueue,
  enqueueSyncMutation,
  readSyncQueue,
} from '../queue';
import type { PersonalizationMutation } from '@/lib/storage/movie-personalization';

describe('SyncQueue coalescing & persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('gộp nhiều lần cập nhật tiến độ của cùng một tập thành 1 bản ghi mới nhất', () => {
    enqueueSyncMutation({
      kind: 'upsert_progress',
      item: { slug: 'conan', name: 'Conan', episodeIndex: 4, currentTime: 30, updatedAt: 100 },
    });
    const queue = enqueueSyncMutation({
      kind: 'upsert_progress',
      item: { slug: 'conan', name: 'Conan', episodeIndex: 4, currentTime: 95, updatedAt: 200 },
    });

    expect(queue).toHaveLength(1);
    expect(queue[0].kind === 'upsert_progress' && queue[0].item.currentTime).toBe(95);
    expect(readSyncQueue()).toHaveLength(1);
  });

  it('loại bỏ mọi thao tác tiến độ cũ của cùng bộ phim khi người dùng xóa phim khỏi lịch sử', () => {
    let queue: PersonalizationMutation[] = [];
    queue = coalesceMutationIntoQueue(queue, {
      kind: 'upsert_progress',
      item: { slug: 'naruto', name: 'Naruto', episodeIndex: 0, currentTime: 50, updatedAt: 10 },
    });
    queue = coalesceMutationIntoQueue(queue, {
      kind: 'upsert_progress',
      item: { slug: 'naruto', name: 'Naruto', episodeIndex: 1, currentTime: 80, updatedAt: 20 },
    });
    queue = coalesceMutationIntoQueue(queue, {
      kind: 'delete_progress_movie',
      slug: 'naruto',
      timestamp: 30,
    });

    expect(queue).toHaveLength(1);
    expect(queue[0].kind).toBe('delete_progress_movie');
  });

  it('clear_all_progress dọn sạch thao tác tiến độ cũ nhưng giữ nguyên thao tác lưu phim', () => {
    enqueueSyncMutation({
      kind: 'upsert_saved',
      item: { _id: '1', slug: 'dune-2', name: 'Dune 2', addedAt: 100 },
    });
    enqueueSyncMutation({
      kind: 'upsert_progress',
      item: { slug: 'dune-2', name: 'Dune 2', episodeIndex: 0, currentTime: 600, updatedAt: 120 },
    });
    const queue = enqueueSyncMutation({
      kind: 'clear_all_progress',
      timestamp: 200,
    });

    expect(queue).toHaveLength(2);
    expect(queue[0].kind).toBe('upsert_saved');
    expect(queue[1].kind).toBe('clear_all_progress');

    clearSyncQueue();
    expect(readSyncQueue()).toEqual([]);
  });
});
