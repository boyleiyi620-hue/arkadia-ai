import ReactMarkdown from 'react-markdown';
import type { Message } from '../lib/types';
import { ThinkingPanel } from './ThinkingPanel';
import { Logo } from './Logo';

export function MessageBubble({ msg, isStreaming }: { msg: Message; isStreaming?: boolean }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex w-full gap-3 animate-fadeUp ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="mt-1 shrink-0">
          <Logo size={28} animated={isStreaming && !msg.content} />
        </div>
      )}
      <div className={`max-w-[85%] sm:max-w-[75%] ${isUser ? '' : 'min-w-0 flex-1'}`}>
        {!isUser && msg.reasoning && (
          <ThinkingPanel text={msg.reasoning} live={isStreaming && !msg.content} />
        )}
        <div className={`rounded-2xl px-4 py-3 text-sm leading-7 ${isUser ? 'msg-user rounded-br-md' : 'msg-ai rounded-bl-md text-white/90'}`}>
          {isUser ? (
            <div className="whitespace-pre-wrap">{msg.content}</div>
          ) : msg.content ? (
            <div className="prose-invert">
              <ReactMarkdown>{msg.content}</ReactMarkdown>
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-1 py-1">
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
              <span className="typing-dot inline-block h-1.5 w-1.5 rounded-full bg-white/70" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
