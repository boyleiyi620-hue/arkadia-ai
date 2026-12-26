export function Logo({ size = 40, className = '', animated = false }: { size?: number; className?: string; animated?: boolean }) {
  return (
    <div className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {animated && (
        <div className="absolute inset-0">
          <span className="orbit-dot orbit-1" />
          <span className="orbit-dot orbit-2" />
          <span className="orbit-dot orbit-3" />
        </div>
      )}
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={animated ? 'animate-float' : ''}>
        <circle cx="32" cy="32" r="28" stroke="white" strokeWidth="1.5" opacity="0.9" />
        <circle cx="32" cy="32" r="20" stroke="white" strokeWidth="0.75" opacity="0.35" />
        <path d="M32 16L44 44H40L37.2 38H26.8L24 44H20L32 16Z" fill="white" />
        <path d="M32 25L28.8 34H35.2L32 25Z" fill="#0a0a0a" />
        <circle cx="32" cy="32" r="2" fill="white" />
      </svg>
    </div>
  );
}
