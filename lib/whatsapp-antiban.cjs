'use strict';

function normalizePhone(raw) {
  if (raw == null) return null;
  const base = String(raw).trim().split('@')[0].split(':')[0];
  const translated = base
    .replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
  let digits = translated.replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^01[0125][0-9]{8}$/.test(digits)) digits = '20' + digits.slice(1);
  else if (/^1[0125][0-9]{8}$/.test(digits)) digits = '20' + digits;
  if (digits.length < 8 || digits.length > 16) return null;
  return digits;
}

function getCairoHour(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour: 'numeric',
    hour12: false
  }).formatToParts(now);
  const hourPart = parts.find(p => p.type === 'hour')?.value;
  const h = Number(hourPart);
  return Number.isFinite(h) ? (h === 24 ? 0 : h) : 12;
}

function isCairoQuietHour(cairoHour, startHour = 1, endHour = 8) {
  const h = Number(cairoHour);
  const s = Number(startHour);
  const e = Number(endHour);
  if (!Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(e) || s === e) return false;
  if (s < e) return h >= s && h < e;
  return h >= s || h < e;
}

function randomDelayMs(minSec = 35, maxSec = 95, rand = Math.random) {
  const lo = Math.max(5, Number(minSec) || 35);
  const hi = Math.max(lo, Number(maxSec) || 95);
  const sec = lo + rand() * (hi - lo);
  return Math.round(sec * 1000);
}

function isBanWarningError(message) {
  const s = String(message || '').toLowerCase();
  return /(?:banned|blocked|spam|\b403\b|forbidden|restricted|bad[_\s-]*session|rate[_\s-]*limit|too[_\s-]*many|131048|131049|131056)/.test(s);
}

function typingDelayMs(replyText, rand = Math.random) {
  const len = String(replyText || '').length;
  const base = Math.min(3200, Math.max(900, Math.round(len * 18)));
  return base + Math.round(rand() * 700);
}

module.exports = {
  normalizePhone,
  getCairoHour,
  isCairoQuietHour,
  randomDelayMs,
  isBanWarningError,
  typingDelayMs
};
