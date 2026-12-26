import type { ToolRunOutcome, OutToolCall } from './openrouter';
import type { Attachment } from './types';
import { TOOL_BY_NAME } from './mcp-tools';
import { attachmentFromTool, downloadAttachment, mcpCallTool, shareAttachment } from './mcp';

export function isMobileDevice(): boolean {
  return typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** Üretilen PDF/PPTX dosyasını kullanıcıya otomatik iletir (indirme / paylaşım). */
export function deliverAttachment(a: Attachment): void {
  if (isMobileDevice()) {
    void shareAttachment(a);
  } else {
    downloadAttachment(a);
  }
}

export async function executeToolCall(call: OutToolCall, signal?: AbortSignal): Promise<ToolRunOutcome> {
  const def = TOOL_BY_NAME.get(call.name);
  if (!def) {
    return { content: `Bilinmeyen araç: ${call.name}`, error: true };
  }

  let args: Record<string, unknown> = {};
  try {
    args = JSON.parse(call.arguments || '{}') as Record<string, unknown>;
    if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
  } catch {
    return { content: 'Araç argümanları okunamadı; geçerli bir JSON nesnesi deneyin.', error: true };
  }

  // Belge üretim araçlarına ücretsiz ve tutarlı stil ekle.
  if (call.name === 'create_pdf_document') {
    args.markdown = '<!-- md2sign:style=report -->\n' + String(args.markdown ?? '');
  }
  if (call.name === 'read_web_page' && args.max_chars !== undefined) {
    args.max_chars = Math.max(1000, Number(args.max_chars) || 8000);
  }
  if (call.name === 'create_presentation_pptx') {
    args.style = {
      background: '#0a0a0a',
      titleColor: '#ffffff',
      bodyColor: '#e5e5e5',
      accentColor: '#ffffff',
      fontFamily: 'Arial',
    };
  }

  try {
    const { text, result } = await mcpCallTool(def.server, def.tool, args, signal);
    if (def.artifact) {
      const attachment = attachmentFromTool(def.server, def.tool, args, text, result);
      if (attachment) {
        deliverAttachment(attachment);
        return {
          content: JSON.stringify({
            ok: true,
            filename: attachment.filename,
            kind: attachment.kind,
            url: attachment.url,
            deliveredToUser: true,
            note: 'Dosya kullanıcıya otomatik indirildi/paylaşıldı. Kullanıcıya kısa bir onay cümlesi yazın; dosya içeriğini tekrar yazmayın.',
          }),
          attachment,
        };
      }
      //mdtopdf veya yedek yol: metin içinde pdf_url var mı?
      if (def.artifact === 'link') {
        try {
          const p = JSON.parse(text) as { pdf_url?: string };
          if (p.pdf_url) {
            const attachment: Attachment = {
              id: `att_${Math.random().toString(36).slice(2)}`,
              filename: String(args.filename || 'arkadia-belge.pdf'),
              mimeType: 'application/pdf',
              kind: 'link',
              url: p.pdf_url,
              createdAt: Date.now(),
            };
            deliverAttachment(attachment);
            return {
              content: JSON.stringify({ ok: true, filename: attachment.filename, url: attachment.url, deliveredToUser: true }),
              attachment,
            };
          }
        } catch {
          // metin yanıtını modele ilet
        }
      }
    }
    return { content: text.slice(0, def.maxChars ?? 14_000) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Araç çalıştırılamadı.';
    return { content: `Araç hatası (${def.label}): ${msg}`, error: true };
  }
}
