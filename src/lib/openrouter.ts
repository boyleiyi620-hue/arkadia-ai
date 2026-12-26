import type { Message, ORModel } from './types';
import { loadModelCache, saveModelCache } from './storage';

const BASE = 'https://openrouter.ai/api/v1';

/** Bu oturumda doğrulanmış, ücretsiz olduğu kesinleşmiş model kimlikleri. */
const allowedModelIds = new Set<string>();

function registerAllowedModels(models: ORModel[]) {
  for (const m of models) {
    if (isFreeModel(m)) allowedModelIds.add(m.id);
  }
}

function priceIsZero(value: string | undefined): boolean {
  if (value === undefined || value === null || value === '') return true;
  const n = Number(value);
  return Number.isFinite(n) && n === 0;
}

/**
 * Ücretsiz model tespiti (kullanıcıya gösterilmez, yalnızca iç güvenlik kuralı).
 * - Bilinen tüm fiyat alanları sıfırsa VE model kimliği ":free" ise ücretsizdir.
 * - Ya da fiyat listesi mevcutsa ve prompt/completion dahil tüm kalemler 0 ise ücretsizdir.
 * Fiyatı bilinmeyen veya herhangi bir kalemi sıfırdan büyük olan model asla kabul edilmez.
 */
export function isFreeModel(m: ORModel): boolean {
  const p = m.pricing;
  const values = p
    ? [p.prompt, p.completion, p.request, p.image, p.web_search, p.internal_reasoning]
    : [];
  const hasKnownPrices = values.some((v) => v !== undefined && v !== null && v !== '');
  const allZero = values.every(priceIsZero);
  const hasIdFreeVariant = m.id.endsWith(':free');

  if (hasKnownPrices) return allZero && hasIdFreeVariant;
  return hasIdFreeVariant;
}

/** Kullanıcıya gösterilen metinlerden "free / ücretsiz" ifadelerini ve ":free" sonekini arındırır. */
export function cleanModelText(text: string): string {
  return text
    .replace(/\(?\s*ücretsiz\s*\)?/gi, '')
    .replace(/\(?\s*\bfree\b\s*\)?/gi, '')
    .replace(/:free\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function modelDisplayName(m: Pick<ORModel, 'id' | 'name'>): string {
  const raw = (m.name && m.name.trim()) || m.id;
  return cleanModelText(raw) || cleanModelText(m.id) || 'Model';
}

/** Model kimliğinden kullanıcıya gösterilecek temiz adı üretir. */
export function modelLabelForId(modelId: string, models: ORModel[]): string {
  if (!modelId) return 'Model seçilmedi';
  const found = models.find((m) => m.id === modelId);
  if (found) return modelDisplayName(found);
  return cleanModelText(modelId);
}

export async function fetchFreeModels(apiKey?: string): Promise<ORModel[]> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetch(`${BASE}/models`, { headers });
  if (!res.ok) throw new Error(`Model listesi alınamadı (HTTP ${res.status})`);
  const data = (await res.json()) as { data?: ORModel[] };
  const models = (data.data ?? []).filter(isFreeModel);
  models.sort((a, b) => modelDisplayName(a).localeCompare(modelDisplayName(b)));
  registerAllowedModels(models);
  saveModelCache(models);
  return models;
}

export function isAllowedModel(modelId: string): boolean {
  return allowedModelIds.has(modelId);
}

export function registerCachedModels(models: ORModel[]) {
  registerAllowedModels(models);
}

/** Cache'teki modelleri de kayıtlı ücretsiz modeller olarak yükle. */
registerCachedModels(loadModelCache());

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

function friendlyError(status: number, detail: string): string {
  switch (status) {
    case 401:
    case 403:
      return 'API anahtarı geçersiz veya yetkisiz. Ayarlar\'dan anahtarı kontrol edin.';
    case 402:
      return 'Bu model şu anda kullanılamıyor. Ayarlar\'dan başka bir model seçin.';
    case 404:
      return 'Model bulunamadı veya artık kullanılamıyor. Ayarlar\'dan başka bir model seçin.';
    case 429:
      return 'Çok fazla istek gönderildi. Kısa bir süre bekleyip tekrar deneyin.';
    default:
      if (status >= 500) return 'Sunucu geçici olarak yanıt vermiyor. Biraz sonra tekrar deneyin.';
      return `İstek başarısız oldu (${status})${detail ? `: ${detail}` : ''}`;
  }
}

export interface StreamCallbacks {
  onToken: (delta: string) => void;
  onReasoning: (delta: string) => void;
  onDone: (full: { content: string; reasoning: string }) => void;
}

interface Delta {
  content?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  reasoning_details?: Array<{ text?: string; summary?: string }> | null;
}

function reasoningFromDelta(delta: Delta): string {
  if (typeof delta.reasoning === 'string' && delta.reasoning) return delta.reasoning;
  if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) return delta.reasoning_content;
  if (Array.isArray(delta.reasoning_details)) {
    return delta.reasoning_details
      .map((d) => d.text ?? d.summary ?? '')
      .join('');
  }
  return '';
}

export async function streamChat(opts: {
  apiKey: string;
  model: string;
  messages: Pick<Message, 'role' | 'content'>[];
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  const { apiKey, model, messages, signal, callbacks } = opts;

  if (!model) throw new Error('Model seçilmedi. Ayarlar\'dan bir model seçin.');
  // İstemci tarafı son güvenlik katmanı: yalnızca doğrulanmış modeller istek atabilir.
  if (!allowedModelIds.has(model)) {
    throw new Error('Seçilen model kullanılamıyor. Ayarlar\'dan farklı bir model seçin.');
  }
  if (!apiKey.trim()) throw new Error('API anahtarı gerekli.');

  const body = {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    stream: true,
    include_reasoning: true,
    temperature: 0.7,
  };

  const requestInit: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'Arkadia',
    },
    body: JSON.stringify(body),
    signal,
  };

  // 429 için kısa bir bekleme ile tek deneme daha.
  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    res = await fetch(`${BASE}/chat/completions`, requestInit);
    if (res.status === 429 && attempt === 0) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 6) * 1000 : 1800;
      await delay(waitMs, signal);
      continue;
    }
    break;
  }

  if (!res) throw new Error('Yanıt alınamadı.');
  if (!res.ok) {
    let detail = '';
    try {
      const j = (await res.json()) as { error?: { message?: string } };
      detail = j?.error?.message ?? '';
    } catch {
      detail = (await res.text().catch(() => '')).slice(0, 240);
    }
    throw new Error(friendlyError(res.status, detail));
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Yanıt akışı okunamadı.');
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let reasoning = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || t.startsWith(':')) continue;
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      let json: { choices?: Array<{ delta?: Delta }>; error?: { message?: string; code?: number } };
      try {
        json = JSON.parse(payload) as typeof json;
      } catch {
        // Parçalanmış JSON satırı olabilir; sonraki satırda tekrar denenir.
        continue;
      }
      if (json.error?.message) {
        throw new Error(friendlyError(json.error.code ?? 500, json.error.message));
      }
      const delta = json.choices?.[0]?.delta;
      if (!delta) continue;

      const r = reasoningFromDelta(delta);
      if (r) {
        reasoning += r;
        callbacks.onReasoning(r);
      }
      const c = delta.content ?? '';
      if (c) {
        content += c;
        callbacks.onToken(c);
      }
    }
  }

  callbacks.onDone({ content, reasoning });
}
