import nodemailer from 'nodemailer';
import { CATEGORIES } from './sources.js';

const CATEGORY_META = new Map(CATEGORIES.map((c) => [c.id, c]));

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmailHtml({ dateStr, isWeekendRollup, articles, dailySummaryTr, siteUrl }) {
  const grouped = new Map();
  for (const article of articles) {
    if (!grouped.has(article.category)) grouped.set(article.category, []);
    grouped.get(article.category).push(article);
  }

  const sectionsHtml = [...grouped.entries()]
    .map(([catId, items]) => {
      const meta = CATEGORY_META.get(catId) || { label: catId, color: '#38bdf8' };
      const itemsHtml = items
        .map(
          (item) => `
          <div style="margin-bottom:14px;padding:12px 14px;background:#131722;border:1px solid #22283a;border-radius:10px;">
            <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">${escapeHtml(item.source)}</div>
            <a href="${escapeHtml(item.url)}" style="color:#f8fafc;font-size:15px;font-weight:600;text-decoration:none;display:block;margin-bottom:6px;">
              ${escapeHtml(item.titleTr || item.title)}
            </a>
            <div style="font-size:13px;line-height:1.5;color:#cbd5e1;">
              ${escapeHtml(item.summaryTr || item.summary)}
            </div>
          </div>`
        )
        .join('');

      return `
        <div style="margin-top:22px;">
          <h2 style="font-size:15px;color:${meta.color};margin:0 0 10px;border-bottom:1px solid #1e293b;padding-bottom:6px;">
            ${escapeHtml(meta.label)} (${items.length})
          </h2>
          ${itemsHtml}
        </div>`;
    })
    .join('');

  const appLink = siteUrl
    ? `${siteUrl.replace(/\/+$/, '')}/?date=${encodeURIComponent(dateStr)}`
    : '';

  return `<!doctype html>
<html lang="tr">
<body style="margin:0;padding:0;background:#090b10;color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:640px;margin:0 auto;padding:24px 16px;">
    <div style="padding:18px;background:#111622;border:1px solid #22293a;border-radius:14px;">
      <div style="font-size:12px;color:#38bdf8;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">
        ${isWeekendRollup ? 'Hafta Sonu + Pazartesi Toplu Özeti' : 'Sabah Haber Bülteni'} · ${escapeHtml(dateStr)}
      </div>
      <h1 style="margin:8px 0 10px;font-size:20px;color:#ffffff;">Günlük Haberler (${articles.length} gelişme)</h1>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#cbd5e1;">${escapeHtml(dailySummaryTr)}</p>
      ${
        appLink
          ? `<div style="margin-top:16px;">
              <a href="${escapeHtml(appLink)}" style="display:inline-block;background:#38bdf8;color:#090b10;font-weight:700;font-size:13px;padding:10px 16px;border-radius:8px;text-decoration:none;">
                Uygulamada Aç
              </a>
            </div>`
          : ''
      }
    </div>
    ${sectionsHtml}
    <p style="margin-top:24px;font-size:12px;color:#64748b;text-align:center;">
      Bu e-posta Günlük Haberler uygulamasındaki Ayarlar panelinden açılıp kapatılabilir.
    </p>
  </div>
</body>
</html>`;
}

/**
 * Sends the daily digest email via Gmail SMTP when enabled in Firestore settings.
 * @param {object} params
 * @returns {Promise<{ skipped: boolean, reason?: string, messageId?: string }>}
 */
export async function sendDailyEmail({
  dateStr,
  isWeekendRollup,
  articles,
  dailySummaryTr,
  siteUrl,
  emailEnabled,
}) {
  if (!emailEnabled) {
    console.log('[mailer] Email sending is disabled in app settings (app_settings/global).');
    return { skipped: true, reason: 'disabled_in_settings' };
  }

  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  const to = (process.env.GMAIL_TO || user || '').trim();

  if (!user || !pass || !to) {
    console.log('[mailer] GMAIL_USER or GMAIL_APP_PASSWORD is missing; skipping email.');
    return { skipped: true, reason: 'missing_credentials' };
  }

  if (!articles || articles.length === 0) {
    console.log('[mailer] No new articles to email.');
    return { skipped: true, reason: 'no_articles' };
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });

  const subjectPrefix = isWeekendRollup
    ? 'Hafta Sonu + Pazartesi Haber Özeti'
    : 'Günlük Haber Özeti';
  const subject = `${subjectPrefix} (${dateStr}) · ${articles.length} Haber`;

  const textLines = [
    `${subject}`,
    '',
    dailySummaryTr,
    '',
    ...articles.map(
      (a) => `- [${CATEGORY_META.get(a.category)?.label || a.category}] ${a.titleTr || a.title}\n  ${a.url}`
    ),
  ];

  const info = await transporter.sendMail({
    from: `"Günlük Haberler" <${user}>`,
    to,
    subject,
    text: textLines.join('\n'),
    html: buildEmailHtml({ dateStr, isWeekendRollup, articles, dailySummaryTr, siteUrl }),
  });

  console.log(`[mailer] Sent daily digest email to ${to}: ${info.messageId}`);
  return { skipped: false, messageId: info.messageId };
}
