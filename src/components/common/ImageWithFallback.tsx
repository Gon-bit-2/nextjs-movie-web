'use client';

import { useState } from 'react';
import Image, { ImageProps } from 'next/image';

const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
  <rect width="100%" height="100%" fill="#27272a" />
  <text x="50%" y="50%" font-family="sans-serif" font-size="10" fill="#52525b" text-anchor="middle" dominant-baseline="middle">No Image</text>
</svg>`;

// Đã xoá bỏ server/client branch typeof window để tránh lỗi hydration Next.js
// Tham khảo: https://nextjs.org/docs/messages/react-hydration-error
const fallbackDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackSvg)}`;

interface ImageWithFallbackProps extends ImageProps {
  fallbackSrc?: string;
}

export default function ImageWithFallback({
  src,
  fallbackSrc = fallbackDataUrl,
  alt,
  priority,
  decoding,
  ...rest
}: ImageWithFallbackProps) {
  const [errorInfo, setErrorInfo] = useState({ error: false, failedSrc: '' });

  const imageSrc = src || fallbackSrc;
  const hasError = errorInfo.error && errorInfo.failedSrc === src;

  return (
    <Image
      {...rest}
      priority={priority}
      decoding={decoding ?? (priority ? 'sync' : 'async')}
      src={hasError ? fallbackSrc : imageSrc}
      alt={alt}
      onError={() => {
        setErrorInfo({ error: true, failedSrc: src as string });
      }}
    />
  );
}
