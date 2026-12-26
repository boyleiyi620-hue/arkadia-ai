# Arkadia

Siyah-beyaz, sade ve modern bir AI arayüzü (Web + PWA). OpenRouter üzerinden **yalnızca ücretsiz** modellerle çalışır.

## Özellikler
- Arkadia kimliği ve özel kimlik cevabı
- Düşünce sürecini gösterme (model `reasoning` döndürdüğünde DeepSeek benzeri görünüm)
- Akışlı yanıtlar, yazıyor animasyonu
- Ses efektleri (Web Audio)
- PWA (kurulabilir, offline app shell)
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
Bu uygulama bilinçli olarak sadece ücretsiz modelleri listeler/kullanır (`:free` veya fiyatı 0 olan modeller).
