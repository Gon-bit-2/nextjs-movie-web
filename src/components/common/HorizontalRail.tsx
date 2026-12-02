'use client';

import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Cô lập danh sách phần tử con (Server VirtualInstance trong React 19.2) khỏi các lần re-render trạng thái cuộn ngang
 */
const MemoizedRailItems = memo(function MemoizedRailItems({
  children,
}: {
  children: ReactNode;
}) {
  return <>{children}</>;
});

interface HorizontalRailProps {
  children: ReactNode;
  ariaLabel?: string;
  /** Khoảng cách giữa các phần tử trong hàng */
  gapClassName?: string;
  /** Cho phép hiển thị nút mũi tên nổi hai mép trái/phải */
  showArrows?: boolean;
}

const DRAG_THRESHOLD_PX = 6;

/**
 * Thanh trượt ngang dùng chung hỗ trợ kéo chuột (drag-to-scroll), cuộn cảm ứng và nút mũi tên trái/phải.
 * Tối ưu hiệu năng: khóa đo kích thước theo requestAnimationFrame và chỉ gắn listener chuột khi đang kéo thực sự.
 */
export default function HorizontalRail({
  children,
  ariaLabel = 'Danh sách cuộn ngang',
  gapClassName = 'gap-3.5 md:gap-4',
  showArrows = true,
}: HorizontalRailProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const movedBeyondThresholdRef = useRef(false);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  /**
   * Kiểm tra vị trí cuộn hiện tại để ẩn/hiện chính xác 2 nút mũi tên trái và phải (chỉ setState khi đổi trạng thái)
   */
  const measureScrollEdges = useCallback(() => {
    rafIdRef.current = null;
    const el = railRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const nextLeft = el.scrollLeft > 8;
    const nextRight = maxScroll - el.scrollLeft > 8;
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
  }, []);

  /**
   * Gom các lần gọi đo vị trí cuộn liên tiếp vào tối đa 1 lần mỗi khung hình màn hình (60/120Hz)
   */
  const scheduleEdgeUpdate = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(measureScrollEdges);
  }, [measureScrollEdges]);

  /**
   * Cuộn hàng ngang sang trái hoặc phải bằng nút mũi tên
   */
  const scrollByStep = useCallback((direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    const distance = Math.max(280, Math.round(el.clientWidth * 0.8));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  }, []);

  // Cập nhật trạng thái biên cuộn khi khởi tạo hoặc thay đổi kích thước khung nhìn
  useEffect(() => {
    const el = railRef.current;
    if (!el) return undefined;

    scheduleEdgeUpdate();
    const observer = new ResizeObserver(scheduleEdgeUpdate);
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [scheduleEdgeUpdate]);

  /**
   * Bắt đầu phiên kéo ngang khi nhấn chuột trái — chỉ gắn listener mousemove/mouseup trong suốt lúc đang giữ chuột
   */
  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !railRef.current) return;

    dragCleanupRef.current?.();
    movedBeyondThresholdRef.current = false;
    startXRef.current = event.clientX;
    startScrollLeftRef.current = railRef.current.scrollLeft;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const el = railRef.current;
      if (!el) return;

      const deltaX = moveEvent.clientX - startXRef.current;
      if (!movedBeyondThresholdRef.current && Math.abs(deltaX) > DRAG_THRESHOLD_PX) {
        movedBeyondThresholdRef.current = true;
        setIsDragging(true);
      }

      if (movedBeyondThresholdRef.current) {
        el.scrollLeft = startScrollLeftRef.current - deltaX;
      }
    };

    const cleanupListeners = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      dragCleanupRef.current = null;
    };

    const handleMouseUp = () => {
      cleanupListeners();

      if (movedBeyondThresholdRef.current) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      }

      movedBeyondThresholdRef.current = false;
      setIsDragging(false);
      scheduleEdgeUpdate();
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseup', handleMouseUp);
    dragCleanupRef.current = cleanupListeners;
  };

  /**
   * Chặn mở link nhầm ngay sau khi người dùng vừa kéo chuột để cuộn ngang
   */
  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  return (
    <div className="group/rail relative">
      {/* Nút cuộn trái nổi ở mép trái */}
      {showArrows && canScrollLeft && (
        <div className="pointer-events-none absolute inset-y-0 left-0 z-20 hidden w-16 items-center justify-start bg-linear-to-r from-[#0A0A0D] via-[#0A0A0D]/70 to-transparent md:flex">
          <button
            type="button"
            onClick={() => scrollByStep('left')}
            aria-label={`Cuộn trái ${ariaLabel}`}
            className="pointer-events-auto ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#14141A]/95 text-white shadow-lg transition hover:scale-105 hover:border-[#E50914] hover:bg-[#E50914]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Vùng cuộn ngang hỗ trợ kéo chuột và cảm ứng */}
      <div
        ref={railRef}
        aria-label={ariaLabel}
        onScroll={scheduleEdgeUpdate}
        onMouseDown={handleMouseDown}
        onClickCapture={handleClickCapture}
        onDragStart={(e) => e.preventDefault()}
        className={`no-scrollbar flex overflow-x-auto pb-3 ${gapClassName} ${
          isDragging
            ? 'cursor-grabbing select-none'
            : 'cursor-grab snap-x snap-mandatory'
        }`}
      >
        <MemoizedRailItems>{children}</MemoizedRailItems>
      </div>

      {/* Nút cuộn phải nổi ở mép phải */}
      {showArrows && canScrollRight && (
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 hidden w-16 items-center justify-end bg-linear-to-l from-[#0A0A0D] via-[#0A0A0D]/70 to-transparent md:flex">
          <button
            type="button"
            onClick={() => scrollByStep('right')}
            aria-label={`Cuộn phải ${ariaLabel}`}
            className="pointer-events-auto mr-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#14141A]/95 text-white shadow-lg transition hover:scale-105 hover:border-[#E50914] hover:bg-[#E50914]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
