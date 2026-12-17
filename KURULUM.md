# Günlük Haberler — Kurulum Rehberi (Sıfır Maliyet)

Bu rehber, projenizi **GitHub Actions + GitHub Pages + Firebase Spark (Ücretsiz) + Gemini Free Tier + Gmail** üzerinde tamamen ücretsiz şekilde ayağa kaldırmanız için hazırlanmıştır.

---

## 1. GitHub Deposu ve GitHub Pages Kurulumu

1. GitHub'da yeni bir **Public** (veya GitHub Pages destekli) repo oluşturun (örneğin `gunluk-haberler`).
2. Bu klasördeki dosyaları GitHub reponuza pushlayın:
   ```powershell
   git init
   git add .
   git commit -m "feat: gunluk haber boru hatti ve PWA"
   git branch -M main
   git remote add origin https://github.com/<KULLANICI_ADINIZ>/gunluk-haberler.git
   git push -u origin main
   ```
3. GitHub reponuzda **Settings > Pages** bölümüne girin:
   - **Build and deployment > Source** kısmını **`GitHub Actions`** olarak seçin.

---

## 2. Ücretsiz Gemini API Anahtarı Alma (Türkçe Başlık & Özet)

1. [Google AI Studio](https://aistudio.google.com/app/apikey) adresine gidin ve **Create API key** butonuna tıklayın.
2. Oluşan anahtarı kopyalayın (GitHub Secrets bölümüne `GEMINI_API_KEY` olarak ekleyeceksiniz).
   > Not: Anahtarı eklemeseniz bile sistem çökmez, haberleri orijinal dilinde gösterir.

---

## 3. Firebase Projesi Kurulumu (Ücretsiz Spark Planı)

### 3.1. Proje ve Web Uygulaması Oluşturma
1. [Firebase Console](https://console.firebase.google.com/) üzerinden yeni bir proje oluşturun (Google Analytics gerekmez).
2. Proje ana sayfasından **`</>` (Web)** ikonuna tıklayıp uygulamayı kaydedin (örneğin `gunluk-haberler-pwa`).
3. Ekranda çıkan `firebaseConfig` bilgilerini kopyalayın.

### 3.2. Google ile Giriş (Authentication) Açma
1. Sol menüden **Build > Authentication > Get started** yolunu izleyin.
2. **Sign-in method** sekmesinden **Google** sağlayıcısını **Enable** yapın, destek e-postanızı seçip kaydedin.
3. **Authentication > Settings > Authorized domains** kısmına GitHub Pages alan adınızı ekleyin:
   `<KULLANICI_ADINIZ>.github.io` (örneğin `ahmet.github.io`).

### 3.3. Firestore Veritabanı ve Güvenlik Kuralları
1. Sol menüden **Build > Firestore Database > Create database** deyin.
2. Konum olarak `eur3` (Europe) veya yakın bir bölge seçin ve **Production mode** ile oluşturun.
3. `c:\projeler\haberler\firestore.rules` dosyasını açın ve içindeki `YOUR_GMAIL@gmail.com` yazan yeri **kendi Gmail adresinizle** değiştirin.
4. Firebase Console'da **Firestore Database > Rules** sekmesine bu kuralları yapıştırıp **Publish** butonuna basın.
   > Bu sayede sadece sizin Google hesabınız uygulama içinden e-posta aç/kapat ayarını değiştirebilir ve cihaz token'ı kaydedebilir.

### 3.4. Web Push Sertifikası (VAPID Key)
1. **Project Settings (Dişli İkonu) > Cloud Messaging** sekmesine gidin.
2. En alttaki **Web configuration > Web Push certificates** altında **Generate key pair** butonuna basın.
3. Oluşan **Key pair** değerini kopyalayın.

### 3.5. İstemci Ayarını Doldurma (`public/firebase-config.js`)
`public/firebase-config.js` dosyasını açın ve `FIREBASE_CONFIG` ile `VAPID_KEY` alanlarını kendi değerlerinizle güncelleyip GitHub'a pushlayın.

### 3.6. Service Account JSON (GitHub Actions için)
1. **Project Settings > Service accounts** sekmesine gidin.
2. **Generate new private key** butonuna basın ve inen `.json` dosyasını açıp tüm içeriğini kopyalayın.

---

## 4. Gmail Uygulama Şifresi (Uygulamadan Açılıp Kapanabilir E-posta İçin)

1. Google Hesabınızda ([myaccount.google.com/security](https://myaccount.google.com/security)) **2 Adımlı Doğrulama**nın açık olduğundan emin olun.
2. Arama çubuğuna **Uygulama şifreleri (App passwords)** yazıp girin.
3. Uygulama adı olarak `Gunluk Haberler` yazıp **Oluştur** deyin. Verilen **16 haneli şifreyi** boşluksuz şekilde kopyalayın.

---

## 5. GitHub Secrets Tanımlama

GitHub reponuzda **Settings > Secrets and variables > Actions > New repository secret** yolunu izleyerek şu secret'ları ekleyin:

| Secret Adı | Açıklama | Zorunlu mu? |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio ücretsiz API anahtarı | Önerilen |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase Service Account JSON içeriğinin tamamı | Bildirim & Ayar senkronizasyonu için evet |
| `GMAIL_USER` | Kendi Gmail adresiniz (`ornek@gmail.com`) | E-posta özelliği için evet |
| `GMAIL_APP_PASSWORD` | 16 haneli Google Uygulama Şifresi | E-posta özelliği için evet |
| `GMAIL_TO` | E-postanın gideceği adres (boşsa `GMAIL_USER` kullanılır) | İsteğe bağlı |

---

## 6. İlk Test Çalıştırması

1. GitHub reponuzda **Actions** sekmesine girin.
2. Sol taraftan **Günlük Haber & Bildirim Boru Hattı** iş akışını seçin.
3. **Run workflow** butonuna tıklayın (`force_notify: true` seçerseniz hafta sonu olsa bile test bildirimi yollar).
4. İşlem bitince GitHub Pages adresinize (`https://<KULLANICI_ADINIZ>.github.io/gunluk-haberler/`) gidin.

---

## 7. Samsung Galaxy S25 FE'ye Kurulum

1. Telefonunuzda **Google Chrome** ile GitHub Pages adresinizi açın.
2. Sağ üst menüden (**⋮**) **Ana ekrana ekle / Uygulamayı yükle** seçeneğine dokunun.
3. Uygulamayı açıp sağ üstteki **Ayarlar (Dişli)** ikonuna dokunun:
   - **Google ile Giriş** butonuna basın.
   - **Sabah 08:00 Push Bildirimi (FCM)** anahtarını açın ve bildirim izni verin.
   - İsterseniz **Günlük E-posta Özeti (Gmail)** anahtarını da buradan açıp kapatabilirsiniz.
4. Bir sonraki sabah **08:00'de** (veya Actions üzerinden manuel tetiklediğinizde) telefonunuza `daily_news` konusundan bildirim gelecektir.
