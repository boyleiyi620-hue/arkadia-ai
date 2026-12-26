import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { SettingsModal } from './components/SettingsModal';
import { MessageBubble } from './components/MessageBubble';
import { PresentationModal } from './components/PresentationModal';
import { Logo } from './components/Logo';
import { useStore } from './store/useStore';
import {
  streamChat,
  fetchFreeModels,
  isAllowedModel,
  modelLabelForId,
  buildHistory,
  type HistoryMessage,
} from './lib/openrouter';
import { identityReply } from './lib/identity';
import { playError, playReceive, playSend } from './lib/sound';
import { flushChats, uid } from './lib/storage';
import { ARKADIA_SYSTEM_PROMPT } from './lib/prompt';
import { TOOL_BY_NAME, openRouterTools } from './lib/mcp-tools';
import { createPdfAttachment } from './lib/mcp';
import { deliverAttachment, executeToolCall } from './lib/tool-runner';
import { createVoiceSession, isVoiceSupported, speakText, stopSpeaking, type VoiceSession } from './lib/voice';
import type { Message, ToolRun } from './lib/types';

const SUGGESTIONS = [
  { text: "0'dan akademik makale yaz: yapay zekâ ve yükseköğretim", hint: 'Makale' },
  { text: 'Kuantum fiziğini basitçe anlat', hint: 'Öğren' },
  { text: 'Bugün verimli olmam için bir plan yap', hint: 'Planla' },
  { text: 'Seni kim yaptı?', hint: 'Tanış' },
];

const QUICK_ACTIONS = [
  { label: 'Akademik makale', prompt: `Akademik kaynakları tarayıp "yapay zekâ ve yükseköğretim" konusunda 0'dan tam bir makale yaz ve PDF olarak bana gönder.` },
  { label: 'PDF oluştur', prompt: 'PDF olarak hazırlamak istediğim bir belge var: ' },
  { label: 'Sunum hazırla', action: 'presentation' as const },
];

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
  const updateAvailable = useStore((s) => s.updateAvailable);
  const applyUpdate = useStore((s) => s.applyUpdate);

  const [input, setInput] = useState('');
  const inputRef = useRef('');
  inputRef.current = input;
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [presentationOpen, setPresentationOpen] = useState(false);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceSupported] = useState(() => isVoiceSupported());
  const voiceSessionRef = useRef<VoiceSession | null>(null);
  const voiceBaseRef = useRef('');
  const voiceShouldSendRef = useRef(false);
  const voiceFinishedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const currentChat = useMemo(() => chats.find((c) => c.id === currentChatId) ?? null, [chats, currentChatId]);
  const modelLabel = modelLabelForId(settings.model, models);

  useEffect(() => {
    if (!currentChatId) {
      if (chats.length > 0) selectChat(chats[0].id);
      else newChat();
    }
  }, [currentChatId, chats, selectChat, newChat]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await fetchFreeModels(settings.apiKey || undefined);
        if (cancelled) return;
        setModels(list);
        const latest = useStore.getState().settings;
        if (list.length > 0 && (!latest.model || !list.some((m) => m.id === latest.model))) {
          useStore.getState().setSettings({ model: list[0].id });
        }
      } catch (e) {
        if (!cancelled) setModelsError(e instanceof Error ? e.message : 'Model listesi alınamadı');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    stickToBottomRef.current = true;
    setShowJump(false);
    const id = window.requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ block: 'end' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [currentChatId]);

  useEffect(() => {
    if (stickToBottomRef.current) {
      bottomRef.current?.scrollIntoView({ block: 'end', behavior: isStreaming ? 'auto' : 'smooth' });
    }
  }, [currentChat?.messages, isStreaming]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        newChat();
        window.setTimeout(() => textareaRef.current?.focus(), 30);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newChat]);

  useEffect(() => {
    const title = currentChat && currentChat.messages.length > 0 ? currentChat.title : 'Arkadia';
    document.title = `${title} · Arkadia`;
  }, [currentChat]);

  useEffect(() => {
    const onBeforeUnload = () => flushChats();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      voiceSessionRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  function handleScroll(e: React.UIEvent<HTMLElement>) {
    const el = e.currentTarget;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    stickToBottomRef.current = near;
    setShowJump(!near);
  }

  function jumpToBottom() {
    stickToBottomRef.current = true;
    setShowJump(false);
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  function patchToolRun(
    chatId: string,
    assistantId: string,
    runId: string,
    patch: Partial<ToolRun>,
  ): void {
    const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
    const runs = (cur?.toolRuns ?? []).map((r) => (r.id === runId ? { ...r, ...patch } : r));
    updateMessage(chatId, assistantId, { toolRuns: runs });
  }

  const startAssistant = useCallback(
    async (chatId: string) => {
      const state = useStore.getState();
      const chat = state.chats.find((c) => c.id === chatId);
      const currentSettings = state.settings;
      if (!chat) return;

      const failPreflight = (message: string, openSettings: boolean) => {
        addMessage(chatId, {
          id: uid(),
          role: 'assistant',
          content: message,
          createdAt: Date.now(),
          model: currentSettings.model || 'arkadia',
          error: true,
        });
        setError(message);
        if (currentSettings.soundEnabled) playError();
        if (openSettings) setSettingsOpen(true);
        flushChats();
      };

      if (!navigator.onLine) {
        failPreflight('İnternet bağlantısı yok. Bağlantı geldiğinde tekrar deneyin.', false);
        return;
      }
      if (!currentSettings.apiKey.trim()) {
        failPreflight('OpenRouter API anahtarı yok. Ayarlar\'dan anahtarınızı girin.', true);
        return;
      }
      if (!/^sk-or-/i.test(currentSettings.apiKey.trim())) {
        failPreflight('OpenRouter API anahtarı "sk-or-" ile başlamalı. Ayarlar\'dan OpenRouter anahtarınızı girin.', true);
        return;
      }
      if (!currentSettings.model) {
        failPreflight('Model seçilmedi. Ayarlar\'dan bir model seçin.', true);
        return;
      }
      if (!isAllowedModel(currentSettings.model)) {
        failPreflight('Seçilen model şu anda kullanılamıyor. Ayarlar\'dan farklı bir model seçin.', true);
        return;
      }

      const assistantId = uid();
      const assistantMsg: Message = {
        id: assistantId,
        role: 'assistant',
        content: '',
        reasoning: '',
        createdAt: Date.now(),
        model: currentSettings.model,
        toolRuns: [],
        attachments: [],
      };
      addMessage(chatId, assistantMsg);
      setStreaming(true, assistantId);
      setError(null);
      stickToBottomRef.current = true;

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const history: HistoryMessage[] = buildHistory(chat.messages, ARKADIA_SYSTEM_PROMPT);
        await streamChat({
          apiKey: currentSettings.apiKey.trim(),
          model: currentSettings.model,
          messages: history,
          tools: openRouterTools(),
          signal: controller.signal,
          callbacks: {
            onReasoning: (delta) => {
              const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
              updateMessage(chatId, assistantId, { reasoning: (cur?.reasoning || '') + delta });
            },
            onToken: (delta) => {
              const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
              updateMessage(chatId, assistantId, { content: (cur?.content || '') + delta });
            },
            onToolCalls: (calls) => {
              const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
              const defs = calls.map((c) => ({
                id: c.id,
                name: TOOL_BY_NAME.get(c.name)?.label ?? c.name,
                toolName: c.name,
                server: TOOL_BY_NAME.get(c.name)?.server ?? 'mcp',
                status: 'running' as const,
                args: (() => { try { return JSON.parse(c.arguments || '{}') as Record<string, unknown>; } catch { return {}; } })(),
              }));
              updateMessage(chatId, assistantId, { toolRuns: [...(cur?.toolRuns ?? []), ...defs] });
            },
            onToolResult: async (call) => {
              const outcome = await executeToolCall(call, controller.signal);
              const detail = outcome.attachment
                ? outcome.attachment.filename
                : outcome.content.slice(0, 110).replace(/\s+/g, ' ').trim();
              patchToolRun(chatId, assistantId, call.id, {
                status: outcome.error ? 'error' : 'done',
                detail,
                resultText: outcome.content.slice(0, 3000),
                attachment: outcome.attachment,
              });
              if (outcome.attachment) {
                const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
                const list = cur?.attachments ?? [];
                if (!list.some((a) => a.id === outcome.attachment?.id)) {
                  updateMessage(chatId, assistantId, { attachments: [...list, outcome.attachment] });
                }
              }
              return outcome;
            },
            onFallback: (message) => {
              setError(message);
            },
            onReset: () => {
              updateMessage(chatId, assistantId, {
                content: '',
                reasoning: '',
                toolRuns: [],
                attachments: [],
                error: false,
                model: currentSettings.model,
              });
              setError(null);
            },
            onModelFallback: (from, to, reason) => {
              setError(
                `${from} modeli bu isteği reddettiği için ${to} modeline geçildi` +
                  (reason ? ` (${reason})` : '') +
                  '. Araştırma ve PDF için bu modeli Ayarlar > Model bölümünden seçebilirsiniz.',
              );
            },
            onDone: ({ content, reasoning, attachments }) => {
              const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
              const merged = [...(cur?.attachments ?? [])];
              for (const a of attachments) if (!merged.some((x) => x.id === a.id)) merged.push(a);
              updateMessage(chatId, assistantId, { content, reasoning, stopped: false, attachments: merged });
              if (currentSettings.soundEnabled) playReceive();
              if (currentSettings.readAloud && content) {
                speakText(content, () => setSpeakingId(null));
                setSpeakingId(assistantId);
              }
            },
          },
        });

        const final = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
        if (!final?.content && !final?.reasoning && !(final?.toolRuns?.length ?? 0)) {
          updateMessage(chatId, assistantId, { content: 'Yanıt alınamadı. Farklı bir model deneyebilirsiniz.', error: true });
          setError('Yanıt alınamadı. Farklı bir model deneyebilirsiniz.');
        }
      } catch (e) {
        if ((e as Error).name === 'AbortError') {
          const cur = useStore.getState().chats.find((c) => c.id === chatId)?.messages.find((m) => m.id === assistantId);
          const runs = (cur?.toolRuns ?? []).map((r) =>
            r.status === 'running' ? { ...r, status: 'error' as const, detail: 'Durduruldu' } : r,
          );
          updateMessage(chatId, assistantId, {
            content: cur?.content?.trim() ? cur.content : 'Yanıt durduruldu.',
            stopped: true,
            error: false,
            toolRuns: runs,
          });
        } else {
          const msg = e instanceof Error ? e.message : 'Bilinmeyen bir hata oluştu.';
          setError(msg);
          updateMessage(chatId, assistantId, { content: msg, error: true, stopped: false });
          if (currentSettings.soundEnabled) playError();
        }
      } finally {
        setStreaming(false, null);
        abortRef.current = null;
        flushChats();
      }
    },
    [addMessage, setError, setSettingsOpen, setStreaming, updateMessage],
  );

  async function handleSend(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;
    setError(null);

    let chatId = currentChatId;
    if (!chatId) chatId = newChat();

    const userMsg: Message = { id: uid(), role: 'user', content: text, createdAt: Date.now() };
    addMessage(chatId, userMsg);
    setInput('');
    stickToBottomRef.current = true;
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
    if (settings.soundEnabled) playSend();

    const identity = identityReply(text);
    if (identity) {
      const aiMsg: Message = {
        id: uid(),
        role: 'assistant',
        content: identity,
        createdAt: Date.now(),
        model: 'arkadia-core',
      };
      addMessage(chatId, aiMsg);
      if (settings.soundEnabled) playReceive();
      return;
    }

    await startAssistant(chatId);
  }

  async function handleRegenerate(messageId: string) {
    const state = useStore.getState();
    if (state.isStreaming || !state.currentChatId) return;
    state.truncateFrom(state.currentChatId, messageId);
    setError(null);
    await startAssistant(state.currentChatId);
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  async function handleMakePdf(msg: Message) {
    if (!msg.content.trim() || pdfBusyId) return;
    setPdfBusyId(msg.id);
    setError(null);
    try {
      const attachment = await createPdfAttachment(msg.content);
      deliverAttachment(attachment);
      if (currentChatId) {
        const list = msg.attachments ?? [];
        updateMessage(currentChatId, msg.id, { attachments: [...list, attachment] });
        flushChats();
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'PDF oluşturulamadı.';
      setError(message);
    } finally {
      setPdfBusyId(null);
    }
  }

  function handleReadAloud(text: string, msgId: string) {
    if (speakingId === msgId) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    if (speakText(text, () => setSpeakingId(null))) setSpeakingId(msgId);
    else setError('Bu tarayıcıda sesli okuma desteklenmiyor.');
  }

  // --- Basılı tut & konuş (Web Speech API) ---
  function startVoice() {
    if (isStreaming || voiceListening) return;
    if (!voiceSupported) {
      setError('Bu tarayıcıda sesli giriş desteklenmiyor. Chrome, Edge veya Safari kullanın.');
      return;
    }
    voiceBaseRef.current = input;
    voiceShouldSendRef.current = true;
    voiceFinishedRef.current = false;
    const session = createVoiceSession({
      lang: 'tr-TR',
      onStart: () => setVoiceListening(true),
      onInterim: (transcript) => {
        const base = voiceBaseRef.current;
        const next = (base ? base + ' ' : '') + transcript;
        setInput(next);
        if (textareaRef.current) textareaRef.current.style.height = 'auto';
      },
      onError: (msg) => {
        setError(msg);
        if (settings.soundEnabled) playError();
      },
      onEnd: () => finishVoice(voiceShouldSendRef.current),
    });
    if (!session) {
      setError('Sesli giriş başlatılamadı.');
      return;
    }
    voiceSessionRef.current = session;
    session.start();
  }

  function finishVoice(send: boolean) {
    if (voiceFinishedRef.current) return;
    voiceFinishedRef.current = true;
    voiceSessionRef.current = null;
    setVoiceListening(false);
    if (send) {
      // Konuşma tanımanın son parçası biraz gecikmeli gelebilir; kısa bir bekleme ile gönder.
      window.setTimeout(() => {
        const text = inputRef.current.trim();
        if (text && text !== voiceBaseRef.current.trim()) void handleSend(text);
      }, 180);
    }
  }

  function endVoice(send: boolean) {
    voiceShouldSendRef.current = send;
    const session = voiceSessionRef.current;
    if (!session) {
      finishVoice(send);
      return;
    }
    session.stop();
    window.setTimeout(() => finishVoice(send), 400);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  }

  const messages = currentChat?.messages ?? [];
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const lastMessage = messages[messages.length - 1];
  const canRegenerateLast = lastMessage?.role === 'assistant' && lastMessage.id === lastAssistantId && lastMessage.model !== 'arkadia-core';

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-[#0a0a0a] text-white">
      <Sidebar />

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-40" />

        <header className="relative z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-[#0a0a0a]/85 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              className="shrink-0 rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menüyü aç"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <span className="hidden shrink-0 sm:inline-flex">
              <Logo size={32} animated={isStreaming} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-[0.18em] text-white">ARKADIA</h1>
                <span
                  className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                    !online ? 'bg-amber-400' : isStreaming ? 'animate-pulse bg-white' : 'bg-emerald-400'
                  }`}
                />
                {!online ? <span className="text-[10px] text-amber-300/80">çevrimdışı</span> : null}
              </div>
              <p className="max-w-[150px] truncate text-[11px] text-white/40 sm:max-w-[360px]" title={modelLabel}>
                {isStreaming ? 'düşünüyor / yazıyor…' : modelLabel}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setPresentationOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white sm:px-3"
              aria-label="Sunum hazırla"
              title="Hazır şablonlu sunum oluştur"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v4M8 21h8" /></svg>
              <span className="hidden sm:inline">Sunum</span>
            </button>
            <button
              onClick={() => newChat()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white sm:px-3"
              aria-label="Yeni sohbet"
              title="Yeni sohbet (Ctrl/⌘+K)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M5 12h14" /></svg>
              <span className="hidden sm:inline">Yeni sohbet</span>
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-white/70 hover:bg-white/5 hover:text-white sm:px-3"
              aria-label="Ayarlar"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" /><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.5.2Z" /></svg>
              <span className="hidden sm:inline">Ayarlar</span>
            </button>
          </div>
        </header>

        {updateAvailable ? (
          <div className="relative z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.06] px-4 py-2 text-xs text-white/80">
            <span>Arkadia'nın yeni bir sürümü hazır.</span>
            <button
              onClick={() => applyUpdate?.()}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-black hover:bg-white/90"
            >
              Güncelle
            </button>
          </div>
        ) : null}

        <main onScroll={handleScroll} className="relative z-10 flex-1 overflow-y-auto overscroll-contain">
          {!currentChat || messages.length === 0 ? (
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center px-5 py-10 text-center sm:px-6 sm:py-14">
              <div className="relative mb-6">
                <div className="glow-ring rounded-2xl p-3">
                  <Logo size={72} animated={isStreaming} />
                </div>
              </div>
              <p className="text-[10px] uppercase tracking-[0.35em] text-white/35 sm:text-[11px]">Yapay Zekâ Arayüzü</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Merhaba, ben Arkadia.</h2>
              <p className="mt-3 max-w-lg text-sm leading-7 text-white/55">
                Akademik makale yazabilir, kaynakları tarayabilir, PDF ve hazır şablonlu sunum çıkarabilirim. Başlamak için bir şey yaz ya da aşağıdan seç.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {QUICK_ACTIONS.map((q) => (
                  <button
                    key={q.label}
                    onClick={() => {
                      if ('action' in q && q.action === 'presentation') setPresentationOpen(true);
                      else {
                        setInput(q.prompt);
                        textareaRef.current?.focus();
                      }
                    }}
                    className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <div className="mt-5 grid w-full max-w-2xl gap-2 sm:mt-6 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.text}
                    onClick={() => {
                      setInput(s.text);
                      textareaRef.current?.focus();
                    }}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left text-sm text-white/75 transition-colors hover:border-white/20 hover:bg-white/[0.07] hover:text-white"
                  >
                    <span>{s.text}</span>
                    <span className="shrink-0 rounded-md border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/30 transition-colors group-hover:text-white/50">
                      {s.hint}
                    </span>
                  </button>
                ))}
              </div>
              {!settings.apiKey.trim() ? (
                <p className="mt-7 text-xs text-amber-200/75">
                  OpenRouter API anahtarı eklenmedi.{' '}
                  <button onClick={() => setSettingsOpen(true)} className="underline underline-offset-2 hover:text-amber-100">
                    Ayarlar
                  </button>
                  'dan ekleyebilirsin.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-3 py-6 sm:px-4 sm:py-8" role="log" aria-label="Sohbet">
              {messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  msg={m}
                  isStreaming={isStreaming && streamingMessageId === m.id}
                  showThinking={settings.showThinking}
                  canRegenerate={canRegenerateLast && m.id === lastAssistantId}
                  onRegenerate={() => void handleRegenerate(m.id)}
                  onMakePdf={m.role === 'assistant' && m.content && !m.error ? handleMakePdf : undefined}
                  pdfBusy={pdfBusyId === m.id}
                  onReadAloud={m.role === 'assistant' && m.content && !m.error ? (text) => handleReadAloud(text, m.id) : undefined}
                  isSpeaking={speakingId === m.id}
                />
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </main>

        {showJump && messages.length > 0 ? (
          <button
            onClick={jumpToBottom}
            className="absolute bottom-28 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#1a1a1a] text-white/70 shadow-lg hover:bg-[#242424] hover:text-white"
            aria-label="En alta in"
            title="En alta in"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
          </button>
        ) : null}

        {error ? (
          <div className="relative z-10 mx-auto w-full max-w-4xl px-3 pb-2 sm:px-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-100/90" role="alert">
              <span className="min-w-0 break-words">{error}</span>
              <button onClick={() => setError(null)} className="shrink-0 rounded p-0.5 text-red-200/60 hover:text-red-100" aria-label="Hatayı kapat">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
          </div>
        ) : null}

        <div className="relative z-10 border-t border-white/10 bg-[#0a0a0a]/90 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-4 sm:pb-4 sm:pt-4">
          <div className="mx-auto max-w-4xl">
            <div className="glow-ring flex items-end gap-2 rounded-2xl border border-white/10 bg-[#141414] p-2 focus-within:border-white/25">
              {settings.voiceEnabled && voiceSupported ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    startVoice();
                  }}
                  onPointerUp={(e) => {
                    e.preventDefault();
                    endVoice(true);
                  }}
                  onPointerCancel={() => endVoice(false)}
                  onPointerLeave={() => { if (voiceListening) endVoice(true); }}
                  onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !voiceListening) { e.preventDefault(); startVoice(); } }}
                  onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') endVoice(true); }}
                  disabled={isStreaming}
                  className={`mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors disabled:opacity-35 ${
                    voiceListening ? 'animate-pulse bg-white text-black' : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                  aria-label={voiceListening ? 'Konuşmayı bitir ve gönder' : 'Basılı tut ve konuş'}
                  title="Basılı tut ve konuş, bırakınca gönder"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
                  </svg>
                </button>
              ) : null}
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 180) + 'px';
                }}
                onKeyDown={handleKeyDown}
                placeholder={voiceListening ? 'Dinleniyor… konuşun' : "Arkadia'ya bir şey yaz…"}
                rows={1}
                aria-label="Mesaj"
                className="max-h-[180px] min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-sm text-white placeholder:text-white/30 outline-none"
              />
              {isStreaming ? (
                <button
                  onClick={handleStop}
                  className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                  aria-label="Yanıtı durdur"
                  title="Durdur"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5" /></svg>
                </button>
              ) : (
                <button
                  onClick={() => void handleSend()}
                  disabled={!input.trim()}
                  className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-black transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-35"
                  aria-label="Mesaj gönder"
                  title="Gönder"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 19V5M12 5l-6 6M12 5l6 6" /></svg>
                </button>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 px-1 text-[10px] text-white/30">
              <span className="hidden sm:inline">Enter gönderir · Shift+Enter yeni satır · Mikrofonu basılı tut konuş</span>
              <span className="text-right sm:hidden">{voiceSupported ? 'Mikrofon: basılı tut' : 'Arkadia yanlış yapabilir.'}</span>
              <span className="hidden text-right sm:inline">Arkadia yanlış yapabilir. Önemli bilgileri kontrol et.</span>
            </div>
          </div>
        </div>
      </div>

      <PresentationModal
        open={presentationOpen}
        onClose={() => setPresentationOpen(false)}
        onUsePrompt={(prompt) => void handleSend(prompt)}
      />
      <SettingsModal />
    </div>
  );
}
