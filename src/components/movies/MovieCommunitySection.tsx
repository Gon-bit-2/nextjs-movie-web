'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOnInView } from 'react-intersection-observer';
import {
  AlertTriangle,
  Eye,
  Film,
  Loader2,
  LogIn,
  MessageSquarePlus,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import type { MovieRatingStats, MovieReview } from '@/types/supabase';
import { buildAuthHref } from '@/lib/auth/redirect';
import {
  fetchMovieReviewsBundle,
  removeMovieReview,
  submitMovieReview,
} from '@/lib/services/community';
import { useAuth } from '@/hooks/useAuth';
import UserAvatar from '@/components/auth/UserAvatar';

interface MovieCommunitySectionProps {
  movieSlug: string;
  movieName: string;
  currentEpisodeLabel?: string;
}

const VI_RELATIVE_FORMATTER =
  typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
    ? new Intl.RelativeTimeFormat('vi', { numeric: 'auto' })
    : null;

const TIME_DIVISIONS: { amount: number; unit: Intl.RelativeTimeFormatUnit }[] = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' },
];

/**
 * Định dạng mốc thời gian tương đối bằng chuẩn Intl.RelativeTimeFormat tiếng Việt (0 KB thư viện ngoài)
 */
function formatRelativeVi(isoString: string): string {
  try {
    const timestamp = new Date(isoString).getTime();
    if (!Number.isFinite(timestamp)) return 'Vừa xong';

    let deltaSeconds = (timestamp - Date.now()) / 1000;
    if (Math.abs(deltaSeconds) < 45) return 'Vừa xong';

    if (!VI_RELATIVE_FORMATTER) {
      return new Date(timestamp).toLocaleDateString('vi-VN');
    }

    for (const division of TIME_DIVISIONS) {
      if (Math.abs(deltaSeconds) < division.amount) {
        return VI_RELATIVE_FORMATTER.format(Math.round(deltaSeconds), division.unit);
      }
      deltaSeconds /= division.amount;
    }
    return 'Vừa xong';
  } catch {
    return 'Vừa xong';
  }
}

/**
 * Khu vực Đánh giá Sao (1-10) & Bình luận Cộng đồng có lá chắn chống Spoiler theo từng phim/tập phim
 */
export default function MovieCommunitySection({
  movieSlug,
  movieName,
  currentEpisodeLabel,
}: MovieCommunitySectionProps) {
  const pathname = usePathname();
  const { user, displayName, avatarUrl } = useAuth();

  const [reviews, setReviews] = useState<MovieReview[]>([]);
  const [stats, setStats] = useState<MovieRatingStats>({
    average_rating: 0,
    rating_count: 0,
    review_count: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [rating, setRating] = useState<number>(9);
  const [includeRating, setIncludeRating] = useState(true);
  const [content, setContent] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [tagCurrentEpisode, setTagCurrentEpisode] = useState(Boolean(currentEpisodeLabel));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());

  const [hasEnteredViewport, setHasEnteredViewport] = useState(false);

  const sectionRef = useOnInView(
    (inView) => {
      if (inView) {
        setHasEnteredViewport(true);
      }
    },
    { rootMargin: '400px 0px', triggerOnce: true },
  );

  const loadReviews = useCallback(async () => {
    setIsLoading(true);
    const res = await fetchMovieReviewsBundle(movieSlug);
    setReviews(res.reviews);
    setStats(res.stats);
    setSchemaMissing(res.schemaMissing);
    setIsLoading(false);
  }, [movieSlug]);

  // Trì hoãn truy vấn bình luận Supabase cho tới khi người dùng cuộn gần tới khu vực thảo luận
  useEffect(() => {
    if (!hasEnteredViewport) return undefined;
    const timer = window.setTimeout(() => {
      void loadReviews();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hasEnteredViewport, loadReviews]);

  /**
   * Đăng đánh giá và cảm nhận mới của thành viên đang đăng nhập
   */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    setIsSubmitting(true);
    setFormError(null);

    const { review, error } = await submitMovieReview({
      userId: user.id,
      movieSlug,
      movieName,
      episodeLabel: tagCurrentEpisode && currentEpisodeLabel ? currentEpisodeLabel : null,
      rating: includeRating ? rating : null,
      content,
      isSpoiler,
    });

    if (!review) {
      setFormError(error || 'Không thể gửi đánh giá lúc này.');
      setIsSubmitting(false);
      return;
    }

    const enriched: MovieReview = {
      ...review,
      author: {
        display_name: displayName,
        avatar_url: avatarUrl,
      },
    };

    const nextList = [enriched, ...reviews];
    const rated = nextList.filter((r) => typeof r.rating === 'number' && r.rating > 0);
    const nextAvg =
      rated.length > 0
        ? Number(
            (rated.reduce((sum, r) => sum + (r.rating || 0), 0) / rated.length).toFixed(1),
          )
        : 0;

    setReviews(nextList);
    setStats({
      average_rating: nextAvg,
      rating_count: rated.length,
      review_count: nextList.length,
    });
    setContent('');
    setIsSpoiler(false);
    setIsSubmitting(false);
  };

  /**
   * Xóa bình luận của chính chủ
   */
  const handleDelete = async (reviewId: string) => {
    if (!user) return;
    const ok = await removeMovieReview(reviewId, user.id);
    if (!ok) return;

    const nextList = reviews.filter((r) => r.id !== reviewId);
    const rated = nextList.filter((r) => typeof r.rating === 'number' && r.rating > 0);
    const nextAvg =
      rated.length > 0
        ? Number(
            (rated.reduce((sum, r) => sum + (r.rating || 0), 0) / rated.length).toFixed(1),
          )
        : 0;

    setReviews(nextList);
    setStats({
      average_rating: nextAvg,
      rating_count: rated.length,
      review_count: nextList.length,
    });
  };

  /**
   * Mở khóa hiển thị nội dung bình luận có gắn cảnh báo Spoiler
   */
  const revealSpoiler = (reviewId: string) => {
    setRevealedSpoilers((prev) => new Set(prev).add(reviewId));
  };

  return (
    <section
      ref={sectionRef}
      className="mt-12 rounded-2xl border border-white/10 bg-[#14141A] p-5 md:p-7"
    >
      {/* Đầu mục + Điểm trung bình cộng đồng */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h2 className="font-display flex items-center gap-2 text-xl font-bold tracking-wide text-white uppercase md:text-2xl">
            <MessageSquarePlus className="h-5 w-5 text-[#E50914]" />
            Đánh giá & Thảo luận cộng đồng
          </h2>
          <p className="mt-1 text-xs text-[#9A9AA8]">
            Chia sẻ cảm nhận văn minh. Bật nhãn Spoiler nếu bình luận tiết lộ tình tiết quan trọng.
          </p>
        </div>

        {stats.rating_count > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-[#F5C518]/30 bg-[#0A0A0D] px-4 py-2.5">
            <Star className="h-6 w-6 fill-[#F5C518] text-[#F5C518]" />
            <div>
              <p className="font-display text-xl leading-none font-bold text-white">
                {stats.average_rating.toFixed(1)}
                <span className="text-xs font-normal text-[#9A9AA8]"> / 10</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#9A9AA8]">
                {stats.rating_count} lượt chấm · {stats.review_count} bình luận
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Khu vực gửi bình luận hoặc lời mời đăng nhập */}
      <div className="mt-5">
        {schemaMissing ? (
          <p className="rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 p-4 text-xs text-[#F5C518]">
            Chưa khởi tạo bảng <code>movie_reviews</code> trên Supabase. Hãy chạy tệp{' '}
            <code>supabase/migrations/0001_auth_personalization.sql</code> trong SQL Editor để bật
            tính năng bình luận cộng đồng.
          </p>
        ) : !user ? (
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0A0D] p-4 sm:flex-row">
            <p className="text-xs text-[#9A9AA8] sm:text-sm">
              Đăng nhập để chấm điểm bộ phim này và tham gia thảo luận cùng cộng đồng PHIMHAY.
            </p>
            <Link
              href={buildAuthHref('/dang-nhap', pathname)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Đăng nhập để bình luận</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-xl border border-white/10 bg-[#0A0A0D] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UserAvatar name={displayName} avatarUrl={avatarUrl} size="sm" />
                <span className="text-xs font-semibold text-white">{displayName}</span>
              </div>

              {/* Bộ chấm sao 1-10 có thể bật/tắt */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#9A9AA8]">
                  <input
                    type="checkbox"
                    checked={includeRating}
                    onChange={(e) => setIncludeRating(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#E50914]"
                  />
                  <span>Kèm chấm điểm:</span>
                </label>

                {includeRating && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#14141A] px-2 py-1">
                    {[2, 4, 6, 8, 10].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setRating(val)}
                        title={`${val}/10 điểm`}
                        className="p-0.5 transition hover:scale-110"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            rating >= val
                              ? 'fill-[#F5C518] text-[#F5C518]'
                              : 'text-white/25'
                          }`}
                        />
                      </button>
                    ))}
                    <select
                      aria-label="Chọn điểm chi tiết từ 1 đến 10"
                      value={rating}
                      onChange={(e) => setRating(Number(e.target.value))}
                      className="ml-1 bg-transparent text-xs font-bold text-[#F5C518] focus:outline-none"
                    >
                      {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n} className="bg-[#14141A] text-white">
                          {n}/10
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <textarea
              rows={3}
              required
              minLength={2}
              maxLength={1500}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={`Cảm nhận của bạn về ${movieName}...`}
              className="w-full resize-y rounded-xl border border-white/10 bg-[#14141A] p-3 text-sm text-white placeholder-[#6E6E7A] focus:border-[#E50914] focus:outline-none"
            />

            {formError && <p className="mt-2 text-xs text-[#ffb4aa]">{formError}</p>}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#9A9AA8]">
                <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-white">
                  <input
                    type="checkbox"
                    checked={isSpoiler}
                    onChange={(e) => setIsSpoiler(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#E50914]"
                  />
                  <AlertTriangle className="h-3.5 w-3.5 text-[#F5C518]" />
                  <span>Cảnh báo Spoiler</span>
                </label>

                {currentEpisodeLabel && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-white">
                    <input
                      type="checkbox"
                      checked={tagCurrentEpisode}
                      onChange={(e) => setTagCurrentEpisode(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#E50914]"
                    />
                    <Film className="h-3.5 w-3.5 text-[#E50914]" />
                    <span>Đính kèm {currentEpisodeLabel}</span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || content.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f40612] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Đăng bình luận</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Danh sách bình luận */}
      <div className="mt-6 space-y-3.5">
        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-xs text-[#9A9AA8]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E50914]" />
            Đang tải thảo luận...
          </div>
        ) : reviews.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#9A9AA8]">
            Chưa có bình luận nào cho bộ phim này. Hãy là người đầu tiên chia sẻ cảm nhận!
          </p>
        ) : (
          reviews.map((rev) => {
            const isOwner = user?.id === rev.user_id;
            const hiddenBySpoiler = rev.is_spoiler && !revealedSpoilers.has(rev.id);
            const authorName = rev.author?.display_name || 'Thành viên PHIMHAY';

            return (
              <article
                key={rev.id}
                className="rounded-xl border border-white/8 bg-[#0A0A0D]/80 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar
                      name={authorName}
                      avatarUrl={rev.author?.avatar_url}
                      size="sm"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white">{authorName}</span>
                        {typeof rev.rating === 'number' && rev.rating > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C518]/30 bg-[#F5C518]/10 px-2 py-0.5 text-[11px] font-bold text-[#F5C518]">
                            <Star className="h-2.5 w-2.5 fill-[#F5C518]" />
                            {rev.rating}/10
                          </span>
                        )}
                        {rev.episode_label && (
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-[#F2F2F5]">
                            {rev.episode_label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#6E6E7A]">
                        {formatRelativeVi(rev.created_at)}
                      </p>
                    </div>
                  </div>

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(rev.id)}
                      aria-label="Xóa bình luận của bạn"
                      title="Xóa bình luận"
                      className="rounded-lg p-1.5 text-[#9A9AA8] transition hover:bg-[#E50914]/15 hover:text-[#ffb4aa]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {hiddenBySpoiler ? (
                  <div className="relative mt-3 overflow-hidden rounded-lg border border-[#F5C518]/25 bg-[#14141A] p-3">
                    <p className="select-none text-sm text-white/40 blur-sm">{rev.content}</p>
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[2px]">
                      <button
                        type="button"
                        onClick={() => revealSpoiler(rev.id)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C518]/40 bg-[#14141A] px-3.5 py-1.5 text-xs font-semibold text-[#F5C518] transition hover:bg-[#F5C518]/15"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Có tiết lộ nội dung — Bấm để xem</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-[#F2F2F5]/90">
                    {rev.content}
                  </p>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
