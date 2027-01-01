'use strict';

const SUPABASE_URL = String(process.env.SUPABASE_URL || 'https://gmysuhoebcapigdidnnv.supabase.co').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || 'sb_publishable_zHcukZ2xWD8RqrYu3i-Wzw_Kd4c8x-h');

async function callSupabaseRpc(fnName, payload, { token = '', serviceKey = '', fetcher = fetch, timeoutMs = 12000 } = {}) {
  const apiKey = serviceKey || SUPABASE_ANON_KEY;
  const authToken = serviceKey || token;
  if (!authToken) {
    throw new Error('SUPABASE_AUTH_MISSING');
  }
  const response = await fetcher(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload || {}),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(String(data?.message || data?.error || `RPC_HTTP_${response.status}`));
    err.status = response.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

async function workerRpc(op, args = {}, { fetcher = fetch, env = process.env, timeoutMs } = {}) {
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (serviceKey) {
    return callSupabaseRpc('ms_wa_worker', { op, args }, { serviceKey, fetcher, timeoutMs });
  }
  const workerSecret = String(env.WA_WORKER_SECRET || '').trim();
  if (workerSecret) {
    return callSupabaseRpc('ms_wa_worker_bridge', { op, args, worker_token: workerSecret }, { token: SUPABASE_ANON_KEY, fetcher, timeoutMs });
  }
  const err = new Error('SUPABASE_SERVICE_ROLE_MISSING');
  err.status = 503;
  throw err;
}

async function verifyAdminAndCall(bearerToken, op, args = {}, { fetcher = fetch } = {}) {
  const token = String(bearerToken || '').trim();
  if (!token) {
    const err = new Error('AUTH_REQUIRED');
    err.status = 401;
    throw err;
  }
  const userRes = await fetcher(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000)
  });
  if (!userRes.ok) {
    const err = new Error('AUTH_REQUIRED');
    err.status = 401;
    throw err;
  }
  const user = await userRes.json();
  if (!user?.id) {
    const err = new Error('AUTH_REQUIRED');
    err.status = 401;
    throw err;
  }
  const result = await callSupabaseRpc('ms_wa_admin', { op, args }, { token, fetcher });
  return { user, result };
}

function offerIssuer(phone) {
  return (product_id, plan_index, final_price) => callSupabaseRpc('ms_wa_offer', {
    phone, product_id, plan_index, final_price, worker_token: (process.env.WA_WORKER_SECRET || '').trim()
  }, { serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY, token: SUPABASE_ANON_KEY });
}

// Bind the sender on the server, never from customer text or a simulator request.
function historyReader(phone, history) {
  const cutoff = history?.[0]?.at;
  if (!phone || !Number.isFinite(Date.parse(cutoff))) return undefined;
  return () => workerRpc('personal_history', {phone, before_at:cutoff}, {timeoutMs:3000});
}

module.exports = {
  historyReader,
  offerIssuer,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  callSupabaseRpc,
  workerRpc,
  verifyAdminAndCall
};
