import MovieListingSkeleton from '@/components/movies/MovieListingSkeleton';

/**
 * Màn hình khung chờ cho trang Danh mục phim (/danh-sach/[slug])
 */
export default function CategoryLoading() {
  return <MovieListingSkeleton />;
}
