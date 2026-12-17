import { existsSync, readFileSync } from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

export const DAILY_NEWS_TOPIC = 'daily_news';

/**
 * Initializes Firebase Admin SDK from FIREBASE_SERVICE_ACCOUNT_JSON (raw JSON or file path).
 * Returns null if credentials are not configured.
 * @returns {{ db: import('firebase-admin/firestore').Firestore, messaging: import('firebase-admin/messaging').Messaging } | null}
 */
export function initFirebase() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;

  try {
    const jsonStr =
      raw.startsWith('{') ? raw : existsSync(raw) ? readFileSync(raw, 'utf8') : null;
    if (!jsonStr) {
      console.warn('[firebase] FIREBASE_SERVICE_ACCOUNT_JSON path not found.');
      return null;
    }
    const serviceAccount = JSON.parse(jsonStr);
    const app =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({ credential: cert(serviceAccount) });

    return {
      db: getFirestore(app),
      messaging: getMessaging(app),
    };
  } catch (err) {
    console.warn(`[firebase] Initialization failed: ${err.message}`);
    return null;
  }
}

/**
 * Reads global app preferences stored in Firestore `app_settings/global`.
 * @param {import('firebase-admin/firestore').Firestore | null} db
 * @returns {Promise<{ emailEnabled: boolean, pushEnabled: boolean }>}
 */
export async function getAppPreferences(db) {
  const defaults = { emailEnabled: false, pushEnabled: true };
  if (!db) return defaults;

  try {
    const snap = await db.doc('app_settings/global').get();
    if (!snap.exists) return defaults;
    const data = snap.data() || {};
    return {
      emailEnabled: data.emailEnabled === true,
      pushEnabled: data.pushEnabled !== false,
    };
  } catch (err) {
    console.warn(`[firebase] Failed reading app_settings/global: ${err.message}`);
    return defaults;
  }
}

/**
 * Subscribes any unsubscribed tokens in `fcm_tokens` to the `daily_news` topic
 * and cleans up permanently invalid registration tokens.
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {import('firebase-admin/messaging').Messaging} messaging
 * @returns {Promise<{ subscribedCount: number, removedCount: number }>}
 */
export async function syncTokensToDailyNewsTopic(db, messaging) {
  let subscribedCount = 0;
  let removedCount = 0;

  const snap = await db.collection('fcm_tokens').get();
  if (snap.empty) {
    return { subscribedCount: 0, removedCount: 0 };
  }

  const pendingDocs = snap.docs.filter((doc) => doc.data()?.token && doc.data()?.subscribed !== true);
  if (pendingDocs.length === 0) {
    return { subscribedCount: snap.size, removedCount: 0 };
  }

  const CHUNK = 500;
  for (let i = 0; i < pendingDocs.length; i += CHUNK) {
    const slice = pendingDocs.slice(i, i + CHUNK);
    const tokens = slice.map((d) => d.data().token);
    const res = await messaging.subscribeToTopic(tokens, DAILY_NEWS_TOPIC);

    const errorIndices = new Set();
    for (const errEntry of res.errors || []) {
      errorIndices.add(errEntry.index);
      const code = errEntry.error?.code || '';
      if (
        code.includes('registration-token-not-registered') ||
        code.includes('invalid-argument')
      ) {
        await slice[errEntry.index].ref.delete().catch(() => {});
        removedCount += 1;
      }
    }

    const batch = db.batch();
    const nowIso = new Date().toISOString();
    slice.forEach((doc, idx) => {
      if (!errorIndices.has(idx)) {
        batch.set(
          doc.ref,
          { subscribed: true, topic: DAILY_NEWS_TOPIC, subscribedAt: nowIso },
          { merge: true }
        );
        subscribedCount += 1;
      }
    });
    await batch.commit();
  }

  return { subscribedCount, removedCount };
}

/**
 * Sends the daily summary notification to FCM topic `daily_news`.
 * @param {object} params
 */
export async function sendDailyPushNotification({
  db,
  messaging,
  dateStr,
  isWeekendRollup,
  articles,
  dailySummaryTr,
  siteUrl,
}) {
  if (!db || !messaging) {
    return { skipped: true, reason: 'firebase_not_configured' };
  }

  const syncRes = await syncTokensToDailyNewsTopic(db, messaging);
  console.log(
    `[firebase] Topic sync (${DAILY_NEWS_TOPIC}): active/subscribed=${syncRes.subscribedCount}, removed=${syncRes.removedCount}`
  );

  const count = articles.length;
  const topTitles = [...articles]
    .sort((a, b) => (b.importance || 3) - (a.importance || 3))
    .slice(0, 2)
    .map((a) => `• ${a.titleTr || a.title}`);

  const title = isWeekendRollup
    ? `Hafta Sonu & Pazartesi Özeti (${count} haber)`
    : `Günlük Haber Özeti (${count} haber)`;

  const bodyText =
    topTitles.length > 0
      ? topTitles.join('\n').slice(0, 220)
      : (dailySummaryTr || 'Yeni bülten hazır.').slice(0, 220);

  const targetLink = siteUrl
    ? `${siteUrl.replace(/\/+$/, '')}/?date=${encodeURIComponent(dateStr)}`
    : `./?date=${encodeURIComponent(dateStr)}`;

  const message = {
    topic: DAILY_NEWS_TOPIC,
    notification: {
      title,
      body: bodyText,
    },
    data: {
      date: dateStr,
      count: String(count),
      isWeekendRollup: String(Boolean(isWeekendRollup)),
      link: targetLink,
    },
    webpush: {
      headers: { Urgency: 'high' },
      notification: {
        title,
        body: bodyText,
        icon: './icons/icon-192.png',
        badge: './icons/badge-72.png',
        tag: `daily-news-${dateStr}`,
      },
      fcmOptions: {
        link: targetLink,
      },
    },
    android: {
      priority: 'high',
      notification: {
        channelId: DAILY_NEWS_TOPIC,
        tag: `daily-news-${dateStr}`,
      },
    },
  };

  const messageId = await messaging.send(message);
  console.log(`[firebase] Sent FCM notification to topic "${DAILY_NEWS_TOPIC}": ${messageId}`);
  return { skipped: false, messageId };
}
