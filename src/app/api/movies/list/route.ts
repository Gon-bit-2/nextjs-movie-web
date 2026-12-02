import { NextResponse, type NextRequest } from 'next/server';
import {
  getMoviesByCategory,
  getMoviesByCountry,
  getMoviesByGenre,
  getMoviesByYear,
  searchMovies,
} from '@/lib/services/movie';
import { parseListFilters } from '@/lib/services/filters';
import type { Movie } from '@/types';

/**
 * API GET tải thêm trang phim (LoadMore) và gợi ý theo thể loại (ForYouRow):
 * Thay thế Server Action POST tuần tự bằng HTTP GET có bộ đệm trình duyệt & CDN Edge
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const type = searchParams.get('type') || 'category';

  // Nhánh gợi ý theo cặp thể loại dùng chung bộ đệm công khai giữa mọi thành viên cùng gu
  if (type === 'recommendations') {
    const rawGenres = (searchParams.get('genres') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 2);

    if (rawGenres.length === 0) {
      return NextResponse.json({ items: [] });
    }

    const responses = await Promise.all(
      rawGenres.map((slug) => getMoviesByGenre(slug, 1, { limit: 16 })),
    );

    const seen = new Set<string>();
    const combined: Movie[] = [];
    for (const res of responses) {
      for (const movie of res?.items || []) {
        if (!seen.has(movie.slug)) {
          seen.add(movie.slug);
          combined.push(movie);
        }
      }
    }

    return NextResponse.json(
      { items: combined.slice(0, 24) },
      {
        headers: {
          'Cache-Control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600',
        },
      },
    );
  }

  const target = (searchParams.get('target') || '').trim();
  const rawPage = Number(searchParams.get('page') || '2');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 2;

  const filterObj: Record<string, string> = {};
  for (const key of ['category', 'country', 'year', 'sort_field', 'sort_type', 'sort_lang', 'limit']) {
    const val = searchParams.get(key);
    if (val) filterObj[key] = val;
  }
  const filters = parseListFilters(filterObj);

  let data = null;
  if (type === 'category') {
    data = await getMoviesByCategory(target, page, filters);
  } else if (type === 'genre') {
    data = await getMoviesByGenre(target, page, filters);
  } else if (type === 'country') {
    data = await getMoviesByCountry(target, page, filters);
  } else if (type === 'year') {
    data = await getMoviesByYear(target, page, filters);
  } else if (type === 'search') {
    data = await searchMovies(target, filters.limit ?? 24, page, filters);
  }

  const items = data?.items || [];
  const pagination = data?.pagination;
  const hasMore = pagination ? pagination.currentPage < pagination.totalPages : items.length > 0;

  return NextResponse.json(
    { items, hasMore },
    {
      headers: {
        'Cache-Control':
          type === 'search'
            ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=900'
            : 'public, max-age=120, s-maxage=1800, stale-while-revalidate=3600',
      },
    },
  );
}
