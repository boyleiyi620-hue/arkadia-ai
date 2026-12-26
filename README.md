# Arkadia

Siyah-beyaz, sade ve modern bir AI arayüzü (Web + PWA). OpenRouter üzerinden çalışır.

## Özellikler
- Arkadia kimliği ve özel kimlik cevabı
- Düşünce sürecini gösterme (model `reasoning` döndürdüğünde DeepSeek benzeri görünüm)
- Akışlı yanıtlar, yazıyor animasyonu, yanıtı durdurma ve yeniden oluşturma
- Mesaj kopyalama, sohbet arama, yeniden adlandırma ve dışa aktarma
- Ses efektleri (Web Audio)
- PWA (kurulabilir, offline app shell, tek kaynaktan tutarlı ikonlar)
- Sohbet geçmişi tarayıcıda (localStorage)
- OpenRouter API anahtarı sadece tarayıcıda saklanır

## Kurulum
```bash
npm install
npm run dev
```

## OpenRouter API anahtarı nereye girilir?
Anahtarı **bana/sohbete göndermeyin**. Uygulamayı açın → **Ayarlar** → `OpenRouter API Anahtarı` alanına yapıştırın. Anahtar yalnızca sizin tarayıcınızın localStorage'ında tutulur.

## Not
Model listesi uygulama tarafından otomatik olarak filtrelenir; yalnızca uygun modeller listelenir ve istek atılabilir.
