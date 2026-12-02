import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Clock, Globe, Star } from 'lucide-react';
import type { Episode, MovieDetail } from '@/types';
import {
  getHomeMovies,
  getImageUrl,
  getMovieDetail,
  getMovieImages,
  getMovieKeywords,
  getMoviePeoples,
  getMoviesByGenre,
} from '@/lib/services/movie';
import ImageWithFallback from '@/components/common/ImageWithFallback';
import Breadcrumb from '@/components/common/Breadcrumb';
import MovieCard from '@/components/common/MovieCard';
import MovieActionButtons from '@/components/movies/MovieActionButtons';
import SmartWatchButton from '@/components/movies/SmartWatchButton';
import MovieDetailTabs from '@/components/movies/MovieDetailTabs';
import LazyMovieCommunitySection from '@/components/movies/LazyMovieCommunitySection';
import MovieJsonLd from '@/components/seo/MovieJsonLd';

// Lưu đệm tĩnh ISR trang chi tiết phim trong 1 giờ, cập nhật nền mượt mà khi có tập mới
export const revalidate = 3600;

interface MovieDetailProps {
  params: Promise<{ slug: string }>;
}

/**
 * Dựng sẵn (SSG) các bộ phim nổi bật nhất trên trang chủ ngay lúc build để phản hồi 0ms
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
 * Gọt bỏ toàn bộ chuỗi URL phát (link_m3u8, link_embed) khỏi danh sách tập truyền xuống trang Chi tiết:
 * Trang /phim/[slug] chỉ cần tên tập và slug để tạo Link, giúp giảm 150-300KB RSC payload cho phim bộ dài tập
 */
function stripServerStreamUrls(servers: Episode[]): Episode[] {
  return servers.map((server) => ({
    server_name: server.server_name,
    is_ai: server.is_ai,
    server_data: (server.server_data || []).map((ep) => ({
      name: ep.name,
      slug: ep.slug,
      filename: '',
      link_embed: '',
      link_m3u8: '',
    })),
  }));
}

/**
 * Khung chờ nhẹ cho danh sách phim cùng thể loại trong khi dữ liệu đang stream xuống trình duyệt
 */
function RelatedMoviesSkeleton() {
  return (
    <section className="mt-14" aria-hidden="true">
      <div className="mb-5 h-7 w-48 animate-pulse rounded bg-[#1E1E26]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="space-y-2">
            <div className="aspect-[2/3] animate-pulse rounded-[10px] bg-[#14141A]" />
            <div className="h-3.5 w-4/5 animate-pulse rounded bg-[#1E1E26]" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Server Component tải bất đồng bộ Diễn viên, Hình ảnh HD, Từ khóa và JSON-LD mà không chặn TTFB của khung chính
 */
async function MovieDetailTabsStream({
  slug,
  movie,
  lightServers,
}: {
  slug: string;
  movie: MovieDetail;
  lightServers: Episode[];
}) {
  const [peoplesRes, imagesRes, keywords] = await Promise.all([
    getMoviePeoples(slug),
    getMovieImages(slug),
    getMovieKeywords(slug),
  ]);

  return (
    <>
      <MovieJsonLd movie={movie} peoples={peoplesRes.peoples} />
      <MovieDetailTabs
        movie={movie}
        servers={lightServers}
        peoples={peoplesRes.peoples}
        profileBaseUrl={peoplesRes.profileBaseUrl}
        images={imagesRes.images}
        backdropBaseUrl={imagesRes.backdropBaseUrl}
        keywords={keywords}
      />
    </>
  );
}

/**
 * Server Component tải độc lập khối Phim cùng thể loại để không chặn TTFB của phần thông tin chính
 */
async function RelatedMoviesSection({
  genreSlug,
  currentSlug,
}: {
  genreSlug?: string;
  currentSlug: string;
}) {
  if (!genreSlug) return null;
  const relatedRes = await getMoviesByGenre(genreSlug, 1, { limit: 12 });
  const relatedMovies = (relatedRes?.items || [])
    .filter((item) => item.slug !== currentSlug)
    .slice(0, 6);

  if (relatedMovies.length === 0) return null;

  return (
    <section className="mt-14">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-display text-xl font-bold tracking-wide text-white uppercase md:text-2xl">
          Phim cùng thể loại
        </h2>
        <Link
          href={`/the-loai/${genreSlug}`}
          prefetch={false}
          data-prefetch="intent"
          className="text-xs font-semibold text-[#9A9AA8] transition hover:text-[#E50914]"
        >
          Xem thêm →
        </Link>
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
 * Tạo metadata SEO từ khối seoOnPage của API v1 và khởi động song song các truy vấn phụ trợ ngay từ chặng đầu
 */
export async function generateMetadata({ params }: MovieDetailProps): Promise<Metadata> {
  const { slug } = await params;

  // Khởi động song song toàn bộ API phụ trợ ngay từ t=0ms để loại bỏ hoàn toàn waterfall tuần tự
  void getMoviePeoples(slug);
  void getMovieImages(slug);
  void getMovieKeywords(slug);

  const data = await getMovieDetail(slug);
  if (!data?.movie) return { title: 'Không tìm thấy phim' };

  const firstGenreSlug = data.movie.category?.[0]?.slug;
  if (firstGenreSlug) {
    void getMoviesByGenre(firstGenreSlug, 1, { limit: 12 });
  }

  const title = data.seoOnPage?.titleHead || data.movie.name;
  const description =
    data.seoOnPage?.descriptionHead ||
    data.movie.content?.replace(/<[^>]+>/g, '').slice(0, 160);
  const ogImage = data.movie.thumb_url || data.movie.poster_url;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: ogImage ? [getImageUrl(ogImage)] : undefined,
    },
  };
}

/**
 * Trang chi tiết phim (/phim/[slug]):
 * - Chỉ đợi getMovieDetail ở khung chính để phản hồi Poster, Nút Xem Ngay & Danh sách tập nhanh nhất
 * - Stream bất đồng bộ các tab phụ trợ và tách gói Bình luận sang code-splitting
 */
export default async function MovieDetailPage({ params }: MovieDetailProps) {
  const { slug } = await params;

  // Kích hoạt sớm các endpoint phụ trợ chạy nền song song trong khi chỉ await dữ liệu cốt lõi
  void getMoviePeoples(slug);
  void getMovieImages(slug);
  void getMovieKeywords(slug);

  const data = await getMovieDetail(slug);
  if (!data || !data.movie) {
    return notFound();
  }

  const { movie } = data;
  const rawServers = data.episodes || [];
  const firstEpisode = rawServers[0]?.server_data?.[0];
  const lightServers = stripServerStreamUrls(rawServers);

  // Dùng ngay ảnh ngang thumb_url đã có sẵn trong bộ đệm trình duyệt từ thẻ phim để LCP lên hình tức thì
  const heroBackdropUrl = getImageUrl(movie.thumb_url || movie.poster_url);
  const firstGenreSlug = movie.category?.[0]?.slug;
  const cleanSummary = movie.content ? movie.content.replace(/<[^>]+>/g, '').trim() : '';

  return (
    <div className="relative min-h-screen bg-[#0A0A0D] pb-16">
      {/* Ảnh nền Backdrop + hạt phim + chuyển sắc mượt vào nền tối */}
      <div className="relative h-[42vh] min-h-[300px] w-full overflow-hidden md:h-[58vh]">
        <ImageWithFallback
          src={heroBackdropUrl}
          alt={movie.name}
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-55"
        />
        <div className="cinema-grain pointer-events-none absolute inset-0" />
        <div className="absolute inset-0 bg-linear-to-t from-[#0A0A0D] via-[#0A0A0D]/70 to-[#0A0A0D]/30" />
        <div className="absolute inset-0 bg-linear-to-r from-[#0A0A0D]/90 via-transparent to-[#0A0A0D]/40" />
      </div>

      {/* Nội dung chính chồng lên phần dưới của Backdrop */}
      <div className="relative z-10 mx-auto -mt-32 max-w-[1400px] px-4 md:-mt-48 md:px-8 xl:px-12">
        <Breadcrumb items={data.breadCrumb} currentLabel={movie.name} />

        <div className="flex flex-col gap-7 md:flex-row md:items-end md:gap-10">
          {/* Poster dọc 2:3 */}
          <div className="mx-auto w-44 shrink-0 sm:w-52 md:mx-0 md:w-64">
            <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] border border-white/15 bg-[#14141A] shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
              <ImageWithFallback
                src={getImageUrl(movie.poster_url || movie.thumb_url)}
                alt={movie.name}
                fill
                priority
                sizes="(max-width: 768px) 208px, 256px"
                className="object-cover"
              />
            </div>
          </div>

          {/* Khối tiêu đề, điểm số và hành động */}
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl leading-tight font-bold tracking-wide text-white uppercase sm:text-4xl md:text-5xl lg:text-6xl">
              {movie.name}
            </h1>
            <p className="mt-2 text-sm font-medium text-[#9A9AA8] sm:text-base">
              {movie.origin_name}
              {movie.year > 0 ? ` · ${movie.year}` : ''}
            </p>

            {/* Hàng nhãn điểm IMDb / TMDB, chất lượng, ngôn ngữ */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
              {movie.imdb && movie.imdb.vote_average > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C518]/35 bg-[#0A0A0D]/90 px-3 py-1 text-[#F5C518]">
                  <Star className="h-3.5 w-3.5 fill-[#F5C518]" />
                  IMDb {movie.imdb.vote_average.toFixed(1)}
                  {movie.imdb.vote_count > 0 && (
                    <span className="font-normal text-[#9A9AA8]">
                      ({movie.imdb.vote_count >= 1000
                        ? `${(movie.imdb.vote_count / 1000).toFixed(1)}K`
                        : movie.imdb.vote_count})
                    </span>
                  )}
                </span>
              )}

              {movie.tmdb && movie.tmdb.vote_average > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#14141A] px-3 py-1 text-[#F2F2F5]">
                  <Star className="h-3.5 w-3.5 text-[#F5C518]" />
                  TMDB {movie.tmdb.vote_average.toFixed(1)}
                </span>
              )}

              {movie.quality && (
                <span className="rounded border border-white/15 bg-white/10 px-2.5 py-1 text-white">
                  {movie.quality}
                </span>
              )}

              {movie.lang && (
                <span className="rounded border border-white/10 bg-[#14141A] px-2.5 py-1 text-[#F2F2F5]">
                  {movie.lang}
                </span>
              )}

              {movie.episode_current && (
                <span className="rounded border border-[#E50914]/35 bg-[#E50914]/15 px-2.5 py-1 text-[#ffb4aa]">
                  {movie.episode_current}
                </span>
              )}

              {movie.time && (
                <span className="inline-flex items-center gap-1 text-[#9A9AA8]">
                  <Clock className="h-3.5 w-3.5" />
                  {movie.time}
                </span>
              )}
            </div>

            {/* Nhãn thể loại & quốc gia có thể bấm lọc ngay */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {movie.country?.map((country) => (
                <Link
                  key={country.slug}
                  href={`/quoc-gia/${country.slug}`}
                  prefetch={false}
                  data-prefetch="intent"
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-[#14141A] px-3 py-1 text-xs font-medium text-[#F2F2F5] transition hover:border-[#E50914]/50 hover:text-white"
                >
                  <Globe className="h-3 w-3 text-[#9A9AA8]" />
                  {country.name}
                </Link>
              ))}
              {movie.category?.map((cat) => (
                <Link
                  key={cat.slug}
                  href={`/the-loai/${cat.slug}`}
                  prefetch={false}
                  data-prefetch="intent"
                  className="rounded-full border border-white/10 bg-[#14141A] px-3 py-1 text-xs font-medium text-[#9A9AA8] transition hover:border-white/25 hover:text-white"
                >
                  {cat.name}
                </Link>
              ))}
            </div>

            {cleanSummary && (
              <p className="mt-5 line-clamp-3 max-w-3xl text-sm leading-relaxed text-[#F2F2F5]/85 md:text-base">
                {cleanSummary}
              </p>
            )}

            {/* Hàng nút hành động chính */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <SmartWatchButton
                slug={movie.slug}
                firstEpisodeName={firstEpisode?.name}
                firstEpisodeM3u8={firstEpisode?.link_m3u8}
              />
              <MovieActionButtons movie={movie} showLabels showShare />
            </div>
          </div>
        </div>

        {/* Khu vực nội dung dạng Tabs: hiện ngay danh sách tập ở t=0ms trong khi Diễn viên/Hình ảnh stream nền */}
        <Suspense
          fallback={
            <MovieDetailTabs
              movie={movie}
              servers={lightServers}
              peoples={[]}
              profileBaseUrl="https://image.tmdb.org/t/p/w185"
              images={[]}
              backdropBaseUrl="https://image.tmdb.org/t/p/w1280"
              keywords={[]}
            />
          }
        >
          <MovieDetailTabsStream slug={slug} movie={movie} lightServers={lightServers} />
        </Suspense>

        {/* Khu vực Đánh giá sao & Thảo luận cộng đồng chống Spoiler (nạp trễ code-splitting) */}
        <LazyMovieCommunitySection movieSlug={movie.slug} movieName={movie.name} />

        {/* Phim cùng thể loại stream bất đồng bộ không chặn khung chính */}
        <Suspense fallback={<RelatedMoviesSkeleton />}>
          <RelatedMoviesSection genreSlug={firstGenreSlug} currentSlug={movie.slug} />
        </Suspense>
      </div>
    </div>
  );
}
