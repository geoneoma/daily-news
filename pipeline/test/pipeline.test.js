import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDaySummaries,
  canonicalizeUrl,
  deduplicateArticles,
  normalizeTitle,
  pruneArchive,
  titleSimilarity,
} from '../dedupe.js';
import { filterKapDisclosures } from '../sources.js';
import { enrichArticlesWithGemini } from '../summarize.js';
import { getIstanbulDateParts, parseKapDateToIso } from '../time.js';

test('canonicalizeUrl strips www, trailing slash, hash, and tracking params', () => {
  const a = canonicalizeUrl('https://www.electrek.co/2026/12/15/tesla-news/?utm_source=rss&fbclid=123#top');
  const b = canonicalizeUrl('https://electrek.co/2026/12/15/tesla-news');
  assert.equal(a, b);
  assert.equal(a, 'https://electrek.co/2026/12/15/tesla-news');
});

test('deduplicateArticles removes URL duplicates, exact title duplicates, and high-overlap titles', () => {
  const existing = [
    {
      title: 'OpenAI launches new reasoning model for developers',
      url: 'https://openai.com/news/new-reasoning-model/',
    },
  ];
  const incoming = [
    // Exact URL duplicate with tracking param
    {
      title: 'Different title same url',
      url: 'https://www.openai.com/news/new-reasoning-model?utm_medium=social',
    },
    // High overlap title duplicate
    {
      title: 'OpenAI launches a new reasoning model for developers today',
      url: 'https://another-blog.com/openai-reasoning',
    },
    // Distinct article
    {
      title: 'Ford Otosan 2026 yatırımlarını duyurdu',
      url: 'https://www.kap.org.tr/tr/Bildirim/123456',
    },
  ];

  const unique = deduplicateArticles(incoming, existing);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].title, 'Ford Otosan 2026 yatırımlarını duyurdu');
  assert.ok(titleSimilarity(existing[0].title, incoming[1].title) >= 0.78);
});

test('normalizeTitle handles Turkish diacritics consistently', () => {
  assert.equal(normalizeTitle('Şarj İstasyonları ve Elektrikli Araçlar!'), 'sarj istasyonlari ve elektrikli araclar');
});

test('pruneArchive drops items older than 30 days in Europe/Istanbul', () => {
  const now = new Date('2026-12-17T05:00:00Z'); // 2026-12-17 08:00 Istanbul
  const articles = [
    { id: '1', publishDate: '2026-12-17', publishedAt: '2026-12-17T05:00:00Z' },
    { id: '2', publishDate: '2026-11-18', publishedAt: '2026-11-18T05:00:00Z' }, // 29 days ago -> keep
    { id: '3', publishDate: '2026-11-17', publishedAt: '2026-11-17T05:00:00Z' }, // 30 days ago -> drop
  ];
  const pruned = pruneArchive(articles, 30, now);
  assert.deepEqual(
    pruned.map((a) => a.id),
    ['1', '2']
  );
});

test('parseKapDateToIso parses DD.MM.YYYY HH:mm:ss as Europe/Istanbul (+03:00)', () => {
  const iso = parseKapDateToIso('03.12.2026 17:59:45');
  assert.equal(iso, '2026-12-03T14:59:45.000Z');
  const parts = getIstanbulDateParts(iso);
  assert.equal(parts.dateStr, '2026-12-03');
  assert.equal(parts.hour, 17);
});

test('filterKapDisclosures excludes mass multi-stock MKK notices while keeping Ford Otosan disclosures', () => {
  const raw = [
    {
      kapTitle: 'MERKEZİ KAYIT KURULUŞU A.Ş.',
      relatedStocks: 'AKBNK, AKFIS, AKGRT, AKSEN, AKSUE, AKYHO, FROTO, GARAN, ISCTR, KCHOL',
    },
    {
      kapTitle: 'FORD OTOMOTİV SANAYİ A.Ş.',
      relatedStocks: 'FROTO',
    },
  ];
  const filtered = filterKapDisclosures(raw);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].kapTitle, 'FORD OTOMOTİV SANAYİ A.Ş.');
});

test('enrichArticlesWithGemini falls back cleanly when API key is missing', async () => {
  const sample = [
    {
      id: 'abc',
      category: 'openai',
      title: 'OpenAI ships new update',
      summary: 'Details about the update.',
    },
  ];
  const res = await enrichArticlesWithGemini(sample, { isWeekendRollup: true, apiKey: '' });
  assert.equal(res.usedGemini, false);
  assert.equal(res.articles[0].titleTr, 'OpenAI ships new update');
  assert.match(res.dailySummaryTr, /Hafta sonu/);
});

test('buildDaySummaries sorts newest-first and preserves weekend rollup flags', () => {
  const articles = [
    { id: '1', publishDate: '2026-12-14', isWeekendItem: true },
    { id: '2', publishDate: '2026-12-17', isWeekendItem: false },
  ];
  const days = buildDaySummaries(articles, [
    { date: '2026-12-14', isWeekendRollup: true, dailySummaryTr: 'Pazartesi özeti', count: 1 },
  ]);
  assert.equal(days[0].date, '2026-12-17');
  assert.equal(days[1].date, '2026-12-14');
  assert.equal(days[1].isWeekendRollup, true);
});
