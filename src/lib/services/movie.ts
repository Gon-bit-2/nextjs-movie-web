import { cache } from 'react';
import { unstable_rethrow } from 'next/navigation';
import type {
  ApiDetailResponse,
  ApiListResponse,
  ListFilters,
  MovieImageAsset,
  MovieImagesResponse,
  MovieKeyword,
  MoviePeoplesResponse,
  Person,
  Taxonomy,
} from '@/types';
import { buildApiFilterParams } from './filters';
import {
  IMAGE_DOMAIN,
  getImageUrl,
  getMovieScore,
  getShortLangLabel,
  getTmdbImageUrl,
  normalizeDetailResponse,
  normalizeListResponse,
  type RawDetailResponse,
  type RawListResponse,
} from './normalize';

export { IMAGE_DOMAIN, getImageUrl, getMovieScore, getShortLangLabel, getTmdbImageUrl };

const API_DOMAIN = 'https://phimapi.com';
export const PLAYER_EMBED_BASE = 'https://player.phimapi.com/player/?url=';

/**
 * Chính sách lưu đệm 2 ngưỡng (Fresh + Max-Stale cứng):
 * - Trong ngưỡng freshSeconds: trả tức thì 0ms từ RAM.
 * - Từ freshSeconds đến maxStaleSeconds: trả tức thì 0ms từ RAM đồng thời gọi làm mới ngầm cho lượt sau.
 * - Vượt quá maxStaleSeconds (ví dụ lần mở web đầu tiên mỗi ngày / sau thời gian nghỉ): HẾT HẠN CỨNG,
 *   bắt buộc chờ tải dữ liệu mới nhất từ phimapi.com thay vì trả danh sách cũ từ hôm trước như ISR mặc định.
 */
export interface BoundedSwrPolicy {
  freshSeconds: number;
  maxStaleSeconds: number;
  /** Cho phép dữ liệu danh mục tĩnh (thể loại/quốc gia) dùng trong các trang tĩnh như /dang-nhap, /_not-found lúc build */
  allowStaticBuildCache?: boolean;
}

export const LIST_CACHE_POLICY: BoundedSwrPolicy = {
  freshSeconds: 180, // 3 phút tươi tuyệt đối
  maxStaleSeconds: 900, // Quá 15 phút (hoặc qua ngày mới) bắt buộc lấy danh sách mới ngay ở lần mở đầu tiên
};

export const DETAIL_CACHE_POLICY: BoundedSwrPolicy = {
  freshSeconds: 300, // 5 phút tươi để chuyển từ trang Chi tiết sang Xem phim đạt 0ms
  maxStaleSeconds: 1200, // Quá 20 phút bắt buộc kiểm tra tập mới phát sóng
};

export const TAXONOMY_CACHE_POLICY: BoundedSwrPolicy = {
  freshSeconds: 3600, // 1 giờ tươi cho thể loại, quốc gia, năm, diễn viên TMDB
  maxStaleSeconds: 21600, // Tối đa 6 giờ
  allowStaticBuildCache: true,
};

export const SEARCH_CACHE_POLICY: BoundedSwrPolicy = {
  freshSeconds: 120, // 2 phút tươi cho kết quả tìm kiếm
  maxStaleSeconds: 300, // Tối đa 5 phút
};

interface RawTaxonomyResponse {
  status?: boolean | string;
  data?: {
    items?: Taxonomy[];
  };
}

interface RawYearResponse {
  status?: boolean | string;
  data?: {
    items?: { year: number }[];
  };
}

interface RawPeoplesResponse {
  success?: boolean;
  data?: {
    profile_sizes?: {
      w185?: string;
      h632?: string;
      original?: string;
    };
    peoples?: Person[];
  };
}

interface RawImagesResponse {
  success?: boolean;
  data?: {
    image_sizes?: {
      backdrop?: {
        w1280?: string;
        w780?: string;
        original?: string;
      };
      poster?: {
        w500?: string;
        w342?: string;
        original?: string;
      };
    };
    images?: MovieImageAsset[];
  };
}

interface RawKeywordsResponse {
  success?: boolean;
  data?: {
    keywords?: MovieKeyword[];
  };
}

const API_FETCH_TIMEOUT_MS = 7000;
const MAX_SERVER_CACHE_ENTRIES = 500;

interface ServerCacheEntry {
  data: unknown;
  cachedAt: number;
}

/**
 * Tạo bộ nhớ đệm LRU hai ngưỡng (Fresh + Hard Max-Stale) kèm gộp request đồng thời (inFlightRequests):
 * Khắc phục triệt để nhược điểm của Next.js fetch cache mặc định (vốn luôn trả dữ liệu cũ của ngày hôm trước ở lượt truy cập đầu tiên)
 */
export function createBoundedSwrFetcher(
  networkLoader: (url: string, policy: BoundedSwrPolicy) => Promise<unknown>,
  nowFn: () => number = () => Date.now(),
  maxEntries: number = MAX_SERVER_CACHE_ENTRIES,
) {
  const memoryCache = new Map<string, ServerCacheEntry>();
  const inFlight = new Map<string, Promise<unknown>>();

  /**
   * Ghi kết quả hợp lệ vào bộ đệm LRU có giới hạn số lượng phần tử
   */
  const writeCache = (url: string, data: unknown): void => {
    if (memoryCache.has(url)) {
      memoryCache.delete(url);
    } else if (memoryCache.size >= maxEntries) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey !== undefined) {
        memoryCache.delete(oldestKey);
      }
    }
    memoryCache.set(url, { data, cachedAt: nowFn() });
  };

  /**
   * Gọi mạng có gộp các truy vấn trùng URL đang bay cùng thời điểm
   */
  const revalidateNow = (
    url: string,
    policy: BoundedSwrPolicy,
    fallbackData: unknown = null,
  ): Promise<unknown> => {
    const running = inFlight.get(url);
    if (running) return running;

    const promise = (async () => {
      try {
        const fresh = await networkLoader(url, policy);
        if (fresh !== null && fresh !== undefined) {
          writeCache(url, fresh);
          return fresh;
        }
        return fallbackData;
      } catch (error) {
        unstable_rethrow(error);
        return fallbackData;
      } finally {
        inFlight.delete(url);
      }
    })();

    inFlight.set(url, promise);
    return promise;
  };

  /**
   * Đọc dữ liệu theo chính sách 3 vùng: Tươi (0ms) -> Ấm SWR (0ms + làm mới ngầm) -> Hết hạn cứng (tải mới ngay)
   */
  const getOrFetch = async <T>(url: string, policy: BoundedSwrPolicy): Promise<T | null> => {
    const entry = memoryCache.get(url);
    if (entry) {
      const ageSeconds = Math.max(0, (nowFn() - entry.cachedAt) / 1000);

      // Vùng 1 (Tươi): phản hồi 0ms từ RAM, không tốn mạng
      if (ageSeconds <= policy.freshSeconds) {
        return entry.data as T;
      }

      // Vùng 2 (Ấm trong phiên ngắn): phản hồi 0ms từ RAM đồng thời cập nhật nền cho lượt kế tiếp
      if (ageSeconds <= policy.maxStaleSeconds) {
        void revalidateNow(url, policy, entry.data);
        return entry.data as T;
      }

      // Vùng 3 (Quá ngưỡng maxStaleSeconds / lần đầu mở web trong ngày mới):
      // Bắt buộc chờ dữ liệu mới nhất; chỉ dùng lại bản cũ nếu API thượng nguồn gặp sự cố mạng
      return (await revalidateNow(url, policy, entry.data)) as T | null;
    }

    return (await revalidateNow(url, policy, null)) as T | null;
  };

  /**
   * Xóa sạch bộ đệm trong RAM (phục vụ kiểm thử hoặc làm mới cưỡng bức)
   */
  const clear = (): void => {
    memoryCache.clear();
    inFlight.clear();
  };

  return { getOrFetch, clear };
}

/**
 * Tải JSON trực tiếp từ phimapi.com:
 * - Danh sách phim / chi tiết / tìm kiếm: bắt buộc cache: 'no-store' để bỏ qua .next/cache/fetch-cache lưu phim cũ qua ngày
 * - Danh mục tĩnh (thể loại, quốc gia): cho phép next.revalidate để các trang khung tĩnh (/dang-nhap, /_not-found) build sạch
 */
async function loadRawJsonFromUpstream(url: string, policy: BoundedSwrPolicy): Promise<unknown> {
  try {
    const fetchOptions: RequestInit & { next?: { revalidate: number } } =
      policy.allowStaticBuildCache
        ? {
            next: { revalidate: policy.maxStaleSeconds },
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(API_FETCH_TIMEOUT_MS),
          }
        : {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(API_FETCH_TIMEOUT_MS),
          };

    const res = await fetch(url, fetchOptions);

    if (!res.ok) return null;
    return await res.json();
  } catch (error) {
    unstable_rethrow(error);
    console.error(`Lỗi khi gọi API ${url}:`, error);
    return null;
  }
}

const serverSwrCache = createBoundedSwrFetcher(loadRawJsonFromUpstream);

/**
 * Xóa toàn bộ bộ nhớ đệm dữ liệu phim phía server
 */
export function clearMovieServerCache(): void {
  serverSwrCache.clear();
}

/**
 * Ghi nhớ kết quả JSON theo khóa nguyên thủy trong suốt vòng đời 1 request RSC
 */
const fetchJsonPerRequest = cache(
  async (
    url: string,
    freshSeconds: number,
    maxStaleSeconds: number,
    allowStaticBuildCache: boolean,
  ): Promise<unknown> => {
    return serverSwrCache.getOrFetch(url, {
      freshSeconds,
      maxStaleSeconds,
      allowStaticBuildCache,
    });
  },
);

/**
 * Hàm gọi API trung tâm kết hợp: Bounded Two-Window Memory Cache + RSC Request Memoization + In-Flight Dedupe
 */
async function fetchJson<T>(url: string, policy: BoundedSwrPolicy): Promise<T | null> {
  return (await fetchJsonPerRequest(
    url,
    policy.freshSeconds,
    policy.maxStaleSeconds,
    Boolean(policy.allowStaticBuildCache),
  )) as T | null;
}

/**
 * Lấy danh sách phim nổi bật trang chủ từ API mới /v1/api/home (ghi nhớ trong suốt vòng render RSC)
 */
export const getHomeMovies = cache(async (): Promise<ApiListResponse | null> => {
  const data = await fetchJson<RawListResponse>(`${API_DOMAIN}/v1/api/home`, LIST_CACHE_POLICY);
  return normalizeListResponse(data);
});

/**
 * Lấy danh sách phim mới cập nhật đầy đủ trường TMDB/IMDb (v3 hoặc v1 có lọc)
 */
export async function getNewMovies(
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const hasFilters = Boolean(
    filters.category ||
      filters.country ||
      filters.year ||
      filters.sort_field ||
      filters.sort_type ||
      filters.sort_lang ||
      filters.limit,
  );

  if (hasFilters) {
    const params = buildApiFilterParams({ ...filters, page });
    const data = await fetchJson<RawListResponse>(
      `${API_DOMAIN}/v1/api/danh-sach?${params.toString()}`,
      LIST_CACHE_POLICY,
    );
    return normalizeListResponse(data);
  }

  const data = await fetchJson<RawListResponse>(
    `${API_DOMAIN}/danh-sach/phim-moi-cap-nhat-v3?page=${page}`,
    LIST_CACHE_POLICY,
  );
  return normalizeListResponse(data);
}

/**
 * Lấy danh sách phim theo danh mục (phim-moi, phim-bo, phim-le, hoat-hinh, tv-shows, phim-chieu-rap) kèm bộ lọc v1
 */
export async function getMoviesByCategory(
  categorySlug: string,
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const params = buildApiFilterParams({ ...filters, page });
  const query = params.toString();

  const endpoint =
    categorySlug === 'phim-moi'
      ? `${API_DOMAIN}/v1/api/danh-sach${query ? `?${query}` : ''}`
      : `${API_DOMAIN}/v1/api/danh-sach/${categorySlug}${query ? `?${query}` : ''}`;

  const data = await fetchJson<RawListResponse>(endpoint, LIST_CACHE_POLICY);

  return normalizeListResponse(data);
}

/**
 * Lấy danh sách phim theo thể loại kèm bộ lọc và sắp xếp phía server
 */
export async function getMoviesByGenre(
  genreSlug: string,
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const params = buildApiFilterParams({ ...filters, page });
  const data = await fetchJson<RawListResponse>(
    `${API_DOMAIN}/v1/api/the-loai/${genreSlug}?${params.toString()}`,
    LIST_CACHE_POLICY,
  );

  return normalizeListResponse(data);
}

/**
 * Lấy danh sách phim theo quốc gia kèm bộ lọc và sắp xếp phía server
 */
export async function getMoviesByCountry(
  countrySlug: string,
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const params = buildApiFilterParams({ ...filters, page });
  const data = await fetchJson<RawListResponse>(
    `${API_DOMAIN}/v1/api/quoc-gia/${countrySlug}?${params.toString()}`,
    LIST_CACHE_POLICY,
  );

  return normalizeListResponse(data);
}

/**
 * Lấy danh sách phim theo năm phát hành kèm bộ lọc và sắp xếp phía server
 */
export async function getMoviesByYear(
  year: string | number,
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const params = buildApiFilterParams({ ...filters, page });
  const data = await fetchJson<RawListResponse>(
    `${API_DOMAIN}/v1/api/nam/${year}?${params.toString()}`,
    LIST_CACHE_POLICY,
  );

  return normalizeListResponse(data);
}

/**
 * Lấy chi tiết một bộ phim từ API v1 (/v1/api/phim/{slug}), tự fallback sang /phim/{slug} nếu v1 lỗi.
 * Bọc React.cache() để generateMetadata và Page không bao giờ gọi hoặc chuẩn hóa lặp lần 2.
 */
export const getMovieDetail = cache(async (slug: string): Promise<ApiDetailResponse | null> => {
  const v1Data = await fetchJson<RawDetailResponse>(
    `${API_DOMAIN}/v1/api/phim/${slug}`,
    DETAIL_CACHE_POLICY,
  );

  const normalizedV1 = normalizeDetailResponse(v1Data);
  if (normalizedV1) return normalizedV1;

  const legacyData = await fetchJson<RawDetailResponse>(
    `${API_DOMAIN}/phim/${slug}`,
    DETAIL_CACHE_POLICY,
  );

  return normalizeDetailResponse(legacyData);
});

/**
 * Lấy danh sách diễn viên và nhân sự kèm ảnh chân dung TMDB cho một bộ phim
 */
export const getMoviePeoples = cache(async (slug: string): Promise<MoviePeoplesResponse> => {
  const data = await fetchJson<RawPeoplesResponse>(
    `${API_DOMAIN}/v1/api/phim/${slug}/peoples`,
    TAXONOMY_CACHE_POLICY,
  );

  return {
    peoples: Array.isArray(data?.data?.peoples) ? data.data.peoples : [],
    profileBaseUrl: data?.data?.profile_sizes?.w185 ?? 'https://image.tmdb.org/t/p/w185',
  };
});

/**
 * Lấy danh sách hình ảnh backdrop & poster độ phân giải cao từ TMDB cho một bộ phim
 */
export const getMovieImages = cache(async (slug: string): Promise<MovieImagesResponse> => {
  const data = await fetchJson<RawImagesResponse>(
    `${API_DOMAIN}/v1/api/phim/${slug}/images`,
    TAXONOMY_CACHE_POLICY,
  );

  return {
    images: Array.isArray(data?.data?.images) ? data.data.images : [],
    backdropBaseUrl:
      data?.data?.image_sizes?.backdrop?.w1280 ?? 'https://image.tmdb.org/t/p/w1280',
    posterBaseUrl: data?.data?.image_sizes?.poster?.w500 ?? 'https://image.tmdb.org/t/p/w500',
  };
});

/**
 * Lấy danh sách từ khóa gắn với một bộ phim
 */
export const getMovieKeywords = cache(async (slug: string): Promise<MovieKeyword[]> => {
  const data = await fetchJson<RawKeywordsResponse>(
    `${API_DOMAIN}/v1/api/phim/${slug}/keywords`,
    TAXONOMY_CACHE_POLICY,
  );

  return Array.isArray(data?.data?.keywords) ? data.data.keywords : [];
});

/**
 * Lấy toàn bộ danh sách thể loại từ API v1 (/v1/api/the-loai)
 */
export const getGenres = cache(async (): Promise<Taxonomy[]> => {
  const data = await fetchJson<RawTaxonomyResponse>(
    `${API_DOMAIN}/v1/api/the-loai`,
    TAXONOMY_CACHE_POLICY,
  );

  return Array.isArray(data?.data?.items) ? data.data.items : [];
});

/**
 * Lấy toàn bộ danh sách quốc gia từ API v1 (/v1/api/quoc-gia)
 */
export const getCountries = cache(async (): Promise<Taxonomy[]> => {
  const data = await fetchJson<RawTaxonomyResponse>(
    `${API_DOMAIN}/v1/api/quoc-gia`,
    TAXONOMY_CACHE_POLICY,
  );

  return Array.isArray(data?.data?.items) ? data.data.items : [];
});

/**
 * Lấy danh sách năm phát hành từ API (/nam-phat-hanh vì bản v1 không tồn tại)
 */
export const getYears = cache(async (): Promise<number[]> => {
  const data = await fetchJson<RawYearResponse>(
    `${API_DOMAIN}/nam-phat-hanh`,
    TAXONOMY_CACHE_POLICY,
  );

  if (Array.isArray(data?.data?.items) && data.data.items.length > 0) {
    return data.data.items
      .map((item) => item.year)
      .filter((year): year is number => typeof year === 'number' && year >= 1950);
  }

  // Dự phòng tạo danh sách 20 năm gần nhất nếu API lỗi
  const currentYear = new Date().getFullYear();
  return Array.from({ length: 20 }, (_, i) => currentYear - i);
});

/**
 * Tìm kiếm phim theo từ khóa kèm bộ lọc mở rộng v1
 */
export async function searchMovies(
  keyword: string,
  limit: number = 24,
  page: number = 1,
  filters: ListFilters = {},
): Promise<ApiListResponse | null> {
  const cleanKeyword = keyword.trim();
  if (!cleanKeyword) return null;

  const params = buildApiFilterParams({ ...filters, limit, page });
  params.set('keyword', cleanKeyword);

  const data = await fetchJson<RawListResponse>(
    `${API_DOMAIN}/v1/api/tim-kiem?${params.toString()}`,
    SEARCH_CACHE_POLICY,
  );

  return normalizeListResponse(data);
}
