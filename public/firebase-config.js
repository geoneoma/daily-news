/**
 * Firebase Web SDK & FCM Web Push Yapilandirmasi
 *
 * KURULUM:
 * Firebase Console -> Project Settings -> General -> Your apps (Web)
 * kismindan aldiginiz firebaseConfig degerlerini ve
 * Cloud Messaging -> Web Push certificates -> Key pair (VAPID_KEY) degerini
 * asagidaki alanlara yapistirin.
 *
 * Bu dosya doldurulmadan da haber okuyucu ve 30 gunluk cevrimdisi arsiv tam olarak calisir.
 */

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCPFPR1JKiw52vh_hUBvfUB8Mrvxs53QGc',
  authDomain: 'daily-news-35aa7.firebaseapp.com',
  projectId: 'daily-news-35aa7',
  storageBucket: 'daily-news-35aa7.firebasestorage.app',
  messagingSenderId: '630537502795',
  appId: '1:630537502795:web:e4b3f8f86c3d399f8e8dce',
};

export const VAPID_KEY = 'BMkMdzve2P8-CWEHjNNfGbaz02tlR1mv0FoMcd29ljELYf6RraJCt0WM1KLvY7uvt72M_lHnqwmPnTyLwNh8OZk';

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      !FIREBASE_CONFIG.apiKey.startsWith('YOUR_') &&
      FIREBASE_CONFIG.projectId &&
      !FIREBASE_CONFIG.projectId.startsWith('YOUR_') &&
      FIREBASE_CONFIG.messagingSenderId &&
      !FIREBASE_CONFIG.messagingSenderId.startsWith('YOUR_') &&
      FIREBASE_CONFIG.appId &&
      !FIREBASE_CONFIG.appId.startsWith('YOUR_')
  );
}
