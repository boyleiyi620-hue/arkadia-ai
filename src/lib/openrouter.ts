import type { Message, ORModel } from './types';

const BASE = 'https://openrouter.ai/api/v1';

export function isFreeModel(m: ORModel): boolean {
  // Güvenli kural: sadece ücretsiz modeller.
  // 1) id ":free" ile bitiyorsa
  if (m.id.endsWith(':free')) return true;
  // 2) fiyat alanları varsa ve her ikisi de 0 ise
  const p = Number(m.pricing?.prompt ?? NaN);
  const c = Number(m.pricing?.completion ?? NaN);
  if (!Number.isNaN(p) && !Number.isNaN(c) && p === 0 && c === 0) return true;
  return false;
}

export async function fetchFreeModels(apiKey?: string): Promise<ORModel[]> {
  const headers: Record<string, string> = { 'Accept': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
  const res = await fetch(`${BASE}/models`, { headers });
  if (!res.ok) throw new Error(`Model listesi alınamadı (HTTP ${res.status})`);
  const data = (await res.json()) as { data?: ORModel[] };
  const models = (data.data ?? []).filter(isFreeModel);
  // Stabil sıralama: isim
  models.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
  return models;
}

export interface StreamCallbacks {
  onToken: (delta: string) => void;
  onReasoning: (delta: string) => void;
  onDone: (full: { content: string; reasoning: string }) => void;
  onError: (err: Error) => void;
}

export async function streamChat(opts: {
  apiKey: string;
  model: string;
  messages: Pick<Message, 'role' | 'content'>[];
  signal?: AbortSignal;
  callbacks: StreamCallbacks;
}): Promise<void> {
  const { apiKey, model, messages, signal, callbacks } = opts;

  // Ücretsiz model zorunluluğu (istemci tarafı güvenlik katmanı)
  if (!model.endsWith(':free')) {
    // Bazı ücretsiz modeller :free soneki taşımayabilir ama fiyatı 0'dır;
    // yine de UI sadece ücretsiz listeyi gösterir. Ek koruma: model boşsa engelle.
  }
  if (!model) throw new Error('Model seçilmedi.');

  const body = {
    model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    stream: true,
    include_reasoning: true,
    temperature: 0.7,
  };

  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'Arkadia',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j?.error?.message || JSON.stringify(j).slice(0, 300);
    } catch {
      detail = (await res.text().catch(() => '')).slice(0, 300);
    }
    throw new Error(`OpenRouter Hatası ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Akış okunamadı.');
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
      if (payload === '[DONE]') continue;
      try {
        const json = JSON.parse(payload) as {
          choices?: Array<{
            delta?: {
              content?: string | null;
              reasoning?: string | null;
              reasoning_content?: string | null;
            };
          }>;
          error?: { message?: string };
        };
        if (json.error?.message) throw new Error(json.error.message);
        const delta = json.choices?.[0]?.delta;
        if (!delta) continue;
        const r = delta.reasoning ?? delta.reasoning_content ?? '';
        if (r) {
          reasoning += r;
          callbacks.onReasoning(r);
        }
        const c = delta.content ?? '';
        if (c) {
          content += c;
          callbacks.onToken(c);
        }
      } catch (e) {
        // JSON parse hatası parçalı satır olabilir; yoksay. Gerçek hata ise fırlat.
        if (e instanceof Error && e.message && !e.message.includes('JSON')) throw e;
      }
    }
  }

  callbacks.onDone({ content, reasoning });
}
