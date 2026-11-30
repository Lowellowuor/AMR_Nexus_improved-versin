import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { WelcomeImageSpec } from '@/src/pages/welcome/content';

export interface WelcomePictureProps {
  image: WelcomeImageSpec;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}

export function WelcomePicture({
  image,
  priority = false,
  className = '',
  imgClassName = '',
}: WelcomePictureProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={image.alt}
        className={`flex flex-col items-center justify-center gap-2 bg-[var(--bg-tertiary)] text-[var(--text-secondary)] p-6 text-center ${className}`}
      >
        <ImageOff className="h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
        <p className="text-xs max-w-xs">{image.alt}</p>
      </div>
    );
  }

  return (
    <picture className={`block ${className}`}>
      <source type="image/webp" srcSet={image.webpSrcSet} sizes={image.sizes} />
      <img
        src={image.fallbackSrc}
        alt={image.alt}
        width={image.width}
        height={image.height}
        fetchPriority={priority ? 'high' : undefined}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        onError={() => setFailed(true)}
        className={`block w-full h-full object-cover ${imgClassName}`}
      />
    </picture>
  );
}
