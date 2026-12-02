/**
 * Khung chờ (Skeleton) chuyên biệt cho trang Xem phim (/xem-phim/[slug]):
 * Khớp chính xác thanh tiêu đề rạp chiếu 48px + khung trình phát 16:9 + cột tập phim bên phải để triệt tiêu CLS (0 nhảy bố cục)
 */
export default function WatchLoading() {
  return (
    <div aria-hidden="true" className="min-h-screen bg-[#0A0A0D] text-[#F2F2F5]">
      {/* Thanh tiêu đề rạp chiếu mỏng 48px */}
      <div className="flex h-12 items-center justify-between border-b border-white/10 bg-[#0A0A0D]/95 px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="h-6 w-16 animate-pulse rounded bg-[#14141A]" />
          <div className="h-4 w-48 animate-pulse rounded bg-[#1E1E26] sm:w-72" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-6 w-20 animate-pulse rounded-full bg-[#14141A]" />
          <div className="h-5 w-20 animate-pulse rounded bg-[#1E1E26]" />
        </div>
      </div>

      {/* Bố cục 2 cột khớp sân khấu WatchExperience */}
      <div className="mx-auto max-w-[1600px] px-0 pt-0 pb-12 sm:px-4 sm:pt-4 md:px-6">
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          {/* Cột trái: Khung trình phát 16:9 đen tuyền + thanh công cụ + tóm tắt */}
          <div className="space-y-4">
            <div className="flex aspect-video w-full items-center justify-center rounded-none border border-white/10 bg-black sm:rounded-[10px]">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-[#E50914]" />
            </div>
            <div className="mx-3 h-14 animate-pulse rounded-[10px] border border-white/10 bg-[#14141A] sm:mx-0" />
            <div className="mx-3 space-y-3 rounded-[10px] border border-white/10 bg-[#14141A] p-5 sm:mx-0">
              <div className="h-7 w-2/3 animate-pulse rounded bg-[#1E1E26]" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-[#1E1E26]" />
              <div className="h-12 w-full animate-pulse rounded bg-[#191922]" />
            </div>
          </div>

          {/* Cột phải: Bảng danh sách tập + 5 phim đề xuất */}
          <div className="space-y-5 px-3 sm:px-0">
            <div className="rounded-[10px] border border-white/10 bg-[#14141A] p-4">
              <div className="mb-4 flex items-center justify-between">
                <div className="h-6 w-32 animate-pulse rounded bg-[#1E1E26]" />
                <div className="h-5 w-14 animate-pulse rounded-full bg-[#1E1E26]" />
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-4">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <div key={idx} className="h-9 animate-pulse rounded-lg bg-[#1E1E26]" />
                ))}
              </div>
            </div>

            <div className="rounded-[10px] border border-white/10 bg-[#14141A] p-4">
              <div className="mb-4 h-6 w-36 animate-pulse rounded bg-[#1E1E26]" />
              <div className="space-y-3.5">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3.5">
                    <div className="aspect-[2/3] w-[68px] shrink-0 animate-pulse rounded-lg bg-[#1E1E26]" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-4/5 animate-pulse rounded bg-[#1E1E26]" />
                      <div className="h-3 w-3/5 animate-pulse rounded bg-[#191922]" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
