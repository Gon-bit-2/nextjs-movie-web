import { NextResponse, type NextRequest } from 'next/server';
import { searchMovies } from '@/lib/services/movie';

/**
 * API GET tìm kiếm nhanh phim cho Command Palette:
 * Hỗ trợ lưu đệm HTTP trình duyệt & CDN Edge (s-maxage=300, stale-while-revalidate=1800) và hủy tức thì qua AbortController
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const keyword = (searchParams.get('keyword') || '').trim();
  const rawLimit = Number(searchParams.get('limit') || '8');
  const limit = Number.isFinite(rawLimit) ? Math.min(24, Math.max(1, rawLimit)) : 8;

  if (keyword.length < 2) {
    return NextResponse.json(
      { items: [] },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300',
        },
      },
    );
  }

  const data = await searchMovies(keyword, limit, 1);

  return NextResponse.json(
    { items: data?.items || [] },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=1800',
      },
    },
  );
}
