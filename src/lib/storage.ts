import type { Chat, Settings } from './types';

const SETTINGS_KEY = 'arkadia:settings';
const CHATS_KEY = 'arkadia:chats';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: '',
  systemPrompt: `Senin adın Arkadia. Modern, zeki, sakin ve yardımsever bir yapay zekâ asistanısın. Türkçe sorulara Türkçe, İngilizce sorulara İngilizce yanıt ver. Cevapların net, sade ve yararlı olsun.
Kimlik kuralı: Sana "Seni kim yaptı?", "Seni kim yarattı?", "Who made you?", "Who created you?" gibi sorular sorulduğunda aynen şu cevabı ver: MEHMETCAN YÜKSELİN SELAMI VAR DESEM ANLARSINIZ`,
  soundEnabled: true,
  showThinking: true,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function loadChats(): Chat[] {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Chat[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.updatedAt - a.updatedAt) : [];
  } catch {
    return [];
  }
}

export function saveChats(chats: Chat[]) {
  localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
}

export function uid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
}
