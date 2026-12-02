'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnInView } from 'react-intersection-observer';
import { Loader2 } from 'lucide-react';
import type { LoadMoreType } from '@/app/actions/movie';
import MovieCard from '@/components/common/MovieCard';
import type { ListFilters, Movie } from '@/types';

interface LoadMoreProps {
  type: LoadMoreType;
  slugOrKeyword: string;
  filters?: ListFilters;
  initialHasMore?: boolean;
}

/**
 * Tạo chuỗi query cho API GET /api/movies/list giữ nguyên toàn bộ bộ lọc phía server
 */
function buildLoadMoreApiUrl(
  type: LoadMoreType,
  target: string,
  page: number,
  filters: ListFilters,
): string {
  const params = new URLSearchParams({
    type,
    target,
    page: String(page),
  });

  if (filters.category) params.set('category', filters.category);
  if (filters.country) params.set('country', filters.country);
  if (filters.year) params.set('year', filters.year);
  if (filters.sort_field) params.set('sort_field', filters.sort_field);
  if (filters.sort_type) params.set('sort_type', filters.sort_type);
  if (filters.sort_lang) params.set('sort_lang', filters.sort_lang);
  if (filters.limit) params.set('limit', String(filters.limit));

  return `/api/movies/list?${params.toString()}`;
}

/**
 * Thành phần cuộn vô hạn tải thêm trang phim kế tiếp qua HTTP GET có bộ đệm trình duyệt & CDN (không chặn hàng đợi điều hướng Router)
 */
export default function LoadMore({
  type,
  slugOrKeyword,
  filters,
  initialHasMore = true,
}: LoadMoreProps) {
  const filterKey = JSON.stringify(filters ?? {});
  const [movies, setMovies] = useState<Movie[]>([]);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const pageRef = useRef(2);
  const hasMoreRef = useRef(initialHasMore);
  const isLoadingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // Đặt lại danh sách, hủy request đang bay và đặt lại chỉ số trang khi đổi đường dẫn hoặc bộ lọc
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMovies([]);
    setHasMore(initialHasMore);
    pageRef.current = 2;
    hasMoreRef.current = initialHasMore;
    isLoadingRef.current = false;

    return () => {
      abortRef.current?.abort();
    };
  }, [type, slugOrKeyword, filterKey, initialHasMore]);

  /**
   * Tải trang kế tiếp bằng GET /api/movies/list và ghép nối mượt vào lưới hiện tại
   */
  const loadNextPage = useCallback(async () => {
    if (!hasMoreRef.current || isLoadingRef.current) return;
    isLoadingRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const parsedFilters = JSON.parse(filterKey) as ListFilters;
      const url = buildLoadMoreApiUrl(type, slugOrKeyword, pageRef.current, parsedFilters);
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        hasMoreRef.current = false;
        setHasMore(false);
        return;
      }

      const result = (await res.json()) as { items?: Movie[]; hasMore?: boolean };
      const items = Array.isArray(result.items) ? result.items : [];

      if (items.length > 0) {
        setMovies((prev) => [...prev, ...items]);
        pageRef.current += 1;
      }

      if (!result.hasMore || items.length === 0) {
        hasMoreRef.current = false;
        setHasMore(false);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      hasMoreRef.current = false;
      setHasMore(false);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      isLoadingRef.current = false;
    }
  }, [filterKey, slugOrKeyword, type]);

  const sentinelRef = useOnInView(
    (inView) => {
      if (inView) {
        void loadNextPage();
      }
    },
    { threshold: 0, rootMargin: '500px 0px', skip: !hasMore },
  );

  if (!hasMore && movies.length === 0) return null;

  return (
    <>
      {movies.length > 0 && (
        <div className="cv-grid-batch col-span-full mt-4 grid w-full grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
          {movies.map((movie, index) => (
            <MovieCard key={`${movie._id}-${index}`} movie={movie} variant="poster" />
          ))}
        </div>
      )}

      {hasMore && (
        <div ref={sentinelRef} className="col-span-full flex justify-center py-10">
          <Loader2 className="h-7 w-7 animate-spin text-[#E50914]" />
        </div>
      )}
    </>
  );
}
