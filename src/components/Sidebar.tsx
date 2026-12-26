import { useStore } from '../store/useStore';
import { Logo } from './Logo';

export function Sidebar() {
  const chats = useStore((s) => s.chats);
  const currentChatId = useStore((s) => s.currentChatId);
  const selectChat = useStore((s) => s.selectChat);
  const newChat = useStore((s) => s.newChat);
  const deleteChat = useStore((s) => s.deleteChat);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  return (
    <>
      {/* mobile overlay */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-white/10 bg-[#0d0d0d] transition-transform duration-200 lg:static lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-3">
            <Logo size={34} />
            <div>
              <div className="text-sm font-semibold tracking-wide text-white">ARKADIA</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">AI Interface</div>
            </div>
          </div>
          <button className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Kapat">✕</button>
        </div>

        <div className="p-3">
          <button onClick={() => newChat()} className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white hover:bg-white/10">
            <span className="text-base leading-none">+</span> Yeni sohbet
          </button>
        </div>

        <div className="flex-1 overflow-auto px-2 pb-2">
          {chats.length === 0 ? (
            <p className="px-2 py-4 text-xs text-white/35">Henüz sohbet yok.</p>
          ) : (
            <ul className="space-y-1">
              {chats.map((c) => (
                <li key={c.id}>
                  <div className={`group flex items-center gap-2 rounded-lg px-2 py-2 ${c.id === currentChatId ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'}`}>
                    <button onClick={() => selectChat(c.id)} className="min-w-0 flex-1 truncate text-left text-sm">
                      {c.title}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); if (confirm('Sohbet silinsin mi?')) deleteChat(c.id); }}
                      className="shrink-0 rounded px-1.5 py-0.5 text-xs text-white/30 opacity-0 hover:bg-white/10 hover:text-white group-hover:opacity-100"
                      aria-label="Sohbeti sil"
                      title="Sil"
                    >
                      sil
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-white/10 p-3">
          <button onClick={() => { setSettingsOpen(true); setSidebarOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.5.2Z"/></svg>
            Ayarlar
          </button>
          <p className="mt-2 px-3 text-[10px] leading-4 text-white/30">Sadece ücretsiz OpenRouter modelleri. Anahtarınız cihazınızda kalır.</p>
        </div>
      </aside>
    </>
  );
}
