'use strict';

/**
 * Live web & expanded store research for the MASTER STORE WhatsApp sales employee.
 *
 * Pulls verified public snippets (official product pages, DuckDuckGo Instant Answer,
 * Wikipedia summaries, and additional store knowledge pages such as warranty.html,
 * common-problems.html, categories.html) with strict SSRF protection, short timeouts,
 * and TTL caching so replies stay fast and factual.
 *
 * Never overrides Master Store's authoritative server prices.
 */

const REAL_FETCH = typeof fetch === 'function' ? fetch : null;
const researchCache = new Map();
const MAX_CACHE_ENTRIES = 200;

const OFFICIAL_SOURCES = {
  'chatgpt-plus': { label: 'ChatGPT Pricing', url: 'https://openai.com/chatgpt/pricing/' },
  'chatgpt-business': { label: 'ChatGPT Team/Business', url: 'https://openai.com/chatgpt/pricing/' },
  'chatgpt-go': { label: 'ChatGPT Plans', url: 'https://openai.com/chatgpt/pricing/' },
  'claude-pro': { label: 'Claude Pricing', url: 'https://www.anthropic.com/pricing' },
  'gemini-pro': { label: 'Google One AI Plans', url: 'https://one.google.com/about/ai-premium/' },
  'google-ai-plus': { label: 'Google One AI Plans', url: 'https://one.google.com/about/ai-premium/' },
  'cursor-pro': { label: 'Cursor Pricing', url: 'https://www.cursor.com/pricing' },
  'lovable-pro': { label: 'Lovable Pricing', url: 'https://lovable.dev/pricing' },
  'elevenlabs': { label: 'ElevenLabs Pricing', url: 'https://elevenlabs.io/pricing' },
  'capcut-pro': { label: 'CapCut', url: 'https://www.capcut.com/pricing' },
  'canva-pro': { label: 'Canva Pro', url: 'https://www.canva.com/pro/' },
  'linkedin-premium': { label: 'LinkedIn Premium', url: 'https://premium.linkedin.com/' },
  'youtube': { label: 'YouTube Premium', url: 'https://www.youtube.com/premium' },
  'spotify': { label: 'Spotify Premium', url: 'https://www.spotify.com/premium/' },
  'adobe-cc': { label: 'Adobe Creative Cloud', url: 'https://www.adobe.com/creativecloud/plans.html' },
  'figma': { label: 'Figma Pricing', url: 'https://www.figma.com/pricing/' },
  'notion': { label: 'Notion Pricing', url: 'https://www.notion.com/pricing' },
  'perplexity-pro': { label: 'Perplexity Pro', url: 'https://www.perplexity.ai/pro' },
  'midjourney': { label: 'Midjourney Docs', url: 'https://docs.midjourney.com/' },
  'nordvpn': { label: 'NordVPN Pricing', url: 'https://nordvpn.com/pricing/' },
  'surfshark': { label: 'Surfshark Pricing', url: 'https://surfshark.com/pricing' },
  'microsoft-365': { label: 'Microsoft 365', url: 'https://www.microsoft.com/en-us/microsoft-365/buy/compare-all-microsoft-365-products' },
  'grammarly': { label: 'Grammarly Plans', url: 'https://www.grammarly.com/plans' },
  'duolingo': { label: 'Super Duolingo', url: 'https://www.duolingo.com/super' },
  'coursera': { label: 'Coursera Plus', url: 'https://www.coursera.org/courseraplus' },
  'heygen': { label: 'HeyGen Pricing', url: 'https://www.heygen.com/pricing' },
  'runway-pro': { label: 'Runway Pricing', url: 'https://runwayml.com/pricing' },
  'kling': { label: 'Kling AI', url: 'https://klingai.com/' },
  'freepik': { label: 'Freepik Pricing', url: 'https://www.freepik.com/pricing' },
  'replit-core': { label: 'Replit Pricing', url: 'https://replit.com/pricing' },
  'vercel-pro': { label: 'Vercel Pricing', url: 'https://vercel.com/pricing' },
  'supabase-pro': { label: 'Supabase Pricing', url: 'https://supabase.com/pricing' },
  'railway-hobby': { label: 'Railway Pricing', url: 'https://railway.com/pricing' },
  'hostinger': { label: 'Hostinger Hosting', url: 'https://www.hostinger.com/web-hosting' },
  'grok': { label: 'xAI Grok', url: 'https://x.ai/grok' },
  'manus': { label: 'Manus AI', url: 'https://manus.im/' }
};

function readCache(key) {
  const hit = researchCache.get(key);
  if (!hit || Date.now() >= hit.expiresAt) return null;
  return hit.value;
}

function writeCache(key, value, ttlMs = 900000) {
  researchCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  if (researchCache.size > MAX_CACHE_ENTRIES) {
    const oldest = researchCache.keys().next().value;
    if (oldest) researchCache.delete(oldest);
  }
}

function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split('.').map(Number);
    if (parts.some(n => n > 255)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (h.includes(':')) return true; // block raw IPv6 literals
  return false;
}

function isSafePublicHttpsUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (isPrivateOrBlockedHost(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function stripHtml(html, maxLen = 520) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractMeta(html) {
  const s = String(html || '');
  const title = (s.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
  const desc = (
    s.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    s.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    ''
  ).trim();
  const main = s.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] || s;
  return {
    title: stripHtml(title, 160),
    description: stripHtml(desc, 260),
    snippet: stripHtml(main, 460)
  };
}

async function fetchSafeSnippet(url, fetcher = fetch, timeoutMs = 2600, ttlMs = 900000) {
  if (!isSafePublicHttpsUrl(url)) return null;
  if (fetcher === REAL_FETCH) {
    const cached = readCache(`url:${url}`);
    if (cached) return cached;
  }
  try {
    const res = await fetcher(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MasterStoreAssistant/2.0; +https://master-pi-six.vercel.app)',
        'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res?.ok || typeof res.text !== 'function') return null;
    if (res.url && !isSafePublicHttpsUrl(res.url)) return null;
    const raw = (await res.text()).slice(0, 90000);
    if (!raw || /just a moment|cloudflare|enable javascript to run|access denied/i.test(raw.slice(0, 1200))) {
      return null;
    }
    const meta = extractMeta(raw);
    if (!meta.title && !meta.description && !meta.snippet) return null;
    const out = { url, ...meta };
    if (fetcher === REAL_FETCH) writeCache(`url:${url}`, out, ttlMs);
    return out;
  } catch {
    return null;
  }
}

async function fetchDuckDuckGoInstant(query, fetcher = fetch, timeoutMs = 2400) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return null;
  const cacheKey = `ddg:${q.toLowerCase()}`;
  if (fetcher === REAL_FETCH) {
    const cached = readCache(cacheKey);
    if (cached) return cached;
  }
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
  try {
    const res = await fetcher(url, {
      headers: { 'User-Agent': 'MasterStoreAssistant/2.0' },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res?.ok || typeof res.json !== 'function') return null;
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return null;
    const abstract = String(data.AbstractText || '').trim().slice(0, 420);
    const heading = String(data.Heading || '').trim().slice(0, 120);
    const related = Array.isArray(data.RelatedTopics)
      ? data.RelatedTopics
        .map(t => (typeof t?.Text === 'string' ? t.Text.trim() : ''))
        .filter(Boolean)
        .slice(0, 3)
        .map(t => t.slice(0, 180))
      : [];
    if (!abstract && !related.length) return null;
    const out = {
      source: 'duckduckgo',
      query: q,
      heading,
      abstract,
      related,
      sourceUrl: String(data.AbstractURL || '').trim()
    };
    if (fetcher === REAL_FETCH) writeCache(cacheKey, out, 900000);
    return out;
  } catch {
    return null;
  }
}

async function fetchWikipediaSummary(topic, fetcher = fetch, timeoutMs = 2400) {
  const clean = String(topic || '').trim().replace(/\s+/g, '_').slice(0, 80);
  if (!clean) return null;
  const cacheKey = `wiki:${clean.toLowerCase()}`;
  if (fetcher === REAL_FETCH) {
    const cached = readCache(cacheKey);
    if (cached) return cached;
  }
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`;
  try {
    const res = await fetcher(url, {
      headers: { 'User-Agent': 'MasterStoreAssistant/2.0' },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res?.ok || typeof res.json !== 'function') return null;
    const data = await res.json().catch(() => null);
    const extract = String(data?.extract || '').trim().slice(0, 420);
    if (!extract) return null;
    const out = {
      source: 'wikipedia',
      title: String(data.title || clean),
      extract,
      url: String(data?.content_urls?.desktop?.page || '')
    };
    if (fetcher === REAL_FETCH) writeCache(cacheKey, out, 1800000);
    return out;
  } catch {
    return null;
  }
}

function shouldRunWebResearch(text, selected = [], signals = {}) {
  const s = String(text || '').toLowerCase();
  if (!s || signals.greetingOnly || signals.shortAck) return false;
  if (signals.featureQuestion || signals.competitor || signals.competitorPrice || signals.specialRequest) return true;
  if (/(?:خارج مصر|بره مصر|برا مصر|بلد غير|دول[ةه]|دولي|عالمي|vpn|موبايل|ايفون|اندرويد|ماك|ويندوز|كمبيوتر|كريدت|credits|limits?|حدود|مميزات|الفرق|مقارن[ةه]|سعره الرسمي|رسمي|official|vs\b|difference|work outside|international|region|country)/i.test(s)) {
    return true;
  }
  return !selected.length && s.length >= 16;
}

function buildResearchQuery(text, selected = []) {
  if (selected.length) {
    const primary = selected[0];
    const cleanName = String(primary.name || primary.id || '').replace(/—.*/g, '').trim();
    if (/خارج مصر|بره مصر|بلد غير|region|country|outside/i.test(text)) {
      return `${cleanName} country region availability`;
    }
    return `${cleanName} features pricing`;
  }
  return String(text || '').replace(/[^\p{L}\p{N}\s.+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
}

/**
 * Fetch extra store pages (warranty, common problems, categories) relevant to the message.
 */
async function fetchExtraStorePages(text, signals = {}, origin = 'https://master-pi-six.vercel.app', fetcher = fetch) {
  const cleanOrigin = String(origin || 'https://master-pi-six.vercel.app').replace(/\/+$/, '');
  const paths = [];
  const s = String(text || '').toLowerCase();
  if (signals.warrantyQuestion || /ضمان|استبدال|استرجاع|warranty|refund/i.test(s)) {
    paths.push('/warranty.html');
  }
  if (signals.problemReport || /مشكل|عطل|خارج مصر|بره مصر|بلد|يشتغل|تسجيل الدخول|تفعيل|كريدت|مقفول/i.test(s)) {
    paths.push('/common-problems.html');
  }
  if (/عروض|عرض|خدمات|اقسام|أقسام|عندكم ايه|عندكو ايه|offers|catalog|categories/i.test(s)) {
    paths.push('/categories.html');
  }
  if (!paths.length) return [];
  const settled = await Promise.allSettled(
    paths.slice(0, 2).map(p => fetchSafeSnippet(`${cleanOrigin}${p}`, fetcher, 2500, 300000))
  );
  return settled.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value);
}

/**
 * Main entry point: gather public web research + extra store sources within a tight latency budget.
 */
async function gatherMarketResearch({ text = '', selected = [], signals = {}, origin = 'https://master-pi-six.vercel.app', fetcher = fetch } = {}) {
  const runWeb = shouldRunWebResearch(text, selected, signals);
  const tasks = [fetchExtraStorePages(text, signals, origin, fetcher)];
  let officialTask = null;
  let ddgTask = null;
  let wikiTask = null;

  if (runWeb) {
    const first = selected[0];
    const official = first && OFFICIAL_SOURCES[first.id];
    if (official) officialTask = fetchSafeSnippet(official.url, fetcher, 2500, 900000).then(r => (r ? { ...r, label: official.label } : null));
    const query = buildResearchQuery(text, selected);
    if (query) ddgTask = fetchDuckDuckGoInstant(query, fetcher, 2300);
    if (first && !official) {
      const topic = String(first.name || first.id).replace(/—.*/g, '').trim();
      wikiTask = fetchWikipediaSummary(topic, fetcher, 2300);
    }
  }

  const [storeExtra, officialPage, ddg, wiki] = await Promise.all([
    tasks[0].catch(() => []),
    officialTask ? officialTask.catch(() => null) : Promise.resolve(null),
    ddgTask ? ddgTask.catch(() => null) : Promise.resolve(null),
    wikiTask ? wikiTask.catch(() => null) : Promise.resolve(null)
  ]);

  const sourcesUsed = [];
  if (storeExtra.length) sourcesUsed.push(...storeExtra.map(p => p.url));
  if (officialPage) sourcesUsed.push(officialPage.url);
  if (ddg) sourcesUsed.push(ddg.sourceUrl || 'duckduckgo');
  if (wiki) sourcesUsed.push(wiki.url || 'wikipedia');

  if (!sourcesUsed.length) return null;

  return {
    checkedAt: new Date().toISOString(),
    sourcesUsed,
    storePages: storeExtra.map(p => ({ url: p.url, title: p.title, snippet: p.snippet.slice(0, 340) })),
    officialProductPage: officialPage
      ? { label: officialPage.label, url: officialPage.url, title: officialPage.title, description: officialPage.description, snippet: officialPage.snippet.slice(0, 360) }
      : null,
    webSummary: ddg || wiki || null
  };
}

module.exports = {
  OFFICIAL_SOURCES,
  isSafePublicHttpsUrl,
  isPrivateOrBlockedHost,
  shouldRunWebResearch,
  buildResearchQuery,
  fetchSafeSnippet,
  fetchDuckDuckGoInstant,
  fetchWikipediaSummary,
  fetchExtraStorePages,
  gatherMarketResearch
};
