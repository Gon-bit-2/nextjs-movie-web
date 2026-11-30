'use client';

import Image from 'next/image';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

const PIXEL_SIZES: Record<NonNullable<UserAvatarProps['size']>, number> = {
  xs: 20,
  sm: 32,
  md: 40,
  lg: 56,
  xl: 80,
};

const GRADIENTS = [
  'from-[#E50914] to-[#93000a]',
  'from-[#E50914] to-[#b45309]',
  'from-[#dc2626] to-[#4f46e5]',
  'from-[#059669] to-[#0f766e]',
  'from-[#d97706] to-[#93000a]',
];

/**
 * Rút trích tối đa 2 chữ cái đầu từ tên hiển thị của người dùng
 */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

/**
 * Chọn màu nền chuyển sắc ổn định theo chuỗi tên người dùng
 */
function pickGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return GRADIENTS[Math.abs(hash) % GRADIENTS.length];
}

/**
 * Kiểm tra đường dẫn ảnh có nằm trong danh sách domain đã khai báo cho next/image hay không
 */
function isOptimizedHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname.endsWith('.supabase.co') ||
      parsed.hostname === 'lh3.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

/**
 * Hiển thị ảnh đại diện người dùng kèm dự phòng chữ cái đầu chuyển sắc điện ảnh
 */
export default function UserAvatar({
  name,
  avatarUrl,
  size = 'sm',
  className = '',
}: UserAvatarProps) {
  const sizeClass = SIZE_CLASSES[size];
  const px = PIXEL_SIZES[size];

  if (avatarUrl) {
    if (isOptimizedHost(avatarUrl)) {
      return (
        <span
          className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#14141A] ${sizeClass} ${className}`}
        >
          <Image
            src={avatarUrl}
            alt={name}
            width={px}
            height={px}
            className="h-full w-full object-cover"
          />
        </span>
      );
    }

    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#14141A] ${sizeClass} ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={avatarUrl} alt={name} className="h-full w-full object-cover" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-white/15 bg-linear-to-br font-bold tracking-wider text-white select-none ${pickGradient(
        name,
      )} ${sizeClass} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}
