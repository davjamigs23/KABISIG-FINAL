import React, { useEffect, useState } from 'react';
import { User } from 'lucide-react';

interface ProfileAvatarProps {
  name?: string;
  src?: string;
  fallbackSrc?: string;
  objectFit?: 'cover' | 'contain';
  className?: string;
  alt?: string;
}

export default function ProfileAvatar({
  name,
  src,
  fallbackSrc,
  objectFit = 'cover',
  className = 'h-10 w-10',
  alt,
}: ProfileAvatarProps) {
  const [activeSrc, setActiveSrc] = useState(src);

  useEffect(() => {
    setActiveSrc(src);
  }, [src]);

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={alt || `${name || 'User'} profile`}
        className={`${className} ${objectFit === 'contain' ? 'object-contain' : 'object-cover'}`}
        onError={() => {
          if (fallbackSrc && activeSrc !== fallbackSrc) setActiveSrc(fallbackSrc);
          else setActiveSrc(undefined);
        }}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt || `${name || 'User'} profile placeholder`}
      className={`${className} flex items-center justify-center bg-slate-100 text-slate-500`}
    >
      <User className="h-1/2 w-1/2" aria-hidden="true" />
    </div>
  );
}
