import React, { useState } from 'react';
import { Microscope } from 'lucide-react';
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
        className={`flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0d1626] via-[#111d31] to-[#0b3b3c] text-[#e2e8f0] p-6 text-center ${className}`}
      >
        <Microscope className="h-7 w-7 text-[#5eead4]" aria-hidden="true" />
        <p className="text-xs max-w-xs leading-relaxed">{image.alt}</p>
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
        referrerPolicy="no-referrer"
        fetchPriority={priority ? 'high' : undefined}
        loading="eager"
        decoding={priority ? 'sync' : 'async'}
        onError={() => setFailed(true)}
        className={`block w-full h-full object-cover ${imgClassName}`}
      />
    </picture>
  );
}
