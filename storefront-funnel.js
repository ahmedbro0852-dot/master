(() => {
  'use strict';

  const stages = new Set(['product_view', 'plan_choice', 'cart_ready', 'order_submit', 'order_recorded', 'whatsapp_click']);
  const pending = new Set();
  const storageKey = 'masterStoreFunnelV1';
  const botPattern = /meta-externalads|meta-webindexer|facebookexternalhit|googlebot|bingbot|yandex|baiduspider|duckduckbot|slurp|ahrefsbot|semrushbot|mj12bot|petalbot|bytespider|gptbot|claudebot|applebot|twitterbot|linkedinbot|crawler|spider|lighthouse/i;
  const adminPath = /^\/(?:admin|management|whatsapp-admin|delivery-admin)\.html$/i;
  const cairo = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  function isIgnoredSession() {
    if (adminPath.test(location.pathname || '')) return true;
    const ua = navigator.userAgent || '';
    return botPattern.test(ua);
  }

  async function mark(stage) {
    if (!stages.has(stage) || pending.has(stage) || !window.MasterCloud?.ready ||
        isIgnoredSession() || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
    const day = cairo.format(new Date());
    let stored;
    try {
      stored = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
      if (stored[stage] === day) return;
    } catch { return; }
    pending.add(stage);
    try {
      const result = await window.MasterCloud.client.rpc('master_store_record_funnel', { event_stage: stage });
      if (!result.error) {
        const latest = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
        sessionStorage.setItem(storageKey, JSON.stringify({ ...latest, [stage]: day }));
      }
    } catch { /* Checkout is independent of measurement. */ }
    finally { pending.delete(stage); }
  }

  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (/^https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//i.test(href)) {
      mark('whatsapp_click');
    }
  }, { passive: true });

  window.MasterFunnel = { mark };
})();
