import type { Attachment } from './types';
import { uid } from './storage';

/** Tamamı ücretsiz, anahtarsız ve yalnızca okuma / belge üretimi yapan MCP sunucuları. */
export const MCP_SERVERS = [
  { key: 'paper', label: 'Akademik Arama (arXiv · Semantic Scholar · OpenAlex · PubMed)', short: 'Akademik Arama', tools: 41 },
  { key: 'stremit', label: 'Araştırma Kütüphanesi (arXiv · PubMed · OpenAlex · S2)', short: 'Araştırma', tools: 5 },
  { key: 'cutgpt', label: 'Kaynak Doğrulama & Ansiklopedi', short: 'Doğrulama', tools: 14 },
  { key: 'md2pdf', label: 'PDF Üretici (A4, Türkçe destekli)', short: 'PDF', tools: 3 },
  { key: 'mdtopdf', label: 'Yedek PDF Üretici (indirme bağlantısı)', short: 'PDF Yedek', tools: 1 },
  { key: 'bulletpoint', label: 'Sunum Üretici (Markdown → .pptx)', short: 'Sunum', tools: 3 },
] as const;

export type McpServerKey = (typeof MCP_SERVERS)[number]['key'];

const DIRECT_URLS: Record<McpServerKey, string> = {
  paper: 'https://latex-tools.online/mcp',
  stremit: 'https://stremit.io/mcp/research',
  cutgpt: 'https://mcp.cutgpt.app/mcp',
  md2pdf: 'https://md2pdf.free/mcp',
  mdtopdf: 'https://mdtopdf.tigzig.com/mcp',
  bulletpoint: 'https://bulletpoint.dev/api/mcp',
};

/** Yalnızca tarayıcıdan doğrudan CORS ile erişilebilenler (yerel geliştirme yedeği). */
const DIRECT_CORS = new Set<McpServerKey>(['stremit', 'mdtopdf', 'bulletpoint']);

interface RpcResult {
  content?: Array<{ type?: string; text?: string; resource?: { mimeType?: string; blob?: string; uri?: string } }>;
  isError?: boolean;
  [key: string]: unknown;
}

interface RpcResponse {
  result?: RpcResult;
  error?: { message?: string; code?: number };
}

const sessions = new Map<McpServerKey, string | null>();
const initialized = new Set<McpServerKey>();

function parseRpcPayload(raw: string): RpcResponse | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.startsWith('{')) {
    try {
      return JSON.parse(text) as RpcResponse;
    } catch {
      return null;
    }
  }
  // SSE (text/event-stream): son geçerli "data:" mesajını al.
  let last: RpcResponse | null = null;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('data:')) continue;
    try {
      last = JSON.parse(t.slice(5).trim()) as RpcResponse;
    } catch {
      // parçalı satır
    }
  }
  return last;
}

async function rpc(server: McpServerKey, body: unknown, signal?: AbortSignal): Promise<RpcResponse> {
  const sid = sessions.get(server) ?? undefined;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-03-26',
  };
  if (sid) headers['Mcp-Session-Id'] = sid;

  async function send(url: string, targetBody: unknown): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(targetBody),
      signal,
      cache: 'no-store',
    });
  }

  let res: Response | null = null;
  try {
    res = await send('/api/mcp', { server, body, sessionId: sid });
    // Yerel statik önizlemede Edge Function yoksa doğrudan CORS'lu uç noktaya düş.
    const proxyMissing =
      res.status === 404 ||
      res.status === 501 ||
      (res.status >= 400 && (res.headers.get('content-type') || '').includes('text/html'));
    if (proxyMissing && DIRECT_CORS.has(server)) {
      res = await send(DIRECT_URLS[server], body);
    }
  } catch (e) {
    if (DIRECT_CORS.has(server)) {
      res = await send(DIRECT_URLS[server], body);
    } else {
      throw e;
    }
  }
  if (!res) throw new Error('MCP sunucusuna ulaşılamadı.');
  const newSid = res.headers.get('mcp-session-id');
  if (newSid) sessions.set(server, newSid);
  const raw = await res.text();
  if (!res.ok) {
    let detail = raw.slice(0, 220);
    try {
      const j = JSON.parse(raw) as { error?: string };
      if (j.error) detail = j.error;
    } catch {
      // metin hata
    }
    throw new Error(`MCP bağlantı hatası (${res.status}): ${detail}`);
  }
  const parsed = parseRpcPayload(raw);
  if (!parsed) throw new Error('MCP sunucusundan okunabilir yanıt gelmedi.');
  if (parsed.error?.message) throw new Error(parsed.error.message);
  return parsed;
}

async function ensureInit(server: McpServerKey, signal?: AbortSignal): Promise<void> {
  if (initialized.has(server)) return;
  await rpc(
    server,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'arkadia', version: '2.0' },
      },
    },
    signal,
  );
  initialized.add(server);
}

export async function checkMcpServers(): Promise<Record<string, boolean>> {
  const entries = await Promise.all(
    MCP_SERVERS.map(async (s) => {
      try {
        await ensureInit(s.key);
        return [s.key, true] as const;
      } catch {
        return [s.key, false] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

function contentText(result: RpcResult | undefined): string {
  if (!result || !Array.isArray(result.content)) return '';
  return result.content
    .map((c) => (c.type === 'text' && typeof c.text === 'string' ? c.text : ''))
    .filter(Boolean)
    .join('\n');
}

function firstBlob(result: RpcResult | undefined, mime: string): string | null {
  if (!result || !Array.isArray(result.content)) return null;
  for (const c of result.content) {
    if (c.type === 'resource' && c.resource?.blob && (c.resource.mimeType || '').includes(mime)) {
      return c.resource.blob;
    }
  }
  return null;
}

export async function mcpCallTool(
  server: McpServerKey,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ text: string; result?: RpcResult }> {
  await ensureInit(server, signal);
  let resp: RpcResponse;
  try {
    resp = await rpc(server, { jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name, arguments: args } }, signal);
  } catch (e) {
    // Oturum süresi dolmuşsa yeniden başlat ve tek kez dene.
    if (String(e).includes('session') || String(e).includes('Session')) {
      sessions.delete(server);
      initialized.delete(server);
      await ensureInit(server, signal);
      resp = await rpc(server, { jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name, arguments: args } }, signal);
    } else {
      throw e;
    }
  }
  const result = resp.result;
  const text = contentText(result);
  if (result?.isError) throw new Error(text.slice(0, 400) || 'Araç çalıştırılamadı.');
  return { text, result };
}

function safeFilename(name: string, fallback: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
  return clean || fallback;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function downloadAttachment(a: Attachment): void {
  if (a.url && !a.dataBase64) {
    window.open(a.url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (!a.dataBase64) return;
  const bytes = base64ToBytes(a.dataBase64);
  const blob = new Blob([bytes], { type: a.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = a.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Mobil cihazlarda dosyayı paylaşma paneliyle gönderir; destek yoksa indirir. */
export async function shareAttachment(a: Attachment): Promise<'shared' | 'downloaded'> {
  if (a.dataBase64 && typeof navigator !== 'undefined' && 'share' in navigator && typeof File !== 'undefined') {
    try {
      const bytes = base64ToBytes(a.dataBase64);
      const file = new File([bytes], a.filename, { type: a.mimeType });
      const canShare = 'canShare' in navigator ? navigator.canShare({ files: [file] }) : true;
      if (canShare) {
        await navigator.share({ files: [file], title: a.filename });
        return 'shared';
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
      // Paylaşım desteklenmiyorsa indirmeye düş.
    }
  }
  if (a.url && !a.dataBase64) {
    try {
      if (typeof navigator !== 'undefined' && 'share' in navigator) {
        await navigator.share({ title: a.filename, url: a.url });
        return 'shared';
      }
    } catch {
      // paylaşım iptal
    }
    window.open(a.url, '_blank', 'noopener,noreferrer');
    return 'downloaded';
  }
  downloadAttachment(a);
  return 'downloaded';
}

/** Markdown içeriğini ücretsiz MCP ile A4 PDF'e çevirir ve indirilebilir ek olarak döndürür. */
export async function createPdfAttachment(
  markdown: string,
  signal?: AbortSignal,
): Promise<Attachment> {
  // md2pdf: A4, Türkçe karakter destekli, belge sunucuda saklanmaz, filigransız.
  try {
    const style = '<!-- md2sign:style=report -->\n';
    const { text, result } = await mcpCallTool('md2pdf', 'render_pdf', { markdown: style + markdown }, signal);
    const blob = firstBlob(result, 'application/pdf');
    if (blob) {
      let filename = 'arkadia-belge.pdf';
      try {
        const meta = JSON.parse(text) as { filename?: string };
        if (meta.filename) filename = safeFilename(meta.filename, filename);
      } catch {
        // meta yoksa varsayılan ad
      }
      if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';
      return {
        id: uid(),
        filename,
        mimeType: 'application/pdf',
        kind: 'pdf',
        dataBase64: blob,
        size: Math.floor((blob.length * 3) / 4),
        createdAt: Date.now(),
      };
    }
  } catch {
    // yedek sağlayıcıya geç
  }

  // mdtopdf: barındırılan PDF bağlantısı döndürür.
  const { text } = await mcpCallTool('mdtopdf', 'convert_markdown_to_pdf', {
    content: markdown,
    filename: 'arkadia-belge.pdf',
    page_size: 'A4',
  }, signal);
  let url = '';
  try {
    const parsed = JSON.parse(text) as { pdf_url?: string };
    url = parsed.pdf_url ?? '';
  } catch {
    const m = text.match(/https?:\/\/[^\s"']+\.pdf/);
    url = m?.[0] ?? '';
  }
  if (!url) throw new Error('PDF oluşturulamadı. Lütfen tekrar deneyin.');
  return {
    id: uid(),
    filename: 'arkadia-belge.pdf',
    mimeType: 'application/pdf',
    kind: 'link',
    url,
    createdAt: Date.now(),
  };
}

/** Markdown slayt metnini ücretsiz MCP ile .pptx dosyasına çevirir. */
export async function createPptxAttachment(
  markdown: string,
  title = 'Arkadia Sunum',
  signal?: AbortSignal,
): Promise<Attachment> {
  const { result } = await mcpCallTool(
    'bulletpoint',
    'md2ppt',
    {
      markdown,
      title,
      style: {
        background: '#0a0a0a',
        titleColor: '#ffffff',
        bodyColor: '#e5e5e5',
        accentColor: '#ffffff',
        fontFamily: 'Arial',
      },
    },
    signal,
  );
  const text = contentText(result);
  let payload: { pptxBase64?: string; fileName?: string } = {};
  try {
    payload = JSON.parse(text) as typeof payload;
  } catch {
    // ham JSON değilse blob'u dene
  }
  const blob = payload.pptxBase64 ?? firstBlob(result, 'presentationml.presentation');
  if (!blob) throw new Error('Sunum dosyası üretilemedi.');
  let filename = safeFilename(payload.fileName || title, 'arkadia-sunum');
  if (!filename.toLowerCase().endsWith('.pptx')) filename += '.pptx';
  return {
    id: uid(),
    filename,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    kind: 'pptx',
    dataBase64: blob,
    size: Math.floor((blob.length * 3) / 4),
    createdAt: Date.now(),
  };
}

/** Araç çağrısından üretilebilen PDF/PPTX dosyasını yakalar (model bağlamına base64 gitmez). */
export function attachmentFromTool(
  server: McpServerKey,
  name: string,
  args: Record<string, unknown>,
  text: string,
  result?: RpcResult,
): Attachment | null {
  try {
    if (server === 'md2pdf' && name === 'render_pdf') {
      const blob = firstBlob(result, 'application/pdf');
      if (!blob) return null;
      const meta = JSON.parse(text) as { filename?: string; title?: string };
      let filename = safeFilename(meta.filename || meta.title || 'arkadia-belge', 'arkadia-belge');
      if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';
      return {
        id: uid(),
        filename,
        mimeType: 'application/pdf',
        kind: 'pdf',
        dataBase64: blob,
        size: Math.floor((blob.length * 3) / 4),
        createdAt: Date.now(),
      };
    }
    if (server === 'bulletpoint' && name === 'md2ppt') {
      const data = JSON.parse(text) as { pptxBase64?: string; fileName?: string };
      if (!data.pptxBase64) return null;
      let filename = safeFilename(data.fileName || String(args.title || 'arkadia-sunum'), 'arkadia-sunum');
      if (filename.toLowerCase().endsWith('.pptx')) filename = filename.slice(0, -5);
      if (!filename.toLowerCase().endsWith('.pptx')) filename += '.pptx';
      return {
        id: uid(),
        filename,
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        kind: 'pptx',
        dataBase64: data.pptxBase64,
        size: Math.floor((data.pptxBase64.length * 3) / 4),
        createdAt: Date.now(),
      };
    }
    if (server === 'mdtopdf' && name === 'convert_markdown_to_pdf') {
      const data = JSON.parse(text) as { pdf_url?: string };
      if (!data.pdf_url) return null;
      return {
        id: uid(),
        filename: safeFilename(String(args.filename || 'arkadia-belge'), 'arkadia-belge') + '.pdf',
        mimeType: 'application/pdf',
        kind: 'link',
        url: data.pdf_url,
        createdAt: Date.now(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

/** Hazır, dolu dolu ve her biri tam slayt metni içeren sunum şablonları. */
export interface PresentationTemplate {
  id: string;
  title: string;
  subtitle: string;
  slides: number;
  build: (topic: string) => string;
}

export const PRESENTATION_TEMPLATES: PresentationTemplate[] = [
  {
    id: 'academic',
    title: 'Akademik Makale Sunumu',
    subtitle: 'Araştırma sorusu → yöntem → bulgular → tartışma → kaynakça',
    slides: 12,
    build: (topic) => `# ${topic}: Akademik Araştırma Sunumu
# Kapak
- Konu: ${topic}
- Sunum türü: Akademik makale / araştırma sunumu
- Hazırlayan: Arkadia
> Konuşmacı notu: Çalışmanın amacını ve katkısını tek cümleyle açılayın.

# Problem ve Gerekçe
- Alandaki temel sorun: ${topic} bağlamında çözülmemiş boyutlar
- Neden önemli: kuramsal ve uygulamalı etkileri
- Literatürdeki boşluk: tutarsız bulgular ve sınırlı kapsam
> Konuşmacı notu: Araştırmanın neden gerekli olduğunu somut örneklerle destekleyin.

# Araştırma Soruları ve Hipotezler
- RQ1: ${topic} alanındaki temel ilişkiler nasıl tanımlanır?
- RQ2: Hangi değişkenler sonuçları anlamlı biçimde yordar?
- H1: Belirlenen faktörler arasında istatistiksel olarak anlamlı bir ilişki vardır.
> Konuşmacı notu: Her hipotezi test edilebilir biçimde ifade edin.

# Kavramsal Çerçeve
- Temel kavramlar ve tanımlar
- Kuramsal yaklaşımların karşılaştırması
- Çalışmanın kuramsal konumlandırması
> Konuşmacı notu: Kullandığınız kuramı ve neden seçtiğinizi açıklayın.

# Literatür Özeti
- Öncü çalışmalar ve gelişim çizgisi
- Yakın dönem bulguları (son 5 yıl)
- Tutarsızlıklar, sınırlamalar ve bu çalışmanın katkısı
> Konuşmacı notu: En az 3–4 kaynağı yıl ve yazarla anın.

# Yöntem: Tasarım ve Örneklem
- Araştırma deseni: nicel / nitel / karma
- Evren ve örneklem: seçim ölçütleri ve büyüklük
- Veri toplama araçları ve geçerlilik-güvenirlik önlemleri
> Konuşmacı notu: Yöntemi tekrarlanabilir olacak kadar ayrıntılı anlatın.

# Yöntem: Veri Analizi
- Betimleyici istatistikler
- Ana analiz teknikleri ve varsayımlar
- Etik onay, gizlilik ve veri güvenliği
> Konuşmacı notu: Kullanılan testlerin neden uygun olduğunu belirtin.

# Bulgular I: Betimleyici Sonuçlar
- Örneklem profili ve temel dağılımlar
- Öne çıkan örüntüler ve grafik yorumları
- Ön kontrol sonuçları
> Konuşmacı notu: Sayıları yorumlayın, tabloyu okumayın.

# Bulgular II: Ana Analiz
- Hipotez testlerinin sonuçları
- Anlamlılık düzeyi ve etki büyüklüğü
- Beklenmedik bulgular ve duyarlılık analizleri
> Konuşmacı notu: Her bulguyu ilgili araştırma sorusuyla eşleştirin.

# Tartışma
- Bulguların literatürle karşılaştırması
- Kuramsal ve uygulamalı çıkarımlar
- Sınırlamalar: örneklem, yöntem, genellenebilirlik
> Konuşmacı notu: Sınırlamaları saklamayın; bunlar çalışmanın güvenilirliğini artırır.

# Sonuç ve Öneriler
- Ana sonuçların özeti (3 madde)
- Uygulama önerileri ve politika çıkarımları
- Gelecek araştırmalar için önerilen yönler
> Konuşmacı notu: Tek bir net kapanış cümlesiyle bitirin.

# Kaynakça ve Teşekkür
- APA 7 biçiminde temel kaynaklar (yazar, yıl, başlık, dergi/DOI)
- Veri ve malzeme erişim bilgisi
- Teşekkür / katkı beyanı
> Konuşmacı notu: Sorulara açık bırakıp kaynak listesini paylaşın.`,
  },
  {
    id: 'project',
    title: 'Proje / Tez Sunumu',
    subtitle: 'Yönetici özeti → hedefler → yol haritası → bütçe → riskler',
    slides: 10,
    build: (topic) => `# ${topic}: Proje Sunumu
# Kapak ve Yönetici Özeti
- Proje adı: ${topic}
- Tek cümlelik değer önerisi
- Beklenen ana çıktı ve etki
> Konuşmacı notu: Dinleyiciyi 30 saniyede ikna edin.

# Problem ve Fırsat
- Mevcut durum ve acı noktaları
- İhmal edilen fırsatlar
- Çözülmezse doğacak maliyetler
> Konuşmacı notu: Somut sayılar veya gözlemler kullanın.

# Hedefler ve Başarı Ölçütleri
- Ana hedef (SMART)
- 3 alt hedef ve çıktıları
- Ölçülebilir KPI'lar: zaman, kalite, benimseme
> Konuşmacı notu: Başarının nasıl ölçüleceğini up-front belirtin.

# Kapsam ve Paydaşlar
- Kapsam içi / kapsam dışı sınırlar
- Paydaş haritası ve sorumluluklar
- Karar vericiler ve onay süreçleri
> Konuşmacı notu: Kapsam sızıntısını önleyen sınırları vurgulayın.

# Çözüm ve Yaklaşım
- Önerilen yöntem ve mimari
- Aşamalı teslim planı
- Mevcut süreçlerle entegrasyon
> Konuşmacı notu: Neden bu yaklaşımın alternatiflerden üstün olduğunu açıklayın.

# Yol Haritası ve Takvim
- Faz 1: Keşif ve gereksinimler (Hafta 1–2)
- Faz 2: Tasarım ve prototip (Hafta 3–5)
- Faz 3: Geliştirme / uygulama (Hafta 6–10)
- Faz 4: Test, yayın ve değerlendirme (Hafta 11–12)
> Konuşmacı notu: Kritik dönüm noktalarını ve teslim tarihlerini belirtin.

# Kaynak ve Bütçe Planı
- İnsan kaynağı ve görev dağılımı
- Araç, altyapı ve malzeme ihtiyaçları
- Maliyet kalemleri ve kontroller
> Konuşmacı notu: Yalnızca gerçekçi ve şeffaf kalemleri sunun.

# Risk Yönetimi
- En yüksek 3 risk ve olası etkileri
- Azaltma stratejileri ve yedek planlar
- Erken uyarı göstergeleri
> Konuşmacı notu: Riskleri gizlemek yerine kontrol altında olduğunu gösterin.

# Beklenen Etki ve Sürdürülebilirlik
- Hedeflenen kazanımlar (nicel + nitel)
- Yaygınlaştırma ve bakım planı
- Uzun vadeli değer yaratımı
> Konuşmacı notu: Projenin bittiğinde nasıl yaşamaya devam edeceğini anlatın.

# Karar ve Sonraki Adımlar
- Onay istenen kararlar
- İlk 2 haftadaki somut adımlar
- İletişim ve takip mekanizması
> Konuşmacı notu: Net bir çağrıyla kapatın.`,
  },
  {
    id: 'lesson',
    title: 'Ders / Eğitim Sunumu',
    subtitle: 'Öğrenme hedefleri → kavramlar → örnekler → alıştırma → özet',
    slides: 9,
    build: (topic) => `# ${topic}: Ders Sunumu
# Ders Başlığı ve Öğrenme Hedefleri
- Konu: ${topic}
- Hedef 1: Temel kavramları doğru tanımlayabilme
- Hedef 2: Kavramlar arası ilişkileri kurabilme
- Hedef 3: Öğrendiklerini yeni bir problemde uygulayabilme
> Konuşmacı notu: Ders sonunda öğrencilerin neyi yapabileceğini net söyleyin.

# Ön Bilgi ve Motivasyon
- Daha önce öğrenilen ilgili kavramlar
- Günlük hayattan / alandan örnek bir soru
- Neden bu konunun önemli olduğu
> Konuşmacı notu: Bir soru sorarak derse katılımı açın.

# Temel Kavramlar I
- Ana terim 1: tanım ve özellikler
- Ana terim 2: tanım ve özellikler
- Kavramlar arasındaki temel ayrım
> Konuşmacı notu: Her kavramı tek bir somut örnekle pekiştirin.

# Temel Kavramlar II
- İleri düzey kavramlar ve mekanizmalar
- Süreç / model adımları
- Yaygın yanılgılar ve doğruları
> Konuşmacı notu: Öğrencilerin en çok karıştırdığı noktayı özellikle vurgulayın.

# Çalışılmış Örnek
- Problem ifadesi
- Adım adım çözüm ve gerekçeler
- Sonucun yorumlanması
> Konuşmacı notu: Her adımda "neden?" sorusunu sesli yanıtlayın.

# Karşılaştırma ve Tablo
- İki farklı yaklaşım / yöntemin karşılaştırması
- Güçlü ve zayıf yönler
- Hangi durumda hangisinin tercih edileceği
> Konuşmacı notu: Tabloyu okumak yerine karar kuralını öğretin.

# Sınıf İçi Alıştırma
- Kısa uygulama sorusu (5 dakika)
- İpucu ve beklenen çıktı
- Tartışma soruları
> Konuşmacı notu: Alıştırmayı yaptırmadan bir sonraki slayta geçmeyin.

# Özet ve Tekrar
- 3 ana çıkarım
- Bir kavram haritası / akış özeti
- Sık yapılan hataların hatırlatması
> Konuşmacı notu: Öğrenme hedeflerini tek tek işaretleyin.

# Kaynaklar ve Ev Ödevi
- Tavsiye edilen okuma ve kaynaklar
- Ev ödevi: küçük bir uygulama / kısa yazı
- Sonraki dersin konusu
> Konuşmacı notu: Ödevin teslim tarihini ve değerlendirme ölçütünü belirtin.`,
  },
  {
    id: 'business',
    title: 'İş / Strateji Sunumu',
    subtitle: 'Yönetici özeti → pazar → çözüm → iş modeli → metrikler → aksiyon',
    slides: 10,
    build: (topic) => `# ${topic}: Strateji Sunumu
# Yönetici Özeti
- Konu: ${topic}
- Temel öneri ve beklenen etki
- Karar: ne onaylanıyor, ne zaman başlıyor?
> Konuşmacı notu: En kritik sayıyı veya kararı ilk 20 saniyede verin.

# Pazar ve Müşteri İçgörüsü
- Pazar büyüklüğü ve yönü
- Hedef müşteri segmenti ve ihtiyaçları
- Rakip konumlandırma ve farklılaşma alanı
> Konuşmacı notu: Tahminler ile doğrulanmış verileri ayırt edin.

# Mevcut Durum ve Fırsat
- Bugünkü performans ve darboğazlar
- Kaçırılan gelir / verimlilik fırsatı
- Değişim için tetikleyici faktörler
> Konuşmacı notu: Fırsatın büyüklüğünü somutlaştırın.

# Stratejik Öneri
- 3 temel stratejik hamle
- Neden şimdi, neden bu sıra?
- Alternatiflerin kısaca değerlendirilmesi
> Konuşmacı notu: Yapılmayacak işleri de açıkça söyleyin.

# Uygulama Planı
- 0–30 gün: hazırlık ve hızlı kazanımlar
- 31–90 gün: pilot ve ölçüm
- 91–180 gün: ölçekleme
> Konuşmacı notu: Her faz için tek bir sorumlu ve tek bir çıktı belirleyin.

# İş Modeli ve Maliyet
- Gelir / değer yaratma mekanizması
- Maliyet yapısı ve yatırım ihtiyacı
- Başa baş noktası ve geri dönüş süresi
> Konuşmacı notu: Varsayımları açıkça listileyin.

# Metrikler ve Hedefler
- Öncü göstergeler (etkileşim, dönüşüm)
- Sonuç göstergeleri (gelir, kâr, memnuniyet)
- Hedef değerler ve ölçüm sıklığı
> Konuşmacı notu: Tek bir "kuzey yıldızı" metriği öne çıkarın.

# Riskler ve Azaltma
- Pazar, operasyon ve uygulama riskleri
- Yedek senaryolar ve tetik eşikleri
- Sorumluluk ataması
> Konuşmacı notu: En kötü senaryoda ne yapılacağını net söyleyin.

# Ekip ve Yönetişim
- Gerekli roller ve yetkinlikler
- Karar alma ve raporlama ritmi
- Dış bağımlılıklar
> Konuşmacı notu: Kaynak talebini gerekçelendirin.

# Karar ve Sonraki Adımlar
- Onay beklenen 2–3 karar
- İlk haftanın aksiyon listesi
- Bir sonraki gözden geçirme tarihi
> Konuşmacı notu: Toplantıyı net bir sahiplik ve tarihle bitirin.`,
  },
];
