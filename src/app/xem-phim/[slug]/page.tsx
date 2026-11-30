import { Suspense } from 'react';
import { preconnect } from 'react-dom';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getMovieDetail, getMoviesByGenre } from '@/lib/services/movie';
import MovieCard from '@/components/common/MovieCard';
import WatchExperience from '@/components/player/WatchExperience';

interface WatchPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/**
 * Tách origin (protocol + host) của luồng m3u8 ngay trên server để trình duyệt mở kết nối TLS sớm nhất
 */
function extractStreamOriginServer(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Khung chờ cho phần phim đề xuất bên dưới trình phát
 */
function WatchRelatedSkeleton() {
  return (
    <section className="mt-10 px-3 sm:px-0" aria-hidden="true">
      <div className="mb-4 h-7 w-44 animate-pulse rounded bg-[#1E1E26]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="aspect-[2/3] animate-pulse rounded-[10px] bg-[#14141A]" />
        ))}
      </div>
    </section>
  );
}

/**
 * Server Component tải danh sách phim gợi ý bất đồng bộ, không chặn tốc độ khởi chạy của trình phát video
 */
async function WatchRelatedSection({
  genreSlug,
  currentSlug,
}: {
  genreSlug?: string;
  currentSlug: string;
}) {
  if (!genreSlug) return null;
  const relatedRes = await getMoviesByGenre(genreSlug, 1, { limit: 8 });
  const relatedMovies = (relatedRes?.items || [])
    .filter((item) => item.slug !== currentSlug)
    .slice(0, 6);

  if (relatedMovies.length === 0) return null;

  return (
    <section className="mt-10 px-3 sm:px-0">
      <h2 className="font-display mb-4 text-xl font-bold tracking-wide text-white uppercase md:text-2xl">
        Có thể bạn thích
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {relatedMovies.map((item) => (
          <MovieCard key={item._id} movie={item} />
        ))}
      </div>
    </section>
  );
}

/**
 * Tạo metadata SEO động cho trang xem phim bao gồm tên phim và số tập hiện tại
 */
export async function generateMetadata({
  params,
  searchParams,
}: WatchPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { tap } = await searchParams;
  const data = await getMovieDetail(slug);
  if (!data?.movie) return { title: 'Không tìm thấy phim' };

  const firstGenreSlug = data.movie.category?.[0]?.slug;
  if (firstGenreSlug) {
    void getMoviesByGenre(firstGenreSlug, 1, { limit: 8 });
  }

  const currentEp = typeof tap === 'string' && tap ? ` - Tập ${tap}` : '';
  return {
    title: `Đang xem: ${data.movie.name}${currentEp}`,
    description:
      data.seoOnPage?.descriptionHead ||
      data.movie.content?.replace(/<[^>]+>/g, '').slice(0, 155),
  };
}

/**
 * Trang xem phim (/xem-phim/[slug]): đọc tham số ?tap, ?server và ?t (mốc thời gian chia sẻ)
 */
export default async function WatchPage({ params, searchParams }: WatchPageProps) {
  const { slug } = await params;
  const { tap, server, t } = await searchParams;

  const data = await getMovieDetail(slug);
  if (!data || !data.movie) return notFound();

  const servers = data.episodes || [];
  const serverParam = Array.isArray(server) ? server[0] : server;
  const tapParam = Array.isArray(tap) ? tap[0] : tap;
  const timeParam = Array.isArray(t) ? t[0] : t;

  const hasExplicitServerParam = Boolean(serverParam && serverParam.trim());
  const parsedServerIndex = serverParam ? Math.max(0, parseInt(serverParam, 10) - 1) : 0;
  const safeServerIndex =
    parsedServerIndex >= 0 && parsedServerIndex < servers.length ? parsedServerIndex : 0;

  const serverEpisodes = servers[safeServerIndex]?.server_data || [];
  const parsedEpIndex = tapParam ? Math.max(0, parseInt(tapParam, 10) - 1) : 0;
  const safeEpIndex =
    parsedEpIndex >= 0 && parsedEpIndex < serverEpisodes.length ? parsedEpIndex : 0;

  const parsedStartTime = timeParam ? parseInt(timeParam, 10) : NaN;
  const initialStartTime =
    Number.isFinite(parsedStartTime) && parsedStartTime > 0 ? parsedStartTime : undefined;

  // Mở sẵn kết nối TLS tới máy chủ phát HLS ngay trong HTML trả về từ Server
  const initialM3u8Origin = extractStreamOriginServer(serverEpisodes[safeEpIndex]?.link_m3u8);
  if (initialM3u8Origin) {
    preconnect(initialM3u8Origin, { crossOrigin: 'anonymous' });
  }
  preconnect('https://player.phimapi.com');

  const firstGenreSlug = data.movie.category?.[0]?.slug;

  return (
    <WatchExperience
      movie={data.movie}
      servers={servers}
      initialServerIndex={safeServerIndex}
      hasExplicitServerParam={hasExplicitServerParam}
      initialEpisodeIndex={safeEpIndex}
      initialStartTime={initialStartTime}
      relatedSection={
        <Suspense fallback={<WatchRelatedSkeleton />}>
          <WatchRelatedSection genreSlug={firstGenreSlug} currentSlug={data.movie.slug} />
        </Suspense>
      }
    />
  );
}
