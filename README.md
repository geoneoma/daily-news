# Günlük Haberler — Sıfır Maliyetli Haber & Bildirim Boru Hattı

Her sabah **08:00'de (Europe/Istanbul)** çalışan, OpenAI, Anthropic, Google Gemini, Elektrikli Araçlar, Otomotiv ve Ford Otosan (KAP) haberlerini toplayıp tekilleştiren, **30 günlük statik arşiv** olarak GitHub Pages üzerinden sunan ve Samsung Galaxy S25 FE dahil tüm cihazlara **FCM (`daily_news`)** + **isteğe bağlı Gmail özeti** gönderen sistem.

## Özellikler
- **Zamanlama**: Her sabah `08:00` (`Europe/Istanbul`, `cron: '0 5 * * *'`).
- **Hafta Sonu Biriktirme**: Cumartesi ve Pazar gelen haberler `data/weekend-buffer.json` dosyasında biriktirilir; Pazartesi sabahı tek bir toplu özet olarak yayınlanır.
- **Tekilleştirme ve 30 Günlük Budama**: Kanonik URL + Türkçe normalize başlık + token benzerliği ile mükerrer haberler elenir; 30 günden eski kayıtlar otomatik silinir.
- **Ücretsiz Türkçe Özetleme**: Gemini 2.5 Flash Free Tier ile İngilizce kaynaklar Türkçeye çevrilip özetlenir; API anahtarı yoksa otomatik orijinal metne düşer.
- **Mobil PWA Arayüzü**:
  - Açılışta `public/archive-30d.json` çekilir ve `localStorage` önbelleğine kaydedilir (çevrimdışı okuma desteği).
  - Yatay tarih şeridi (`Bugün`, `Dün`, geçmiş günler, `Tümü` ve takvim `Tarih` seçici).
  - Kategori filtreleri, arama, okunma durumu, yer imleri ve orijinal kaynağa yönlendiren detay penceresi.
  - Ayarlar ekranından Google ile giriş yaparak **FCM Push Bildirimi** ve **Gmail E-posta Özeti** açılıp kapatılabilir.

## Kurulum & Komutlar
- Adım adım kurulum: [KURULUM.md](./KURULUM.md)
- Yerel test (bildirim göndermeden `public/archive-30d.json` üretir):
  ```powershell
  node pipeline/run.js --skip-notify
  ```
- Birim testleri:
  ```powershell
  npm.cmd test
  ```
- Yerel önizleme sunucusu:
  ```powershell
  npm.cmd run serve
  ```
