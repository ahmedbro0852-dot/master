// Loaded before styles so language and writing direction are ready for first paint.
(function chooseStoreLanguage() {
  const html = document.documentElement;
  let pref = {};
  try { pref = JSON.parse(localStorage.getItem('masterStoreLocaleV1')) || {}; } catch {}
  const supported = ['ar', 'en', 'es', 'fr', 'ru'];
  const query = new URLSearchParams(location.search).get('lang');
  const explicit = supported.includes(query) ? query : null;
  const manual = supported.includes(pref.manualLanguage) ? pref.manualLanguage : null;
  const tags = [...(navigator.languages || []), navigator.language].filter(Boolean);
  const languages = tags.map(tag => tag.toLowerCase().split(/[-_]/)[0]);
  const device = languages.find(l => supported.includes(l));
  const region = (tags[0] || '').match(/[-_]([a-z]{2})(?:-|$)/i)?.[1]?.toUpperCase();
  const fallback = Object.entries({
    ar: 'EG SA AE KW QA OM BH IQ JO LY SY YE LB PS SD DZ MA TN MR',
    es: 'ES MX AR CO PE CL BO EC UY PY VE CU GT HN SV DO CR NI PA PR',
    fr: 'FR MC SN CI BF ML NE BJ GA CD CG GN TG',
    ru: 'RU BY'
  }).find(([, countries]) => countries.split(' ').includes(region))?.[0];
  const chosen = explicit || manual || device || fallback || html.dataset.productLanguage || 'en';
  html.lang = chosen;
  html.dir = chosen === 'ar' ? 'rtl' : 'ltr';
  html.dataset.shopLanguage = chosen;
  if (chosen !== 'ar') {
    html.classList.add('store-localizing');
    setTimeout(() => html.classList.remove('store-localizing'), 850);
  }
})();
