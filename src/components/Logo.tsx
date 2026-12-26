import type { CSSProperties } from 'react';

/**
 * Arkadia'nın tek ikon kaynağı. Uygulama içi logo, favicon ve PWA ikonları
 * aynı geometriyi kullanır: siyah zemin, halkalar, A harfi ve merkez noktası.
 */
export function Logo({
  size = 40,
  className = '',
  animated = false,
  framed = true,
}: {
  size?: number;
  className?: string;
  animated?: boolean;
  framed?: boolean;
}) {
  const style = {
    width: size,
    height: size,
    '--orbit-r': `${size * 0.38}px`,
  } as CSSProperties;

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${className}`} style={style} aria-hidden="true">
      {animated && (
        <div className="pointer-events-none absolute inset-0">
          <span className="orbit-dot orbit-1" />
          <span className="orbit-dot orbit-2" />
          <span className="orbit-dot orbit-3" />
        </div>
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={animated ? 'animate-float' : ''}
      >
        {framed ? (
          <rect x="1" y="1" width="62" height="62" rx="14" fill="#0a0a0a" stroke="white" strokeOpacity="0.16" strokeWidth="1.2" />
        ) : null}
        <circle cx="32" cy="32" r="22" stroke="white" strokeWidth="1.7" />
        <circle cx="32" cy="32" r="15.5" stroke="white" strokeWidth="0.8" opacity="0.35" />
        <path d="M32 17.5L42.5 44.5H38.6L36.3 39H27.7L25.4 44.5H21.5L32 17.5Z" fill="white" />
        <path d="M32 25.2L29.2 34.2H34.8L32 25.2Z" fill="#0a0a0a" />
        <circle cx="32" cy="32" r="1.9" fill="white" />
      </svg>
    </div>
  );
}
