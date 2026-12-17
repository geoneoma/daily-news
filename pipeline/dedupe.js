import { createHash } from 'node:crypto';
import { cutoffDateStr } from './time.js';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'oc',
  'cmpid',
]);

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'new',
  'are',
  'was',
  've',
  'ile',
  'için',
  'bir',
  'olan',
  'daha',
  'gibi',
]);

/**
 * Normalizes a URL by stripping www., fragments, trailing slashes, and tracking params.
 * @param {string} rawUrl
 * @returns {string}
 */
export function canonicalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname) pathname = '/';
    const search = parsed.searchParams.toString();
    return `${parsed.protocol}//${parsed.hostname}${pathname}${search ? `?${search}` : ''}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

/**
 * Normalizes a headline for duplicate matching across sources.
 * @param {string} title
 * @returns {string}
 */
export function normalizeTitle(title) {
  if (!title || typeof title !== 'string') return '';
  return title
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleTokens(normalized) {
  return normalized
    .split(' ')
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

/**
 * Computes token Jaccard similarity between two raw or normalized titles.
 * @param {string} titleA
 * @param {string} titleB
 * @returns {number}
 */
export function titleSimilarity(titleA, titleB) {
  const tokensA = new Set(titleTokens(normalizeTitle(titleA)));
  const tokensB = new Set(titleTokens(normalizeTitle(titleB)));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Generates a deterministic 16-char hex ID from canonical URL and normalized title.
 * @param {string} canonicalUrl
 * @param {string} normalizedTitle
 * @returns {string}
 */
export function makeArticleId(canonicalUrl, normalizedTitle) {
  return createHash('sha256')
    .update(`${canonicalUrl}|${normalizedTitle}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Deduplicates incoming articles against existing ones and within the incoming batch itself.
 * Matches exact canonical URLs, exact normalized titles, or high Jaccard title overlap (>= 0.78).
 * @param {Array} incoming
 * @param {Array} [existing]
 * @returns {Array} Only newly accepted unique articles
 */
export function deduplicateArticles(incoming, existing = []) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const seenTokenSets = [];

  for (const item of existing) {
    const cUrl = item.canonicalUrl || canonicalizeUrl(item.url);
    const nTitle = item.normalizedTitle || normalizeTitle(item.title);
    if (cUrl) seenUrls.add(cUrl);
    if (nTitle) {
      seenTitles.add(nTitle);
      const tokens = titleTokens(nTitle);
      if (tokens.length >= 4) seenTokenSets.push(new Set(tokens));
    }
  }

  const accepted = [];
  for (const raw of incoming) {
    const canonicalUrl = canonicalizeUrl(raw.url);
    const normalizedTitle = normalizeTitle(raw.title);
    if (!canonicalUrl || !normalizedTitle) continue;

    if (seenUrls.has(canonicalUrl) || seenTitles.has(normalizedTitle)) {
      continue;
    }

    const tokens = titleTokens(normalizedTitle);
    let isFuzzyDup = false;
    if (tokens.length >= 4) {
      const candidateSet = new Set(tokens);
      for (const prevSet of seenTokenSets) {
        let intersection = 0;
        for (const t of candidateSet) {
          if (prevSet.has(t)) intersection += 1;
        }
        const union = candidateSet.size + prevSet.size - intersection;
        if (union > 0 && intersection / union >= 0.78) {
          isFuzzyDup = true;
          break;
        }
      }
    }
    if (isFuzzyDup) continue;

    seenUrls.add(canonicalUrl);
    seenTitles.add(normalizedTitle);
    if (tokens.length >= 4) seenTokenSets.push(new Set(tokens));

    accepted.push({
      ...raw,
      id: raw.id || makeArticleId(canonicalUrl, normalizedTitle),
      canonicalUrl,
      normalizedTitle,
    });
  }

  return accepted;
}

/**
 * Drops articles older than retentionDays relative to Istanbul today.
 * @param {Array} articles
 * @param {number} [retentionDays]
 * @param {Date} [now]
 * @returns {Array}
 */
export function pruneArchive(articles, retentionDays = 30, now = new Date()) {
  const cutoff = cutoffDateStr(retentionDays, now);
  return articles.filter((article) => {
    const dateKey = article.publishDate || '';
    return dateKey >= cutoff;
  });
}

/**
 * Rebuilds the sorted `days` metadata list from active articles while preserving
 * previously generated daily summaries.
 * @param {Array} articles
 * @param {Array} [existingDays]
 * @returns {Array<{ date: string, isWeekendRollup: boolean, dailySummaryTr: string, count: number }>}
 */
export function buildDaySummaries(articles, existingDays = []) {
  const existingMap = new Map(existingDays.map((d) => [d.date, d]));
  const grouped = new Map();

  for (const article of articles) {
    const date = article.publishDate;
    if (!date) continue;
    if (!grouped.has(date)) grouped.set(date, []);
    grouped.get(date).push(article);
  }

  return [...grouped.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const prev = existingMap.get(date);
      const hasWeekendItems = list.some((a) => a.isWeekendItem);
      return {
        date,
        isWeekendRollup: prev?.isWeekendRollup ?? hasWeekendItems,
        dailySummaryTr:
          prev?.dailySummaryTr ||
          `${date} tarihinde ${list.length} haber derlendi.`,
        count: list.length,
      };
    });
}
