import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store/useStore';
import { fetchFreeModels, modelDisplayName } from '../lib/openrouter';
import { DEFAULT_SETTINGS } from '../lib/storage';
import { MCP_SERVERS, checkMcpServers } from '../lib/mcp';
import { isVoiceSupported } from '../lib/voice';

export function SettingsModal() {
  const open = useStore((s) => s.settingsOpen);
  const setOpen = useStore((s) => s.setSettingsOpen);
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const models = useStore((s) => s.models);
  const setModels = useStore((s) => s.setModels);
  const modelsLoading = useStore((s) => s.modelsLoading);
  const setModelsLoading = useStore((s) => s.setModelsLoading);
  const modelsError = useStore((s) => s.modelsError);
  const setModelsError = useStore((s) => s.setModelsError);
  const chats = useStore((s) => s.chats);
  const deleteAllChats = useStore((s) => s.deleteAllChats);
  const [showKey, setShowKey] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<Record<string, boolean>>({});
  const [mcpChecking, setMcpChecking] = useState(false);
  const voiceSupported = isVoiceSupported();

  const selectedModel = useMemo(() => models.find((m) => m.id === settings.model), [models, settings.model]);

  useEffect(() => {
    if (!open) return;
    void loadModels();
    void refreshMcp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  async function loadModels() {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const list = await fetchFreeModels(settings.apiKey || undefined);
      setModels(list);
      if (list.length > 0 && (!settings.model || !list.some((m) => m.id === settings.model))) {
        setSettings({ model: list[0].id });
      }
    } catch (e) {
      setModelsError(e instanceof Error ? e.message : 'Model listesi alınamadı');
    } finally {
      setModelsLoading(false);
    }
  }

  async function refreshMcp() {
    setMcpChecking(true);
    try {
      setMcpStatus(await checkMcpServers());
    } finally {
      setMcpChecking(false);
    }
  }

  function exportChats() {
    const blob = new Blob([JSON.stringify(chats, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `arkadia-sohbetler-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (!open) return null;

  const contextLabel = selectedModel?.context_length
    ? `${Math.round(selectedModel.context_length / 1000)}K bağlam`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ayarlar"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-t-2xl border border-white/10 bg-[#111] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Ayarlar</h2>
            <p className="mt-1 text-xs text-white/50">Anahtar yalnızca bu cihazda saklanır; hiçbir yere gönderilmez.</p>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="rounded-lg px-2 py-1 text-white/50 hover:bg-white/10 hover:text-white"
            aria-label="Kapat"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="mt-6 space-y-6">
          {/* API anahtarı */}
          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label className="block text-sm text-white/80" htmlFor="apiKey">
                OpenRouter API Anahtarı
              </label>
              <span className={`inline-flex items-center gap-1.5 text-[11px] ${settings.apiKey.trim() ? 'text-emerald-300/80' : 'text-amber-300/80'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${settings.apiKey.trim() ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                {settings.apiKey.trim() ? 'Kayıtlı' : 'Anahtar yok'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                id="apiKey"
                type={showKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) => setSettings({ apiKey: e.target.value })}
                placeholder="sk-or-v1-..."
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/25 outline-none transition-colors focus:border-white/30"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="rounded-xl border border-white/10 px-3 text-sm text-white/70 hover:bg-white/5"
              >
                {showKey ? 'Gizle' : 'Göster'}
              </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-white/40">
              Anahtarı buraya yapıştırın. Yalnızca bu tarayıcının yerel depolamasında tutulur.
            </p>
            {settings.apiKey.trim() && !/^sk-or-/i.test(settings.apiKey.trim()) ? (
              <p className="mt-1.5 text-xs text-amber-300/85">
                OpenRouter anahtarları &quot;sk-or-&quot; ile başlar; girilen anahtar bu biçimde değil.
              </p>
            ) : null}
          </section>

          {/* Model */}
          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label className="block text-sm text-white/80" htmlFor="model">
                Model
              </label>
              <button
                type="button"
                onClick={() => void loadModels()}
                disabled={modelsLoading}
                className="inline-flex items-center gap-1.5 text-xs text-white/45 underline underline-offset-2 hover:text-white disabled:opacity-40"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={modelsLoading ? 'animate-spin' : ''}>
                  <path d="M20 11a8 8 0 1 0-2.3 6.3" />
                  <path d="M20 4v7h-7" />
                </svg>
                {modelsLoading ? 'Yenileniyor…' : 'Listeyi yenile'}
              </button>
            </div>
            <select
              id="model"
              value={settings.model}
              onChange={(e) => setSettings({ model: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-white/30"
            >
              {models.length === 0 && (
                <option value="">{modelsLoading ? 'Modeller yükleniyor…' : 'Kullanılabilir model bulunamadı'}</option>
              )}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {modelDisplayName(m)}
                  {m.supported_parameters?.includes('tools') ? ' · araç destekli' : ''}
                </option>
              ))}
            </select>
            {modelsError ? <p className="mt-2 text-xs text-red-300/80">{modelsError}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/40">
              <span>{models.length > 0 ? `${models.length} model listelendi` : 'Liste henüz yüklenmedi'}</span>
              {contextLabel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{contextLabel}</span>
                </>
              ) : null}
              {selectedModel ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedModel.supported_parameters?.includes('tools')
                      ? 'Araç destekli (araştırma/PDF)'
                      : 'Araçsız model'}
                  </span>
                </>
              ) : null}
            </div>
          </section>

          {/* Tercihler */}
          <section>
            <h3 className="mb-3 text-sm text-white/80">Tercihler</h3>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3">
                <span>
                  <span className="block text-sm text-white/85">Ses efektleri</span>
                  <span className="block text-[11px] text-white/35">Mesaj gönderimi ve yanıtlar için kısa sesler.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => setSettings({ soundEnabled: e.target.checked })}
                  className="peer sr-only"
                />
                <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/10 transition-colors peer-checked:bg-white after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-5 peer-checked:after:bg-black" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3">
                <span>
                  <span className="block text-sm text-white/85">Düşünce sürecini göster</span>
                  <span className="block text-[11px] text-white/35">Model düşüncesini paylaştığında ayrı panelde gösterilir.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.showThinking}
                  onChange={(e) => setSettings({ showThinking: e.target.checked })}
                  className="peer sr-only"
                />
                <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/10 transition-colors peer-checked:bg-white after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-5 peer-checked:after:bg-black" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3">
                <span>
                  <span className="block text-sm text-white/85">Sesli bas-konuş</span>
                  <span className="block text-[11px] text-white/35">
                    {voiceSupported ? 'Mikrofonu basılı tutun, bırakınca mesaj gönderilir.' : 'Bu tarayıcı desteklenmiyor (Chrome / Edge önerilir).'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.voiceEnabled && voiceSupported}
                  disabled={!voiceSupported}
                  onChange={(e) => setSettings({ voiceEnabled: e.target.checked })}
                  className="peer sr-only disabled:cursor-not-allowed"
                />
                <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/10 transition-colors peer-checked:bg-white after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-5 peer-checked:after:bg-black peer-disabled:opacity-40" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3">
                <span>
                  <span className="block text-sm text-white/85">Yanıtları sesli oku</span>
                  <span className="block text-[11px] text-white/35">Her yanıt otomatik olarak seslendirilir.</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.readAloud}
                  onChange={(e) => setSettings({ readAloud: e.target.checked })}
                  className="peer sr-only"
                />
                <span className="relative h-6 w-11 shrink-0 rounded-full bg-white/10 transition-colors peer-checked:bg-white after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-5 peer-checked:after:bg-black" />
              </label>
            </div>
          </section>

          {/* Bağlı MCP araçları */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm text-white/80">Bağlı MCP araçları</h3>
              <button
                type="button"
                onClick={() => void refreshMcp()}
                disabled={mcpChecking}
                className="inline-flex items-center gap-1.5 text-xs text-white/45 underline underline-offset-2 hover:text-white disabled:opacity-40"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={mcpChecking ? 'animate-spin' : ''}>
                  <path d="M20 11a8 8 0 1 0-2.3 6.3" />
                  <path d="M20 4v7h-7" />
                </svg>
                {mcpChecking ? 'Kontrol ediliyor…' : 'Bağlantıyı kontrol et'}
              </button>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {MCP_SERVERS.map((s) => {
                const up = mcpStatus[s.key];
                return (
                  <div key={s.key} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
                    <span className="min-w-0 truncate text-[11px] text-white/70" title={s.label}>{s.label}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-white/40">
                      <span className={`h-1.5 w-1.5 rounded-full ${up === undefined ? 'bg-white/25' : up ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      {s.tools} araç
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] leading-5 text-white/35">
              Akademik arama, kaynak doğrulama, PDF ve PowerPoint çıktıları bu bağlantılar üzerinden çalışır.
            </p>
          </section>

          {/* Veriler */}
          <section>
            <h3 className="mb-3 text-sm text-white/80">Veriler</h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportChats}
                disabled={chats.length === 0}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/5 disabled:opacity-30"
              >
                Sohbetleri dışa aktar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (chats.length > 0 && confirm('Tüm sohbetler silinsin mi? Bu işlem geri alınamaz.')) deleteAllChats();
                }}
                disabled={chats.length === 0}
                className="rounded-lg border border-red-500/20 px-3 py-2 text-xs text-red-300/70 hover:bg-red-500/10 disabled:opacity-30"
              >
                Tüm sohbetleri sil
              </button>
            </div>
          </section>

          <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => {
                if (confirm('Ayarlar sıfırlansın mı? API anahtarı da silinir.')) {
                  setSettings({ ...DEFAULT_SETTINGS });
                }
              }}
              className="text-xs text-white/35 underline underline-offset-2 hover:text-white/75"
            >
              Ayarları sıfırla
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-white px-5 py-2 text-sm font-medium text-black hover:bg-white/90"
            >
              Tamam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
