import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDaySummaries, deduplicateArticles, pruneArchive } from './dedupe.js';
import { getAppPreferences, initFirebase, sendDailyPushNotification } from './firebase.js';
import { sendDailyEmail } from './mailer.js';
import { CATEGORIES, fetchAllSources } from './sources.js';
import { enrichArticlesWithGemini } from './summarize.js';
import { getIstanbulDateParts } from './time.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const ARCHIVE_PATH = resolve(ROOT_DIR, 'public/archive-30d.json');
const WEEKEND_BUFFER_PATH = resolve(ROOT_DIR, 'data/weekend-buffer.json');

function readJsonSafe(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.warn(`[run] Could not parse ${filePath}: ${err.message}`);
    return fallback;
  }
}

function writeJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function parseArgs(argv) {
  const flags = {
    dryRun: false,
    skipNotify: false,
    forceNotify: process.env.FORCE_NOTIFY === 'true',
    simulateDay: process.env.SIMULATE_DAY || 'auto',
  };

  for (const arg of argv) {
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--skip-notify') flags.skipNotify = true;
    else if (arg === '--force-notify') flags.forceNotify = true;
    else if (arg.startsWith('--simulate-day=')) {
      flags.simulateDay = arg.split('=')[1] || 'auto';
    }
  }
  return flags;
}

function resolveDayMode(weekday, simulateDay) {
  if (simulateDay === 'weekend') return 'weekend';
  if (simulateDay === 'monday') return 'monday';
  if (simulateDay === 'weekday') return 'weekday';
  if (weekday === 0 || weekday === 6) return 'weekend';
  if (weekday === 1) return 'monday';
  return 'weekday';
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const now = new Date();
  const istanbul = getIstanbulDateParts(now);
  const mode = resolveDayMode(istanbul.weekday, flags.simulateDay);
  const isInitialBootstrap = !existsSync(ARCHIVE_PATH) ||
    (readJsonSafe(ARCHIVE_PATH, { articles: [] }).articles || []).length === 0;

  console.log(
    `[run] Istanbul time: ${istanbul.formattedTr} (${istanbul.dateStr}), mode=${mode}, bootstrap=${isInitialBootstrap}, dryRun=${flags.dryRun}`
  );

  const archive = readJsonSafe(ARCHIVE_PATH, {
    generatedAt: null,
    timezone: 'Europe/Istanbul',
    retentionDays: 30,
    categories: CATEGORIES,
    days: [],
    articles: [],
  });
  const weekendBuffer = readJsonSafe(WEEKEND_BUFFER_PATH, {
    updatedAt: null,
    articles: [],
  });

  const maxAgeHours = isInitialBootstrap ? 168 : mode === 'monday' ? 96 : 72;
  const kapLookbackDays = isInitialBootstrap ? 14 : 7;

  const { articles: fetchedRaw, stats } = await fetchAllSources({
    maxAgeHours,
    kapLookbackDays,
  });

  for (const s of stats) {
    if (s.ok) console.log(`  ✓ ${s.name}: ${s.kept}/${s.fetched} kept`);
    else console.log(`  ✗ ${s.name}: ${s.error}`);
  }

  // Weekend mode: accumulate into weekend-buffer.json and hold notifications until Monday
  if (mode === 'weekend' && !flags.forceNotify) {
    const combinedExisting = [
      ...(archive.articles || []),
      ...(weekendBuffer.articles || []),
    ];
    const newlyBuffered = deduplicateArticles(fetchedRaw, combinedExisting).map((a) => ({
      ...a,
      isWeekendItem: true,
    }));

    const updatedBuffer = {
      updatedAt: now.toISOString(),
      articles: [...(weekendBuffer.articles || []), ...newlyBuffered],
    };

    console.log(
      `[run] Weekend buffer mode: +${newlyBuffered.length} new items buffered (total=${updatedBuffer.articles.length}).`
    );

    if (!flags.dryRun) {
      writeJson(WEEKEND_BUFFER_PATH, updatedBuffer);
    }
    return;
  }

  // Weekday or Monday Rollup
  const isWeekendRollup = mode === 'monday' && (weekendBuffer.articles || []).length > 0;
  const bufferedItems = mode === 'monday'
    ? (weekendBuffer.articles || []).map((a) => ({ ...a, isWeekendItem: true }))
    : [];

  const freshUnique = deduplicateArticles(
    [...bufferedItems, ...fetchedRaw],
    archive.articles || []
  );

  // Assign publishDate in Europe/Istanbul:
  // On normal runs, all newly published items land on today's digest;
  // on initial bootstrap, distribute items by their actual publishedAt Istanbul date so the 30-day strip is immediately populated.
  const datedItems = freshUnique.map((item) => {
    const itemIstanbulDate = getIstanbulDateParts(item.publishedAt).dateStr;
    const publishDate = isInitialBootstrap ? itemIstanbulDate : istanbul.dateStr;
    return {
      ...item,
      publishDate,
    };
  });

  console.log(
    `[run] Deduplicated new articles: ${datedItems.length} (from ${bufferedItems.length} weekend buffered + ${fetchedRaw.length} live fetched).`
  );

  const todaysItems = datedItems.filter((a) => a.publishDate === istanbul.dateStr);
  const olderBootstrapItems = datedItems.filter((a) => a.publishDate !== istanbul.dateStr);

  // Enrich today's items + generate daily summary
  const todayResult = await enrichArticlesWithGemini(todaysItems, { isWeekendRollup });
  // Enrich historical bootstrap items if any (without generating today's banner)
  const olderResult =
    olderBootstrapItems.length > 0
      ? await enrichArticlesWithGemini(olderBootstrapItems, { isWeekendRollup: false })
      : { articles: [] };

  console.log(`[run] Gemini enrichment active: ${todayResult.usedGemini}`);

  const mergedArticles = pruneArchive(
    [...todayResult.articles, ...olderResult.articles, ...(archive.articles || [])],
    30,
    now
  ).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const existingDays = (archive.days || []).map((d) =>
    d.date === istanbul.dateStr
      ? {
          ...d,
          isWeekendRollup: d.isWeekendRollup || isWeekendRollup,
          dailySummaryTr:
            todaysItems.length > 0 ? todayResult.dailySummaryTr : d.dailySummaryTr,
        }
      : d
  );

  if (todaysItems.length > 0 && !existingDays.some((d) => d.date === istanbul.dateStr)) {
    existingDays.unshift({
      date: istanbul.dateStr,
      isWeekendRollup,
      dailySummaryTr: todayResult.dailySummaryTr,
      count: todaysItems.length,
    });
  }

  const nextArchive = {
    generatedAt: now.toISOString(),
    timezone: 'Europe/Istanbul',
    retentionDays: 30,
    categories: CATEGORIES,
    days: buildDaySummaries(mergedArticles, existingDays),
    articles: mergedArticles,
  };

  if (!flags.dryRun) {
    writeJson(ARCHIVE_PATH, nextArchive);
    if (mode === 'monday') {
      writeJson(WEEKEND_BUFFER_PATH, { updatedAt: now.toISOString(), articles: [] });
    }
    console.log(
      `[run] Saved ${ARCHIVE_PATH} (${mergedArticles.length} total articles across ${nextArchive.days.length} days).`
    );
  } else {
    console.log('[run] Dry-run mode: skipped writing archive-30d.json.');
  }

  if (flags.dryRun || flags.skipNotify) {
    console.log('[run] Notification delivery skipped (--dry-run or --skip-notify).');
    return;
  }

  const notifyArticles =
    todaysItems.length > 0 ? todayResult.articles : mergedArticles.slice(0, 8);
  const siteUrl = process.env.SITE_URL?.trim() || '';
  const fb = initFirebase();
  const prefs = await getAppPreferences(fb?.db || null);

  if (prefs.pushEnabled) {
    try {
      await sendDailyPushNotification({
        db: fb?.db || null,
        messaging: fb?.messaging || null,
        dateStr: istanbul.dateStr,
        isWeekendRollup,
        articles: notifyArticles,
        dailySummaryTr: todayResult.dailySummaryTr,
        siteUrl,
      });
    } catch (err) {
      console.error(`[run] FCM notification error: ${err.message}`);
    }
  } else {
    console.log('[run] Push notifications disabled in app_settings/global.');
  }

  try {
    await sendDailyEmail({
      dateStr: istanbul.dateStr,
      isWeekendRollup,
      articles: notifyArticles,
      dailySummaryTr: todayResult.dailySummaryTr,
      siteUrl,
      emailEnabled: prefs.emailEnabled,
    });
  } catch (err) {
    console.error(`[run] Email sending error: ${err.message}`);
  }
}

main().catch((err) => {
  console.error('[run] Fatal pipeline error:', err);
  process.exitCode = 1;
});
