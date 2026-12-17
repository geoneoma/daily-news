import { CATEGORIES } from './sources.js';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const CATEGORY_LABEL_MAP = new Map(CATEGORIES.map((c) => [c.id, c.label]));

/**
 * Builds a deterministic Turkish fallback summary without calling an LLM.
 * @param {Array} articles
 * @param {{ isWeekendRollup?: boolean }} [opts]
 * @returns {string}
 */
export function buildFallbackDailySummary(articles, { isWeekendRollup = false } = {}) {
  if (!articles || articles.length === 0) {
    return isWeekendRollup
      ? 'Hafta sonu ve Pazartesi sabahı için yeni bir gelişme bulunamadı.'
      : 'Bugün için yeni bir haber bulunamadı.';
  }
  const counts = new Map();
  for (const a of articles) {
    counts.set(a.category, (counts.get(a.category) || 0) + 1);
  }
  const breakdown = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([cat, count]) => `${CATEGORY_LABEL_MAP.get(cat) || cat}: ${count}`)
    .join(', ');

  const prefix = isWeekendRollup
    ? 'Hafta sonu ve Pazartesi sabahı toplu bülteninde'
    : 'Sabah bülteninde';
  return `${prefix} toplam ${articles.length} gelişme derlendi (${breakdown}). Detaylar ve orijinal kaynak bağlantıları aşağıda yer alıyor.`;
}

function applyFallbackToArticles(articles) {
  return articles.map((article) => ({
    ...article,
    titleTr: article.titleTr || article.title,
    summaryTr: article.summaryTr || article.summary || article.title,
    importance: article.importance ?? (article.category === 'ford-kap' ? 4 : 3),
  }));
}

async function callGeminiJson(apiKey, prompt) {
  const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned empty text');
  return JSON.parse(text);
}

/**
 * Translates/summarizes new articles into Turkish and builds a daily executive summary
 * using Gemini 2.5 Flash free tier, falling back cleanly if GEMINI_API_KEY is absent or fails.
 * @param {Array} articles
 * @param {{ isWeekendRollup?: boolean, apiKey?: string }} [opts]
 * @returns {Promise<{ articles: Array, dailySummaryTr: string, usedGemini: boolean }>}
 */
export async function enrichArticlesWithGemini(
  articles,
  { isWeekendRollup = false, apiKey = process.env.GEMINI_API_KEY } = {}
) {
  if (!articles || articles.length === 0) {
    return {
      articles: [],
      dailySummaryTr: buildFallbackDailySummary([], { isWeekendRollup }),
      usedGemini: false,
    };
  }

  if (!apiKey || !apiKey.trim()) {
    return {
      articles: applyFallbackToArticles(articles),
      dailySummaryTr: buildFallbackDailySummary(articles, { isWeekendRollup }),
      usedGemini: false,
    };
  }

  const enrichedMap = new Map();
  let usedGemini = false;
  const CHUNK_SIZE = 15;

  for (let i = 0; i < articles.length; i += CHUNK_SIZE) {
    const chunk = articles.slice(i, i + CHUNK_SIZE);
    const payload = chunk.map((a) => ({
      id: a.id,
      category: CATEGORY_LABEL_MAP.get(a.category) || a.category,
      lang: a.lang,
      source: a.source,
      title: a.title,
      summary: (a.summary || '').slice(0, 320),
    }));

    const prompt = `Sen teknoloji, yapay zeka, elektrikli araçlar, otomotiv ve Borsa İstanbul (Ford Otosan KAP) alanlarında uzman bir Türkçe haber editörüsün.
Aşağıdaki haber listesini işle ve JSON olarak şu şemada döndür:
{
  "items": [
    {
      "id": "orijinal id",
      "titleTr": "Kısa, net, akıcı Türkçe başlık (maksimum 110 karakter)",
      "summaryTr": "1-2 cümlelik bilgilendirici, net Türkçe özet",
      "importance": 1-5 arası tam sayı (5 = çok kritik lansman, model çıkışı veya önemli KAP açıklaması)
    }
  ]
}
Kurallar:
- Zaten Türkçe olan (özellikle KAP ve Motor1 Türkiye) haberlerin teknik/resmi anlamını koruyarak başlık ve özetini sadeleştir.
- İngilizce haberleri doğal, doğru teknik Türkçe ile özetle; marka/model/ürün isimlerini (OpenAI, Claude, Anthropic, Gemini, Ford Otosan, FROTO vb.) koru.
- Her girdi öğesi için aynı "id" ile mutlaka bir çıktı üret.

Haberler:
${JSON.stringify(payload)}`;

    try {
      const result = await callGeminiJson(apiKey, prompt);
      const items = Array.isArray(result?.items) ? result.items : [];
      for (const item of items) {
        if (!item?.id) continue;
        enrichedMap.set(item.id, {
          titleTr: String(item.titleTr || '').trim(),
          summaryTr: String(item.summaryTr || '').trim(),
          importance: Math.min(5, Math.max(1, Number(item.importance) || 3)),
        });
      }
      if (items.length > 0) usedGemini = true;
    } catch (err) {
      console.warn(`[gemini] Chunk enrichment fallback: ${err.message}`);
    }
  }

  const enrichedArticles = articles.map((article) => {
    const ai = enrichedMap.get(article.id);
    return {
      ...article,
      titleTr: ai?.titleTr || article.title,
      summaryTr: ai?.summaryTr || article.summary || article.title,
      importance: ai?.importance ?? (article.category === 'ford-kap' ? 4 : 3),
    };
  });

  let dailySummaryTr = buildFallbackDailySummary(enrichedArticles, { isWeekendRollup });
  if (usedGemini) {
    try {
      const topHeadlines = [...enrichedArticles]
        .sort((a, b) => (b.importance || 3) - (a.importance || 3))
        .slice(0, 12)
        .map((a) => `[${CATEGORY_LABEL_MAP.get(a.category) || a.category}] ${a.titleTr}`);

      const overviewPrompt = `Aşağıdaki başlıklara göre kullanıcı için sabah bülteni açılış özeti yaz.
${isWeekendRollup ? 'Not: Bu bülten hafta sonu biriken haberler ile Pazartesi sabahı gelişmelerini birleştiren toplu özettir; bunu ilk cümlede belirt.' : ''}
JSON döndür: { "dailySummaryTr": "2-3 cümlelik akıcı, bilgi yoğun Türkçe özet" }

Başlıklar:
${JSON.stringify(topHeadlines)}`;

      const overview = await callGeminiJson(apiKey, overviewPrompt);
      if (overview?.dailySummaryTr && String(overview.dailySummaryTr).trim().length > 20) {
        dailySummaryTr = String(overview.dailySummaryTr).trim();
      }
    } catch (err) {
      console.warn(`[gemini] Daily overview fallback: ${err.message}`);
    }
  }

  return {
    articles: enrichedArticles,
    dailySummaryTr,
    usedGemini,
  };
}
