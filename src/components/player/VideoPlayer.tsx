'use client';

import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { preconnect } from 'react-dom';
import {
  MediaPlayer,
  MediaProvider,
  Poster,
  isHLSProvider,
  type MediaErrorDetail,
  type MediaPlayerInstance,
  type MediaProviderAdapter,
  type MediaTimeUpdateEventDetail,
} from '@vidstack/react';
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
} from '@vidstack/react/player/layouts/default';
import { AlertCircle, MonitorPlay, RefreshCw, Server } from 'lucide-react';
import type { EpisodeItem } from '@/types';
import {
  VIDSTACK_VI_TRANSLATIONS,
  createVodHlsConfig,
  getStreamOrigin,
  preloadHlsLibrary,
  warmNextEpisodeManifest,
} from './useVidstackHls';
import { useWatchProgress } from './useWatchProgress';
import EmbedFallback from './EmbedFallback';
import ResumePrompt from './ResumePrompt';
import NextEpisodeOverlay from './NextEpisodeOverlay';
import SkipIntroButton from './SkipIntroButton';

const SKIP_INTRO_SECONDS = 85;
const SKIP_INTRO_WINDOW_MIN = 5;
const SKIP_INTRO_WINDOW_MAX = 180;
const MIN_DURATION_FOR_INTRO_SKIP = 600;

interface PlayerTransientUiState {
  key: string;
  fatalError: string | null;
  resumeDismissed: boolean;
  showNextOverlay: boolean;
  nextDismissed: boolean;
  showSkipIntro: boolean;
  skipIntroUsed: boolean;
  retryNonce: number;
}

/**
 * Tạo trạng thái giao diện khởi đầu sạch theo khóa phiên phát (loại bỏ hoàn toàn cascading re-render khi đổi tập)
 */
function createCleanTransientState(key: string, isRestart: boolean): PlayerTransientUiState {
  return {
    key,
    fatalError: null,
    resumeDismissed: isRestart,
    showNextOverlay: false,
    nextDismissed: false,
    showSkipIntro: false,
    skipIntroUsed: false,
    retryNonce: 0,
  };
}

interface VideoPlayerProps {
  episodes: EpisodeItem[];
  currentEpisodeIndex: number;
  currentServerIndex: number;
  hasMultipleServers: boolean;
  movieSlug: string;
  movieName: string;
  originName?: string;
  thumbUrl?: string;
  posterUrl?: string;
  autoNext: boolean;
  useEmbedMode: boolean;
  restartSignal: number;
  /** Mốc thời gian khởi phát truyền qua URL (?t=...) */
  initialStartTime?: number;
  /** Ref nhận thời điểm phát hiện tại để chia sẻ link mà không gây re-render */
  currentTimeRef?: MutableRefObject<number>;
  onToggleEmbedMode: (useEmbed: boolean) => void;
  onSelectEpisode: (episodeIndex: number) => void;
  onSuggestNextServer: () => void;
  onPlayingChange?: (playing: boolean) => void;
}

/**
 * Trình phát phim chính sử dụng Vidstack + hls.js (VOD):
 * - Nạp hls.js song song không chờ IntersectionObserver (load="eager")
 * - Tự phục hồi lỗi mạng/giải mã tại chỗ (startLoad / recoverMediaError) giữ nguyên bộ đệm MediaSource
 * - Quản lý trạng thái theo khóa phiên phát (0 cascading render khi chuyển tập)
 */
function VideoPlayer({
  episodes,
  currentEpisodeIndex,
  currentServerIndex,
  hasMultipleServers,
  movieSlug,
  movieName,
  originName,
  thumbUrl,
  posterUrl,
  autoNext,
  useEmbedMode,
  restartSignal,
  initialStartTime,
  currentTimeRef,
  onToggleEmbedMode,
  onSelectEpisode,
  onSuggestNextServer,
  onPlayingChange,
}: VideoPlayerProps) {
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const warmedEpisodeRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);
  const hasUrlStartTarget = Boolean(initialStartTime && initialStartTime > 0);
  const appliedUrlStartRef = useRef(false);

  const sessionKey = `${currentServerIndex}:${currentEpisodeIndex}:${restartSignal}`;
  const [uiState, setUiState] = useState<PlayerTransientUiState>(() =>
    createCleanTransientState(sessionKey, restartSignal > 0),
  );

  const activeUi = useMemo(
    () =>
      uiState.key === sessionKey
        ? uiState
        : createCleanTransientState(sessionKey, restartSignal > 0),
    [restartSignal, sessionKey, uiState],
  );

  /**
   * Cập nhật một phần trạng thái giao diện của đúng phiên tập hiện hành
   */
  const patchUi = useCallback(
    (patch: Partial<Omit<PlayerTransientUiState, 'key'>>) => {
      setUiState((prev) => {
        const base =
          prev.key === sessionKey
            ? prev
            : createCleanTransientState(sessionKey, restartSignal > 0);
        return { ...base, ...patch };
      });
    },
    [restartSignal, sessionKey],
  );

  const episode = episodes[currentEpisodeIndex];
  const nextEpisode = episodes[currentEpisodeIndex + 1];
  const streamOrigin = getStreamOrigin(episode?.link_m3u8);
  const nextStreamOrigin = getStreamOrigin(nextEpisode?.link_m3u8);

  // Mở sẵn kết nối TLS khi origin của luồng phát thực sự thay đổi
  useEffect(() => {
    if (streamOrigin) {
      preconnect(streamOrigin, { crossOrigin: 'anonymous' });
    }
    if (nextStreamOrigin && nextStreamOrigin !== streamOrigin) {
      preconnect(nextStreamOrigin, { crossOrigin: 'anonymous' });
    }
    preconnect('https://player.phimapi.com');
  }, [nextStreamOrigin, streamOrigin]);

  const { reportTime, flushProgress, readSavedTime, resetCurrentProgress } = useWatchProgress({
    movieSlug,
    movieName,
    originName,
    thumbUrl,
    posterUrl,
    episodeName: episode?.name || `Tập ${currentEpisodeIndex + 1}`,
    episodeIndex: currentEpisodeIndex,
    serverIndex: currentServerIndex,
  });

  // Đọc mốc thời gian đã lưu của tập hiện tại khi mới mở (không kích hoạt setState trong useEffect)
  const initialSavedSeconds = useMemo(() => {
    if (activeUi.resumeDismissed || (hasUrlStartTarget && restartSignal === 0)) {
      return 0;
    }
    return readSavedTime();
  }, [activeUi.resumeDismissed, hasUrlStartTarget, readSavedTime, restartSignal]);

  // Đặt lại các bộ đếm ref bên ngoài khi chuyển tập hoặc đổi server
  useEffect(() => {
    retryCountRef.current = 0;
    warmedEpisodeRef.current = null;
    if (currentTimeRef) currentTimeRef.current = 0;
  }, [currentEpisodeIndex, currentServerIndex, currentTimeRef]);

  // Xử lý yêu cầu Xem lại từ đầu trực tiếp lên phần tử trình phát và bộ lưu trữ
  useEffect(() => {
    if (restartSignal === 0) return;
    resetCurrentProgress();
    if (playerRef.current) {
      playerRef.current.currentTime = 0;
      void playerRef.current.play().catch(() => {});
    }
  }, [restartSignal, resetCurrentProgress]);

  /**
   * Cấu hình HLSProvider với arrow-loader nạp sẵn hls.js (tránh lỗi kiểm tra .prototype của Vidstack)
   */
  const handleProviderChange = useCallback((provider: MediaProviderAdapter | null) => {
    if (isHLSProvider(provider)) {
      provider.library = () => preloadHlsLibrary();
      provider.config = createVodHlsConfig();
    }
  }, []);

  /**
   * Đồng bộ tiến độ phát, hiển thị nút Bỏ qua 85s, làm nóng tập kế tiếp và lớp phủ tự chuyển tập
   */
  const handleTimeUpdate = useCallback(
    (detail: MediaTimeUpdateEventDetail) => {
      const player = playerRef.current;
      const duration = player?.duration ?? 0;
      const currentTime = detail.currentTime;

      if (currentTimeRef) {
        currentTimeRef.current = currentTime;
      }

      reportTime(currentTime, duration);

      // Hiện nút Bỏ qua intro trong cửa sổ 5s..180s đối với phim dài > 10 phút
      const shouldShowSkip =
        !activeUi.skipIntroUsed &&
        duration > MIN_DURATION_FOR_INTRO_SKIP &&
        currentTime >= SKIP_INTRO_WINDOW_MIN &&
        currentTime <= SKIP_INTRO_WINDOW_MAX;

      if (activeUi.showSkipIntro !== shouldShowSkip) {
        patchUi({ showSkipIntro: shouldShowSkip });
      }

      if (duration > 60 && nextEpisode) {
        const progressRatio = currentTime / duration;
        if (progressRatio >= 0.8 && warmedEpisodeRef.current !== currentEpisodeIndex + 1) {
          warmedEpisodeRef.current = currentEpisodeIndex + 1;
          void warmNextEpisodeManifest(nextEpisode.link_m3u8);
        }

        const remaining = duration - currentTime;
        if (
          autoNext &&
          !activeUi.nextDismissed &&
          !activeUi.showNextOverlay &&
          remaining <= 10 &&
          remaining > 0.5
        ) {
          patchUi({ showNextOverlay: true });
        }
      }
    },
    [
      activeUi.nextDismissed,
      activeUi.showNextOverlay,
      activeUi.showSkipIntro,
      activeUi.skipIntroUsed,
      autoNext,
      currentEpisodeIndex,
      currentTimeRef,
      nextEpisode,
      patchUi,
      reportTime,
    ],
  );

  /**
   * Xử lý khi trình phát sẵn sàng: xóa lỗi cũ và tua 1 lần đến mốc ?t= nếu có
   */
  const handleCanPlay = useCallback(() => {
    if (activeUi.fatalError !== null) {
      patchUi({ fatalError: null });
    }
    retryCountRef.current = 0;

    if (
      initialStartTime &&
      initialStartTime > 0 &&
      !appliedUrlStartRef.current &&
      playerRef.current
    ) {
      appliedUrlStartRef.current = true;
      const duration = playerRef.current.duration;
      const clamped =
        duration && Number.isFinite(duration)
          ? Math.min(initialStartTime, Math.max(0, duration - 5))
          : initialStartTime;
      playerRef.current.currentTime = clamped;
    }
  }, [activeUi.fatalError, initialStartTime, patchUi]);

  /**
   * Dịch thông báo lỗi kỹ thuật tiếng Anh từ hls.js sang hướng dẫn tiếng Việt rõ nguyên nhân (đặc biệt lỗi DNS nhà mạng chặn CDN nguồn)
   */
  const formatFriendlyPlayerError = useCallback(
    (rawMessage?: string): string => {
      const host = streamOrigin ? streamOrigin.replace(/^https?:\/\//, '') : 'máy chủ nguồn phim';
      const lower = (rawMessage || '').toLowerCase();

      if (lower.includes('status 0') || lower.includes('network error') || lower.includes('manifest')) {
        return `Không thể kết nối tới máy chủ phát (${host}). Tên miền CDN nguồn phim hiện không phân giải được trên DNS nhà mạng của bạn (ERR_NAME_NOT_RESOLVED) — hãy bật DNS an toàn (1.1.1.1 / 8.8.8.8) trong cài đặt trình duyệt hoặc đổi sang phim/server khác.`;
      }

      return (
        rawMessage ||
        'Không thể tải luồng video trực tiếp lúc này. Bạn có thể chuyển sang trình phát dự phòng hoặc đổi server.'
      );
    },
    [streamOrigin],
  );

  /**
   * Xử lý lỗi phát luồng nghiêm trọng: thử lại nhanh 1 lần, nếu lỗi kết nối/DNS (status 0) thì báo ngay không lặp vô ích
   */
  const handleError = useCallback(
    (detail: MediaErrorDetail) => {
      const msg = detail?.message || '';
      const isDnsOrZeroStatus = msg.toLowerCase().includes('status 0');

      if (!isDnsOrZeroStatus && retryCountRef.current < 1) {
        retryCountRef.current += 1;
        patchUi({ retryNonce: activeUi.retryNonce + 1 });
        return;
      }

      patchUi({
        fatalError: formatFriendlyPlayerError(msg),
      });
    },
    [activeUi.retryNonce, formatFriendlyPlayerError, patchUi],
  );

  /**
   * Báo trạng thái đang phát ra ngoài mà không tạo hàm ẩn danh mới mỗi lần render
   */
  const handlePlay = useCallback(() => {
    onPlayingChange?.(true);
  }, [onPlayingChange]);

  /**
   * Lưu ngay tiến độ khi người dùng nhấn tạm dừng
   */
  const handlePause = useCallback(() => {
    flushProgress(true);
    onPlayingChange?.(false);
  }, [flushProgress, onPlayingChange]);

  /**
   * Tự kích hoạt lớp phủ tập tiếp theo khi kết thúc tập hiện tại
   */
  const handleEnded = useCallback(() => {
    flushProgress(true);
    onPlayingChange?.(false);
    if (autoNext && nextEpisode) {
      patchUi({ showNextOverlay: true });
    }
  }, [autoNext, flushProgress, nextEpisode, onPlayingChange, patchUi]);

  /**
   * Tua nhanh thêm 85 giây để bỏ qua phần mở đầu
   */
  const handleSkipIntro = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    const duration = player.duration || 0;
    const target =
      duration > 0
        ? Math.min(duration - 5, player.currentTime + SKIP_INTRO_SECONDS)
        : player.currentTime + SKIP_INTRO_SECONDS;
    player.currentTime = target;
    patchUi({ skipIntroUsed: true, showSkipIntro: false });
  }, [patchUi]);

  /**
   * Tua nhanh đến mốc thời gian đã lưu khi người dùng đồng ý tiếp tục xem
   */
  const handleResume = useCallback(() => {
    const target = initialSavedSeconds;
    patchUi({ resumeDismissed: true });
    if (playerRef.current && target > 0) {
      playerRef.current.currentTime = target;
      void playerRef.current.play().catch(() => {});
    }
  }, [initialSavedSeconds, patchUi]);

  /**
   * Xóa tiến độ cũ và bắt đầu phát tập hiện tại từ giây 0
   */
  const handleRestartFromPrompt = useCallback(() => {
    resetCurrentProgress();
    patchUi({ resumeDismissed: true });
    if (playerRef.current) {
      playerRef.current.currentTime = 0;
      void playerRef.current.play().catch(() => {});
    }
  }, [patchUi, resetCurrentProgress]);

  /**
   * Thử khởi chạy lại nguồn HLS hiện tại
   */
  const handleManualRetry = useCallback(() => {
    retryCountRef.current = 0;
    onToggleEmbedMode(false);
    patchUi({ fatalError: null, retryNonce: activeUi.retryNonce + 1 });
  }, [activeUi.retryNonce, onToggleEmbedMode, patchUi]);

  /**
   * Chuyển sang tập kế tiếp ngay lập tức
   */
  const handlePlayNext = useCallback(() => {
    patchUi({ showNextOverlay: false });
    if (nextEpisode) {
      flushProgress(true);
      onSelectEpisode(currentEpisodeIndex + 1);
    }
  }, [currentEpisodeIndex, flushProgress, nextEpisode, onSelectEpisode, patchUi]);

  if (!episode) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-[10px] border border-white/10 bg-[#0A0A0D] text-sm text-[#9A9AA8]">
        Chưa có nguồn phát cho bộ phim này.
      </div>
    );
  }

  // Nếu không có link_m3u8 hoặc người dùng chọn trình phát dự phòng thì hiển thị EmbedFallback
  if (useEmbedMode || !episode.link_m3u8) {
    return (
      <EmbedFallback
        embedUrl={episode.link_embed}
        m3u8Url={episode.link_m3u8}
        title={`${movieName} - ${episode.name}`}
        hasMultipleServers={hasMultipleServers}
        onRetryNative={handleManualRetry}
        onSuggestServer={onSuggestNextServer}
      />
    );
  }

  const streamSrc =
    activeUi.retryNonce > 0
      ? `${episode.link_m3u8}${episode.link_m3u8.includes('?') ? '&' : '?'}r=${activeUi.retryNonce}`
      : episode.link_m3u8;

  return (
    <div className="relative overflow-hidden rounded-[10px] bg-black shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
      <MediaPlayer
        ref={playerRef}
        className="phimhay-player"
        title={`${movieName} — ${episode.name}`}
        src={{ src: streamSrc, type: 'application/x-mpegurl' }}
        storage="phimhay-player"
        viewType="video"
        streamType="on-demand"
        load="eager"
        logLevel="silent"
        playsInline
        autoPlay
        onProviderChange={handleProviderChange}
        onCanPlay={handleCanPlay}
        onTimeUpdate={handleTimeUpdate}
        onPlay={handlePlay}
        onPause={handlePause}
        onEnded={handleEnded}
        onError={handleError}
      >
        <MediaProvider>
          {(thumbUrl || posterUrl) && (
            <Poster
              className="vds-poster object-cover"
              src={thumbUrl || posterUrl}
              alt={movieName}
            />
          )}
        </MediaProvider>

        <DefaultVideoLayout
          icons={defaultLayoutIcons}
          translations={VIDSTACK_VI_TRANSLATIONS}
          seekStep={10}
        />
      </MediaPlayer>

      {/* Thông báo hỏi tiếp tục xem */}
      {initialSavedSeconds > 10 && !activeUi.resumeDismissed && !activeUi.fatalError && (
        <ResumePrompt
          savedSeconds={initialSavedSeconds}
          onResume={handleResume}
          onRestart={handleRestartFromPrompt}
          onDismiss={() => patchUi({ resumeDismissed: true })}
        />
      )}

      {/* Nút Bỏ qua intro +85s */}
      {activeUi.showSkipIntro && !activeUi.showNextOverlay && !activeUi.fatalError && (
        <SkipIntroButton onSkip={handleSkipIntro} />
      )}

      {/* Lớp phủ tự chuyển tập tiếp theo */}
      {activeUi.showNextOverlay && nextEpisode && !activeUi.fatalError && (
        <NextEpisodeOverlay
          nextEpisodeName={`${movieName} · ${nextEpisode.name}`}
          onPlayNext={handlePlayNext}
          onCancel={() => {
            patchUi({ showNextOverlay: false, nextDismissed: true });
          }}
        />
      )}

      {/* Lớp phủ xử lý lỗi với 3 lựa chọn khôi phục */}
      {activeUi.fatalError && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0A0A0D]/95 p-6 text-center backdrop-blur-sm">
          <AlertCircle className="mb-3 h-11 w-11 text-[#E50914]" />
          <h3 className="font-display text-xl font-bold tracking-wide text-white uppercase">
            Nguồn phát gặp sự cố
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#9A9AA8] sm:text-sm">
            {activeUi.fatalError}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleManualRetry}
              className="inline-flex items-center gap-2 rounded-lg bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612] sm:text-sm"
            >
              <RefreshCw className="h-4 w-4" />
              Thử tải lại
            </button>
            <button
              type="button"
              onClick={() => {
                patchUi({ fatalError: null });
                onToggleEmbedMode(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20 sm:text-sm"
            >
              <MonitorPlay className="h-4 w-4" />
              Trình phát dự phòng
            </button>
            {hasMultipleServers && (
              <button
                type="button"
                onClick={() => {
                  patchUi({ fatalError: null });
                  onSuggestNextServer();
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1E1E26] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2a2a36] sm:text-sm"
              >
                <Server className="h-4 w-4" />
                Đổi server khác
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(VideoPlayer);
