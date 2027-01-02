(() => {
  'use strict';

  const platforms = {
    instagram: { name: 'Instagram', logo: 'social/instagram.webp', hosts: ['instagram.com'] },
    tiktok: { name: 'TikTok', logo: 'social/tiktok.webp', hosts: ['tiktok.com'] },
    snapchat: { name: 'Snapchat', logo: 'social/snapchat.webp', hosts: ['snapchat.com'] },
    facebook: { name: 'Facebook', logo: 'facebook.svg', hosts: ['facebook.com', 'fb.watch'] },
    youtube: { name: 'YouTube', logo: 'youtube.svg', hosts: ['youtube.com', 'youtu.be'] },
    telegram: { name: 'Telegram', logo: 'social/telegram.webp', hosts: ['t.me', 'telegram.me'] },
    whatsapp: { name: 'WhatsApp', logo: 'whatsapp.svg', hosts: ['whatsapp.com'] },
    x: { name: 'X / Twitter', logo: 'social/x.webp', hosts: ['x.com', 'twitter.com'] },
    linkedin: { name: 'LinkedIn', logo: 'linkedin.svg', hosts: ['linkedin.com'] },
    spotify: { name: 'Spotify', logo: 'spotify.svg', hosts: ['spotify.com', 'spotify.link'] },
    kick: { name: 'Kick', logo: 'social/kick.webp', hosts: ['kick.com'] },
    kwai: { name: 'Kwai', logo: 'social/kwai.webp', hosts: ['kwai.com', 'kwai-video.com'] },
    quora: { name: 'Quora', logo: 'social/quora.webp', hosts: ['quora.com'] }
  };
  const services = window.MasterSocialServices;
  const catalogCount = document.getElementById('socialCatalogCount');
  const platformCount = new Set(services.map(service => service.platform)).size;
  const shortcuts = document.getElementById('socialIntroPlatforms');
  const featuredPlatforms = ['instagram', 'tiktok', 'youtube', 'facebook', 'whatsapp', 'telegram'];
  const filters = document.getElementById('socialFilters');
  const grid = document.getElementById('socialGrid');
  const heading = document.getElementById('socialPlatformTitle');
  const dialog = document.getElementById('socialOrder');
  const form = document.getElementById('socialOrderForm');
  const { quantity, target, pollOption } = form.elements;
  const orderOption = document.getElementById('socialOrderOption');
  const title = document.getElementById('socialOrderTitle');
  const total = document.getElementById('socialTotal');
  const orderRefill = document.getElementById('socialOrderRefill');
  const customCommentsHelp = document.getElementById('socialCustomCommentsHelp');
  const targetLabel = document.getElementById('socialTargetLabel');
  const route = new URL(location.href);
  const initialPlatform = route.searchParams.get('platform');
  const targetLabels = {
    profile: ['رابط الحساب أو الصفحة العامة', 'Public account or page link'],
    post: ['رابط المحتوى العام', 'Public content link'],
    story: ['رابط الستوري العامة', 'Public story link'],
    live: ['رابط البث المباشر أو القناة العامة', 'Public livestream or channel link'],
    poll: ['رابط منشور الاستطلاع في قناة واتساب', 'WhatsApp channel poll post link']
  };
  let platform = initialPlatform === 'egypt' || Object.hasOwn(platforms, initialPlatform) ? initialPlatform : 'instagram';
  let selectedService;
  let lastOrderButton;

  const isEnglish = () => document.documentElement.lang === 'en';
  const t = (ar, en) => isEnglish() ? en : ar;
  const number = value => new Intl.NumberFormat(t('ar-EG', 'en-GB')).format(value);
  const priceText = value => new Intl.NumberFormat(t('ar-EG', 'en-GB'), {
    style: 'currency', currency: 'EGP', minimumFractionDigits: 0, maximumFractionDigits: 2
  }).format(value);
  const serviceName = service => t(service.ar, service.en);
  const egyptLabel = () => t('خدمات مصرية', 'Egyptian services');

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

  function brandLogo(key) {
    const logo = element('span', 'social-logo');
    logo.dataset.brand = key;
    const img = element('img');
    img.src = '/master/logos/' + platforms[key].logo;
    img.alt = '';
    img.width = 24;
    img.height = 24;
    img.decoding = 'async';
    logo.append(img);
    return logo;
  }

  function showBrandLabel(container, key, label) {
    container.replaceChildren(brandLogo(key), element('span', '', label));
  }

  function choosePlatform(key) {
    platform = key;
    route.searchParams.set('platform', platform);
    history.replaceState(null, '', route);
    render();
  }

  for (const key of featuredPlatforms) {
    const name = platforms[key].name;
    const link = element('a', 'social-intro-platform');
    const destination = new URL(route);
    destination.searchParams.set('platform', key);
    destination.hash = heading.id;
    link.href = destination.href;
    link.dataset.platform = key;
    link.title = name;
    link.setAttribute('aria-label', name);
    link.append(brandLogo(key), element('span', 'social-intro-platform-name', name));
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      choosePlatform(key);
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    });
    shortcuts.append(link);
  }

  const egyptFilter = element('button', 'filter');
  egyptFilter.type = 'button';
  egyptFilter.dataset.platform = 'egypt';
  const egyptFlag = element('span', '', '🇪🇬');
  egyptFlag.setAttribute('aria-hidden', 'true');
  const egyptFilterLabel = element('span');
  egyptFilter.append(egyptFlag, egyptFilterLabel);
  egyptFilter.addEventListener('click', () => choosePlatform('egypt'));
  filters.append(egyptFilter);

  for (const [key, { name }] of Object.entries(platforms)) {
    const button = element('button', 'filter');
    showBrandLabel(button, key, name);
    button.type = 'button';
    button.dataset.platform = key;
    button.addEventListener('click', () => choosePlatform(key));
    filters.append(button);
  }

  function render() {
    catalogCount.textContent = t(
      number(services.length) + ' خدمة على ' + number(platformCount) + ' منصة',
      number(services.length) + ' services across ' + number(platformCount) + ' platforms'
    );
    const egyptSelected = platform === 'egypt';
    egyptFilterLabel.textContent = egyptLabel();
    if (egyptSelected) heading.textContent = egyptLabel();
    else showBrandLabel(heading, platform, platforms[platform].name);
    for (const link of shortcuts.children) {
      if (link.dataset.platform === platform) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    for (const button of filters.children) {
      const active = platform === button.dataset.platform;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }

    const matchingServices = services.filter(service => egyptSelected ? service.region === 'EG' : service.platform === platform);
    const cards = matchingServices.map(service => {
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
      const cardTitle = element('h3');
      showBrandLabel(cardTitle, service.platform, serviceName(service));
      card.append(
        cardTitle,
        element('p', '', service.id==='tiktok-views'?t('100 ألف مشاهدة بـ400 جنيه · ضمان 30 يوم لهذه الكمية فقط','100K views for EGP 400 · 30-day warranty for this quantity only'):refillText(service.refillDays)),
        details
      );
      return card;
    });
    grid.replaceChildren(...cards);
  }

  const currentPackage = () => selectedService.packages.find(item => item.quantity === Number(quantity.value));

  function packageTerms(item) {
    const days=item.refillDays??selectedService.refillDays;
    if(item.deliveryHours===1 && days===30)return t('ضمان 30 يوم · خلال ساعة بحد أقصى · رابط الفيديو فقط','30-day warranty · within one hour · video link only');
    return refillText(days);
  }
  function updateTotal() {
    orderRefill.textContent=packageTerms(currentPackage());
    total.textContent = priceText(currentPackage().price);
  }

  function renderOrder() {
    const previousQuantity = quantity.value;
    const key = selectedService.platform;
    showBrandLabel(title, key, platforms[key].name + ' · ' + serviceName(selectedService));
    quantity.replaceChildren(...selectedService.packages.map(item => new Option(number(item.quantity), item.quantity)));
    if (selectedService.packages.some(item => String(item.quantity) === previousQuantity)) quantity.value = previousQuantity;
    const previousOption = pollOption.value;
    const options = selectedService.pollOptions || [];
    orderOption.hidden = pollOption.disabled = options.length === 0;
    if (options.length) {
      pollOption.replaceChildren(
        new Option(t('اختار إجابة الاستطلاع', 'Choose a poll option'), ''),
        ...options.map(option => new Option(option, option))
      );
      pollOption.value = options.includes(previousOption) ? previousOption : '';
    }
    targetLabel.textContent = t(...targetLabels[selectedService.target]);
    target.placeholder = options.length ? 'https://www.whatsapp.com/channel/…/123' : 'https://';

    customCommentsHelp.hidden = selectedService.id !== 'facebook-eg-custom-comments';
    updateTotal();
  }

  function isPlatformLink(value, allowedHosts, targetType) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password &&
        !url.port && url.pathname !== '/' &&
        allowedHosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) &&
        (targetType !== 'poll' || /^\/channel\/[A-Za-z0-9_-]+\/[0-9]+\/?$/.test(url.pathname));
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
    const linkError = selectedService.target === 'poll'
      ? t('انسخ رابط منشور الاستطلاع نفسه من القناة.', 'Copy the link to the poll post itself from the channel.')
      : t('اكتب رابط HTTPS عام من ' + selectedPlatform.name + '.', 'Enter a public HTTPS link from ' + selectedPlatform.name + '.');
    target.setCustomValidity(isPlatformLink(url, selectedPlatform.hosts, selectedService.target) ? '' : linkError);
    if (!form.reportValidity()) return;

    const item = currentPackage();
    const message = [
      t('طلب خدمة سوشيال من MASTER STORE', 'MASTER STORE social service request'),
      selectedPlatform.name + ' · ' + serviceName(selectedService),
      t('مرجع الخدمة: ', 'Service reference: ') + selectedService.id,
      !pollOption.disabled && (t('خيار الاستطلاع: ', 'Poll option: ') + pollOption.value),
      t('الكمية: ', 'Quantity: ') + item.quantity,
      t('السعر المعروض: ', 'Listed price: ') + item.price + ' EGP',
      packageTerms(item),
      t('الرابط: ', 'Link: ') + url
    ].filter(Boolean).join('\n');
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
