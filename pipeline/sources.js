import { XMLParser } from 'fast-xml-parser';
import { getIstanbulDateParts, parseKapDateToIso } from './time.js';

export const CATEGORIES = [
  { id: 'openai', label: 'OpenAI', color: '#10a37f' },
  { id: 'anthropic', label: 'Anthropic', color: '#d97757' },
  { id: 'gemini', label: 'Google Gemini', color: '#4285f4' },
  { id: 'ev', label: 'Elektrikli Araçlar', color: '#22c55e' },
  { id: 'auto', label: 'Otomotiv', color: '#f59e0b' },
  { id: 'ford-kap', label: 'Ford Otosan (KAP)', color: '#38bdf8' },
];

export const FROTO_MKK_OID = '4028e4a140f2ed72014106890fae0138';

const EV_KEYWORDS_REGEX =
  /\b(ev|evs|electric\s+vehicle|battery|bev|phev|charging|supercharger|tesla|rivian|lucid|byd|togg|elektrikli|batarya|şarj)\b/i;

export const RSS_SOURCES = [
  {
    id: 'openai-news',
    name: 'OpenAI News',
    url: 'https://openai.com/news/rss.xml',
    category: 'openai',
    lang: 'en',
    maxItems: 10,
  },
  {
    id: 'anthropic-news',
    name: 'Anthropic News',
    url: 'https://raw.githubusercontent.com/Olshansk/rss-feeds/main/feeds/feed_anthropic_news.xml',
    category: 'anthropic',
    lang: 'en',
    maxItems: 10,
  },
  {
    id: 'google-gemini',
    name: 'Google Gemini Blog',
    url: 'https://blog.google/products/gemini/rss/',
    category: 'gemini',
    lang: 'en',
    maxItems: 8,
  },
  {
    id: 'google-ai',
    name: 'Google AI Blog',
    url: 'https://blog.google/technology/ai/rss/',
    category: 'gemini',
    lang: 'en',
    maxItems: 8,
  },
  {
    id: 'deepmind-blog',
    name: 'Google DeepMind',
    url: 'https://deepmind.google/blog/rss.xml',
    category: 'gemini',
    lang: 'en',
    maxItems: 6,
  },
  {
    id: 'electrek',
    name: 'Electrek',
    url: 'https://electrek.co/feed/',
    category: 'ev',
    lang: 'en',
    maxItems: 12,
  },
  {
    id: 'insideevs',
    name: 'InsideEVs',
    url: 'https://insideevs.com/rss/news/all/',
    category: 'ev',
    lang: 'en',
    maxItems: 12,
  },
  {
    id: 'motor1-tr',
    name: 'Motor1 Türkiye',
    url: 'https://tr.motor1.com/rss/news/all/',
    category: 'auto',
    lang: 'tr',
    maxItems: 12,
    promoteEv: true,
  },
  {
    id: 'motor1-global',
    name: 'Motor1 Global',
    url: 'https://www.motor1.com/rss/news/all/',
    category: 'auto',
    lang: 'en',
    maxItems: 10,
    promoteEv: true,
  },
  {
    id: 'carscoops',
    name: 'Carscoops',
    url: 'https://www.carscoops.com/feed/',
    category: 'auto',
    lang: 'en',
    maxItems: 10,
    promoteEv: true,
  },
  {
    id: 'ford-otosan-gnews',
    name: 'Ford Otosan Haberleri',
    url: 'https://news.google.com/rss/search?q=%22Ford+Otosan%22+OR+%22FROTO%22+KAP+when:7d&hl=tr&gl=TR&ceid=TR:tr',
    category: 'ford-kap',
    lang: 'tr',
    maxItems: 10,
  },
];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Strips HTML tags and decodes common HTML entities cleanly.
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanHtmlText(raw) {
  if (raw == null) return '';
  let text = typeof raw === 'string' ? raw : typeof raw === 'object' ? raw['#text'] ?? '' : String(raw);
  text = text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 500 ? `${text.slice(0, 497).trim()}...` : text;
}

function extractLink(item) {
  if (!item) return '';
  if (typeof item.link === 'string') return item.link.trim();
  if (Array.isArray(item.link)) {
    const alt = item.link.find((l) => l?.['@_rel'] === 'alternate') || item.link[0];
    return (typeof alt === 'string' ? alt : alt?.['@_href'] || alt?.['#text'] || '').trim();
  }
  if (item.link && typeof item.link === 'object') {
    return (item.link['@_href'] || item.link['#text'] || '').trim();
  }
  if (typeof item.guid === 'string' && item.guid.startsWith('http')) return item.guid.trim();
  if (item.guid?.['#text'] && String(item.guid['#text']).startsWith('http')) {
    return String(item.guid['#text']).trim();
  }
  return '';
}

function parseDateSafe(raw) {
  if (!raw) return null;
  const d = new Date(String(raw).trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseFeedItems(xmlText, source) {
  const parsed = xmlParser.parse(xmlText);
  let rawItems = [];

  if (parsed?.rss?.channel?.item) {
    rawItems = Array.isArray(parsed.rss.channel.item)
      ? parsed.rss.channel.item
      : [parsed.rss.channel.item];
  } else if (parsed?.feed?.entry) {
    rawItems = Array.isArray(parsed.feed.entry) ? parsed.feed.entry : [parsed.feed.entry];
  } else if (parsed?.['rdf:RDF']?.item) {
    rawItems = Array.isArray(parsed['rdf:RDF'].item)
      ? parsed['rdf:RDF'].item
      : [parsed['rdf:RDF'].item];
  }

  return rawItems
    .slice(0, source.maxItems || 10)
    .map((item) => {
      const title = cleanHtmlText(item.title);
      const url = extractLink(item);
      const summary = cleanHtmlText(
        item.description || item.summary || item['content:encoded'] || item.content || ''
      );
      const publishedAt =
        parseDateSafe(item.pubDate || item.published || item.updated || item['dc:date']) ||
        new Date().toISOString();

      let category = source.category;
      if (source.promoteEv && EV_KEYWORDS_REGEX.test(`${title} ${summary}`)) {
        category = 'ev';
      }

      return {
        title,
        summary,
        url,
        source: source.name,
        category,
        lang: source.lang,
        publishedAt,
      };
    })
    .filter((item) => item.title && item.url);
}

/**
 * Fallback scraper for Anthropic /news page when the RSS mirror fails or returns empty.
 * @returns {Promise<Array>}
 */
async function fetchAnthropicHtmlFallback() {
  const res = await fetch('https://www.anthropic.com/news', {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Anthropic HTML HTTP ${res.status}`);
  const html = await res.text();
  const seen = new Set();
  const items = [];
  const regex = /href="(\/news\/[a-z0-9-]+)"[^>]*>([\s\S]{3,160}?)<\/a>/gi;
  for (const match of html.matchAll(regex)) {
    const slug = match[1];
    if (seen.has(slug)) continue;
    const title = cleanHtmlText(match[2]);
    if (!title || title.length < 12) continue;
    seen.add(slug);
    items.push({
      title,
      summary: 'Anthropic resmi duyuru sayfasından alındı.',
      url: `https://www.anthropic.com${slug}`,
      source: 'Anthropic News',
      category: 'anthropic',
      lang: 'en',
      publishedAt: new Date().toISOString(),
    });
    if (items.length >= 6) break;
  }
  return items;
}

/**
 * Filters raw KAP disclosures to avoid noisy mass MKK/SPK announcements affecting 20+ stocks.
 * @param {Array} disclosures
 * @returns {Array}
 */
export function filterKapDisclosures(disclosures) {
  if (!Array.isArray(disclosures)) return [];
  return disclosures.filter((item) => {
    const kapTitle = String(item.kapTitle || '').toUpperCase();
    const related = String(item.relatedStocks || item.stockCodes || '');
    const stockCount = related
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean).length;
    if (!kapTitle.includes('FORD') && stockCount > 8) {
      return false;
    }
    return true;
  });
}

/**
 * Queries official KAP API for Ford Otosan (FROTO) disclosures.
 * @param {{ lookbackDays?: number }} [opts]
 * @returns {Promise<Array>}
 */
export async function fetchKapFordOtosan({ lookbackDays = 7 } = {}) {
  const now = new Date();
  const from = new Date(now.getTime() - lookbackDays * 86_400_000);
  const body = JSON.stringify({
    fromDate: getIstanbulDateParts(from).dateStr,
    toDate: getIstanbulDateParts(now).dateStr,
    mkkMemberOidList: [FROTO_MKK_OID],
    subjectList: [],
  });
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': USER_AGENT,
    Referer: 'https://www.kap.org.tr/tr/bildirim-sorgu',
    Accept: 'application/json',
  };

  let lastErr;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch('https://www.kap.org.tr/tr/api/disclosure/members/byCriteria', {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`KAP HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('KAP response is not an array');
      if (data.length === 0 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      return filterKapDisclosures(data)
        .slice(0, 12)
        .map((item) => {
          const subject = cleanHtmlText(item.subject || item.disclosureType || 'KAP Bildirimi');
          const summary = cleanHtmlText(item.summary || item.kapTitle || subject);
          const idx = item.disclosureIndex;
          const url = idx
            ? `https://www.kap.org.tr/tr/Bildirim/${idx}`
            : `https://www.kap.org.tr/tr/sirket-bilgileri/ozet/${FROTO_MKK_OID}`;
          return {
            title: `FROTO KAP: ${subject}`,
            summary,
            url,
            source: 'KAP (Ford Otosan)',
            category: 'ford-kap',
            lang: 'tr',
            publishedAt: parseKapDateToIso(item.publishDate) || new Date().toISOString(),
          };
        });
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw lastErr;
}

async function fetchRssSource(source) {
  const res = await fetch(source.url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/rss+xml, application/xml, application/atom+xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xmlText = await res.text();
  return parseFeedItems(xmlText, source);
}

/**
 * Fetches all RSS feeds and the official Ford Otosan KAP endpoint in parallel.
 * Returns normalized articles newer than maxAgeHours along with source diagnostics.
 * @param {{ maxAgeHours?: number, kapLookbackDays?: number }} [opts]
 * @returns {Promise<{ articles: Array, stats: Array }>}
 */
export async function fetchAllSources({ maxAgeHours = 72, kapLookbackDays = 7 } = {}) {
  const cutoffMs = Date.now() - maxAgeHours * 3_600_000;
  const stats = [];
  const collected = [];

  const rssResults = await Promise.allSettled(
    RSS_SOURCES.map(async (source) => {
      try {
        let items = await fetchRssSource(source);
        if (source.id === 'anthropic-news' && items.length === 0) {
          items = await fetchAnthropicHtmlFallback();
        }
        return { source, items };
      } catch (err) {
        if (source.id === 'anthropic-news') {
          const fallbackItems = await fetchAnthropicHtmlFallback();
          return { source: { ...source, name: 'Anthropic News (HTML)' }, items: fallbackItems };
        }
        throw err;
      }
    })
  );

  for (let i = 0; i < rssResults.length; i += 1) {
    const src = RSS_SOURCES[i];
    const result = rssResults[i];
    if (result.status === 'fulfilled') {
      const fresh = result.value.items.filter(
        (item) => Date.parse(item.publishedAt) >= cutoffMs
      );
      collected.push(...fresh);
      stats.push({
        id: src.id,
        name: result.value.source.name,
        ok: true,
        fetched: result.value.items.length,
        kept: fresh.length,
      });
    } else {
      console.warn(`[sources] ${src.name} failed: ${result.reason?.message || result.reason}`);
      stats.push({
        id: src.id,
        name: src.name,
        ok: false,
        error: result.reason?.message || String(result.reason),
      });
    }
  }

  try {
    const kapItems = await fetchKapFordOtosan({ lookbackDays: kapLookbackDays });
    const freshKap = kapItems.filter((item) => Date.parse(item.publishedAt) >= cutoffMs);
    collected.push(...freshKap);
    stats.push({
      id: 'kap-froto-api',
      name: 'KAP Resmi API (FROTO)',
      ok: true,
      fetched: kapItems.length,
      kept: freshKap.length,
    });
  } catch (err) {
    console.warn(`[sources] KAP Resmi API failed: ${err?.message || err}`);
    stats.push({
      id: 'kap-froto-api',
      name: 'KAP Resmi API (FROTO)',
      ok: false,
      error: err?.message || String(err),
    });
  }

  return { articles: collected, stats };
}
