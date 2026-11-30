(() => {
  'use strict';

  const platforms = {
    instagram: { name: 'Instagram', hosts: ['instagram.com'] },
    tiktok: { name: 'TikTok', hosts: ['tiktok.com'] },
    facebook: { name: 'Facebook', hosts: ['facebook.com', 'fb.watch'] },
    youtube: { name: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
    telegram: { name: 'Telegram', hosts: ['t.me', 'telegram.me'] },
    x: { name: 'X / Twitter', hosts: ['x.com', 'twitter.com'] },
    linkedin: { name: 'LinkedIn', hosts: ['linkedin.com'] },
    spotify: { name: 'Spotify', hosts: ['spotify.com', 'spotify.link'] },
    kick: { name: 'Kick', hosts: ['kick.com'] },
    kwai: { name: 'Kwai', hosts: ['kwai.com', 'kwai-video.com'] },
    quora: { name: 'Quora', hosts: ['quora.com'] }
  };
  const services = window.MasterSocialServices;
  const filters = document.getElementById('socialFilters');
  const grid = document.getElementById('socialGrid');
  const heading = document.getElementById('socialPlatformTitle');
  const dialog = document.getElementById('socialOrder');
  const form = document.getElementById('socialOrderForm');
  const { quantity, target } = form.elements;
  const title = document.getElementById('socialOrderTitle');
  const total = document.getElementById('socialTotal');
  const orderRefill = document.getElementById('socialOrderRefill');
  const targetLabel = document.getElementById('socialTargetLabel');
  const route = new URL(location.href);
  const initialPlatform = route.searchParams.get('platform');
  const targetLabels = {
    profile: ['رابط الحساب أو الصفحة العامة', 'Public account or page link'],
    post: ['رابط المحتوى العام', 'Public content link'],
    story: ['رابط الستوري العامة', 'Public story link'],
    live: ['رابط البث المباشر أو القناة العامة', 'Public livestream or channel link']
  };
  let platform = Object.hasOwn(platforms, initialPlatform) ? initialPlatform : 'instagram';
  let selectedService;
  let lastOrderButton;

  const isEnglish = () => document.documentElement.lang === 'en';
  const t = (ar, en) => isEnglish() ? en : ar;
  const number = value => new Intl.NumberFormat(t('ar-EG', 'en-GB')).format(value);
  const priceText = value => new Intl.NumberFormat(t('ar-EG', 'en-GB'), {
    style: 'currency', currency: 'EGP', minimumFractionDigits: 0, maximumFractionDigits: 2
  }).format(value);
  const serviceName = service => t(service.ar, service.en);

  function refillText(days) {
    if (days < 0) return t('تعويض مفتوح حسب شروط الباقة', 'Ongoing refill, subject to package terms');
    if (!days) return t('بدون تعويض', 'No refill');
    return t('تعويض ' + number(days) + ' يوم', number(days) + '-day refill');
  }

  function element(tag, className, label) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (label) result.textContent = label;
    return result;
  }

  for (const [key, { name }] of Object.entries(platforms)) {
    const button = element('button', 'filter', name);
    button.type = 'button';
    button.dataset.platform = key;
    button.addEventListener('click', () => {
      platform = key;
      route.searchParams.set('platform', platform);
      history.replaceState(null, '', route);
      render();
    });
    filters.append(button);
  }

  function render() {
    heading.textContent = platforms[platform].name;
    for (const button of filters.children) {
      const active = platform === button.dataset.platform;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }

    const cards = services.filter(service => service.platform === platform).map(service => {
      const card = element('article', 'social-card');
      const details = element('div', 'social-card-footer');
      const first = service.packages[0];
      const price = element('div', 'social-card-price');
      price.append(
        element('strong', '', priceText(first.price)),
        element('p', '', t('لعدد ' + number(first.quantity), 'For ' + number(first.quantity)))
      );
      const button = element('button', 'card-btn', t('اختار الكمية', 'Choose quantity'));
      button.type = 'button';
      button.dataset.service = service.id;
      button.addEventListener('click', () => {
        selectedService = service;
        lastOrderButton = button;
        form.reset();
        target.setCustomValidity('');
        renderOrder();
        dialog.showModal();
      });
      details.append(price, button);
      card.append(
        element('h3', '', serviceName(service)),
        element('p', '', refillText(service.refillDays)),
        details
      );
      return card;
    });
    grid.replaceChildren(...cards);
  }

  const currentPackage = () => selectedService.packages.find(item => item.quantity === Number(quantity.value));

  function updateTotal() {
    total.textContent = priceText(currentPackage().price);
  }

  function renderOrder() {
    const previousQuantity = quantity.value;
    title.textContent = platforms[selectedService.platform].name + ' · ' + serviceName(selectedService);
    quantity.replaceChildren(...selectedService.packages.map(item => new Option(number(item.quantity), item.quantity)));
    if (selectedService.packages.some(item => String(item.quantity) === previousQuantity)) quantity.value = previousQuantity;
    targetLabel.textContent = t(...targetLabels[selectedService.target]);
    orderRefill.textContent = refillText(selectedService.refillDays);
    updateTotal();
  }

  function isPlatformLink(value, allowedHosts) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password &&
        !url.port && url.pathname !== '/' &&
        allowedHosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host));
    } catch {
      return false;
    }
  }

  quantity.addEventListener('change', updateTotal);
  target.addEventListener('input', () => target.setCustomValidity(''));
  document.getElementById('closeSocialOrder').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    const button = lastOrderButton?.isConnected ? lastOrderButton :
      grid.querySelector('[data-service="' + selectedService.id + '"]');
    button?.focus();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const selectedPlatform = platforms[selectedService.platform];
    const url = target.value.trim();
    target.setCustomValidity(isPlatformLink(url, selectedPlatform.hosts) ? '' :
      t('اكتب رابط HTTPS عام من ' + selectedPlatform.name + '.', 'Enter a public HTTPS link from ' + selectedPlatform.name + '.'));
    if (!form.reportValidity()) return;

    const item = currentPackage();
    const message = [
      t('طلب خدمة سوشيال من MASTER STORE', 'MASTER STORE social service request'),
      selectedPlatform.name + ' · ' + serviceName(selectedService),
      t('مرجع الخدمة: ', 'Service reference: ') + selectedService.id,
      t('الكمية: ', 'Quantity: ') + item.quantity,
      t('السعر المعروض: ', 'Listed price: ') + item.price + ' EGP',
      refillText(selectedService.refillDays),
      t('الرابط: ', 'Link: ') + url
    ].join('\n');
    const destination = new URL(window.MasterSocialLinks.whatsappSupport);
    destination.searchParams.set('text', message);
    location.assign(destination.href);
  });

  let previousLanguage = document.documentElement.lang;
  document.addEventListener('masterstore:localechange', () => {
    if (previousLanguage === document.documentElement.lang) return;
    previousLanguage = document.documentElement.lang;
    document.title = t('خدمات السوشيال ميديا | MASTER STORE', 'Social media services | MASTER STORE');
    render();
    if (dialog.open) renderOrder();
  });
  document.title = t('خدمات السوشيال ميديا | MASTER STORE', 'Social media services | MASTER STORE');
  render();
})();
