import { create } from 'zustand';
import type { Chat, Message, ORModel, Settings } from '../lib/types';
import { loadChats, loadSettings, saveChats, saveSettings, uid } from '../lib/storage';

interface AppState {
  settings: Settings;
  chats: Chat[];
  currentChatId: string | null;
  isStreaming: boolean;
  streamingMessageId: string | null;
  models: ORModel[];
  modelsLoading: boolean;
  modelsError: string | null;
  sidebarOpen: boolean;
  settingsOpen: boolean;

  setSettings: (patch: Partial<Settings>) => void;
  setSidebarOpen: (v: boolean) => void;
  setSettingsOpen: (v: boolean) => void;
  setModels: (models: ORModel[]) => void;
  setModelsLoading: (v: boolean) => void;
  setModelsError: (e: string | null) => void;

  newChat: () => string;
  selectChat: (id: string) => void;
  deleteChat: (id: string) => void;
  renameChat: (id: string, title: string) => void;
  addMessage: (chatId: string, msg: Message) => void;
  updateMessage: (chatId: string, msgId: string, patch: Partial<Message>) => void;
  setStreaming: (v: boolean, msgId?: string | null) => void;
  getCurrentChat: () => Chat | null;
}

export const useStore = create<AppState>((set, get) => ({
  settings: loadSettings(),
  chats: loadChats(),
  currentChatId: null,
  isStreaming: false,
  streamingMessageId: null,
  models: [],
  modelsLoading: false,
  modelsError: null,
  sidebarOpen: false,
  settingsOpen: false,

  setSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    set({ settings: next });
  },
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  setSettingsOpen: (v) => set({ settingsOpen: v }),
  setModels: (models) => set({ models }),
  setModelsLoading: (v) => set({ modelsLoading: v }),
  setModelsError: (e) => set({ modelsError: e }),

  newChat: () => {
    const id = uid();
    const now = Date.now();
    const chat: Chat = { id, title: 'Yeni sohbet', messages: [], createdAt: now, updatedAt: now };
    const chats = [chat, ...get().chats];
    saveChats(chats);
    set({ chats, currentChatId: id, sidebarOpen: false });
    return id;
  },
  selectChat: (id) => set({ currentChatId: id, sidebarOpen: false }),
  deleteChat: (id) => {
    const chats = get().chats.filter((c) => c.id !== id);
    saveChats(chats);
    const currentChatId = get().currentChatId === id ? (chats[0]?.id ?? null) : get().currentChatId;
    set({ chats, currentChatId });
  },
  renameChat: (id, title) => {
    const chats = get().chats.map((c) => (c.id === id ? { ...c, title, updatedAt: Date.now() } : c));
    saveChats(chats);
    set({ chats });
  },
  addMessage: (chatId, msg) => {
    const chats = get().chats.map((c) => {
      if (c.id !== chatId) return c;
      const messages = [...c.messages, msg];
      let title = c.title;
      if (title === 'Yeni sohbet' && msg.role === 'user') {
        title = msg.content.slice(0, 40) + (msg.content.length > 40 ? '…' : '');
      }
      return { ...c, messages, title, updatedAt: Date.now() };
    });
    saveChats(chats);
    set({ chats });
  },
  updateMessage: (chatId, msgId, patch) => {
    const chats = get().chats.map((c) => {
      if (c.id !== chatId) return c;
      const messages = c.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m));
      return { ...c, messages, updatedAt: Date.now() };
    });
    saveChats(chats);
    set({ chats });
  },
  setStreaming: (v, msgId = null) => set({ isStreaming: v, streamingMessageId: msgId }),
  getCurrentChat: () => {
    const { chats, currentChatId } = get();
    return chats.find((c) => c.id === currentChatId) ?? null;
  },
}));
