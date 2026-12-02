'use client';

import type { DefaultLayoutTranslations } from '@vidstack/react/player/layouts/default';
import type { HlsConfig } from 'hls.js';

interface NetworkInformationLike {
  downlink?: number;
  effectiveType?: string;
  saveData?: boolean;
}

const DEFAULT_INITIAL_BITRATE_BPS = 1_800_000; // 1.8 Mbps: lên hình dưới 400ms rồi ABR tự nâng lên 1080p sau 1-2 segment
const MIN_INITIAL_BITRATE_BPS = 800_000;
const MAX_INITIAL_BITRATE_BPS = 3_400_000;

/**
 * Ước lượng băng thông khởi đầu thích ứng theo tốc độ mạng thực tế của thiết bị:
 * Tránh ép cứng 4Mbps khiến mạng 4G / Wi-Fi giờ cao điểm bị xoay vòng chờ segment Full HD đầu tiên
 */
export function resolveAdaptiveInitialBitrate(nav?: {
  connection?: NetworkInformationLike;
}): number {
  const targetNav =
    nav ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: NetworkInformationLike })
      : undefined);

  const conn = targetNav?.connection;
  if (!conn) return DEFAULT_INITIAL_BITRATE_BPS;

  if (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g') {
    return MIN_INITIAL_BITRATE_BPS;
  }

  if (conn.effectiveType === '3g') {
    return 1_100_000;
  }

  if (typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) && conn.downlink > 0) {
    // Lấy 45% băng thông đo được của trình duyệt làm mức khởi phát an toàn tức thì
    const estimated = Math.round(conn.downlink * 1_000_000 * 0.45);
    return Math.min(MAX_INITIAL_BITRATE_BPS, Math.max(MIN_INITIAL_BITRATE_BPS, estimated));
  }

  return DEFAULT_INITIAL_BITRATE_BPS;
}

/**
 * Cấu hình hls.js nền tảng tối ưu cho phim theo yêu cầu (VOD) giúp phát mượt, tua nhanh và chống khựng ranh giới segment
 */
export const HLS_VOD_CONFIG: Partial<HlsConfig> = {
  enableWorker: true, // Tách giải mã sang Web Worker để luồng giao diện không bị nghẽn
  progressive: false, // Dùng XHRLoader chuẩn ổn định 100% với luồng MPEG-TS (.ts) có #EXT-X-DISCONTINUITY và trình bắt link IDM
  lowLatencyMode: false, // Tắt chế độ livestream để có vùng đệm dài và ổn định cho VOD
  startLevel: -1, // Tự động chọn độ phân giải khởi đầu theo băng thông thực tế
  testBandwidth: false, // Bỏ qua gói dò băng thông thừa lúc khởi chạy để phát ngay lập tức
  capLevelToPlayerSize: true, // Không tải luồng quá lớn so với kích thước khung phát
  abrEwmaDefaultEstimate: DEFAULT_INITIAL_BITRATE_BPS,
  abrBandWidthFactor: 0.9, // Tận dụng 90% băng thông đo được khi ổn định
  abrBandWidthUpFactor: 0.7, // Nâng lên Full HD mượt ngay sau 1-2 segment khi mạng khỏe
  maxBufferLength: 30, // Đệm trước 30 giây
  maxMaxBufferLength: 120, // Cho phép mở rộng đệm tối đa 120 giây khi mạng khỏe
  maxBufferSize: 60 * 1000 * 1000, // Trần bộ nhớ đệm 60MB chống tràn RAM trên điện thoại khi xem phim dài
  backBufferLength: 30, // Giữ 30 giây phía sau để tua lùi tức thì mà không tốn RAM
  maxFragLookUpTolerance: 0.2, // Chấp nhận sai số timestamp nhỏ giữa các segment tránh đứng hình
  nudgeOffset: 0.1, // Nhích nhẹ qua khoảng trống nhỏ (buffer hole) trong luồng .m3u8
  nudgeMaxRetry: 5,
  startFragPrefetch: true, // Tải trước phân đoạn đầu tiên ngay khi đọc xong manifest
  fragLoadPolicy: {
    default: {
      maxTimeToFirstByteMs: 9_000,
      maxLoadTimeMs: 45_000,
      timeoutRetry: {
        maxNumRetry: 4,
        retryDelayMs: 300,
        maxRetryDelayMs: 2000,
      },
      errorRetry: {
        maxNumRetry: 6,
        retryDelayMs: 800,
        maxRetryDelayMs: 6000,
      },
    },
  },
};

/**
 * Sinh cấu hình hls.js động cập nhật băng thông hiện thời mỗi lần khởi tạo phiên phát
 */
export function createVodHlsConfig(): Partial<HlsConfig> {
  return {
    ...HLS_VOD_CONFIG,
    abrEwmaDefaultEstimate: resolveAdaptiveInitialBitrate(),
  };
}

let hlsModulePromise: Promise<typeof import('hls.js')> | null = null;

/**
 * Tải trước và ghi nhớ gói thư viện hls.js ở cấp module:
 * BẮT BUỘC dùng hàm mũi tên (arrow function, .prototype === undefined) để Vidstack importHLS
 * nhận diện đúng đây là dynamic import loader thay vì nhầm là class constructor Hls
 */
export const preloadHlsLibrary = (): Promise<typeof import('hls.js')> => {
  if (!hlsModulePromise) {
    hlsModulePromise = import('hls.js');
  }
  return hlsModulePromise;
};

/**
 * Bộ nhãn giao diện tiếng Việt cho DefaultVideoLayout của Vidstack
 */
export const VIDSTACK_VI_TRANSLATIONS: DefaultLayoutTranslations = {
  'Caption Styles': 'Kiểu phụ đề',
  'Captions look like this': 'Phụ đề hiển thị như thế này',
  'Closed-Captions Off': 'Tắt phụ đề',
  'Closed-Captions On': 'Bật phụ đề',
  'Display Background': 'Nền hiển thị',
  'Enter Fullscreen': 'Toàn màn hình',
  'Enter PiP': 'Hình trong hình',
  'Exit Fullscreen': 'Thoát toàn màn hình',
  'Exit PiP': 'Thoát hình trong hình',
  'Google Cast': 'Phát lên TV',
  'Keyboard Animations': 'Hiệu ứng phím tắt',
  'Seek Backward': 'Tua lùi 10 giây',
  'Seek Forward': 'Tua tới 10 giây',
  'Skip To Live': 'Về trực tiếp',
  'Text Background': 'Nền chữ',
  Accessibility: 'Trợ năng',
  AirPlay: 'AirPlay',
  Announcements: 'Thông báo',
  Audio: 'Âm thanh',
  Auto: 'Tự động',
  Boost: 'Khuếch đại',
  Captions: 'Phụ đề',
  Chapters: 'Chương',
  Color: 'Màu sắc',
  Connected: 'Đã kết nối',
  Connecting: 'Đang kết nối',
  Continue: 'Tiếp tục',
  Default: 'Mặc định',
  Disabled: 'Tắt',
  Disconnected: 'Đã ngắt kết nối',
  Download: 'Tải xuống',
  Family: 'Phông chữ',
  Font: 'Chữ',
  Fullscreen: 'Toàn màn hình',
  LIVE: 'TRỰC TIẾP',
  Loop: 'Lặp lại',
  Mute: 'Tắt tiếng',
  Normal: 'Bình thường',
  Off: 'Tắt',
  Opacity: 'Độ mờ',
  Pause: 'Tạm dừng',
  PiP: 'Hình trong hình',
  Play: 'Phát',
  Playback: 'Phát lại',
  Quality: 'Chất lượng',
  Replay: 'Xem lại',
  Reset: 'Đặt lại',
  Seek: 'Tua',
  Settings: 'Cài đặt',
  Shadow: 'Đổ bóng',
  Size: 'Kích thước',
  Speed: 'Tốc độ',
  Text: 'Văn bản',
  Track: 'Kênh',
  Unmute: 'Bật tiếng',
  Volume: 'Âm lượng',
};

/**
 * Trích xuất origin (protocol + host) từ một URL luồng video để thực hiện preconnect sớm
 */
export function getStreamOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const MAX_WARMED_MANIFESTS = 40;
const warmedManifestUrls = new Set<string>();

/**
 * Tải trước file playlist .m3u8 (chỉ vài KB) đúng 1 lần nhằm làm ấm DNS/TLS/CDN và lưu vào HTTP Cache trình duyệt
 */
export async function warmNextEpisodeManifest(m3u8Url: string | undefined): Promise<void> {
  if (!m3u8Url || typeof window === 'undefined' || warmedManifestUrls.has(m3u8Url)) return;

  if (warmedManifestUrls.size >= MAX_WARMED_MANIFESTS) {
    const oldest = warmedManifestUrls.values().next().value;
    if (oldest) warmedManifestUrls.delete(oldest);
  }
  warmedManifestUrls.add(m3u8Url);

  try {
    await fetch(m3u8Url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
    });
  } catch {
    // Bỏ qua lỗi CORS/mạng vì đây chỉ là bước làm ấm dự phòng
  }
}

/**
 * Định dạng số giây thành chuỗi thời gian mm:ss hoặc hh:mm:ss dễ đọc
 */
export function formatDurationTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
