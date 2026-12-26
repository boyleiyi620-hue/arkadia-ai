import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Message } from '../lib/types';
import { ThinkingPanel } from './ThinkingPanel';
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
}: {
  msg: Message;
  isStreaming?: boolean;
  showThinking: boolean;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
}) {
  const isUser = msg.role === 'user';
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
