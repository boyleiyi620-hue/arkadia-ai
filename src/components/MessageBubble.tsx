import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Message } from '../lib/types';
import { ThinkingPanel } from './ThinkingPanel';
import { ToolRuns } from './ToolRuns';
import { Logo } from './Logo';

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Pano erişimi yoksa sessizce geç.
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/35 transition-colors hover:bg-white/5 hover:text-white/80"
      aria-label="Yanıtı kopyala"
    >
      {copied ? (
        <>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 13l4 4L19 7" /></svg>
          Kopyalandı
        </>
      ) : (
        <>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
          Kopyala
        </>
      )}
    </button>
  );
}

export function MessageBubble({
  msg,
  isStreaming,
  showThinking,
  canRegenerate,
  onRegenerate,
  onMakePdf,
  pdfBusy,
  onReadAloud,
  isSpeaking,
}: {
  msg: Message;
  isStreaming?: boolean;
  showThinking: boolean;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  onMakePdf?: (msg: Message) => void;
  pdfBusy?: boolean;
  onReadAloud?: (text: string) => void;
  isSpeaking?: boolean;
}) {
  const isUser = msg.role === 'user';
  const hasTools = (msg.toolRuns?.length ?? 0) > 0 || (msg.attachments?.length ?? 0) > 0;

  return (
    <div className={`group flex w-full gap-3 animate-fadeUp ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="mt-0.5 shrink-0">
          <Logo size={30} animated={isStreaming && !msg.content} />
        </div>
      )}
      <div className={`min-w-0 ${isUser ? 'max-w-[88%] sm:max-w-[72%]' : 'flex-1'}`}>
        {!isUser && showThinking && msg.reasoning ? (
          <ThinkingPanel text={msg.reasoning} live={isStreaming && !msg.content} />
        ) : null}
        {!isUser && hasTools ? (
          <ToolRuns runs={msg.toolRuns ?? []} attachments={msg.attachments ?? []} />
        ) : null}
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-7 ${
            isUser ? 'msg-user rounded-br-md' : 'msg-ai rounded-bl-md text-white/90'
          } ${msg.error ? 'border-red-500/30 bg-red-500/5 text-red-100/90' : ''}`}
        >
          {isUser ? (
            <div className="whitespace-pre-wrap break-words">{msg.content}</div>
          ) : msg.content ? (
            <div className="prose-invert break-words">
              <ReactMarkdown>{msg.content}</ReactMarkdown>
              {msg.stopped && msg.content !== 'Yanıt durduruldu.' ? (
                <p className="mt-2 text-[11px] italic text-white/35">Yanıt durduruldu.</p>
              ) : null}
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-2 py-1">
              <span className="flex items-center gap-1">
                <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
                <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
                <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
              </span>
              <span className="text-xs text-white/40">Arkadia düşünüyor…</span>
            </div>
          ) : null}
        </div>
        {!isUser && msg.content ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
            <CopyButton text={msg.content} />
            {onMakePdf ? (
              <button
                type="button"
                onClick={() => onMakePdf(msg)}
                disabled={pdfBusy || isStreaming}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/35 transition-colors hover:bg-white/5 hover:text-white/80 disabled:opacity-30"
                aria-label="Yanıtı PDF olarak indir"
                title="Bu yanıtı PDF olarak indir ve gönder"
              >
                {pdfBusy ? (
                  <span className="h-3 w-3 animate-spin rounded-full border border-white/30 border-t-white/80" />
                ) : (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>
                )}
                PDF indir
              </button>
            ) : null}
            {onReadAloud ? (
              <button
                type="button"
                onClick={() => onReadAloud(msg.content)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/35 transition-colors hover:bg-white/5 hover:text-white/80"
                aria-label="Yanıtı sesli oku"
                title="Sesli oku"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9a4 4 0 0 1 0 6" /></svg>
                {isSpeaking ? 'Durdur' : 'Dinle'}
              </button>
            ) : null}
            {canRegenerate && onRegenerate ? (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={isStreaming}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-white/35 transition-colors hover:bg-white/5 hover:text-white/80 disabled:opacity-30"
                aria-label="Yanıtı yeniden oluştur"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20 11a8 8 0 1 0-2.3 6.3" /><path d="M20 4v7h-7" /></svg>
                Yeniden dene
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
