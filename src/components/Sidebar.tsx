import { useMemo, useState } from 'react';
import { useStore } from '../store/useStore';
import { Logo } from './Logo';

function timeLabel(ts: number): string {
  const diff = Date.now() - ts;
  const minute = 60_000;
  if (diff < minute) return 'şimdi';
  if (diff < 60 * minute) return `${Math.floor(diff / minute)} dk`;
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))} sa`;
  if (diff < 7 * 24 * 60 * minute) return `${Math.floor(diff / (24 * 60 * minute))} gün`;
  return new Date(ts).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
}

export function Sidebar() {
  const chats = useStore((s) => s.chats);
  const currentChatId = useStore((s) => s.currentChatId);
  const selectChat = useStore((s) => s.selectChat);
  const newChat = useStore((s) => s.newChat);
  const deleteChat = useStore((s) => s.deleteChat);
  const renameChat = useStore((s) => s.renameChat);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
  }, [chats, query]);

  function handleRename(id: string, current: string) {
    const next = prompt('Sohbet adı:', current);
    if (next && next.trim() && next.trim() !== current) renameChat(id, next);
  }

  return (
    <>
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-[100dvh] w-[min(20rem,86vw)] flex-col border-r border-white/10 bg-[#0d0d0d] transition-transform duration-200 lg:static lg:h-auto lg:w-72 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <Logo size={36} />
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-[0.18em] text-white">ARKADIA</div>
              <div className="truncate text-[10px] uppercase tracking-[0.2em] text-white/35">AI Interface</div>
            </div>
          </div>
          <button
            className="rounded-md p-1.5 text-white/50 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Kenar çubuğunu kapat"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="space-y-2 p-3">
          <button
            onClick={() => newChat()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-sm text-white transition-colors hover:bg-white/10"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M5 12h14" /></svg>
            Yeni sohbet
          </button>
          <div className="relative">
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sohbetlerde ara"
              aria-label="Sohbetlerde ara"
              className="w-full rounded-lg border border-white/10 bg-black/30 py-2 pl-8 pr-8 text-xs text-white placeholder:text-white/25 outline-none focus:border-white/25"
            />
            {query ? (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1 text-xs text-white/35 hover:text-white"
                aria-label="Aramayı temizle"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex-1 overflow-auto px-2 pb-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-white/35">{query ? 'Eşleşen sohbet yok.' : 'Henüz sohbet yok.'}</p>
          ) : (
            <ul className="space-y-1">
              {filtered.map((c) => (
                <li key={c.id}>
                  <div
                    className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 ${
                      c.id === currentChatId ? 'bg-white/10 text-white' : 'text-white/65 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <button onClick={() => selectChat(c.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm">{c.title}</span>
                      <span className="mt-0.5 block text-[10px] text-white/30">
                        {c.messages.length} mesaj · {timeLabel(c.updatedAt)}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRename(c.id, c.title);
                        }}
                        className="rounded-md p-1.5 text-white/35 hover:bg-white/10 hover:text-white"
                        aria-label="Sohbeti yeniden adlandır"
                        title="Yeniden adlandır"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 20h4l10-10-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm('Sohbet silinsin mi?')) deleteChat(c.id);
                        }}
                        className="rounded-md p-1.5 text-white/35 hover:bg-white/10 hover:text-red-300"
                        aria-label="Sohbeti sil"
                        title="Sil"
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-white/10 p-3">
          <button
            onClick={() => {
              setSettingsOpen(true);
              setSidebarOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" /><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.5.2Z" /></svg>
            Ayarlar
          </button>
          <p className="mt-2 px-3 text-[10px] leading-4 text-white/30">OpenRouter · Anahtarınız ve sohbetleriniz bu cihazda kalır.</p>
        </div>
      </aside>
    </>
  );
}
