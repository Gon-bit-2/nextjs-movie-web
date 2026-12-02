import { cache, Suspense } from 'react';
import { preconnect } from 'react-dom';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
  getHomeMovies,
  getMovieDetail,
  getMoviesByCountry,
  getMoviesByGenre,
} from '@/lib/services/movie';
import { selectWatchRecommendations } from '@/lib/services/ranking';
import MovieCard from '@/components/common/MovieCard';
import WatchExperience from '@/components/player/WatchExperience';
import WatchSimilarSidebar, {
  WatchSimilarSidebarSkeleton,
} from '@/components/player/WatchSimilarSidebar';

// Lưu đệm tĩnh cấp Full Route 30 phút cho trang xem phim (đọc ?tap=&server=&t= ở phía Client để không bị ép Dynamic SSR)
export const revalidate = 1800;

interface WatchPageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Dựng sẵn (SSG) trang xem phim cho các tác phẩm nổi bật nhất trên trang chủ ngay lúc build
 */
export async function generateStaticParams() {
  try {
    const home = await getHomeMovies();
    return (home?.items ?? []).slice(0, 12).map((movie) => ({ slug: movie.slug }));
  } catch {
    return [];
  }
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
 * Tải song song và phân tách dữ liệu gợi ý cho trang xem phim (ghi nhớ bằng React.cache theo slug nguyên thủy):
 * - similarMovies: 5 bộ phim tương tự cùng thể loại cho cột phải
 * - relatedMovies: tối đa 12 bộ phim có liên quan (không trùng 5 phim cột phải) cho phần bên dưới
 */
const getWatchSuggestions = cache(async (slug: string) => {
  const detail = await getMovieDetail(slug);
  const movie = detail?.movie;

  if (!movie) {
    return {
      similarMovies: [],
      relatedMovies: [],
      genreLabels: [] as string[],
      primaryGenreSlug: undefined as string | undefined,
    };
  }

  const primaryGenres = (movie.category || []).slice(0, 2);
  const primaryCountrySlug = movie.country?.[0]?.slug;

  const [genre1Res, genre2Res, countryRes] = await Promise.all([
    primaryGenres[0]
      ? getMoviesByGenre(primaryGenres[0].slug, 1, { limit: 20 })
      : getHomeMovies(),
    primaryGenres[1]
      ? getMoviesByGenre(primaryGenres[1].slug, 1, { limit: 16 })
      : Promise.resolve(null),
    primaryCountrySlug
      ? getMoviesByCountry(primaryCountrySlug, 1, { limit: 16 })
      : Promise.resolve(null),
  ]);

  const genreMovies = [
    ...(genre1Res?.items || []),
    ...(genre2Res?.items || []),
  ];
  const extraRelatedMovies = countryRes?.items || [];

  const { similarMovies, relatedMovies } = selectWatchRecommendations({
    currentMovie: movie,
    genreMovies,
    extraRelatedMovies,
    similarLimit: 5,
    relatedLimit: 12,
  });

  return {
    similarMovies,
    relatedMovies,
    genreLabels: primaryGenres.map((g) => g.name),
    primaryGenreSlug: primaryGenres[0]?.slug,
  };
});

/**
 * Khung chờ cho phần danh sách phim có liên quan bên dưới trình phát
 */
function WatchRelatedSkeleton() {
  return (
    <section className="px-3 sm:px-0" aria-hidden="true">
      <div className="mb-4 h-7 w-48 animate-pulse rounded bg-[#1E1E26]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="aspect-[2/3] animate-pulse rounded-[10px] bg-[#14141A]" />
        ))}
      </div>
    </section>
  );
}

/**
 * Server Component tải danh sách 5 bộ phim tương tự cùng thể loại cho cột bên phải mà không chặn trình phát
 */
async function WatchSimilarSection({ slug }: { slug: string }) {
  const { similarMovies, genreLabels } = await getWatchSuggestions(slug);
  if (similarMovies.length === 0) return null;

  return <WatchSimilarSidebar movies={similarMovies} genreLabels={genreLabels} />;
}

/**
 * Server Component tải danh sách phim có liên quan cho khu vực cuộn xuống bên dưới (đã loại trừ 5 phim cột phải)
 */
async function WatchRelatedSection({ slug }: { slug: string }) {
  const { relatedMovies, primaryGenreSlug } = await getWatchSuggestions(slug);
  if (relatedMovies.length === 0) return null;

  return (
    <section className="px-3 sm:px-0">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase md:text-2xl">
          Phim có liên quan
        </h2>
        {primaryGenreSlug && (
          <Link
            href={`/the-loai/${primaryGenreSlug}`}
            prefetch={false}
            data-prefetch="intent"
            className="text-xs font-semibold text-[#9A9AA8] transition hover:text-[#E50914]"
          >
            Xem thêm →
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {relatedMovies.map((item) => (
          <MovieCard key={item._id} movie={item} />
        ))}
      </div>
    </section>
  );
}

/**
 * Tạo metadata SEO tĩnh cấp route cho trang xem phim và khởi chạy sớm truy vấn đề xuất ngay từ chặng đầu
 */
export async function generateMetadata({ params }: WatchPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getMovieDetail(slug);
  if (!data?.movie) return { title: 'Không tìm thấy phim' };

  void getWatchSuggestions(slug);

  return {
    title: `Đang xem: ${data.movie.name}`,
    description:
      data.seoOnPage?.descriptionHead ||
      data.movie.content?.replace(/<[^>]+>/g, '').slice(0, 155),
  };
}

/**
 * Trang xem phim (/xem-phim/[slug]):
 * Phục vụ từ Full Route Cache tĩnh (<30ms), còn tham số ?tap, ?server, ?t được đồng bộ tức thì trên Client
 */
export default async function WatchPage({ params }: WatchPageProps) {
  const { slug } = await params;

  const data = await getMovieDetail(slug);
  if (!data || !data.movie) return notFound();

  const servers = data.episodes || [];

  // Mở sẵn kết nối TLS tới máy chủ phát HLS ngay trong HTML trả về từ Server
  const initialM3u8Origin = extractStreamOriginServer(servers[0]?.server_data?.[0]?.link_m3u8);
  if (initialM3u8Origin) {
    preconnect(initialM3u8Origin, { crossOrigin: 'anonymous' });
  }
  preconnect('https://player.phimapi.com');

  return (
    <div className="min-h-screen bg-[#0A0A0D]">
      <WatchExperience
        movie={data.movie}
        servers={servers}
        initialServerIndex={0}
        hasExplicitServerParam={false}
        initialEpisodeIndex={0}
        similarSidebar={
          <Suspense fallback={<WatchSimilarSidebarSkeleton />}>
            <WatchSimilarSection slug={data.movie.slug} />
          </Suspense>
        }
      />

      <div className="mx-auto max-w-[1600px] px-0 pb-14 sm:px-4 md:px-6">
        <Suspense fallback={<WatchRelatedSkeleton />}>
          <WatchRelatedSection slug={data.movie.slug} />
        </Suspense>
      </div>
    </div>
  );
}
