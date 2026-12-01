import React, { useEffect, useState } from 'react';
import ProfileAvatar from './ProfileAvatar';

interface UserMenuProps {
  userName: string;
  role: string;
  avatarUrl?: string;
  avatarFallbackUrl?: string;
  avatarObjectFit?: 'cover' | 'contain';
  lockAvatar?: boolean;
  onLogout?: () => void;
  onNavigateProfile?: () => void;
}

export function UserMenu({
  userName,
  role,
  avatarUrl,
  avatarFallbackUrl,
  avatarObjectFit,
  lockAvatar = false,
  onNavigateProfile,
}: UserMenuProps) {
  const [activeAvatarUrl, setActiveAvatarUrl] = useState(avatarUrl);

  useEffect(() => {
    setActiveAvatarUrl(avatarUrl);
  }, [avatarUrl]);

  useEffect(() => {
    const handleAvatarUpdated = (event: Event) => {
      const updatedUrl = (event as CustomEvent<{ avatar_url?: string }>).detail?.avatar_url;
      if (!lockAvatar && updatedUrl) setActiveAvatarUrl(updatedUrl);
    };
    window.addEventListener('kabisig:avatar-updated', handleAvatarUpdated);
    return () => window.removeEventListener('kabisig:avatar-updated', handleAvatarUpdated);
  }, [lockAvatar]);

  const handleClick = () => {
    if (onNavigateProfile) {
      onNavigateProfile();
    }
  };

  return (
    <div className="relative">
      <div 
        className={`flex items-center gap-3 pl-4 border-l border-slate-100 select-none ${
          onNavigateProfile ? 'cursor-pointer group' : ''
        }`}
        onClick={handleClick}
        title={onNavigateProfile ? "View My Profile" : undefined}
      >
        <ProfileAvatar
          name={userName}
          src={activeAvatarUrl}
          fallbackSrc={avatarFallbackUrl}
          objectFit={avatarObjectFit}
          alt={userName}
          className={`w-10 h-10 rounded-full border border-slate-100 transition-all ${
            onNavigateProfile ? 'group-hover:border-[#091d64] group-hover:scale-105' : ''
          }`}
        />
        <div className="hidden sm:flex flex-col text-left">
          <span className={`text-xs font-bold text-slate-800 leading-none transition-colors ${
            onNavigateProfile ? 'group-hover:text-[#091d64]' : ''
          }`}>
            {userName}
          </span>
          <span className="text-[10px] text-slate-400 font-semibold mt-1 leading-none">{role}</span>
        </div>
      </div>
    </div>
  );
}
