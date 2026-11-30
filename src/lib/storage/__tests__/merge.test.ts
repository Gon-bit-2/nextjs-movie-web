import { describe, expect, it } from 'vitest';
import {
  mergeMovieLikesList,
  mergeSavedMoviesList,
  mergeWatchProgressList,
} from '../merge';

describe('mergeWatchProgressList', () => {
  it('ưu tiên bản ghi có updatedAt mới hơn và hỗ trợ cả giới hạn lẫn không giới hạn', () => {
    const local = [
      { slug: 'phim-a', name: 'Phim A', episodeIndex: 0, currentTime: 120, updatedAt: 1000 },
    ];
    const cloud = [
      { slug: 'phim-a', name: 'Phim A', episodeIndex: 0, currentTime: 480, updatedAt: 2500 },
      { slug: 'phim-b', name: 'Phim B', episodeIndex: 2, currentTime: 90, updatedAt: 1500 },
    ];

    const merged = mergeWatchProgressList(local, cloud, Infinity);
    expect(merged).toHaveLength(2);
    expect(merged[0].slug).toBe('phim-a');
    expect(merged[0].currentTime).toBe(480);
  });
});

describe('mergeSavedMoviesList & mergeMovieLikesList', () => {
  it('bảo toàn lastKnownEpisode khi gộp danh sách phim theo dõi', () => {
    const merged = mergeSavedMoviesList(
      [
        {
          _id: '1',
          slug: 'one-piece',
          name: 'Đảo Hải Tặc',
          lastKnownEpisode: 'Tập 1100',
          addedAt: 1000,
        },
      ],
      [
        {
          _id: '1',
          slug: 'one-piece',
          name: 'Đảo Hải Tặc',
          addedAt: 2000,
        },
      ],
    );

    expect(merged[0].lastKnownEpisode).toBe('Tập 1100');
  });

  it('tôn trọng trạng thái bỏ thích (liked=false) mới hơn trên thiết bị khác', () => {
    const merged = mergeMovieLikesList(
      [{ slug: 'mai', liked: true, name: 'Mai', updatedAt: 1000 }],
      [{ slug: 'mai', liked: false, updatedAt: 3000 }],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].liked).toBe(false);
    expect(merged[0].name).toBe('Mai');
  });
});
