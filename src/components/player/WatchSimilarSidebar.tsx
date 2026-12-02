import Link from 'next/link';
import type { Movie } from '@/types';
import { getImageUrl } from '@/lib/services/movie';
import { formatCompactDuration } from '@/lib/services/ranking';
import ImageWithFallback from '@/components/common/ImageWithFallback';

interface WatchSimilarSidebarProps {
  movies: Movie[];
  genreLabels?: string[];
}

/**
 * Tạo mảng tối đa 3 nhãn thông tin ngắn gọn (chất lượng, mùa/năm, tập/thời lượng) cho mỗi thẻ phim đề xuất
 */
function buildCompactBadges(movie: Movie): string[] {
  const badges: string[] = [];

  if (movie.quality && movie.quality.trim()) {
    badges.push(movie.quality.trim());
  }

  const isSeries =
    movie.type === 'series' || movie.type === 'tvshows' || movie.tmdb?.type === 'tv';

  if (isSeries) {
    if (movie.tmdb?.season && movie.tmdb.season > 0) {
      badges.push(`Phần ${movie.tmdb.season}`);
    } else if (movie.year > 0) {
      badges.push(String(movie.year));
    }

    if (
      movie.episode_current &&
      movie.episode_current.trim() &&
      movie.episode_current.toLowerCase() !== 'full'
    ) {
      badges.push(movie.episode_current.trim());
    }
  } else {
    if (movie.year > 0) {
      badges.push(String(movie.year));
    }

    const duration = formatCompactDuration(movie.time);
    if (duration) {
      badges.push(duration);
    } else if (movie.episode_current && movie.episode_current.trim()) {
      badges.push(movie.episode_current.trim());
    }
  }

  return badges.slice(0, 3);
}

/**
 * Khung chờ tải (Skeleton) cho danh sách 5 bộ phim đề xuất ở cột bên phải trang xem phim
 */
export function WatchSimilarSidebarSkeleton() {
  return (
    <section
      aria-hidden="true"
      className="rounded-[10px] border border-white/10 bg-[#14141A] p-4"
    >
      <div className="mb-4 h-6 w-36 animate-pulse rounded bg-[#1E1E26]" />
      <div className="flex flex-col gap-3.5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-3.5">
            <div className="aspect-[2/3] w-[68px] shrink-0 animate-pulse rounded-lg bg-[#1E1E26]" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-4/5 animate-pulse rounded bg-[#1E1E26]" />
              <div className="h-3 w-3/5 animate-pulse rounded bg-[#1E1E26]" />
              <div className="flex gap-1.5">
                <div className="h-4 w-10 animate-pulse rounded bg-[#1E1E26]" />
                <div className="h-4 w-14 animate-pulse rounded bg-[#1E1E26]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Cột bên phải trang xem phim hiển thị đúng 5 bộ phim tương tự cùng thể loại đề xuất cho người dùng
 */
export default function WatchSimilarSidebar({
  movies,
  genreLabels = [],
}: WatchSimilarSidebarProps) {
  const topFive = movies.slice(0, 5);
  if (topFive.length === 0) return null;

  return (
    <section
      aria-label="Đề xuất cho bạn"
      className="rounded-[10px] border border-white/10 bg-[#14141A] p-4"
    >
      <div className="mb-3.5">
        <h2 className="text-base font-bold tracking-tight text-[#F2F2F5] sm:text-lg">
          Đề xuất cho bạn
        </h2>
        {genreLabels.length > 0 && (
          <p className="mt-0.5 line-clamp-1 text-xs text-[#9A9AA8]">
            Cùng thể loại · {genreLabels.join(', ')}
          </p>
        )}
      </div>

      <ul className="flex flex-col gap-3">
        {topFive.map((movie) => {
          const badges = buildCompactBadges(movie);

          return (
            <li key={movie._id}>
              <Link
                href={`/phim/${movie.slug}`}
                prefetch={false}
                data-prefetch="intent"
                className="group -mx-1.5 flex items-center gap-3.5 rounded-lg p-1.5 transition hover:bg-white/[0.04]"
              >
                <div className="relative aspect-[2/3] w-[68px] shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#1E1E26]">
                  <ImageWithFallback
                    src={getImageUrl(movie.poster_url || movie.thumb_url)}
                    alt={movie.name}
                    fill
                    sizes="68px"
                    className="object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-1 text-sm leading-snug font-bold text-[#F2F2F5] transition group-hover:text-[#E50914]">
                    {movie.name}
                  </h3>
                  {movie.origin_name && (
                    <p className="mt-0.5 line-clamp-1 text-xs text-[#9A9AA8]">
                      {movie.origin_name}
                    </p>
                  )}

                  {badges.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {badges.map((badge, index) => (
                        <span key={`${badge}-${index}`} className="inline-flex items-center gap-1.5">
                          {index > 0 && (
                            <span
                              aria-hidden="true"
                              className="h-1 w-1 rounded-full bg-white/30"
                            />
                          )}
                          <span className="rounded bg-[#1E1E26] px-1.5 py-0.5 text-[11px] font-medium text-[#C8C8D4]">
                            {badge}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
