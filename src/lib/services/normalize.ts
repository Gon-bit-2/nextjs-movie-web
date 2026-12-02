import type {
  ApiDetailResponse,
  ApiListResponse,
  BreadcrumbItem,
  Episode,
  Movie,
  MovieDetail,
  Pagination,
  SeoOnPage,
} from '@/types';

export const IMAGE_DOMAIN = 'https://phimimg.com';

export interface RawListPayload {
  status?: boolean | string;
  items?: Movie[];
  pagination?: Pagination;
  pathImage?: string;
  titlePage?: string;
  breadCrumb?: BreadcrumbItem[];
  seoOnPage?: SeoOnPage;
  APP_DOMAIN_CDN_IMAGE?: string;
  params?: {
    pagination?: Pagination;
    itemsUpdateInDay?: number;
  };
}

export interface RawListResponse extends RawListPayload {
  data?: RawListPayload;
}

export interface RawDetailResponse {
  status?: boolean | string;
  msg?: string;
  message?: string;
  movie?: MovieDetail;
  episodes?: Episode[];
  episode?: Episode[];
  data?: {
    item?: MovieDetail & { episodes?: Episode[] };
    seoOnPage?: SeoOnPage;
    breadCrumb?: BreadcrumbItem[];
  };
}

/**
 * Chuẩn hóa đường dẫn ảnh từ API KKPhim (hỗ trợ cả URL đầy đủ và đường dẫn tương đối)
 */
export function getImageUrl(path: string | undefined, cdnDomain: string = IMAGE_DOMAIN): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const cleanDomain = cdnDomain.replace(/\/+$/, '');
  const cleanPath = path.replace(/^\/+/, '');
  return `${cleanDomain}/${cleanPath}`;
}

/**
 * Ghép đường dẫn ảnh từ TMDB (dùng cho diễn viên và thư viện hình ảnh HD)
 */
export function getTmdbImageUrl(filePath: string | null | undefined, baseUrl: string): string {
  if (!filePath) return '';
  if (filePath.startsWith('http://') || filePath.startsWith('https://')) return filePath;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanFile = filePath.startsWith('/') ? filePath : `/${filePath}`;
  return `${cleanBase}${cleanFile}`;
}

/**
 * Trích xuất điểm đánh giá hiển thị (ưu tiên IMDb, dự phòng TMDB)
 */
export function getMovieScore(movie: Pick<Movie, 'imdb' | 'tmdb'>): number | null {
  const imdb = movie.imdb?.vote_average;
  if (typeof imdb === 'number' && imdb > 0) return Number(imdb.toFixed(1));
  const tmdb = movie.tmdb?.vote_average;
  if (typeof tmdb === 'number' && tmdb > 0) return Number(tmdb.toFixed(1));
  return null;
}

/**
 * Rút gọn nhãn ngôn ngữ hiển thị trên thẻ phim (Vietsub, Thuyết minh, Lồng tiếng)
 */
export function getShortLangLabel(lang?: string): string {
  if (!lang) return '';
  const lower = lang.toLowerCase();
  const hasVietsub = lower.includes('vietsub');
  const hasTm = lower.includes('thuyết minh');
  const hasLt = lower.includes('lồng tiếng');

  if (hasVietsub && hasTm) return 'VS + TM';
  if (hasVietsub && hasLt) return 'VS + LT';
  if (hasTm) return 'Thuyết minh';
  if (hasLt) return 'Lồng tiếng';
  if (hasVietsub) return 'Vietsub';
  return lang;
}

/**
 * Xác định trạng thái thành công từ API (hỗ trợ cả boolean true và chuỗi "success")
 */
export function isApiSuccess(status: boolean | string | undefined): boolean {
  return status === true || status === 'success';
}

/**
 * Chuẩn hóa đối tượng phân trang từ nhiều phiên bản API KKPhim
 */
export function normalizePagination(data: RawListResponse): Pagination | undefined {
  return data.pagination ?? data.data?.pagination ?? data.data?.params?.pagination;
}

/**
 * Lọc gọn các trường cần thiết cho thẻ phim trong danh sách:
 * Loại bỏ các trường nặng không dùng tới (content HTML dài, actor, director...) giúp giảm 40-60% RSC payload
 */
export function slimMovieListItem(item: Movie, cdnDomain: string): Movie {
  const slim: Movie = {
    _id: item._id,
    name: item.name,
    slug: item.slug,
    origin_name: item.origin_name,
    thumb_url: getImageUrl(item.thumb_url, cdnDomain),
    poster_url: getImageUrl(item.poster_url, cdnDomain),
    year: item.year,
  };

  if (item.type !== undefined) slim.type = item.type;
  if (item.quality !== undefined) slim.quality = item.quality;
  if (item.lang !== undefined) slim.lang = item.lang;
  if (item.episode_current !== undefined) slim.episode_current = item.episode_current;
  if (item.time !== undefined) slim.time = item.time;
  if (item.chieurap !== undefined) slim.chieurap = item.chieurap;
  if (item.sub_docquyen !== undefined) slim.sub_docquyen = item.sub_docquyen;
  if (item.tmdb !== undefined) slim.tmdb = item.tmdb;
  if (item.imdb !== undefined) slim.imdb = item.imdb;
  if (item.category !== undefined) {
    slim.category = Array.isArray(item.category)
      ? item.category.map((c) => ({ name: c.name, slug: c.slug }))
      : undefined;
  }
  if (item.country !== undefined) {
    slim.country = Array.isArray(item.country)
      ? item.country.map((c) => ({ name: c.name, slug: c.slug }))
      : undefined;
  }
  if (item.modified?.time) {
    slim.modified = { time: item.modified.time };
  }

  return slim;
}

/**
 * Chuẩn hóa dữ liệu danh sách phim trả về từ API v1 và v3 về cùng một cấu trúc ApiListResponse gọn nhẹ
 */
export function normalizeListResponse(data: RawListResponse | null): ApiListResponse | null {
  if (!data) return null;

  const source = data.data ?? data;
  const cdnDomain = source.APP_DOMAIN_CDN_IMAGE ?? IMAGE_DOMAIN;
  const rawItems = Array.isArray(source.items) ? source.items : [];

  const items: Movie[] = rawItems.map((item) => slimMovieListItem(item, cdnDomain));

  return {
    status: isApiSuccess(data.status) || isApiSuccess(source.status) || items.length > 0,
    items,
    pagination: normalizePagination(data),
    pathImage: source.pathImage ?? data.pathImage ?? cdnDomain,
    titlePage: source.titlePage ?? data.titlePage,
    breadCrumb: source.breadCrumb ?? data.breadCrumb,
    seoOnPage: source.seoOnPage ?? data.seoOnPage,
    itemsUpdateInDay: source.params?.itemsUpdateInDay,
  };
}

/**
 * Chuẩn hóa dữ liệu chi tiết phim:
 * Tách bỏ mảng episodes lồng bên trong đối tượng movie để tránh nhân đôi hàng trăm URL m3u8 trong bộ nhớ & RSC
 */
export function normalizeDetailResponse(data: RawDetailResponse | null): ApiDetailResponse | null {
  if (!data) return null;

  const itemV1 = data.data?.item;
  if (itemV1) {
    const { episodes: rawEpisodes, ...restItemV1 } = itemV1;
    const episodes = Array.isArray(rawEpisodes) ? rawEpisodes : [];
    const movie: MovieDetail = {
      ...restItemV1,
      thumb_url: getImageUrl(restItemV1.thumb_url),
      poster_url: getImageUrl(restItemV1.poster_url),
      actor: Array.isArray(restItemV1.actor) ? restItemV1.actor : [],
      director: Array.isArray(restItemV1.director) ? restItemV1.director : [],
      category: Array.isArray(restItemV1.category) ? restItemV1.category : [],
      country: Array.isArray(restItemV1.country) ? restItemV1.country : [],
    };

    return {
      status: isApiSuccess(data.status) || Boolean(movie._id),
      msg: data.msg ?? data.message ?? '',
      movie,
      episodes,
      seoOnPage: data.data?.seoOnPage,
      breadCrumb: data.data?.breadCrumb,
    };
  }

  if (data.movie) {
    const { episodes: nestedEpisodes, ...restLegacyMovie } = data.movie;
    const episodes = Array.isArray(data.episodes)
      ? data.episodes
      : Array.isArray(data.episode)
        ? data.episode
        : Array.isArray(nestedEpisodes)
          ? nestedEpisodes
          : [];
    const movie: MovieDetail = {
      ...restLegacyMovie,
      thumb_url: getImageUrl(restLegacyMovie.thumb_url),
      poster_url: getImageUrl(restLegacyMovie.poster_url),
      actor: Array.isArray(restLegacyMovie.actor) ? restLegacyMovie.actor : [],
      director: Array.isArray(restLegacyMovie.director) ? restLegacyMovie.director : [],
      category: Array.isArray(restLegacyMovie.category) ? restLegacyMovie.category : [],
      country: Array.isArray(restLegacyMovie.country) ? restLegacyMovie.country : [],
    };

    return {
      status: isApiSuccess(data.status),
      msg: data.msg ?? data.message ?? '',
      movie,
      episodes,
    };
  }

  return null;
}
