import type { Metadata } from 'next';
import CollectionDetailView from '@/components/collections/CollectionDetailView';

interface CollectionPageProps {
  params: Promise<{ id: string }>;
}

export const metadata: Metadata = {
  title: 'Bộ sưu tập phim',
  description: 'Khám phá danh sách phim tuyển chọn từ cộng đồng PHIMHAY.',
};

/**
 * Trang hiển thị một Bộ sưu tập cá nhân hoặc Playlist được chia sẻ công khai (/bo-suu-tap/[id])
 */
export default async function CollectionPage({ params }: CollectionPageProps) {
  const { id } = await params;
  return <CollectionDetailView collectionId={id} />;
}
