'use client';

import dynamic from 'next/dynamic';

const MovieCommunitySection = dynamic(() => import('./MovieCommunitySection'), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="mt-12 h-44 animate-pulse rounded-2xl border border-white/10 bg-[#14141A]"
    />
  ),
});

interface LazyMovieCommunitySectionProps {
  movieSlug: string;
  movieName: string;
  currentEpisodeLabel?: string;
}

/**
 * Vỏ bọc nạp trễ (Code-Splitting) khu vực Đánh giá & Bình luận cộng đồng:
 * Tách gần 1.000 dòng mã bình luận + dịch vụ Supabase khỏi gói JS khởi tạo của trang Chi tiết và trang Xem phim
 */
export default function LazyMovieCommunitySection(props: LazyMovieCommunitySectionProps) {
  return <MovieCommunitySection {...props} />;
}
