import HeroBanner from '@/components/movies/HeroBanner';
import MovieRow from '@/components/movies/MovieRow';
import TopTenRow from '@/components/movies/TopTenRow';
import {
  ContinueWatchingRow,
  ForYouRow,
  MyListSection,
} from '@/components/movies/PersonalizedRows';
import GenreRail from '@/components/movies/GenreRail';
import {
  getCountries,
  getGenres,
  getHomeMovies,
  getMoviesByCategory,
} from '@/lib/services/movie';
import {
  rankFeaturedSeries,
  rankFeaturedSingles,
  rankHotMoviesToday,
} from '@/lib/services/ranking';
import { FALLBACK_GENRES, FEATURED_COUNTRIES } from '@/config/navigation';

// Kết xuất động từ bộ đệm RAM 2 ngưỡng trên server để lượt truy cập đầu tiên mỗi ngày luôn nhận danh sách phim mới nhất
export const dynamic = 'force-dynamic';

/**
 * Trang chủ PHIMHAY: tải song song API v1 (/v1/api/home và các danh mục chính) kèm 3 bảng xếp hạng Top 10
 */
export default async function HomePage() {
  const [
    homeRes,
    moviesBoRes,
    moviesLeRes,
    chieuRapRes,
    hoatHinhRes,
    tvShowsRes,
    genresRaw,
    countriesRaw,
  ] = await Promise.all([
    getHomeMovies(),
    getMoviesByCategory('phim-bo', 1, { limit: 30 }),
    getMoviesByCategory('phim-le', 1, { limit: 30 }),
    getMoviesByCategory('phim-chieu-rap', 1, { limit: 20 }),
    getMoviesByCategory('hoat-hinh', 1, { limit: 14 }),
    getMoviesByCategory('tv-shows', 1, { limit: 14 }),
    getGenres(),
    getCountries(),
  ]);

  const homeItems = homeRes?.items || [];
  const seriesItems = moviesBoRes?.items || [];
  const singleItems = moviesLeRes?.items || [];
  const cinemaItems = chieuRapRes?.items || [];

  const heroMovies = homeItems.slice(0, 5);
  const updatedToday = homeItems.slice(0, 16);

  // Tính toán 3 bảng xếp hạng Top 10 độc lập từ nguồn dữ liệu thật mà không tốn thêm request mạng
  const topHotToday = rankHotMoviesToday(
    [homeItems, cinemaItems, seriesItems.slice(0, 12), singleItems.slice(0, 12)],
    10,
  );
  const topSeries = rankFeaturedSeries(seriesItems, 10);
  const topSingles = rankFeaturedSingles(singleItems, cinemaItems, 10);

  const genres =
    genresRaw.length > 0
      ? genresRaw
      : FALLBACK_GENRES.map((g) => ({ name: g.label, slug: g.slug }));
  const countries =
    countriesRaw.length > 0
      ? countriesRaw
      : FEATURED_COUNTRIES.map((c) => ({ name: c.label, slug: c.slug }));

  return (
    <div className="bg-[#0A0A0D] pb-12">
      <HeroBanner movies={heroMovies} />

      <div className="relative z-20 -mt-6 flex flex-col gap-10 md:-mt-10 md:gap-12">
        <ContinueWatchingRow />
        <ForYouRow />

        <MovieRow
          title="Mới cập nhật hôm nay"
          subtitle="Tuyển chọn các tập và phim mới lên sóng"
          movies={updatedToday}
          href="/danh-sach/phim-moi"
          priorityFirstRow
        />

        <TopTenRow
          eyebrow="Xu hướng"
          title="Top 10 bộ phim hot hôm nay"
          subtitle="Tổng hợp những tác phẩm đang tăng nhiệt mạnh nhất trong ngày"
          movies={topHotToday}
          href="/danh-sach/phim-moi"
          accent="red"
        />

        <TopTenRow
          eyebrow="Bảng xếp hạng dài tập"
          title="Top 10 phim bộ nổi bật nhất"
          subtitle="Các bộ phim truyền hình được chấm điểm và theo dõi cao nhất"
          movies={topSeries}
          href="/danh-sach/phim-bo"
          accent="gold"
          deferOffscreen
        />

        <MovieRow
          title="Phim bộ mới cập nhật"
          movies={seriesItems.slice(0, 14)}
          href="/danh-sach/phim-bo"
        />

        <TopTenRow
          eyebrow="Điện ảnh chọn lọc"
          title="Top 10 phim lẻ nổi bật"
          subtitle="Những phim điện ảnh điểm cao đáng thưởng thức nhất"
          movies={topSingles}
          href="/danh-sach/phim-le"
          accent="coral"
          deferOffscreen
        />

        <MovieRow
          title="Phim lẻ chọn lọc"
          movies={singleItems.slice(0, 14)}
          href="/danh-sach/phim-le"
        />

        <MovieRow
          title="Phim chiếu rạp"
          movies={cinemaItems.slice(0, 14)}
          href="/danh-sach/phim-chieu-rap"
        />

        <MovieRow
          title="Hoạt hình & Anime"
          movies={hoatHinhRes?.items || []}
          href="/danh-sach/hoat-hinh"
        />

        <MovieRow
          title="TV Shows"
          movies={tvShowsRes?.items || []}
          href="/danh-sach/tv-shows"
        />

        <GenreRail genres={genres} countries={countries} />

        <MyListSection />
      </div>
    </div>
  );
}
