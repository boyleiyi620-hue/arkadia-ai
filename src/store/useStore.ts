import { create } from 'zustand';
import type { Chat, Message, ORModel, Settings } from '../lib/types';
import {
  loadChats,
  loadModelCache,
  loadSettings,
  saveChats,
  saveModelCache,
  saveSettings,
  scheduleSaveChats,
  uid,
} from '../lib/storage';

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
  updateAvailable: boolean;
  applyUpdate: (() => void) | null;

  setSettings: (patch: Partial<Settings>) => void;
  setSidebarOpen: (v: boolean) => void;
  setSettingsOpen: (v: boolean) => void;
  setModels: (models: ORModel[]) => void;
  setModelsLoading: (v: boolean) => void;
  setModelsError: (e: string | null) => void;
  setUpdateAvailable: (available: boolean, apply?: (() => void) | null) => void;

  newChat: () => string;
  selectChat: (id: string) => void;
  deleteChat: (id: string) => void;
  deleteAllChats: () => void;
  renameChat: (id: string, title: string) => void;
  addMessage: (chatId: string, msg: Message) => void;
  updateMessage: (chatId: string, msgId: string, patch: Partial<Message>) => void;
  truncateFrom: (chatId: string, msgId: string) => void;
  setStreaming: (v: boolean, msgId?: string | null) => void;
  getCurrentChat: () => Chat | null;
}

const initialChats = loadChats();

export const useStore = create<AppState>((set, get) => ({
  settings: loadSettings(),
  chats: initialChats,
  currentChatId: initialChats[0]?.id ?? null,
  isStreaming: false,
  streamingMessageId: null,
  models: loadModelCache(),
  modelsLoading: false,
  modelsError: null,
  sidebarOpen: false,
  settingsOpen: false,
  updateAvailable: false,
  applyUpdate: null,

  setSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    set({ settings: next });
  },
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  setSettingsOpen: (v) => set({ settingsOpen: v }),
  setModels: (models) => {
    saveModelCache(models);
    set({ models });
  },
  setModelsLoading: (v) => set({ modelsLoading: v }),
  setModelsError: (e) => set({ modelsError: e }),
  setUpdateAvailable: (available, apply = null) => set({ updateAvailable: available, applyUpdate: apply }),

  newChat: () => {
    const current = get().chats.find((c) => c.id === get().currentChatId);
    if (current && current.messages.length === 0) {
      set({ sidebarOpen: false });
      return current.id;
    }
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
  deleteAllChats: () => {
    saveChats([]);
    set({ chats: [], currentChatId: null, sidebarOpen: false });
  },
  renameChat: (id, title) => {
    const clean = title.trim();
    if (!clean) return;
    const chats = get().chats.map((c) => (c.id === id ? { ...c, title: clean.slice(0, 80), updatedAt: Date.now() } : c));
    saveChats(chats);
    set({ chats });
  },
  addMessage: (chatId, msg) => {
    const chats = get().chats.map((c) => {
      if (c.id !== chatId) return c;
      const messages = [...c.messages, msg];
      let title = c.title;
      if (title === 'Yeni sohbet' && msg.role === 'user') {
        title = msg.content.replace(/\s+/g, ' ').trim().slice(0, 42) + (msg.content.length > 42 ? '…' : '');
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
    scheduleSaveChats(chats);
    set({ chats });
  },
  truncateFrom: (chatId, msgId) => {
    const chats = get().chats.map((c) => {
      if (c.id !== chatId) return c;
      const idx = c.messages.findIndex((m) => m.id === msgId);
      if (idx < 0) return c;
      return { ...c, messages: c.messages.slice(0, idx), updatedAt: Date.now() };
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
