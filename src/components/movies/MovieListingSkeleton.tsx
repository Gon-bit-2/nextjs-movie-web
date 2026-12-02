/**
 * Khung chờ (Skeleton) chuẩn tỷ lệ lưới 6 cột dùng chung cho các trang Danh mục, Thể loại, Quốc gia và Năm phát hành
 */
export default function MovieListingSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto min-h-[80vh] max-w-[1600px] px-4 pt-20 pb-16 md:px-8 md:pt-24 xl:px-12"
    >
      <div className="mb-4 h-4 w-40 animate-pulse rounded bg-[#14141A]" />
      <div className="mb-6 space-y-2">
        <div className="h-9 w-64 animate-pulse rounded bg-[#1E1E26] md:h-10 md:w-80" />
        <div className="h-3.5 w-28 animate-pulse rounded bg-[#14141A]" />
      </div>

      {/* Khung thanh bộ lọc sticky */}
      <div className="mb-6 h-13 w-full animate-pulse rounded-xl border border-white/10 bg-[#14141A]" />

      {/* Lưới thẻ phim poster 2:3 khớp 100% MovieListingView */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }).map((_, idx) => (
          <div key={idx} className="space-y-2.5">
            <div className="aspect-[2/3] animate-pulse rounded-[10px] border border-white/5 bg-[#14141A]" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-[#1E1E26]" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-[#14141A]" />
          </div>
        ))}
      </div>
    </div>
  );
}
