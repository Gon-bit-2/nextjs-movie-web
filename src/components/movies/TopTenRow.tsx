import Link from 'next/link';
import { ChevronRight, Star } from 'lucide-react';
import type { Movie } from '@/types';
import { getImageUrl, getMovieScore } from '@/lib/services/movie';
import ImageWithFallback from '@/components/common/ImageWithFallback';
import HorizontalRail from '@/components/common/HorizontalRail';

export type TopTenAccent = 'red' | 'gold' | 'coral';

interface TopTenRowProps {
  title?: string;
  eyebrow?: string;
  subtitle?: string;
  movies: Movie[];
  href?: string;
  accent?: TopTenAccent;
  /** Hoãn layout/paint cho các hàng nằm khuất dưới khung nhìn đầu trang */
  deferOffscreen?: boolean;
}

const ACCENT_STYLES: Record<
  TopTenAccent,
  { eyebrow: string; rankOneCard: string }
> = {
  red: {
    eyebrow: 'text-[#E50914]',
    rankOneCard: 'border-[#E50914]/50 shadow-[0_10px_30px_rgba(229,9,20,0.22)]',
  },
  gold: {
    eyebrow: 'text-[#F5C518]',
    rankOneCard: 'border-[#F5C518]/50 shadow-[0_10px_30px_rgba(245,197,24,0.2)]',
  },
  coral: {
    eyebrow: 'text-[#FF6B4A]',
    rankOneCard: 'border-[#FF6B4A]/50 shadow-[0_10px_30px_rgba(255,107,74,0.2)]',
  },
};

/**
 * Hàng bảng xếp hạng Top 10 tái sử dụng (Hot hôm nay, Phim bộ nổi bật nhất, Phim lẻ nổi bật) hỗ trợ kéo mượt và nút điều hướng hai mép
 */
export default function TopTenRow({
  title = 'Top 10 bộ phim hot hôm nay',
  eyebrow = 'Xu hướng',
  subtitle,
  movies,
  href,
  accent = 'red',
  deferOffscreen = false,
}: TopTenRowProps) {
  const topMovies = movies.slice(0, 10);
  if (topMovies.length === 0) return null;

  const accentStyle = ACCENT_STYLES[accent];

  return (
    <section
      className={`mx-auto w-full max-w-[1600px] px-4 md:px-8 xl:px-12 ${
        deferOffscreen ? 'cv-row' : ''
      }`}
    >
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p
            className={`text-[11px] font-semibold tracking-[0.2em] uppercase ${accentStyle.eyebrow}`}
          >
            {eyebrow}
          </p>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white uppercase md:text-3xl">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#9A9AA8]">{subtitle}</p>}
        </div>

        {href && (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#9A9AA8] transition hover:text-[#E50914] sm:text-sm"
          >
            <span>Xem tất cả</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </div>

      <HorizontalRail ariaLabel={title} gapClassName="gap-4 md:gap-6">
        {topMovies.map((movie, idx) => {
          const rank = idx + 1;
          const score = getMovieScore(movie);

          return (
            <Link
              key={movie._id}
              href={`/phim/${movie.slug}`}
              prefetch={false}
              data-prefetch="intent"
              draggable={false}
              className="group relative flex w-[210px] shrink-0 snap-start items-end sm:w-[235px] md:w-[255px]"
            >
              {/* Chữ số thứ tự cỡ lớn viền rỗng */}
              <span
                aria-hidden="true"
                className="rank-stroke -mr-5 mb-2 shrink-0 text-[96px] leading-[0.82] font-bold tracking-tighter select-none sm:text-[114px] md:text-[128px]"
              >
                {rank}
              </span>

              {/* Poster phim */}
              <div className="relative z-10 flex-1">
                <div
                  className={`relative aspect-[2/3] w-full overflow-hidden rounded-[10px] border bg-[#14141A] transition duration-300 group-hover:-translate-y-1.5 ${
                    rank === 1
                      ? accentStyle.rankOneCard
                      : 'border-white/10 group-hover:border-white/25'
                  }`}
                >
                  <ImageWithFallback
                    src={getImageUrl(movie.poster_url || movie.thumb_url)}
                    alt={movie.name}
                    fill
                    draggable={false}
                    sizes="(max-width: 640px) 150px, 190px"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-[#0A0A0D]/95 via-[#0A0A0D]/30 to-transparent" />
                  <div className="pointer-events-none absolute right-2 bottom-2 left-2">
                    <p className="line-clamp-1 text-xs font-bold text-white">{movie.name}</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#9A9AA8]">
                      {movie.year > 0 && <span>{movie.year}</span>}
                      {score && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-[#F5C518]">
                          <Star className="h-2.5 w-2.5 fill-[#F5C518]" />
                          {score}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}
      </HorizontalRail>
    </section>
  );
}
