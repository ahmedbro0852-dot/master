'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const funnelSrc = fs.readFileSync(path.join(root, 'storefront-funnel.js'), 'utf8');

async function runFunnel({ ua, pathname = '/products/gemini-pro.html' }) {
  const calls = [];
  const storage = new Map();
  let clickHandler = null;
  const sandbox = {
    window: {
      MasterCloud: {
        ready: true,
        client: {
          rpc: async (name, payload) => {
            calls.push({ name, payload });
            return { error: null };
          }
        }
      }
    },
    navigator: { userAgent: ua, globalPrivacyControl: false, doNotTrack: '0' },
    location: { pathname },
    sessionStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    document: {
      addEventListener: (type, fn) => { if (type === 'click') clickHandler = fn; }
    },
    Intl, Date, Set, JSON
  };
  vm.runInNewContext(funnelSrc, sandbox);
  await sandbox.window.MasterFunnel.mark('product_view');
  await sandbox.window.MasterFunnel.mark('product_view'); // deduplicated same day
  if (clickHandler) {
    clickHandler({ target: { closest: () => ({ getAttribute: () => '/categories.html' }) } });
    clickHandler({ target: { closest: () => ({ getAttribute: () => 'https://wa.me/201500950624?text=hi' }) } });
    await new Promise(r => setTimeout(r, 10));
  }
  return calls;
}

(async () => {
  const humanCalls = await runFunnel({
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'
  });
  assert.deepEqual(
    humanCalls.map(c => c.payload.event_stage),
    ['product_view', 'whatsapp_click'],
    'human session records deduplicated product_view and whatsapp_click'
  );

  const metaBotCalls = await runFunnel({
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-externalads/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))'
  });
  assert.equal(metaBotCalls.length, 0, 'Meta externalads crawler must be filtered');

  const googleBotCalls = await runFunnel({
    ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
  });
  assert.equal(googleBotCalls.length, 0, 'Googlebot must be filtered');

  const adminCalls = await runFunnel({
    ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0.0.0 Safari/537.36',
    pathname: '/whatsapp-admin.html'
  });
  assert.equal(adminCalls.length, 0, 'admin pages must not emit storefront funnel events');

  const homeBuilt = fs.readFileSync(path.join(root, '_site', 'index.html'), 'utf8');
  const productBuilt = fs.readFileSync(path.join(root, '_site', 'product.html'), 'utf8');
  const productSlugBuilt = fs.readFileSync(path.join(root, '_site', 'products', 'gemini-pro.html'), 'utf8');
  const cartBuilt = fs.readFileSync(path.join(root, '_site', 'cart.html'), 'utf8');
  assert(homeBuilt.includes('storefront-funnel.js?v=20270102-cro1'), 'built index.html loads funnel script');
  assert(productBuilt.includes('product-page.js?v=20270102-cro1'), 'built product.html cache-busts product-page.js');
  assert(cartBuilt.includes('cart.js?v=20270102-cro2'), 'built cart.html cache-busts cart.js');
  assert(/catalog\.js[^"]*?" defer>/.test(homeBuilt), 'built index.html defers bottom scripts');
  assert(/catalog\.js[^"]*?" defer>/.test(productSlugBuilt), 'built product pages defer bottom scripts');
  assert(/cart\.js[^"]*?" defer>/.test(cartBuilt), 'built cart.html defers bottom scripts');

  assert(
    fs.statSync(path.join(root, '_site', 'styles.css')).size < fs.statSync(path.join(root, 'styles.css')).size,
    'built CSS is minified'
  );
  assert(
    fs.statSync(path.join(root, '_site', 'product-guide-profiles.js')).size < fs.statSync(path.join(root, 'product-guide-profiles.js')).size,
    'built product-guide-profiles.js is compacted'
  );

  const productJs = fs.readFileSync(path.join(root, 'product-page.js'), 'utf8');
  assert(productJs.includes('productTrustStrip'), 'product page renders trust strip');
  assert(productJs.includes('اطلب مباشرة على واتساب'), 'product page offers direct WhatsApp order CTA');

  const cartJs = fs.readFileSync(path.join(root, 'cart.js'), 'utf8');
  assert(cartJs.includes('cart-wa-express'), 'cart offers 1-tap express WhatsApp CTA');
  assert(cartJs.includes('marketDefaults'), 'cart uses region-aware default payment methods');
  assert(cartJs.includes('cart-total-estimate'), 'cart displays inline local currency estimate for non-EGP visitors');
  assert(cartJs.includes('flow-contact') && cartJs.includes('contact.append(waStep2)'), 'cart also exposes express WhatsApp CTA in Step 2');
  const successLine = cartJs.split('\n').find(l => l.includes('cart-success')) || '';
  assert(successLine.indexOf('manualPay(') < successLine.indexOf('paymentReference(id)'), 'payment action appears before order reference on success screen');

  const vercelJson = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
  assert(vercelJson.includes('/(.*)\\\\.(js|css)') && vercelJson.includes('/images/(.*)'), 'vercel.json sets cache headers for JS/CSS and images');

  const pagesYml = fs.readFileSync(path.join(root, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert(pagesYml.includes('noindex, nofollow') && pagesYml.includes('Disallow: /'), 'GitHub Pages mirror sets noindex and robots disallow');

  const waJourney = fs.readFileSync(path.join(root, 'lib', 'whatsapp-journey.cjs'), 'utf8');
  assert(waJourney.includes('01505896364') && waJourney.includes('01500950624'), 'WhatsApp checkout decision offers direct in-chat payment numbers');

  const waAi = fs.readFileSync(path.join(root, 'lib', 'whatsapp-ai.cjs'), 'utf8');
  assert(waAi.includes('timeoutMs = 9000') && waAi.includes('isTimeout'), 'WhatsApp AI provider failover uses fast 9s timeout without stalling on timeout retries');

  const waWorker = fs.readFileSync(path.join(root, 'whatsapp-worker', 'index.js'), 'utf8');
  assert(waWorker.includes('mark_owner_alert_delivery'), 'WhatsApp worker records owner alert delivery status');

  console.log('PASS: funnel bot/admin filtering, whatsapp_click tracking, CRO/perf/SEO optimizations, and WhatsApp closing/failover/delivery checks verified.');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
