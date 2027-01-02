'use strict';

const crypto = require('node:crypto');

const GRAPH_VERSION = String(process.env.FB_GRAPH_VERSION || 'v22.0').trim() || 'v22.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(req, appSecret) {
  const secret = String(appSecret || '').trim();
  if (!secret) return true;
  const sigHeader = String(req?.headers?.['x-hub-signature-256'] || '');
  if (!sigHeader.startsWith('sha256=')) return false;
  const payload = req.rawBody
    ? (Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(String(req.rawBody), 'utf8'))
    : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return safeEqual(sigHeader, expected);
}

function normalizeAdAccountId(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^act_\d+$/.test(clean)) return clean;
  const digits = clean.replace(/\D/g, '');
  return digits ? `act_${digits}` : '';
}

function resolveCredentials(settings = {}, env = process.env) {
  const pageToken = String(env.FB_PAGE_ACCESS_TOKEN || env.META_PAGE_ACCESS_TOKEN || '').trim();
  const adsToken = String(env.FB_ADS_ACCESS_TOKEN || env.META_ADS_ACCESS_TOKEN || env.FB_SYSTEM_USER_TOKEN || pageToken).trim();
  const pageId = String(settings.page_id || env.FB_PAGE_ID || '').trim();
  const adAccountId = normalizeAdAccountId(settings.ad_account_id || env.FB_AD_ACCOUNT_ID || '');
  const igAccountId = String(settings.ig_account_id || env.FB_IG_ACCOUNT_ID || '').trim();
  const pixelId = String(settings.pixel_id || env.FB_PIXEL_ID || '').trim();
  const appSecret = String(env.FB_APP_SECRET || env.META_APP_SECRET || '').trim();
  const verifyToken = String(env.FB_VERIFY_TOKEN || env.WHATSAPP_VERIFY_TOKEN || '').trim();
  const appId = String(env.FB_APP_ID || '').trim();
  return {
    pageToken,
    adsToken,
    pageId,
    adAccountId,
    igAccountId,
    pixelId,
    appSecret,
    verifyToken,
    appId
  };
}

function getCapabilities(settings = {}, env = process.env) {
  const c = resolveCredentials(settings, env);
  return {
    graphVersion: GRAPH_VERSION,
    pageTokenConfigured: Boolean(c.pageToken),
    adsTokenConfigured: Boolean(c.adsToken),
    pageIdConfigured: Boolean(c.pageId),
    adAccountConfigured: Boolean(c.adAccountId),
    igAccountConfigured: Boolean(c.igAccountId),
    pixelConfigured: Boolean(c.pixelId),
    appSecretConfigured: Boolean(c.appSecret),
    verifyTokenConfigured: Boolean(c.verifyToken),
    cronSecretConfigured: Boolean(String(env.CRON_SECRET || env.FB_CRON_SECRET || env.WA_WORKER_SECRET || '').trim()),
    supabaseWorkerConfigured: Boolean(String(env.SUPABASE_SERVICE_ROLE_KEY || env.FB_WORKER_SECRET || env.WA_WORKER_SECRET || '').trim()),
    resolvedPageId: c.pageId,
    resolvedAdAccountId: c.adAccountId
  };
}

async function graphRequest(path, { method = 'GET', accessToken, params = {}, body = null, fetcher = fetch, timeoutMs = 15000 } = {}) {
  const token = String(accessToken || '').trim();
  if (!token) {
    const err = new Error('META_TOKEN_MISSING');
    err.code = 'META_TOKEN_MISSING';
    err.status = 503;
    throw err;
  }
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const url = new URL(`${GRAPH_BASE}/${cleanPath}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    url.searchParams.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    },
    signal: AbortSignal.timeout(timeoutMs)
  };
  if (body && method !== 'GET') {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetcher(url.toString(), init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const ge = data?.error || {};
    const err = new Error(String(ge.error_user_msg || ge.message || `meta_graph_${res.status}`));
    err.status = res.status;
    err.graphCode = ge.code;
    err.graphSubcode = ge.error_subcode;
    err.fbtraceId = ge.fbtrace_id;
    err.isTokenExpired = ge.code === 190;
    throw err;
  }
  return data;
}

// --- Connection Diagnostics ---
async function verifyConnection({ pageToken, adsToken, pageId, adAccountId, fetcher = fetch }) {
  const out = { ok: false, page: null, adAccount: null, errors: [] };
  if (pageToken) {
    try {
      const target = pageId || 'me';
      const page = await graphRequest(target, {
        accessToken: pageToken,
        params: { fields: 'id,name,fan_count,followers_count,link,instagram_business_account{id,username}' },
        fetcher
      });
      out.page = {
        id: page.id || pageId,
        name: page.name || '',
        fan_count: Number(page.fan_count || 0),
        followers_count: Number(page.followers_count || 0),
        link: page.link || '',
        ig_account_id: page.instagram_business_account?.id || '',
        ig_username: page.instagram_business_account?.username || ''
      };
    } catch (err) {
      out.errors.push(`Page API: ${err.message}`);
    }
  } else {
    out.errors.push('FB_PAGE_ACCESS_TOKEN غير مُضاف في متغيرات البيئة');
  }

  const cleanAdId = normalizeAdAccountId(adAccountId);
  if (adsToken && cleanAdId) {
    try {
      const acc = await graphRequest(cleanAdId, {
        accessToken: adsToken,
        params: { fields: 'id,account_id,name,currency,account_status,amount_spent,spend_cap,timezone_name' },
        fetcher
      });
      out.adAccount = {
        id: acc.id || cleanAdId,
        name: acc.name || '',
        currency: acc.currency || 'EGP',
        account_status: Number(acc.account_status || 0),
        amount_spent_minor: Number(acc.amount_spent || 0),
        spend_cap_minor: Number(acc.spend_cap || 0),
        timezone_name: acc.timezone_name || ''
      };
    } catch (err) {
      out.errors.push(`Ads API: ${err.message}`);
    }
  } else if (!cleanAdId) {
    out.errors.push('معرّف الحساب الإعلاني (Ad Account ID) غير مضبوط بعد');
  }

  out.ok = Boolean(out.page || out.adAccount);
  return out;
}

// --- Page Posts Publishing & Sync ---
async function publishPagePost({ pageId, accessToken, message, link = '', imageUrl = '', scheduledPublishTime = null, fetcher = fetch }) {
  const pid = String(pageId || '').trim();
  if (!pid) throw new Error('FB_PAGE_ID_REQUIRED');
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) throw new Error('POST_MESSAGE_REQUIRED');

  const isScheduled = Boolean(scheduledPublishTime && Number(scheduledPublishTime) > Math.floor(Date.now() / 1000) + 600);
  const cleanImg = String(imageUrl || '').trim();
  const cleanLink = String(link || '').trim();

  if (cleanImg && /^https:\/\//i.test(cleanImg)) {
    const body = {
      url: cleanImg,
      caption: cleanLink && !cleanMsg.includes(cleanLink) ? `${cleanMsg}\n\n🔗 ${cleanLink}` : cleanMsg,
      published: !isScheduled
    };
    if (isScheduled) body.scheduled_publish_time = Math.floor(Number(scheduledPublishTime));
    const data = await graphRequest(`${encodeURIComponent(pid)}/photos`, {
      method: 'POST',
      accessToken,
      body,
      fetcher
    });
    return {
      fbPostId: String(data.post_id || data.id || ''),
      photoId: String(data.id || ''),
      scheduled: isScheduled
    };
  }

  const body = {
    message: cleanMsg,
    published: !isScheduled
  };
  if (cleanLink && /^https:\/\//i.test(cleanLink)) body.link = cleanLink;
  if (isScheduled) body.scheduled_publish_time = Math.floor(Number(scheduledPublishTime));

  const data = await graphRequest(`${encodeURIComponent(pid)}/feed`, {
    method: 'POST',
    accessToken,
    body,
    fetcher
  });
  return {
    fbPostId: String(data.id || ''),
    photoId: '',
    scheduled: isScheduled
  };
}

async function listPagePosts({ pageId, accessToken, limit = 20, fetcher = fetch }) {
  const pid = String(pageId || '').trim();
  if (!pid) throw new Error('FB_PAGE_ID_REQUIRED');
  const data = await graphRequest(`${encodeURIComponent(pid)}/posts`, {
    accessToken,
    params: {
      fields: 'id,message,created_time,permalink_url,full_picture,shares,likes.summary(true).limit(0),comments.summary(true).limit(0)',
      limit: Math.min(50, Math.max(1, Number(limit) || 20))
    },
    fetcher
  });
  return (Array.isArray(data?.data) ? data.data : []).map(p => ({
    fb_post_id: String(p.id || ''),
    message: String(p.message || ''),
    published_at: p.created_time || null,
    link_url: String(p.permalink_url || ''),
    image_url: String(p.full_picture || ''),
    likes_count: Number(p.likes?.summary?.total_count || 0),
    comments_count: Number(p.comments?.summary?.total_count || 0),
    shares_count: Number(p.shares?.count || 0)
  }));
}

async function deletePagePost({ postId, accessToken, fetcher = fetch }) {
  const id = String(postId || '').trim();
  if (!id) throw new Error('POST_ID_REQUIRED');
  await graphRequest(encodeURIComponent(id), { method: 'DELETE', accessToken, fetcher });
  return { ok: true };
}

// --- Comments, Moderation & Private Replies ---
async function listPostComments({ postId, accessToken, limit = 25, fetcher = fetch }) {
  const id = String(postId || '').trim();
  if (!id) return [];
  const data = await graphRequest(`${encodeURIComponent(id)}/comments`, {
    accessToken,
    params: {
      fields: 'id,message,created_time,from{id,name},is_hidden,parent{id},comment_count',
      order: 'reverse_chronological',
      limit: Math.min(50, Math.max(1, Number(limit) || 25))
    },
    fetcher
  });
  return (Array.isArray(data?.data) ? data.data : []).map(c => ({
    comment_id: String(c.id || ''),
    post_id: id,
    parent_comment_id: String(c.parent?.id || ''),
    author_id: String(c.from?.id || ''),
    author_name: String(c.from?.name || ''),
    message: String(c.message || ''),
    is_hidden: Boolean(c.is_hidden),
    created_time: c.created_time || null
  }));
}

async function replyToComment({ commentId, message, accessToken, platform = 'facebook', fetcher = fetch }) {
  const id = String(commentId || '').trim();
  const clean = String(message || '').trim().slice(0, 2000);
  if (!id || !clean) throw new Error('COMMENT_REPLY_INVALID');
  const edge = platform === 'instagram' ? `${encodeURIComponent(id)}/replies` : `${encodeURIComponent(id)}/comments`;
  const data = await graphRequest(edge, {
    method: 'POST',
    accessToken,
    body: { message: clean },
    fetcher
  });
  return String(data?.id || '');
}

async function likeComment({ commentId, accessToken, fetcher = fetch }) {
  const id = String(commentId || '').trim();
  if (!id) return false;
  await graphRequest(`${encodeURIComponent(id)}/likes`, { method: 'POST', accessToken, fetcher });
  return true;
}

async function hideComment({ commentId, isHidden = true, accessToken, platform = 'facebook', fetcher = fetch }) {
  const id = String(commentId || '').trim();
  if (!id) return false;
  const body = platform === 'instagram' ? { hide: Boolean(isHidden) } : { is_hidden: Boolean(isHidden) };
  await graphRequest(encodeURIComponent(id), { method: 'POST', accessToken, body, fetcher });
  return true;
}

async function sendPrivateReply({ pageId, commentId, message, accessToken, igAccountId = '', platform = 'facebook', fetcher = fetch }) {
  const cid = String(commentId || '').trim();
  const clean = String(message || '').trim().slice(0, 2000);
  if (!cid || !clean) throw new Error('PRIVATE_REPLY_INVALID');
  const ownerId = platform === 'instagram' ? (igAccountId || 'me') : (pageId || 'me');
  const data = await graphRequest(`${encodeURIComponent(ownerId)}/messages`, {
    method: 'POST',
    accessToken,
    body: {
      recipient: { comment_id: cid },
      message: { text: clean }
    },
    fetcher
  });
  return String(data?.message_id || data?.id || '');
}

// --- Messenger & Instagram DM Send API ---
async function sendSenderAction({ pageId, recipientId, action = 'typing_on', accessToken, fetcher = fetch }) {
  if (!recipientId || !accessToken) return false;
  const ownerId = String(pageId || 'me').trim();
  await graphRequest(`${encodeURIComponent(ownerId)}/messages`, {
    method: 'POST',
    accessToken,
    body: { recipient: { id: String(recipientId) }, sender_action: action },
    fetcher,
    timeoutMs: 6000
  }).catch(() => {});
  return true;
}

async function sendMessengerMessage({ pageId, recipientId, text, quickReplies = [], accessToken, platform = 'facebook', igAccountId = '', fetcher = fetch }) {
  const rid = String(recipientId || '').replace(/^ig:/, '').trim();
  const clean = String(text || '').trim().slice(0, 2000);
  if (!rid || !clean) throw new Error('MESSENGER_SEND_INVALID');

  const ownerId = platform === 'instagram' ? (igAccountId || 'me') : (pageId || 'me');
  const msgObj = { text: clean };
  if (Array.isArray(quickReplies) && quickReplies.length && platform === 'facebook') {
    msgObj.quick_replies = quickReplies.slice(0, 4).map(q => ({
      content_type: 'text',
      title: String(q.title || q).slice(0, 20),
      payload: String(q.payload || q.title || q).slice(0, 100)
    }));
  }
  const body = platform === 'instagram'
    ? { recipient: { id: rid }, message: msgObj }
    : { messaging_type: 'RESPONSE', recipient: { id: rid }, message: msgObj };

  const data = await graphRequest(`${encodeURIComponent(ownerId)}/messages`, {
    method: 'POST',
    accessToken,
    body,
    fetcher
  });
  return String(data?.message_id || data?.id || '');
}

async function fetchUserProfile({ psid, accessToken, fetcher = fetch }) {
  const clean = String(psid || '').replace(/^ig:/, '').trim();
  if (!clean || !accessToken) return null;
  try {
    const data = await graphRequest(encodeURIComponent(clean), {
      accessToken,
      params: { fields: 'first_name,last_name,name,profile_pic' },
      fetcher,
      timeoutMs: 6000
    });
    const fullName = String(data.name || [data.first_name, data.last_name].filter(Boolean).join(' ') || '').trim();
    return { display_name: fullName, profile_pic: String(data.profile_pic || '') };
  } catch {
    return null;
  }
}

// --- Meta Marketing API (Ads Sync, Insights & Control) ---
function parseInsightActions(insight) {
  const actions = Array.isArray(insight?.actions) ? insight.actions : [];
  const pick = (types) => {
    for (const t of types) {
      const hit = actions.find(a => a?.action_type === t);
      if (hit && Number.isFinite(Number(hit.value))) return Math.round(Number(hit.value));
    }
    return 0;
  };
  const messages = pick([
    'onsite_conversion.messaging_conversation_started_7d',
    'onsite_conversion.messaging_first_reply',
    'onsite_conversion.total_messaging_connection'
  ]);
  const leads = pick(['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead']);
  const purchases = pick(['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase']);
  const spend = Number(insight?.spend || 0);
  const results = messages || leads || purchases || 0;
  const costPerResult = results > 0 ? Number((spend / results).toFixed(4)) : 0;
  return {
    spend,
    impressions: Math.round(Number(insight?.impressions || 0)),
    reach: Math.round(Number(insight?.reach || 0)),
    clicks: Math.round(Number(insight?.clicks || 0)),
    ctr: Number(insight?.ctr || 0),
    cpc: Number(insight?.cpc || 0),
    cpm: Number(insight?.cpm || 0),
    frequency: Number(insight?.frequency || 0),
    messages,
    leads,
    purchases,
    costPerResult
  };
}

async function fetchInsightsMap({ adAccountId, level, datePreset = 'last_7d', accessToken, fetcher = fetch }) {
  const acc = normalizeAdAccountId(adAccountId);
  if (!acc) return new Map();
  const idField = level === 'campaign' ? 'campaign_id' : level === 'adset' ? 'adset_id' : 'ad_id';
  const data = await graphRequest(`${encodeURIComponent(acc)}/insights`, {
    accessToken,
    params: {
      level,
      date_preset: datePreset,
      fields: `${idField},spend,impressions,reach,clicks,ctr,cpc,cpm,frequency,actions`,
      limit: 200
    },
    fetcher
  });
  const map = new Map();
  for (const row of data?.data || []) {
    const key = String(row?.[idField] || '');
    if (key) map.set(key, parseInsightActions(row));
  }
  return map;
}

async function syncAllAdsFromMeta({ adAccountId, accessToken, fetcher = fetch }) {
  const acc = normalizeAdAccountId(adAccountId);
  if (!acc) throw new Error('FB_AD_ACCOUNT_ID_REQUIRED');

  const [campRes, adsetRes, adRes, camp7d, campToday, adset7d, adsetToday, ad7d, adToday] = await Promise.all([
    graphRequest(`${encodeURIComponent(acc)}/campaigns`, {
      accessToken,
      params: { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget', limit: 100 },
      fetcher
    }),
    graphRequest(`${encodeURIComponent(acc)}/adsets`, {
      accessToken,
      params: { fields: 'id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal', limit: 150 },
      fetcher
    }),
    graphRequest(`${encodeURIComponent(acc)}/ads`, {
      accessToken,
      params: { fields: 'id,name,adset_id,campaign_id,status,effective_status,creative{id,effective_object_story_id}', limit: 200 },
      fetcher
    }),
    fetchInsightsMap({ adAccountId: acc, level: 'campaign', datePreset: 'last_7d', accessToken, fetcher }).catch(() => new Map()),
    fetchInsightsMap({ adAccountId: acc, level: 'campaign', datePreset: 'today', accessToken, fetcher }).catch(() => new Map()),
    fetchInsightsMap({ adAccountId: acc, level: 'adset', datePreset: 'last_7d', accessToken, fetcher }).catch(() => new Map()),
    fetchInsightsMap({ adAccountId: acc, level: 'adset', datePreset: 'today', accessToken, fetcher }).catch(() => new Map()),
    fetchInsightsMap({ adAccountId: acc, level: 'ad', datePreset: 'last_7d', accessToken, fetcher }).catch(() => new Map()),
    fetchInsightsMap({ adAccountId: acc, level: 'ad', datePreset: 'today', accessToken, fetcher }).catch(() => new Map())
  ]);

  const entities = [];
  const merge = (item, type, parentId, i7, iToday) => {
    const m7 = i7.get(item.id) || {};
    const mt = iToday.get(item.id) || {};
    entities.push({
      entity_id: String(item.id),
      entity_type: type,
      parent_id: String(parentId || ''),
      ad_account_id: acc,
      name: String(item.name || item.id),
      status: String(item.status || 'PAUSED'),
      effective_status: String(item.effective_status || ''),
      objective: String(item.objective || item.optimization_goal || ''),
      daily_budget_minor: Number(item.daily_budget || 0),
      lifetime_budget_minor: Number(item.lifetime_budget || 0),
      spend_today: Number(mt.spend || 0),
      spend_7d: Number(m7.spend || 0),
      impressions_7d: Number(m7.impressions || 0),
      reach_7d: Number(m7.reach || 0),
      clicks_7d: Number(m7.clicks || 0),
      ctr_7d: Number(m7.ctr || 0),
      cpc_7d: Number(m7.cpc || 0),
      cpm_7d: Number(m7.cpm || 0),
      messages_7d: Number(m7.messages || 0),
      leads_7d: Number(m7.leads || 0),
      purchases_7d: Number(m7.purchases || 0),
      cost_per_result_7d: Number(m7.costPerResult || 0),
      frequency_7d: Number(m7.frequency || 0),
      raw_data: item
    });
  };

  for (const c of campRes?.data || []) merge(c, 'campaign', '', camp7d, campToday);
  for (const s of adsetRes?.data || []) merge(s, 'adset', s.campaign_id, adset7d, adsetToday);
  for (const a of adRes?.data || []) merge(a, 'ad', a.adset_id, ad7d, adToday);

  return entities;
}

async function updateAdEntity({ entityId, status, dailyBudgetMinor, name, accessToken, fetcher = fetch }) {
  const id = String(entityId || '').trim();
  if (!id) throw new Error('AD_ENTITY_ID_REQUIRED');
  const body = {};
  if (status && ['ACTIVE', 'PAUSED', 'ARCHIVED'].includes(String(status).toUpperCase())) {
    body.status = String(status).toUpperCase();
  }
  if (dailyBudgetMinor !== undefined && dailyBudgetMinor !== null && Number(dailyBudgetMinor) > 0) {
    body.daily_budget = Math.round(Number(dailyBudgetMinor));
  }
  if (name && String(name).trim()) {
    body.name = String(name).trim().slice(0, 200);
  }
  if (!Object.keys(body).length) throw new Error('NO_AD_CHANGES');
  await graphRequest(encodeURIComponent(id), { method: 'POST', accessToken, body, fetcher });
  return { ok: true, entityId: id, updated: body };
}

async function createFullAdCampaign({
  adAccountId,
  pageId,
  accessToken,
  name,
  objective = 'OUTCOME_ENGAGEMENT',
  dailyBudgetEgp = 150,
  countries = ['EG'],
  ageMin = 18,
  ageMax = 45,
  status = 'PAUSED',
  objectStoryId = '',
  message = '',
  headline = '',
  link = 'https://master-pi-six.vercel.app/',
  imageUrl = '',
  ctaType = 'MESSAGE_PAGE',
  fetcher = fetch
}) {
  const acc = normalizeAdAccountId(adAccountId);
  if (!acc) throw new Error('FB_AD_ACCOUNT_ID_REQUIRED');
  if (!pageId) throw new Error('FB_PAGE_ID_REQUIRED');

  const safeObjective = ['OUTCOME_ENGAGEMENT', 'OUTCOME_TRAFFIC', 'OUTCOME_SALES', 'OUTCOME_LEADS', 'OUTCOME_AWARENESS'].includes(objective)
    ? objective : 'OUTCOME_ENGAGEMENT';
  const safeStatus = status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
  const dailyBudgetMinor = Math.max(5000, Math.round(Number(dailyBudgetEgp || 150) * 100));

  // 1. Campaign
  const camp = await graphRequest(`${encodeURIComponent(acc)}/campaigns`, {
    method: 'POST',
    accessToken,
    body: {
      name: String(name || 'Master Store Campaign').slice(0, 200),
      objective: safeObjective,
      status: safeStatus,
      special_ad_categories: []
    },
    fetcher
  });
  const campaignId = String(camp.id || '');

  // 2. Ad Set
  const isMessaging = safeObjective === 'OUTCOME_ENGAGEMENT' && ctaType === 'MESSAGE_PAGE';
  const optimizationGoal = isMessaging ? 'CONVERSATIONS'
    : safeObjective === 'OUTCOME_TRAFFIC' ? 'LINK_CLICKS'
      : safeObjective === 'OUTCOME_LEADS' ? 'LEAD_GENERATION'
        : 'POST_ENGAGEMENT';

  const adSetBody = {
    name: `${String(name || 'Master Store').slice(0, 140)} - AdSet`,
    campaign_id: campaignId,
    daily_budget: dailyBudgetMinor,
    billing_event: 'IMPRESSIONS',
    optimization_goal: optimizationGoal,
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    status: safeStatus,
    targeting: {
      geo_locations: { countries: Array.isArray(countries) && countries.length ? countries.slice(0, 10) : ['EG'] },
      age_min: Math.max(18, Math.min(65, Number(ageMin) || 18)),
      age_max: Math.max(18, Math.min(65, Number(ageMax) || 45))
    }
  };
  if (isMessaging) {
    adSetBody.destination_type = 'MESSENGER';
    adSetBody.promoted_object = { page_id: String(pageId) };
  }

  const adSet = await graphRequest(`${encodeURIComponent(acc)}/adsets`, {
    method: 'POST',
    accessToken,
    body: adSetBody,
    fetcher
  });
  const adSetId = String(adSet.id || '');

  // 3. Ad Creative (boost existing post OR create dark ad creative)
  let creativeBody;
  if (objectStoryId) {
    creativeBody = {
      name: `${String(name || 'Master Store').slice(0, 120)} - Boost Creative`,
      object_story_id: String(objectStoryId).trim()
    };
  } else {
    const linkData = {
      message: String(message || 'عروض Master Store الحصرية على اشتراكات الذكاء الاصطناعي والتصميم!').slice(0, 2000),
      link: String(link || 'https://master-pi-six.vercel.app/').trim(),
      name: String(headline || 'MASTER STORE — اشتراكات أصلية بأفضل سعر').slice(0, 200),
      call_to_action: {
        type: ['MESSAGE_PAGE', 'SHOP_NOW', 'LEARN_MORE', 'SEND_MESSAGE'].includes(ctaType) ? ctaType : 'MESSAGE_PAGE',
        value: { link: String(link || 'https://master-pi-six.vercel.app/').trim() }
      }
    };
    if (imageUrl && /^https:\/\//i.test(imageUrl)) linkData.picture = imageUrl;
    creativeBody = {
      name: `${String(name || 'Master Store').slice(0, 120)} - Creative`,
      object_story_spec: {
        page_id: String(pageId),
        link_data: linkData
      }
    };
  }

  const creative = await graphRequest(`${encodeURIComponent(acc)}/adcreatives`, {
    method: 'POST',
    accessToken,
    body: creativeBody,
    fetcher
  });
  const creativeId = String(creative.id || '');

  // 4. Ad
  const ad = await graphRequest(`${encodeURIComponent(acc)}/ads`, {
    method: 'POST',
    accessToken,
    body: {
      name: `${String(name || 'Master Store').slice(0, 140)} - Ad`,
      adset_id: adSetId,
      creative: { creative_id: creativeId },
      status: safeStatus
    },
    fetcher
  });

  return {
    ok: true,
    campaignId,
    adSetId,
    creativeId,
    adId: String(ad.id || ''),
    status: safeStatus,
    dailyBudgetMinor
  };
}

module.exports = {
  GRAPH_VERSION,
  GRAPH_BASE,
  safeEqual,
  verifyMetaSignature,
  normalizeAdAccountId,
  resolveCredentials,
  getCapabilities,
  graphRequest,
  verifyConnection,
  publishPagePost,
  listPagePosts,
  deletePagePost,
  listPostComments,
  replyToComment,
  likeComment,
  hideComment,
  sendPrivateReply,
  sendSenderAction,
  sendMessengerMessage,
  fetchUserProfile,
  parseInsightActions,
  syncAllAdsFromMeta,
  updateAdEntity,
  createFullAdCampaign
};
