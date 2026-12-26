import React, { useState } from 'react';
import type { BookCoverTheme } from '../types/domain.ts';

interface BookCoverProps {
  title: string;
  author: string;
  year?: number;
  cover: BookCoverTheme;
  size?: 'grid' | 'player' | 'mini';
  className?: string;
}

const EngravingPlate: React.FC<{ motif: NonNullable<BookCoverTheme['svgMotif']>; foil: string; bg: string }> = ({
  motif,
  foil,
  bg,
}) => {
  if (motif === 'marsh-lantern') {
    return (
      <svg viewBox="0 0 180 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="ml-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={bg} />
            <stop offset="55%" stopColor="#3B4B4E" />
            <stop offset="100%" stopColor="#1E282B" />
          </linearGradient>
          <radialGradient id="ml-glow" cx="50%" cy="38%" r="36%">
            <stop offset="0%" stopColor={foil} stopOpacity="0.45" />
            <stop offset="100%" stopColor={foil} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="180" height="220" fill="url(#ml-sky)" />
        <ellipse cx="90" cy="86" rx="68" ry="62" fill="url(#ml-glow)" />
        {/* Horizon fog bands */}
        <line x1="0" y1="128" x2="180" y2="128" stroke={foil} strokeOpacity="0.22" strokeWidth="1" />
        <path d="M0 140 Q48 134 90 141 T180 138 L180 220 L0 220 Z" fill="#182124" opacity="0.72" />
        {/* Distant lantern post */}
        <line x1="90" y1="74" x2="90" y2="152" stroke={foil} strokeOpacity="0.6" strokeWidth="1.4" />
        <path d="M84 74 L96 74 L94 87 L86 87 Z" fill={foil} fillOpacity="0.18" stroke={foil} strokeWidth="1.1" />
        <circle cx="90" cy="81" r="2.6" fill={foil} />
        <path d="M82 74 L90 67 L98 74" fill="none" stroke={foil} strokeWidth="1.1" />
        {/* Still marsh reflection */}
        <line x1="90" y1="145" x2="90" y2="195" stroke={foil} strokeOpacity="0.32" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="76" y1="158" x2="104" y2="158" stroke={foil} strokeOpacity="0.2" strokeWidth="0.9" />
        <line x1="80" y1="168" x2="100" y2="168" stroke={foil} strokeOpacity="0.16" strokeWidth="0.9" />
        {/* Foreground reeds */}
        <g stroke={foil} strokeOpacity="0.48" fill="none" strokeWidth="1.1" strokeLinecap="round">
          <path d="M22 220 Q28 172 19 136" />
          <path d="M34 220 Q37 180 44 150" />
          <path d="M46 220 Q42 186 33 162" />
          <path d="M142 220 Q136 174 147 140" />
          <path d="M156 220 Q151 184 141 154" />
          <path d="M164 220 Q162 190 169 166" />
        </g>
        <circle cx="90" cy="40" r="14" fill="none" stroke={foil} strokeOpacity="0.26" strokeWidth="0.8" />
        <circle cx="90" cy="40" r="2.2" fill={foil} fillOpacity="0.6" />
      </svg>
    );
  }

  if (motif === 'moor-arch') {
    return (
      <svg viewBox="0 0 180 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="ma-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#26222C" />
            <stop offset="65%" stopColor="#463E4D" />
            <stop offset="100%" stopColor="#2E2934" />
          </linearGradient>
        </defs>
        <rect width="180" height="220" fill="url(#ma-sky)" />
        {/* Pale moorland moon */}
        <circle cx="90" cy="72" r="20" fill={foil} fillOpacity="0.16" />
        <circle cx="90" cy="72" r="11" fill={foil} fillOpacity="0.72" />
        {/* Distant layered moors */}
        <path d="M0 144 Q45 120 96 138 T180 128 L180 220 L0 220 Z" fill="#29242E" opacity="0.88" />
        <path d="M0 164 Q60 146 118 162 T180 152 L180 220 L0 220 Z" fill="#1F1B24" />
        {/* Gothic stone window arch frame */}
        <path
          d="M36 220 L36 106 Q36 44 90 26 Q144 44 144 106 L144 220"
          fill="none"
          stroke={foil}
          strokeOpacity="0.62"
          strokeWidth="1.5"
        />
        <path
          d="M46 220 L46 108 Q46 55 90 39 Q134 55 134 108 L134 220"
          fill="none"
          stroke={foil}
          strokeOpacity="0.28"
          strokeWidth="0.9"
        />
        {/* Delicate tracery */}
        <line x1="90" y1="39" x2="90" y2="176" stroke={foil} strokeOpacity="0.22" strokeWidth="0.9" />
        <line x1="46" y1="108" x2="134" y2="108" stroke={foil} strokeOpacity="0.22" strokeWidth="0.9" />
        <circle cx="90" cy="72" r="30" fill="none" stroke={foil} strokeOpacity="0.18" strokeWidth="0.8" />
        {/* Quiet path leading into moor */}
        <path d="M84 220 Q88 186 90 156 Q92 186 98 220" fill={foil} fillOpacity="0.12" />
      </svg>
    );
  }

  if (motif === 'walden-pine') {
    return (
      <svg viewBox="0 0 180 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="wp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D2B24" />
            <stop offset="52%" stopColor="#32473B" />
            <stop offset="53%" stopColor="#1A2620" />
            <stop offset="100%" stopColor="#121C17" />
          </linearGradient>
        </defs>
        <rect width="180" height="220" fill="url(#wp-sky)" />
        {/* Pond horizon */}
        <line x1="0" y1="118" x2="180" y2="118" stroke={foil} strokeOpacity="0.34" strokeWidth="1" />
        {/* Pine silhouette reflections */}
        <g fill={foil} fillOpacity="0.18">
          <polygon points="36,118 46,66 56,118" />
          <polygon points="56,118 70,54 84,118" />
          <polygon points="96,118 110,60 124,118" />
          <polygon points="126,118 138,72 150,118" />
        </g>
        <g fill={foil} fillOpacity="0.08">
          <polygon points="36,118 46,168 56,118" />
          <polygon points="56,118 70,180 84,118" />
          <polygon points="96,118 110,174 124,118" />
          <polygon points="126,118 138,162 150,118" />
        </g>
        {/* Minimalist ripples */}
        <g stroke={foil} strokeOpacity="0.32" strokeWidth="0.9" fill="none">
          <ellipse cx="90" cy="148" rx="28" ry="4.5" />
          <ellipse cx="90" cy="148" rx="48" ry="8" strokeOpacity="0.2" />
          <ellipse cx="90" cy="148" rx="68" ry="12" strokeOpacity="0.12" />
        </g>
        {/* Quiet morning star */}
        <circle cx="90" cy="40" r="3" fill={foil} fillOpacity="0.78" />
        <line x1="90" y1="26" x2="90" y2="54" stroke={foil} strokeOpacity="0.25" strokeWidth="0.8" />
        <line x1="76" y1="40" x2="104" y2="40" stroke={foil} strokeOpacity="0.25" strokeWidth="0.8" />
      </svg>
    );
  }

  // monte-cristo-sea
  return (
    <svg viewBox="0 0 180 220" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="mc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1B2A38" />
          <stop offset="56%" stopColor="#2D4356" />
          <stop offset="100%" stopColor="#121D27" />
        </linearGradient>
      </defs>
      <rect width="180" height="220" fill="url(#mc-sky)" />
      {/* Compass rose arcs */}
      <circle cx="90" cy="84" r="44" fill="none" stroke={foil} strokeOpacity="0.24" strokeWidth="0.9" />
      <circle cx="90" cy="84" r="28" fill="none" stroke={foil} strokeOpacity="0.34" strokeWidth="0.8" />
      <g stroke={foil} strokeOpacity="0.45" strokeWidth="0.9">
        <line x1="90" y1="30" x2="90" y2="138" />
        <line x1="36" y1="84" x2="144" y2="84" />
        <polygon points="90,48 95,84 90,120 85,84" fill={foil} fillOpacity="0.22" />
      </g>
      {/* Distant Château d'If island cliff */}
      <path d="M0 144 L44 144 L56 126 L74 126 L78 134 L94 134 L102 144 L180 144 L180 220 L0 220 Z" fill="#131E29" />
      {/* Fine horizontal Mediterranean sea lines */}
      <g stroke={foil} strokeOpacity="0.26" strokeWidth="0.9">
        <line x1="0" y1="154" x2="180" y2="154" />
        <line x1="18" y1="166" x2="162" y2="166" strokeOpacity="0.2" />
        <line x1="0" y1="178" x2="180" y2="178" strokeOpacity="0.16" />
        <line x1="28" y1="190" x2="152" y2="190" strokeOpacity="0.14" />
        <line x1="0" y1="202" x2="180" y2="202" strokeOpacity="0.1" />
      </g>
    </svg>
  );
};

export const BookCover: React.FC<BookCoverProps> = ({
  title,
  author,
  year,
  cover,
  size = 'grid',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const isMini = size === 'mini';
  const isPlayer = size === 'player';

  return (
    <div
      className={`relative flex aspect-[3/4] w-full flex-col overflow-hidden rounded-[3px] select-none ${className}`}
      style={{
        backgroundColor: cover.clothHex,
        boxShadow: isPlayer
          ? '0 24px 48px -20px rgba(24, 20, 16, 0.38), 0 4px 14px -4px rgba(24, 20, 16, 0.2)'
          : '0 12px 24px -14px rgba(24, 20, 16, 0.34), 0 2px 6px -2px rgba(24, 20, 16, 0.16)',
      }}
    >
      {/* Subtle linen bookcloth texture + spine hinge */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[7%]"
        style={{
          background: `linear-gradient(90deg, ${cover.spineHex} 0%, rgba(0,0,0,0.22) 48%, rgba(255,255,255,0.08) 76%, rgba(0,0,0,0) 100%)`,
        }}
      />
      {/* Hairline gilt border */}
      <div
        className="pointer-events-none absolute inset-[6%] z-10 rounded-[1px]"
        style={{ border: `1px solid ${cover.foilHex}52` }}
      />

      {/* Content */}
      <div className={`relative z-0 flex h-full flex-col ${isMini ? 'p-[12%]' : 'px-[11%] pt-[11%] pb-[10%]'}`}>
        {!isMini && (
          <div className="mb-[7%] text-center">
            <p
              className="truncate font-sans text-[10px] tracking-[0.14em] uppercase opacity-80"
              style={{ color: cover.foilHex }}
            >
              {author}
            </p>
            <h3
              className={`mt-1 font-serif leading-[1.06] font-medium tracking-[-0.01em] ${
                isPlayer ? 'text-[1.45rem] sm:text-[1.65rem]' : 'text-[1rem] sm:text-[1.08rem]'
              }`}
              style={{ color: cover.inkHex }}
            >
              {title}
            </h3>
          </div>
        )}

        {/* Inset archival frontispiece plate */}
        <div
          className="relative min-h-0 flex-1 overflow-hidden rounded-[1px]"
          style={{
            border: `1px solid ${cover.foilHex}44`,
            backgroundColor: cover.spineHex,
          }}
        >
          {cover.imagePath && !imgFailed ? (
            <img
              src={cover.imagePath.startsWith('/') ? `${import.meta.env.BASE_URL}${cover.imagePath.slice(1)}` : cover.imagePath}
              alt={`${title} by ${author} cover plate`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full scale-[1.12] object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.16]"
            />
          ) : (
            <EngravingPlate
              motif={cover.svgMotif || 'walden-pine'}
              foil={cover.foilHex}
              bg={cover.clothHex}
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(0,0,0,0.04) 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.16) 100%)',
            }}
          />
        </div>

        {!isMini && (
          <div className="mt-[6%] flex items-center justify-center gap-2">
            <span className="h-px w-4 opacity-40" style={{ backgroundColor: cover.foilHex }} />
            <span
              className="font-mono text-[9px] tracking-[0.12em] tabular-nums opacity-75"
              style={{ color: cover.foilHex }}
            >
              {year || 'Ed.'}
            </span>
            <span className="h-px w-4 opacity-40" style={{ backgroundColor: cover.foilHex }} />
          </div>
        )}
      </div>
    </div>
  );
};
