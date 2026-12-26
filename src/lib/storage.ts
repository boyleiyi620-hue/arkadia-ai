import type { Chat, ORModel, Settings } from './types';

const SETTINGS_KEY = 'arkadia:settings';
const CHATS_KEY = 'arkadia:chats';
const MODELS_CACHE_KEY = 'arkadia:models-cache';
const MODEL_FLAGS_KEY = 'arkadia:model-flags';
const RATE_LIMIT_KEY = 'arkadia:model-ratelimits';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: '',
  soundEnabled: true,
  showThinking: true,
  voiceEnabled: true,
  readAloud: false,
};

function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    // Eski sürümlerdeki systemPrompt gibi alanlar bilinçli olarak okunmaz.
    return {
      apiKey: safeString(parsed.apiKey),
      model: safeString(parsed.model),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
      showThinking: typeof parsed.showThinking === 'boolean' ? parsed.showThinking : DEFAULT_SETTINGS.showThinking,
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : DEFAULT_SETTINGS.voiceEnabled,
      readAloud: typeof parsed.readAloud === 'boolean' ? parsed.readAloud : DEFAULT_SETTINGS.readAloud,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      apiKey: s.apiKey,
      model: s.model,
      soundEnabled: s.soundEnabled,
      showThinking: s.showThinking,
      voiceEnabled: s.voiceEnabled,
      readAloud: s.readAloud,
    }),
  );
}

export function loadChats(): Chat[] {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Chat[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

let saveTimer: number | null = null;
let pendingChats: Chat[] | null = null;

export function saveChats(chats: Chat[]) {
  pendingChats = null;
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
  } catch {
    // Depolama doluysa uygulamayı çökertmeden devam et.
  }
}

/** Streaming sırasında her token'da diske yazmamak için gecikmeli kayıt. */
export function scheduleSaveChats(chats: Chat[], delay = 450) {
  pendingChats = chats;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    if (pendingChats) saveChats(pendingChats);
  }, delay);
}

export function flushChats() {
  if (pendingChats) saveChats(pendingChats);
}

export function loadModelCache(): ORModel[] {
  try {
    const raw = localStorage.getItem(MODELS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ORModel[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string');
  } catch {
    return [];
  }
}

export function saveModelCache(models: ORModel[]) {
  try {
    // Sadece gerekli alanları sakla; cache şişmesin.
    const slim = models.map((m) => ({
      id: m.id,
      name: m.name,
      context_length: m.context_length,
      description: m.description,
      pricing: m.pricing,
      supported_parameters: m.supported_parameters,
    }));
    localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify(slim));
  } catch {
    // yoksay
  }
}

/** Bir modelin bu oturumda araç çağrısı reddedip reddetmediğini kısa süreli hatırlar. */
const MODEL_FLAG_TTL = 6 * 60 * 60 * 1000;

export function isModelToolsBroken(modelId: string): boolean {
  try {
    const raw = localStorage.getItem(MODEL_FLAGS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const at = parsed[modelId];
    return typeof at === 'number' && Date.now() - at < MODEL_FLAG_TTL;
  } catch {
    return false;
  }
}

export function markModelToolsBroken(modelId: string): void {
  try {
    const raw = localStorage.getItem(MODEL_FLAGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    parsed[modelId] = Date.now();
    // Eski kayıtları temizle.
    for (const [k, at] of Object.entries(parsed)) {
      if (typeof at !== 'number' || Date.now() - at >= MODEL_FLAG_TTL) delete parsed[k];
    }
    localStorage.setItem(MODEL_FLAGS_KEY, JSON.stringify(parsed));
  } catch {
    // yoksay
  }
}

/** Üst akış (upstream) tarafından geçici olarak kısıtlanan modelleri kısa süre hatırlar. */
const RATE_LIMIT_TTL = 2 * 60 * 1000;

export function isModelRateLimited(modelId: string): boolean {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const at = parsed[modelId];
    return typeof at === 'number' && Date.now() - at < RATE_LIMIT_TTL;
  } catch {
    return false;
  }
}

export function markModelRateLimited(modelId: string): void {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    parsed[modelId] = Date.now();
    for (const [k, at] of Object.entries(parsed)) {
      if (typeof at !== 'number' || Date.now() - at >= RATE_LIMIT_TTL) delete parsed[k];
    }
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(parsed));
  } catch {
    // yoksay
  }
}

export function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}
