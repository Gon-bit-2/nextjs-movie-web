import type { Metadata, Viewport } from 'next';
import { preconnect, prefetchDNS } from 'react-dom';
import { Be_Vietnam_Pro, Oswald } from 'next/font/google';
import './globals.css';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import MobileBottomNav from '@/components/layout/MobileBottomNav';
import IntentPrefetcher from '@/components/common/IntentPrefetcher';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { getCountries, getGenres } from '@/lib/services/movie';
import { getSiteUrl } from '@/lib/config/site';
import { createExtensionCleanupInlineScript } from '@/lib/dom/extension-attributes';
import { FALLBACK_GENRES, FEATURED_COUNTRIES } from '@/config/navigation';

const EXTENSION_CLEANUP_SCRIPT = createExtensionCleanupInlineScript();

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-be-vietnam',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const oswald = Oswald({
  variable: '--font-oswald',
  subsets: ['latin', 'vietnamese'],
  weight: ['500', '600', '700'],
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0A0A0D',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: 'PHIMHAY - Rạp chiếu đêm trực tuyến',
    template: '%s | PHIMHAY',
  },
  description:
    'Xem phim trực tuyến mượt mà chất lượng cao Full HD, Vietsub, Thuyết minh, Lồng tiếng cập nhật mỗi ngày trên PHIMHAY.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'PHIMHAY',
  },
};

/**
 * Layout gốc toàn ứng dụng: nạp font tiếng Việt, dữ liệu thể loại/quốc gia cho menu và khung trang
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Mở sẵn kết nối TLS/DNS tới CDN ảnh phim ngay từ gói HTML đầu tiên (không ép anonymous CORS để khớp thẻ Poster)
  preconnect('https://phimimg.com');
  preconnect('https://image.tmdb.org');
  prefetchDNS('https://phimapi.com');

  const [genresRaw, countriesRaw] = await Promise.all([getGenres(), getCountries()]);

  const genres =
    genresRaw.length > 0
      ? genresRaw
      : FALLBACK_GENRES.map((g) => ({ name: g.label, slug: g.slug }));
  const countries =
    countriesRaw.length > 0
      ? countriesRaw
      : FEATURED_COUNTRIES.map((c) => ({ name: c.label, slug: c.slug }));

  return (
    <html lang="vi" className="dark" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <script
          id="phimhay-ext-hygiene"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: EXTENSION_CLEANUP_SCRIPT }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${beVietnamPro.variable} ${oswald.variable} bg-[#0A0A0D] text-[#F2F2F5] antialiased`}
      >
        <AuthProvider>
          <IntentPrefetcher />
          <Header genres={genres} countries={countries} />
          <main className="min-h-screen pb-16 lg:pb-0">{children}</main>
          <Footer genres={genres.slice(0, 8)} countries={countries.slice(0, 8)} />
          <MobileBottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
