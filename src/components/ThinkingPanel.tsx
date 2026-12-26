import { useEffect, useRef, useState } from 'react';

export function ThinkingPanel({ text, live }: { text: string; live?: boolean }) {
  const [open, setOpen] = useState(true);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!live || !open) return;
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text, live, open]);

  if (!text) return null;
  return (
    <div className="mb-3 overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-white/70 hover:bg-white/[0.03]"
        aria-expanded={open}
      >
        <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/20 ${live ? 'animate-pulse' : ''}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
        </span>
        <span className="font-medium tracking-wide uppercase">{live ? 'Düşünüyor…' : 'Düşünce süreci'}</span>
        <span className="ml-auto text-white/40">{open ? 'gizle' : 'göster'}</span>
      </button>
      {open && (
        <div ref={bodyRef} className="max-h-56 overflow-auto border-t border-white/10 px-3 py-3">
          <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-white/60">{text}</pre>
          {live && <span className="inline-block h-3 w-1.5 animate-pulse bg-white/50 align-middle" />}
        </div>
      )}
    </div>
  );
}
