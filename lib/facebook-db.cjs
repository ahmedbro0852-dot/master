'use strict';

const SUPABASE_URL = String(process.env.SUPABASE_URL || 'https://gmysuhoebcapigdidnnv.supabase.co').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || 'sb_publishable_zHcukZ2xWD8RqrYu3i-Wzw_Kd4c8x-h');

async function callSupabaseRpc(fnName, payload, { token = '', serviceKey = '', fetcher = fetch, timeoutMs = 14000 } = {}) {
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

async function workerRpc(op, args = {}, { fetcher = fetch, env = process.env, timeoutMs = 14000 } = {}) {
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (serviceKey) {
    return callSupabaseRpc('ms_fb_worker', { op, args }, { serviceKey, fetcher, timeoutMs });
  }
  const workerSecret = String(env.FB_WORKER_SECRET || env.WA_WORKER_SECRET || '').trim();
  if (workerSecret) {
    return callSupabaseRpc('ms_fb_worker_bridge', { op, args, worker_token: workerSecret }, { token: SUPABASE_ANON_KEY, fetcher, timeoutMs });
  }
  const err = new Error('SUPABASE_WORKER_AUTH_MISSING');
  err.status = 503;
  throw err;
}

async function verifyAdminAndCall(bearerToken, op, args = {}, { fetcher = fetch, timeoutMs = 14000 } = {}) {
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
  const result = await callSupabaseRpc('ms_fb_admin', { op, args }, { token, fetcher, timeoutMs });
  return { user, result };
}

module.exports = {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  callSupabaseRpc,
  workerRpc,
  verifyAdminAndCall
};
