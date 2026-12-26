import type { Attachment, Message, ORModel } from './types';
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
 * - Fiyatı bilinmeyen veya herhangi bir kalemi sıfırdan büyük olan model asla kabul edilmez.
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

export interface OutToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface HistoryMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OutToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolRunOutcome {
  content: string;
  attachment?: Attachment;
  error?: boolean;
}

export interface StreamCallbacks {
  onToken: (delta: string) => void;
  onReasoning: (delta: string) => void;
  onDone: (full: { content: string; reasoning: string; attachments: Attachment[] }) => void;
  onToolCalls?: (calls: OutToolCall[]) => void;
  onToolResult?: (call: OutToolCall) => Promise<ToolRunOutcome>;
}

interface Delta {
  content?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  reasoning_details?: Array<{ text?: string; summary?: string }> | null;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }> | null;
}

interface CompletionChunk {
  choices?: Array<{
    delta?: Delta;
    finish_reason?: string | null;
  }>;
  error?: { message?: string; code?: number };
}

function reasoningFromDelta(delta: Delta): string {
  if (typeof delta.reasoning === 'string' && delta.reasoning) return delta.reasoning;
  if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) return delta.reasoning_content;
  if (Array.isArray(delta.reasoning_details)) {
    return delta.reasoning_details.map((d) => d.text ?? d.summary ?? '').join('');
  }
  return '';
}

async function requestCompletion(opts: {
  apiKey: string;
  model: string;
  messages: HistoryMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
}): Promise<Response> {
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    stream: true,
    include_reasoning: true,
    temperature: 0.7,
  };
  if (opts.tools && opts.tools.length > 0) body.tools = opts.tools;

  const requestInit: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${opts.apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'Arkadia',
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  };

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    res = await fetch(`${BASE}/chat/completions`, requestInit);
    if (res.status === 429 && attempt === 0) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 6) * 1000 : 1800;
      await delay(waitMs, opts.signal);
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
  return res;
}

/**
 * Tek bir SSE yanıtını okur; metin, düşünce ve parçalanmış tool_calls verisini toplar.
 */
async function readCompletion(
  res: Response,
  callbacks: StreamCallbacks,
): Promise<{ content: string; reasoning: string; toolCalls: OutToolCall[] }> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error('Yanıt akışı okunamadı.');
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let reasoning = '';
  const calls = new Map<number, OutToolCall>();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || t.startsWith(':') || !t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      let json: CompletionChunk;
      try {
        json = JSON.parse(payload) as CompletionChunk;
      } catch {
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
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          const cur = calls.get(idx) ?? { id: '', name: '', arguments: '' };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.arguments += tc.function.arguments;
          calls.set(idx, cur);
        }
      }
    }
  }

  const toolCalls = [...calls.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => ({ ...v, id: v.id || `call_${Math.random().toString(36).slice(2)}` }))
    .filter((v) => v.name);

  return { content, reasoning, toolCalls };
}

const MAX_TOOL_ROUNDS = 4;

export async function streamChat(opts: {
  apiKey: string;
  model: string;
  messages: HistoryMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
  /** Yanıt durdurulduğunda kısmen üretilen araç sonuçlarını da iletir. */
}): Promise<void> {
  const { apiKey, model, signal, callbacks } = opts;
  if (!model) throw new Error('Model seçilmedi. Ayarlar\'dan bir model seçin.');
  if (!allowedModelIds.has(model)) {
    throw new Error('Seçilen model kullanılamıyor. Ayarlar\'dan farklı bir model seçin.');
  }
  if (!apiKey.trim()) throw new Error('API anahtarı gerekli.');

  const messages: HistoryMessage[] = opts.messages.map((m) => ({ ...m }));
  const tools = opts.tools ?? [];
  const attachments: Attachment[] = [];
  let reasoning = '';

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const roundTools = round < MAX_TOOL_ROUNDS ? tools : [];
    const res = await requestCompletion({
      apiKey,
      model,
      messages,
      tools: roundTools,
      signal,
    });
    const out = await readCompletion(res, callbacks);
    reasoning += out.reasoning;

    if (out.toolCalls.length === 0 || !callbacks.onToolResult) {
      callbacks.onDone({ content: out.content, reasoning, attachments });
      return;
    }

    callbacks.onToolCalls?.(out.toolCalls);
    messages.push({
      role: 'assistant',
      content: out.content || null,
      tool_calls: out.toolCalls,
    });

    for (const call of out.toolCalls) {
      const outcome = await callbacks.onToolResult(call);
      if (outcome.attachment) attachments.push(outcome.attachment);
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.name,
        content: outcome.content.slice(0, 26_000),
      });
    }
  }

  // Güvenlik: araç döngüsü sonunda metin yanıt üretilemezse kullanıcıyı bilgilendir.
  callbacks.onDone({
    content: 'Araçlar çalıştırıldı ancak son yanıt oluşturulamadı. Lütfen tekrar deneyin.',
    reasoning,
    attachments,
  });
}

/** Eski sohbet mesajlarını (toolRuns dahil) OpenRouter geçmişine çevirir. */
export function buildHistory(messages: Message[], systemPrompt: string): HistoryMessage[] {
  const out: HistoryMessage[] = [{ role: 'system', content: systemPrompt }];
  for (const m of messages.slice(-24)) {
    if (m.error || (m.role !== 'user' && m.role !== 'assistant')) continue;
    if (m.role === 'user') {
      if (m.content.trim()) out.push({ role: 'user', content: m.content });
      continue;
    }
    const runs = m.toolRuns ?? [];
    if (runs.length > 0) {
      for (const r of runs) {
        const id = r.id.startsWith('call_') ? r.id : `call_${r.id}`;
        out.push({
          role: 'assistant',
          content: null,
          tool_calls: [{ id, name: r.name, arguments: JSON.stringify(r.args ?? {}) }],
        });
        out.push({
          role: 'tool',
          tool_call_id: id,
          name: r.name,
          content: (r.resultText ?? '').slice(0, 8_000),
        });
      }
    }
    if (m.content.trim()) out.push({ role: 'assistant', content: m.content });
  }
  return out;
}
