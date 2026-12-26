import { useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { SettingsModal } from './components/SettingsModal';
import { MessageBubble } from './components/MessageBubble';
import { Logo } from './components/Logo';
import { useStore } from './store/useStore';
import { streamChat, fetchFreeModels, isFreeModel } from './lib/openrouter';
import { identityReply } from './lib/identity';
import { playError, playReceive, playSend } from './lib/sound';
import { uid } from './lib/storage';
import type { Message } from './lib/types';

export default function App() {
  const settings = useStore((s) => s.settings);
  const chats = useStore((s) => s.chats);
  const currentChatId = useStore((s) => s.currentChatId);
  const newChat = useStore((s) => s.newChat);
  const selectChat = useStore((s) => s.selectChat);
  const addMessage = useStore((s) => s.addMessage);
  const updateMessage = useStore((s) => s.updateMessage);
  const isStreaming = useStore((s) => s.isStreaming);
  const streamingMessageId = useStore((s) => s.streamingMessageId);
  const setStreaming = useStore((s) => s.setStreaming);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const models = useStore((s) => s.models);
  const setModels = useStore((s) => s.setModels);
  const setModelsError = useStore((s) => s.setModelsError);

  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const currentChat = useMemo(() => chats.find((c) => c.id === currentChatId) ?? null, [chats, currentChatId]);

  useEffect(() => {
    // İlk açılışta sohbet yoksa oluştur
    if (!currentChatId) {
      if (chats.length > 0) selectChat(chats[0].id);
      else newChat();
    }
  }, [currentChatId, chats, selectChat, newChat]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentChat?.messages, streamingMessageId]);

  // Modelleri arka planda yükle (ücretsiz filtreli)
  useEffect(() => {
    if (models.length > 0) return;
    fetchFreeModels(settings.apiKey || undefined)
      .then((list) => {
        setModels(list);
        if (list.length > 0 && (!settings.model || !list.some((m) => m.id === settings.model))) {
          useStore.getState().setSettings({ model: list[0].id });
        }
      })
      .catch((e) => setModelsError(e instanceof Error ? e.message : 'Model listesi yüklenemedi'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function ensureModelIsFree(modelId: string): boolean {
    // UI zaten sadece ücretsizleri gösterir; ek güvenlik katmanı.
    if (!modelId) return false;
    const m = models.find((x) => x.id === modelId);
    if (m) return isFreeModel(m);
    // Liste henüz yoksa en azından :free sonekini kabul etme riski yerine,
    // sadece bilinen ücretsiz listedeki modellere izin veriyoruz.
    // Liste boşsa kullanıcıyı ayarlara yönlendireceğiz.
    return modelId.endsWith(':free');
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || isStreaming) return;
    setError(null);

    let chatId = currentChatId;
    if (!chatId) chatId = newChat();

    const userMsg: Message = { id: uid(), role: 'user', content: text, createdAt: Date.now() };
    addMessage(chatId, userMsg);
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    if (settings.soundEnabled) playSend();

    // Kimlik sorusu: yerel, garantili cevap
    const identity = identityReply(text);
    if (identity) {
      const aiMsg: Message = { id: uid(), role: 'assistant', content: identity, createdAt: Date.now(), model: 'arkadia-core' };
      addMessage(chatId, aiMsg);
      if (settings.soundEnabled) playReceive();
      return;
    }

    if (!settings.apiKey.trim()) {
      setError('OpenRouter API anahtarı yok. Ayarlar\'dan anahtarınızı girin (anahtar sadece bu cihazda saklanır).');
      if (settings.soundEnabled) playError();
      setSettingsOpen(true);
      return;
    }
    if (!settings.model) {
      setError('Model seçilmedi. Ayarlar\'dan ücretsiz bir model seçin.');
      if (settings.soundEnabled) playError();
      setSettingsOpen(true);
      return;
    }
    if (models.length > 0 && !ensureModelIsFree(settings.model)) {
      setError('Seçilen model ücretsiz değil. Lütfen Ayarlar\'dan ücretsiz bir model seçin.');
      if (settings.soundEnabled) playError();
      setSettingsOpen(true);
      return;
    }

    const assistantId = uid();
    const assistantMsg: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      reasoning: '',
      createdAt: Date.now(),
      model: settings.model,
    };
    addMessage(chatId, assistantMsg);
    setStreaming(true, assistantId);

    const controller = new AbortController();
    abortRef.current = controller;

    // Sohbet geçmişini hazırla
    const history = (useStore.getState().chats.find((c) => c.id === chatId)?.messages ?? [])
      .filter((m) => m.id !== assistantId)
      .map((m) => ({ role: m.role, content: m.content }));

    const messages: { role: 'user' | 'assistant' | 'system'; content: string }[] = [];
    if (settings.systemPrompt.trim()) messages.push({ role: 'system', content: settings.systemPrompt.trim() });
    // son mesajları sınırla (basit bağlam limiti)
    const trimmed = history.slice(-24);
    for (const m of trimmed) {
      if (m.role === 'user' || m.role === 'assistant' || m.role === 'system') {
        messages.push({ role: m.role, content: m.content });
      }
    }

    let gotAny = false;
    try {
      await streamChat({
        apiKey: settings.apiKey.trim(),
        model: settings.model,
        messages,
        signal: controller.signal,
        callbacks: {
          onReasoning: (delta) => {
            gotAny = true;
            const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
            updateMessage(chatId!, assistantId, { reasoning: (cur?.reasoning || '') + delta });
          },
          onToken: (delta) => {
            gotAny = true;
            const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
            updateMessage(chatId!, assistantId, { content: (cur?.content || '') + delta });
          },
          onDone: ({ content, reasoning }) => {
            updateMessage(chatId!, assistantId, { content, reasoning });
            if (settings.soundEnabled) playReceive();
          },
          onError: (err) => { throw err; },
        },
      });
      // onDone zaten çağrıldı; yine de boşsa bilgi ver
      const final = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
      if (!final?.content && !final?.reasoning) {
        updateMessage(chatId!, assistantId, { content: 'Yanıt alınamadı. Model veya anahtar ayarlarını kontrol edin.' });
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
        if (!cur?.content) updateMessage(chatId!, assistantId, { content: cur?.reasoning ? '(durduruldu)' : 'Yanıt durduruldu.' });
      } else {
        const msg = e instanceof Error ? e.message : 'Bilinmeyen hata';
        setError(msg);
        updateMessage(chatId!, assistantId, { content: `Hata: ${msg}` });
        if (settings.soundEnabled) playError();
      }
    } finally {
      setStreaming(false, null);
      abortRef.current = null;
      if (!gotAny) {
        // no-op
      }
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  const suggestions = [
    'Bana kuantum fiziğini basitçe anlat',
    'Bugün verimli olmam için bir plan yap',
    'Kısa bir bilim kurgu fikri yaz',
    'Seni kim yaptı?',
  ];

  return (
    <div className="flex h-full bg-[#0a0a0a] text-white">
      <Sidebar />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-40" />

        {/* Header */}
        <header className="relative z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0a0a0a]/80 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <button className="rounded-md p-2 text-white/70 hover:bg-white/10 hover:text-white lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Menüyü aç">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
            </button>
            <div className="hidden sm:block"><Logo size={30} animated={isStreaming} /></div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-[0.18em] text-white">ARKADIA</h1>
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${isStreaming ? 'bg-white animate-pulse' : 'bg-emerald-400'}`} />
              </div>
              <p className="text-[11px] text-white/40">{isStreaming ? 'düşünüyor / yazıyor…' : (settings.model ? settings.model : 'ücretsiz model seçin')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => newChat()} className="hidden rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5 hover:text-white sm:inline-flex">Yeni sohbet</button>
            <button onClick={() => setSettingsOpen(true)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/70 hover:bg-white/5 hover:text-white">Ayarlar</button>
          </div>
        </header>

        {/* Messages */}
        <main className="relative z-10 flex-1 overflow-auto">
          {!currentChat || currentChat.messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center px-6 py-16 text-center">
              <div className="glow-ring mb-6 rounded-full p-4">
                <Logo size={88} animated={isStreaming} />
              </div>
              <p className="text-[11px] uppercase tracking-[0.35em] text-white/35">Yapay Zekâ Arayüzü</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Merhaba, ben Arkadia.</h2>
              <p className="mt-3 max-w-lg text-sm leading-7 text-white/55">
                Düşünürüm, yanıtlarım ve sürecimi sana gösteririm. Başlamak için bir şey yaz ya da aşağıdan seç.
              </p>
              <div className="mt-8 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button key={s} onClick={() => { setInput(s); textareaRef.current?.focus(); }} className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left text-sm text-white/75 hover:bg-white/[0.07] hover:text-white">
                    {s}
                  </button>
                ))}
              </div>
              {!settings.apiKey && (
                <p className="mt-8 text-xs text-amber-300/80">OpenRouter API anahtarı girilmedi. <button onClick={() => setSettingsOpen(true)} className="underline underline-offset-2">Ayarlar</button>'dan ekleyebilirsiniz (anahtar sadece bu cihazda kalır).</p>
              )}
            </div>
          ) : (
            <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
              {currentChat.messages.map((m) => (
                <MessageBubble key={m.id} msg={m} isStreaming={isStreaming && streamingMessageId === m.id} />
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </main>

        {/* Error */}
        {error && (
          <div className="relative z-10 mx-auto w-full max-w-4xl px-4 pb-2">
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</div>
          </div>
        )}

        {/* Composer */}
        <div className="relative z-10 border-t border-white/10 bg-[#0a0a0a]/90 px-4 py-4 backdrop-blur">
          <div className="mx-auto max-w-4xl">
            <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-[#141414] p-2 focus-within:border-white/25 glow-ring">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 180) + 'px';
                }}
                onKeyDown={handleKeyDown}
                placeholder="Arkadia'ya bir şey yaz…"
                rows={1}
                className="max-h-[180px] min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-sm text-white placeholder:text-white/30 outline-none"
                disabled={false}
              />
              {isStreaming ? (
                <button onClick={handleStop} className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20" aria-label="Durdur" title="Durdur">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>
                </button>
              ) : (
                <button onClick={() => void handleSend()} disabled={!input.trim()} className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-black hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40" aria-label="Gönder" title="Gönder">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 19V5M12 5l-6 6M12 5l6 6"/></svg>
                </button>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 px-1 text-[10px] text-white/30">
              <span>Enter gönderir · Shift+Enter yeni satır</span>
              <span>Arkadia yanlış yapabilir. Önemli bilgileri kontrol edin.</span>
            </div>
          </div>
        </div>
      </div>

      <SettingsModal />
    </div>
  );
}
