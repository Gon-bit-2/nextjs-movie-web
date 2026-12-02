/**
 * Khung chờ (Skeleton) chuyên biệt cho trang Chi tiết phim (/phim/[slug]):
 * Khớp chính xác vùng Backdrop 42vh/58vh + Poster dọc 2:3 + Nhóm nút hành động để chuyển trang 0ms không nhảy bố cục
 */
export default function MovieDetailLoading() {
  return (
    <div aria-hidden="true" className="relative min-h-screen bg-[#0A0A0D] pb-16">
      {/* Vùng Backdrop */}
      <div className="relative h-[42vh] min-h-[300px] w-full animate-pulse bg-[#14141A] md:h-[58vh]">
        <div className="absolute inset-0 bg-linear-to-t from-[#0A0A0D] via-[#0A0A0D]/70 to-transparent" />
      </div>

      {/* Khối Poster & Tiêu đề chồng lên Backdrop */}
      <div className="relative z-10 mx-auto -mt-32 max-w-[1400px] px-4 md:-mt-48 md:px-8 xl:px-12">
        <div className="mb-5 h-4 w-48 animate-pulse rounded bg-[#1E1E26]" />

        <div className="flex flex-col gap-7 md:flex-row md:items-end md:gap-10">
          <div className="mx-auto w-44 shrink-0 sm:w-52 md:mx-0 md:w-64">
            <div className="aspect-[2/3] animate-pulse rounded-[10px] border border-white/10 bg-[#191922] shadow-2xl" />
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="h-10 w-3/4 animate-pulse rounded bg-[#1E1E26] md:h-14" />
            <div className="h-5 w-1/3 animate-pulse rounded bg-[#14141A]" />
            <div className="flex flex-wrap gap-2">
              <div className="h-7 w-24 animate-pulse rounded-full bg-[#1E1E26]" />
              <div className="h-7 w-16 animate-pulse rounded bg-[#14141A]" />
              <div className="h-7 w-20 animate-pulse rounded bg-[#14141A]" />
            </div>
            <div className="h-16 max-w-3xl animate-pulse rounded bg-[#14141A]" />
            <div className="flex flex-wrap gap-3 pt-2">
              <div className="h-12 w-44 animate-pulse rounded-lg bg-[#E50914]/50" />
              <div className="h-11 w-32 animate-pulse rounded-lg bg-[#1E1E26]" />
              <div className="h-11 w-32 animate-pulse rounded-lg bg-[#1E1E26]" />
            </div>
          </div>
        </div>

        {/* Khung Tabs bên dưới */}
        <div className="mt-10 space-y-6">
          <div className="flex gap-6 border-b border-white/10 pb-3">
            <div className="h-6 w-24 animate-pulse rounded bg-[#1E1E26]" />
            <div className="h-6 w-24 animate-pulse rounded bg-[#14141A]" />
            <div className="h-6 w-24 animate-pulse rounded bg-[#14141A]" />
          </div>
          <div className="h-56 w-full animate-pulse rounded-[10px] border border-white/10 bg-[#14141A]" />
        </div>
      </div>
    </div>
  );
}
