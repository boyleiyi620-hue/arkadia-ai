import { useState } from 'react';
import type { Attachment, ToolRun } from '../lib/types';
import { downloadAttachment, shareAttachment } from '../lib/mcp';

function AttachmentActions({ attachment }: { attachment: Attachment }) {
  const [shared, setShared] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-white/85">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          {attachment.kind === 'pptx' ? (
            <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v4M8 21h8M7 9h6M7 12h10" /></>
          ) : (
            <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>
          )}
        </svg>
        <span className="max-w-[190px] truncate" title={attachment.filename}>{attachment.filename}</span>
      </div>
      <button
        type="button"
        onClick={() => downloadAttachment(attachment)}
        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4v12M7 11l5 5 5-5M5 20h14" /></svg>
        İndir
      </button>
      <button
        type="button"
        onClick={() => void shareAttachment(attachment).then((r) => {
          if (r === 'shared') {
            setShared(true);
            window.setTimeout(() => setShared(false), 1800);
          }
        })}
        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 15V4M8 8l4-4 4 4M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" /></svg>
        {shared ? 'Paylaşıldı' : 'Gönder / Paylaş'}
      </button>
    </div>
  );
}

export function ToolRuns({ runs, attachments = [] }: { runs: ToolRun[]; attachments?: Attachment[] }) {
  const [expanded, setExpanded] = useState(false);
  if (runs.length === 0 && attachments.length === 0) return null;
  const running = runs.filter((r) => r.status === 'running').length;

  return (
    <div className="mb-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-label="Araç adımlarını göster"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${running ? 'animate-pulse bg-white' : 'bg-emerald-400'}`} />
          <span className="truncate text-[11px] text-white/60">
            {running
              ? `${runs.find((r) => r.status === 'running')?.name ?? 'Araç'} çalışıyor…`
              : `${runs.length} araç adımı tamamlandı`}
          </span>
        </span>
        <svg
          width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          className={`shrink-0 text-white/35 transition-transform ${expanded ? 'rotate-180' : ''}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {expanded ? (
        <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
          {runs.map((r) => (
            <div key={r.id} className="flex items-start gap-2 text-[11px]">
              <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${r.status === 'error' ? 'bg-red-400' : r.status === 'running' ? 'animate-pulse bg-white' : 'bg-emerald-400/80'}`} />
              <div className="min-w-0 flex-1">
                <span className="text-white/80">{r.name}</span>
                {r.detail ? <span className="ml-1.5 text-white/40">· {r.detail}</span> : null}
                {r.attachment ? <AttachmentActions attachment={r.attachment} /> : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {!expanded && attachments.length > 0 ? (
        <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
          {attachments.map((a) => <AttachmentActions key={a.id} attachment={a} />)}
        </div>
      ) : null}
    </div>
  );
}
