import type { Attachment, Message, ORModel } from './types';
import {
  isModelRateLimited,
  isModelToolsBroken,
  loadModelCache,
  markModelRateLimited,
  markModelToolsBroken,
  saveModelCache,
} from './storage';

/** Sağlayıcı araç şemasını reddettiğinde denenecek çekirdek araç alt kümesi. */
const CORE_TOOL_NAMES = new Set([
  'search_academic_papers',
  'search_arxiv',
  'search_pubmed',
  'get_academic_paper',
  'read_paper_fulltext',
  'wikipedia_lookup',
  'read_web_page',
  'create_pdf_document',
  'create_presentation_pptx',
]);

const BASE = 'https://openrouter.ai/api/v1';

/** Bu oturumda doğrulanmış, ücretsiz olduğu kesinleşmiş model kimlikleri. */
const allowedModelIds = new Set<string>();
/** Modelin desteklediği parametreler (OpenRouter /models yanıtından). */
const modelCapabilities = new Map<string, string[]>();

function registerAllowedModels(models: ORModel[]) {
  for (const m of models) {
    if (!isFreeModel(m)) continue;
    allowedModelIds.add(m.id);
    if (Array.isArray(m.supported_parameters)) {
      modelCapabilities.set(m.id, m.supported_parameters);
    }
  }
}

function modelSupports(modelId: string, param: string): boolean {
  const caps = modelCapabilities.get(modelId);
  // Parametre listesi bilinmiyorsa kısıtlama yapma; eski davranış korunur.
  return !caps || caps.includes(param);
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
  registerAllowedModels(models);
  // Araç çağrısını desteklemeyen modeller en alta; kalanlar ada göre sıralı.
  models.sort((a, b) => {
    const at = modelSupports(a.id, 'tools') ? 0 : 1;
    const bt = modelSupports(b.id, 'tools') ? 0 : 1;
    if (at !== bt) return at - bt;
    return modelDisplayName(a).localeCompare(modelDisplayName(b));
  });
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

/** HTTP durumunu taşıyan hata; üst katman model değiştirme kararı verebilir. */
export class OpenRouterError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'OpenRouterError';
    this.status = status;
  }
}

function apiError(status: number, detail: string): OpenRouterError {
  return new OpenRouterError(status, friendlyError(status, detail));
}

function cleanDetail(detail: string, max = 240): string {
  return detail
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function friendlyError(status: number, detail: string): string {
  const d = cleanDetail(detail, 360);
  const extra = d ? ` (${d})` : '';
  switch (status) {
    case 401:
    case 403:
      return `OpenRouter API anahtarı geçersiz veya yetkisiz. Ayarlar'dan "sk-or-" ile başlayan anahtarınızı kontrol edin.${extra}`;
    case 402:
      return `Bu model şu anda kullanılamıyor veya bakiye gerektiriyor. Ayarlar'dan başka bir model seçin.${extra}`;
    case 404:
      return `Model bulunamadı veya artık kullanılamıyor. Ayarlar'dan başka bir model seçin.${extra}`;
    case 429:
      if (/rate-limited upstream|upstream_provider_shared_pool/i.test(d)) {
        return `Bu modelin sağlayıcısı şu anda dolu (sizin kotanız değil). Yaklaşık 1-2 dakika bekleyin ya da başka bir model seçin; uygulama otomatik olarak başka bir ücretsiz modele geçiyor.${extra}`;
      }
      if (/free-models-per-day/i.test(d)) {
        return 'Ücretsiz model günlük kotası doldu. 00:00 UTC (Türkiye saatiyle 03:00) sıfırlanır veya Ayarlar > API Anahtarı bölümüne kendi OpenRouter anahtarınızı ekleyin.';
      }
      return `Ücretsiz modeller dakikada en fazla 20 istek kabul eder. 1 dakika bekleyip tekrar deneyin (günlük kota 00:00 UTC'de sıfırlanır).${extra}`;
    default:
      if (status >= 500) return `Sağlayıcı geçici olarak yanıt vermiyor. Biraz sonra tekrar deneyin.${extra}`;
      return `İstek başarısız oldu (${status})${d ? `: ${d}` : ''}`;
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
  /** Başka bir modelle yeniden denemeden önce kısmi yanıtı temizler. */
  onReset?: () => void;
  /** Araç desteklemeyen model nedeniyle farklı bir modele geçildiğinde çağrılır. */
  onModelFallback?: (from: string, to: string, reason: string) => void;
  /** Hiçbir aday araçları kabul etmediğinde, araçsız yanıt üretildiğinde çağrılır. */
  onFallback?: (message: string) => void;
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
  error?: { message?: string; code?: number; metadata?: { raw?: string } };
}

function reasoningFromDelta(delta: Delta): string {
  if (typeof delta.reasoning === 'string' && delta.reasoning) return delta.reasoning;
  if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) return delta.reasoning_content;
  if (Array.isArray(delta.reasoning_details)) {
    return delta.reasoning_details.map((d) => d.text ?? d.summary ?? '').join('');
  }
  return '';
}

async function responseDetail(res: Response): Promise<string> {
  const raw = await res.text().catch(() => '');
  try {
    const j = JSON.parse(raw) as {
      error?: { message?: string; metadata?: { raw?: string; provider_name?: string } };
    };
    const msg = cleanDetail(j?.error?.message ?? '', 120);
    const upstream = cleanDetail(j?.error?.metadata?.raw ?? '', 200);
    const parts = [msg, upstream && upstream !== msg ? upstream : ''].filter(Boolean);
    return parts.join(' · ') || raw.slice(0, 240);
  } catch {
    return raw.slice(0, 240);
  }
}

function isRateLimitDetail(detail: string): boolean {
  return /rate-limited upstream|upstream_provider_shared_pool|free-models-per-(min|day)|rate limit exceeded/i.test(detail);
}

/** Sunucunun verdiği bekleme süresini (ms) döndürür; yoksa null. */
function retryDelayMs(res: Response): number | null {
  const ra = Number(res.headers.get('retry-after'));
  if (Number.isFinite(ra) && ra > 0) return Math.min(ra, 60) * 1000;
  const resetRaw = Number(res.headers.get('x-ratelimit-reset'));
  if (Number.isFinite(resetRaw) && resetRaw > 0) {
    const resetMs = resetRaw < 1e12 ? resetRaw * 1000 : resetRaw;
    const wait = resetMs - Date.now();
    if (wait > 0) return Math.min(wait, 60_000);
  }
  return null;
}

interface LadderStep {
  tools: 'all' | 'core' | 'none';
  optional: boolean;
}

interface CompletionResult {
  res: Response;
  degradedTools: boolean;
  degradedParams: boolean;
}

async function requestCompletion(opts: {
  apiKey: string;
  model: string;
  messages: HistoryMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
}): Promise<CompletionResult> {
  const tools = opts.tools ?? [];
  const wantsTools = tools.length > 0 && modelSupports(opts.model, 'tools') && !isModelToolsBroken(opts.model);
  // "Provider returned error" çoğu ücretsiz sağlayıcıda araç şeması veya
  // isteğe bağlı parametreler yüzünden oluşur; kademeli olarak sadeleştirerek dene.
  const steps: LadderStep[] = wantsTools
    ? [
        { tools: 'all', optional: true },
        { tools: 'core', optional: true },
        { tools: 'core', optional: false },
        { tools: 'none', optional: false },
      ]
    : [
        { tools: 'none', optional: true },
        { tools: 'none', optional: false },
      ];

  const makeBody = (step: LadderStep): Record<string, unknown> => {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages: opts.messages,
      stream: true,
    };
    if (step.optional && modelSupports(opts.model, 'include_reasoning')) body.include_reasoning = true;
    if (step.optional && modelSupports(opts.model, 'temperature')) body.temperature = 0.7;
    if (step.tools !== 'none' && modelSupports(opts.model, 'tools')) {
      const list =
        step.tools === 'core'
          ? tools.filter((t) =>
              CORE_TOOL_NAMES.has((t as { function?: { name?: string } })?.function?.name ?? ''),
            )
          : tools;
      if (list.length > 0) body.tools = list;
    }
    return body;
  };

  const requestInit: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${opts.apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'Arkadia',
    },
    signal: opts.signal,
  };

  let stepIdx = 0;
  let transientRetries = 0;
  let lastStatus = 0;
  let lastDetail = '';

  for (let guard = 0; guard < 8; guard++) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const step = steps[stepIdx];
    const res = await fetch(`${BASE}/chat/completions`, {
      ...requestInit,
      body: JSON.stringify(makeBody(step)),
    });
    if (res.ok) {
      return {
        res,
        degradedTools: wantsTools && step.tools === 'none',
        degradedParams: !step.optional,
      };
    }

    const detail = await responseDetail(res);
    lastStatus = res.status;
    lastDetail = detail;
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    if (res.status === 429) {
      // OpenRouter'ın kendi dakikalık kotasıysa sıfırlanma anına kadar bekle.
      if (transientRetries < 1 && !/rate-limited upstream/i.test(detail)) {
        transientRetries++;
        await delay(retryDelayMs(res) ?? 15_000, opts.signal);
        continue;
      }
      // Sağlayıcı kısıtıysa aynı modeli yeniden dövme; üst katman başka modele geçsin.
      throw apiError(429, detail);
    }
    // Bazı sağlayıcılar üst akış kısıtını 400 içinde "Provider returned error" olarak döndürür.
    // Araç/parametre basamaklarını tüketmeden doğrudan model değişimine bırak.
    if ((res.status === 400 || res.status === 422) && isRateLimitDetail(detail)) {
      throw apiError(429, detail);
    }
    // Ücretsiz modellerde sağlayıcı geçici 502/503 döndürebilir; kısa bekleyip dene.
    if (res.status >= 502 && res.status <= 504 && transientRetries < 2) {
      transientRetries++;
      await delay(900, opts.signal);
      continue;
    }
    if ((res.status === 400 || res.status === 422) && stepIdx < steps.length - 1) {
      stepIdx++;
      continue;
    }
    throw apiError(res.status, detail);
  }
  throw apiError(lastStatus || 500, lastDetail);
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
        const msg = json.error.message;
        const raw = json.error.metadata?.raw;
        const detail = raw && raw !== msg ? `${msg} · ${cleanDetail(raw, 200)}` : msg;
        const code = isRateLimitDetail(detail) ? 429 : (json.error.code ?? 500);
        throw apiError(code, detail);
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
const MAX_MODEL_FALLBACKS = 3;

/** Araç destekli ücretsiz modelleri önce deneyecek şekilde aday sırası üretir. */
function modelCandidates(current: string): string[] {
  const penalty = (id: string) => (isModelRateLimited(id) ? 2 : isModelToolsBroken(id) ? 1 : 0);
  const others = [...allowedModelIds]
    .filter((id) => id !== current && modelSupports(id, 'tools'))
    .sort((a, b) => {
      const pa = penalty(a);
      const pb = penalty(b);
      if (pa !== pb) return pa - pb;
      const score = (id: string) =>
        /^google\/gemma-4-(31b|26b)-it:free$/.test(id) ? 0 : /gemma|nemotron-3\.5/i.test(id) ? 1 : 2;
      return score(a) - score(b) || a.localeCompare(b);
    })
    .filter((id) => penalty(id) === 0);
  // Kısıtlı/araç reddeden modeller en sona; böylece araştırma yeniden çalışır.
  return penalty(current) > 0
    ? [...others.slice(0, MAX_MODEL_FALLBACKS), current]
    : [current, ...others.slice(0, MAX_MODEL_FALLBACKS)];
}

export async function streamChat(opts: {
  apiKey: string;
  model: string;
  messages: HistoryMessage[];
  tools?: unknown[];
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
  /** Yanıt durdurulduğunda kısmen üretilen araç sonuçlarını da iletir. */
}): Promise<void> {
  let model = opts.model;
  const { apiKey, signal, callbacks } = opts;
  if (!model) throw new Error('Model seçilmedi. Ayarlar\'dan bir model seçin.');
  if (!allowedModelIds.has(model)) {
    throw new Error('Seçilen model kullanılamıyor. Ayarlar\'dan farklı bir model seçin.');
  }
  if (!apiKey.trim()) throw new Error('API anahtarı gerekli.');

  const baseMessages: HistoryMessage[] = opts.messages.map((m) => ({ ...m }));
  const tools = opts.tools ?? [];
  const candidates = modelCandidates(model);

  async function runWithModel(modelId: string): Promise<void> {
    const messages: HistoryMessage[] = baseMessages.map((m) => ({ ...m }));
    const attachments: Attachment[] = [];
    let reasoning = '';
    let fullContent = '';
    let fallbackNotified = false;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const roundTools = round < MAX_TOOL_ROUNDS ? tools : [];
      const { res, degradedTools } = await requestCompletion({
        apiKey,
        model: modelId,
        messages,
        tools: roundTools,
        signal,
      });
      if (degradedTools && !fallbackNotified && roundTools.length > 0) {
        fallbackNotified = true;
        markModelToolsBroken(modelId);
        callbacks.onFallback?.(
          'Bu model araç çağrısını kabul etmediği için araştırma/PDF araçları devre dışı kaldı ve normal yanıt üretildi. ' +
            'Akademik araştırma ve PDF için Ayarlar > Model bölümünden araç destekli başka bir model seçin.',
        );
      }
      const out = await readCompletion(res, callbacks);
      reasoning += out.reasoning;
      fullContent += out.content;

      if (out.toolCalls.length === 0 || !callbacks.onToolResult) {
        callbacks.onDone({ content: fullContent || out.content, reasoning, attachments });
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
      content: fullContent || 'Araçlar çalıştırıldı ancak son yanıt oluşturulamadı. Lütfen tekrar deneyin.',
      reasoning,
      attachments,
    });
  }

  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    model = candidate;
    if (i > 0) {
      callbacks.onReset?.();
      const prev = candidates[i - 1];
      if (lastError instanceof OpenRouterError && lastError.status === 429) markModelRateLimited(prev);
      else markModelToolsBroken(prev);
    }
    try {
      await runWithModel(candidate);
      if (i > 0) {
        callbacks.onModelFallback?.(candidates[0], candidate, cleanDetail((lastError as Error)?.message ?? '', 140));
      }
      return;
    } catch (err) {
      lastError = err;
      const isRetryableModelError =
        err instanceof OpenRouterError &&
        (err.status === 400 || err.status === 422 || err.status === 404 || err.status === 429);
      if (!isRetryableModelError || i === candidates.length - 1) throw err;
    }
  }
  throw lastError;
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
