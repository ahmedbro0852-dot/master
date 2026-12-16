const SUPABASE_URL = 'https://gmysuhoebcapigdidnnv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zHcukZ2xWD8RqrYu3i-Wzw_Kd4c8x-h';

async function supabaseRpc(name, args, token) {
  const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || 'SUPABASE_RPC_FAILED');
  return data;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['POST', 'GET'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: 'AUTH_REQUIRED' });
  const token = match[1];

  try {
    const identity = await fetch(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(8000)
    });
    if (!identity.ok) return res.status(401).json({ error: 'AUTH_REQUIRED' });
    const user = await identity.json();
    if (!user || !user.id) return res.status(401).json({ error: 'AUTH_REQUIRED' });

    if (req.method === 'GET') {
      const orderId = String(req.query?.order_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return res.status(400).json({ error: 'INVALID_ORDER' });
      const result = await supabaseRpc('master_store_get_toolorax_delivery', { p_order_id: orderId }, token);
      return res.status(200).json(result);
    }

    const orderId = String(req.body?.order_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return res.status(400).json({ error: 'INVALID_ORDER' });
    const bridgeSecret = process.env.TOOLORAX_BRIDGE_SECRET;
    if (!bridgeSecret) return res.status(503).json({ error: 'FULFILLMENT_NOT_CONFIGURED' });

    const claim = await supabaseRpc('master_store_claim_toolorax', {
      p_order_id: orderId, p_secret: bridgeSecret
    }, token);
    if (claim.status === 'delivered') return res.status(200).json(claim);
    if (claim.status !== 'purchase') return res.status(202).json(claim);

    const apiKey = process.env.TOOLORAX_API_KEY;
    if (!apiKey) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId, p_reason: 'supplier_key_missing', p_secret: bridgeSecret
      }, token);
      return res.status(503).json({ status: 'review', error: 'SUPPLIER_NOT_CONFIGURED' });
    }

    let supplierResponse;
    try {
      supplierResponse = await fetch('https://toolorax.shop/shop-api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shop-API-Key': apiKey },
        body: JSON.stringify({ product_id: claim.supplier_product_id, quantity: claim.quantity }),
        signal: AbortSignal.timeout(18000)
      });
    } catch (_) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId, p_reason: 'supplier_result_unknown_timeout', p_secret: bridgeSecret
      }, token);
      return res.status(202).json({ status: 'review', message: 'Supplier result is being checked; no retry was made to avoid duplicate charging.' });
    }

    const supplierData = await supplierResponse.json().catch(() => ({}));
    if (!supplierResponse.ok || supplierData.ok !== true ||
        typeof supplierData.order_code !== 'string' ||
        !Array.isArray(supplierData.delivered_keys) ||
        supplierData.delivered_keys.length < Number(claim.quantity) ||
        supplierData.delivered_keys.some(value => typeof value !== 'string' || !value.trim())) {
      await supabaseRpc('master_store_fail_toolorax', {
        p_order_id: orderId,
        p_reason: 'supplier_rejected_or_incomplete_' + String(supplierResponse.status),
        p_secret: bridgeSecret
      }, token);
      return res.status(202).json({ status: 'review', message: 'Supplier did not return a complete delivery. Manual review required.' });
    }

    const saved = await supabaseRpc('master_store_complete_toolorax', {
      p_order_id: orderId,
      p_supplier_order_code: supplierData.order_code,
      p_delivery_payload: supplierData.delivered_keys,
      p_secret: bridgeSecret
    }, token);
    if (saved.status !== 'delivered') {
      return res.status(202).json({ status: 'review', message: 'Supplier fulfilled the order; saving delivery needs review.' });
    }
    return res.status(200).json({
      status: 'delivered', order_id: orderId,
      supplier_order_code: supplierData.order_code,
      delivery_payload: supplierData.delivered_keys
    });
  } catch (_) {
    return res.status(503).json({ error: 'FULFILLMENT_UNAVAILABLE' });
  }
};
