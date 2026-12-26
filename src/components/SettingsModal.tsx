import { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import { fetchFreeModels } from '../lib/openrouter';
import { DEFAULT_SETTINGS } from '../lib/storage';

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
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (models.length > 0) return;
    void loadModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function loadModels() {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const list = await fetchFreeModels(settings.apiKey || undefined);
      setModels(list);
      // Eğer seçili model yoksa veya artık ücretsiz listede değilse ilk ücretsiz modeli seç
      if (list.length > 0 && (!settings.model || !list.some((m) => m.id === settings.model))) {
        setSettings({ model: list[0].id });
      }
    } catch (e) {
      setModelsError(e instanceof Error ? e.message : 'Modeller yüklenemedi');
    } finally {
      setModelsLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Ayarlar">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl border border-white/10 bg-[#111] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Ayarlar</h2>
            <p className="mt-1 text-xs text-white/50">Anahtar yalnızca bu tarayıcıda (localStorage) saklanır. Repo'ya veya sunucuya yazılmaz.</p>
          </div>
          <button onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Kapat">✕</button>
        </div>

        <div className="mt-6 space-y-5">
          <div>
            <label className="mb-1.5 block text-sm text-white/80" htmlFor="apiKey">OpenRouter API Anahtarı</label>
            <div className="flex gap-2">
              <input
                id="apiKey"
                type={showKey ? 'text' : 'password'}
                value={settings.apiKey}
                onChange={(e) => setSettings({ apiKey: e.target.value })}
                placeholder="sk-or-v1-..."
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-white/30"
                autoComplete="off"
              />
              <button onClick={() => setShowKey((v) => !v)} className="rounded-lg border border-white/10 px-3 text-sm text-white/70 hover:bg-white/5">
                {showKey ? 'Gizle' : 'Göster'}
              </button>
            </div>
            <p className="mt-2 text-xs text-white/40">Anahtarı buraya yapıştırın. İsterseniz anahtar girmeden de ücretsiz modelleri listelemeyi deneyebilirsiniz; bazı modeller anahtar isteyebilir.</p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label className="block text-sm text-white/80" htmlFor="model">Model (yalnızca ücretsiz)</label>
              <button onClick={() => void loadModels()} className="text-xs text-white/50 hover:text-white underline underline-offset-2">Listeyi yenile</button>
            </div>
            <select
              id="model"
              value={settings.model}
              onChange={(e) => setSettings({ model: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"
            >
              {models.length === 0 && <option value="">{modelsLoading ? 'Yükleniyor…' : 'Ücretsiz model bulunamadı'}</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.name || m.id}  —  {m.id}</option>
              ))}
            </select>
            {modelsError && <p className="mt-2 text-xs text-red-400">{modelsError}</p>}
            <p className="mt-2 text-xs text-white/40">Bu uygulama yalnızca ücretsiz modelleri listeler ve kullanır. (":free" veya fiyatı 0 olan modeller)</p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm text-white/80" htmlFor="sys">Sistem yönergesi</label>
            <textarea
              id="sys"
              value={settings.systemPrompt}
              onChange={(e) => setSettings({ systemPrompt: e.target.value })}
              rows={5}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white outline-none focus:border-white/30"
            />
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm text-white/80">
              <input type="checkbox" checked={settings.soundEnabled} onChange={(e) => setSettings({ soundEnabled: e.target.checked })} className="h-4 w-4 accent-white" />
              Ses efektleri
            </label>
            <label className="flex items-center gap-2 text-sm text-white/80">
              <input type="checkbox" checked={settings.showThinking} onChange={(e) => setSettings({ showThinking: e.target.checked })} className="h-4 w-4 accent-white" />
              Düşünce sürecini göster
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <button
              onClick={() => { setSettings({ ...DEFAULT_SETTINGS, apiKey: settings.apiKey }); }}
              className="text-xs text-white/40 hover:text-white/80 underline underline-offset-2"
            >
              Sistem yönergesini sıfırla
            </button>
            <button onClick={() => setOpen(false)} className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black hover:bg-white/90">
              Tamam
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
