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
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID',
};

export const VAPID_KEY = 'YOUR_WEB_PUSH_VAPID_KEY';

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
