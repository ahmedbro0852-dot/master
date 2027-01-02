'use strict';

const meta = require('../lib/facebook-meta.cjs');
const autopilot = require('../lib/facebook-autopilot.cjs');

function isAuthorizedCron(req, env = process.env) {
  const auth = String(req.headers?.authorization || '');
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || '';
  const headerCron = String(req.headers?.['x-fb-cron-secret'] || '').trim();
  const headerWorker = String(req.headers?.['x-wa-worker-secret'] || '').trim();

  const secrets = [
    String(env.CRON_SECRET || '').trim(),
    String(env.FB_CRON_SECRET || '').trim(),
    String(env.FB_WORKER_SECRET || '').trim(),
    String(env.WA_WORKER_SECRET || '').trim()
  ].filter(s => s.length >= 16);

  if (!secrets.length) return false;
  const candidates = [bearer, headerCron, headerWorker].filter(Boolean);
  for (const c of candidates) {
    for (const s of secrets) {
      if (meta.safeEqual(c, s)) return true;
    }
  }
  return false;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  if (!isAuthorizedCron(req, process.env)) {
    return res.status(401).json({ error: 'unauthorized_cron' });
  }

  try {
    const report = await autopilot.runAutopilotCycle();
    return res.status(200).json({ ok: true, report });
  } catch (error) {
    console.warn('facebook_cron_error', String(error?.message || 'unknown').slice(0, 140));
    return res.status(500).json({ error: 'autopilot_cycle_failed' });
  }
};

module.exports._internals = {
  isAuthorizedCron
};
