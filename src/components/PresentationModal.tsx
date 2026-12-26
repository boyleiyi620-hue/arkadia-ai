import { useEffect, useState } from 'react';
import { PRESENTATION_TEMPLATES, createPptxAttachment } from '../lib/mcp';
import { deliverAttachment } from '../lib/tool-runner';

export function PresentationModal({
  open,
  onClose,
  onUsePrompt,
}: {
  open: boolean;
  onClose: () => void;
  onUsePrompt: (prompt: string) => void;
}) {
  const [topic, setTopic] = useState('');
  const [selected, setSelected] = useState(PRESENTATION_TEMPLATES[0].id);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;
  const template = PRESENTATION_TEMPLATES.find((t) => t.id === selected) ?? PRESENTATION_TEMPLATES[0];
  const effectiveTopic = topic.trim() || 'Yapay Zekâ ve Akademik Araştırma';

  async function generateDirect() {
    setBusy(true);
    setStatus(null);
    try {
      const markdown = template.build(effectiveTopic);
      const attachment = await createPptxAttachment(markdown, `${effectiveTopic} — ${template.title}`);
      deliverAttachment(attachment);
      setStatus(`"${attachment.filename}" hazırlandı ve gönderildi.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Sunum oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  }

  function generateWithAi() {
    const prompt = `${template.title} şablonunu kullanarak "${effectiveTopic}" konusunda dolu dolu, ${template.slides} slaytlı bir PowerPoint sunumu hazırla. Her slaytta başlık, 3-5 özlü madde ve ">" ile konuşmacı notu olsun. Gerekirse akademik kaynak araçlarıyla güncel ve gerçek kaynaklardan destek al. Sonunda create_presentation_pptx aracıyla .pptx dosyasını üretip bana gönder.`;
    onClose();
    onUsePrompt(prompt);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sunum hazırla"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-t-2xl border border-white/10 bg-[#111] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Hazır şablonlu sunum</h2>
            <p className="mt-1 text-xs text-white/50">Dolu dolu slayt metni, konuşmacı notları ve .pptx çıktısı. Tamamen ücretsiz.</p>
          </div>
          <button
            onClick={() => !busy && onClose()}
            className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
            aria-label="Kapat"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="mt-5">
          <label htmlFor="presentationTopic" className="block text-xs text-white/60">Sunum konusu</label>
          <input
            id="presentationTopic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Örn. Yapay zekânın yükseköğretimde etik kullanımı"
            className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-white/30"
          />
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {PRESENTATION_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSelected(t.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                selected === t.id
                  ? 'border-white bg-white/[0.08]'
                  : 'border-white/10 bg-white/[0.02] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-white">{t.title}</span>
                <span className="shrink-0 rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/50">{t.slides} slayt</span>
              </div>
              <p className="mt-1 text-[11px] leading-4 text-white/45">{t.subtitle}</p>
            </button>
          ))}
        </div>

        {status ? (
          <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/80">{status}</div>
        ) : null}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={generateWithAi}
            disabled={busy}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-white/80 hover:bg-white/5 disabled:opacity-40"
          >
            Arkadia ile konuya göre zenginleştir
          </button>
          <button
            type="button"
            onClick={() => void generateDirect()}
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-medium text-black hover:bg-white/90 disabled:opacity-40"
          >
            {busy ? (
              <><span className="h-3 w-3 animate-spin rounded-full border-2 border-black/25 border-t-black" /> Hazırlanıyor…</>
            ) : (
              <><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4v12M7 11l5 5 5-5M5 20h14" /></svg> .pptx indir / gönder</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
