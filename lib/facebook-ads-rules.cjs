'use strict';

function compareMetric(actual, operator, threshold) {
  const a = Number(actual);
  const t = Number(threshold);
  if (!Number.isFinite(a) || !Number.isFinite(t)) return false;
  if (operator === 'gt') return a > t;
  if (operator === 'gte') return a >= t;
  if (operator === 'lt') return a < t;
  if (operator === 'lte') return a <= t;
  return false;
}

function getMetricValue(entity, metric) {
  const e = entity || {};
  if (metric === 'spend_no_results') {
    const results = Number(e.messages_7d || 0) + Number(e.leads_7d || 0) + Number(e.purchases_7d || 0);
    if (results > 0) return null;
    return Number(e.spend_7d || 0);
  }
  if (metric === 'cost_per_result_7d') {
    const results = Number(e.messages_7d || 0) + Number(e.leads_7d || 0) + Number(e.purchases_7d || 0);
    if (results <= 0) return null;
    const direct = Number(e.cost_per_result_7d || 0);
    return direct > 0 ? direct : Number(e.spend_7d || 0) / results;
  }
  const map = {
    spend_today: Number(e.spend_today || 0),
    spend_7d: Number(e.spend_7d || 0),
    ctr_7d: Number(e.ctr_7d || 0),
    cpc_7d: Number(e.cpc_7d || 0),
    cpm_7d: Number(e.cpm_7d || 0),
    frequency_7d: Number(e.frequency_7d || 0),
    messages_7d: Number(e.messages_7d || 0)
  };
  return Object.prototype.hasOwnProperty.call(map, metric) ? map[metric] : null;
}

function isCooldownActive(entity, rule, nowMs = Date.now()) {
  const last = entity?.last_rule_action_at ? Date.parse(entity.last_rule_action_at) : NaN;
  if (!Number.isFinite(last)) return false;
  const hours = Math.max(1, Number(rule?.cooldown_hours || 24));
  return (nowMs - last) < hours * 3600 * 1000;
}

function formatMetricArabic(metric) {
  return {
    spend_today: 'الصرف اليومي',
    spend_7d: 'صرف آخر 7 أيام',
    cost_per_result_7d: 'تكلفة النتيجة/الرسالة',
    ctr_7d: 'نسبة النقر CTR%',
    cpc_7d: 'تكلفة النقرة CPC',
    cpm_7d: 'تكلفة الألف ظهور CPM',
    frequency_7d: 'معدل التكرار Frequency',
    messages_7d: 'عدد الرسائل',
    spend_no_results: 'الصرف بدون نتائج'
  }[metric] || metric;
}

/**
 * Evaluates all enabled ads automation rules + hard daily spend guard against synced entities.
 * Pure deterministic engine: never mutates inputs, returns exact execution plans.
 */
function evaluateAdsRules({ entities = [], rules = [], settings = {}, nowMs = Date.now() }) {
  const mode = String(settings.ads_autopilot_mode || 'dry_run');
  const dryRun = mode !== 'live';
  const decisions = [];

  if (mode === 'off') {
    return { mode, dryRun: true, dailySpendGuardTriggered: false, totalSpendToday: 0, decisions: [] };
  }

  const campaigns = entities.filter(e => e.entity_type === 'campaign');
  const totalSpendToday = Number(
    campaigns.reduce((acc, c) => acc + Math.max(0, Number(c.spend_today || 0)), 0).toFixed(2)
  );
  const dailyCap = Number(settings.ads_daily_spend_cap_egp || 0);
  const maxIncPct = Math.min(50, Math.max(5, Number(settings.ads_max_budget_increase_pct || 20)));

  let dailySpendGuardTriggered = false;

  // 1. Hard Daily Spend Guard (highest safety priority)
  if (dailyCap > 0 && totalSpendToday >= dailyCap) {
    dailySpendGuardTriggered = true;
    const activeCampaigns = campaigns.filter(c => String(c.status).toUpperCase() === 'ACTIVE');
    for (const c of activeCampaigns) {
      decisions.push({
        rule_id: null,
        rule_name: 'حماية سقف الصرف اليومي (Kill-Switch)',
        entity_id: c.entity_id,
        entity_name: c.name,
        entity_type: c.entity_type,
        action: 'pause',
        dry_run: dryRun,
        before_state: { status: c.status, spend_today: Number(c.spend_today || 0) },
        after_state: { status: 'PAUSED' },
        meta_update: { entityId: c.entity_id, status: 'PAUSED' },
        severity: 'high',
        reason: `تجاوز إجمالي الصرف اليومي (${totalSpendToday} ج) سقف الأمان المضبوط (${dailyCap} ج).`
      });
    }
    return { mode, dryRun, dailySpendGuardTriggered, totalSpendToday, decisions };
  }

  // 2. Per-rule evaluation (at most one mutating action per entity per cycle)
  const actedEntities = new Set();
  const enabledRules = (rules || []).filter(r => r && r.enabled !== false);

  for (const rule of enabledRules) {
    const candidates = (entities || []).filter(e => e && e.entity_type === rule.target_type && String(e.status).toUpperCase() === 'ACTIVE');
    for (const entity of candidates) {
      if (actedEntities.has(entity.entity_id) && rule.action !== 'alert_only') continue;
      if (isCooldownActive(entity, rule, nowMs)) continue;

      const spendCheck = Math.max(Number(entity.spend_7d || 0), Number(entity.spend_today || 0));
      if (spendCheck < Number(rule.min_spend_egp || 0)) continue;
      if (Number(entity.impressions_7d || 0) < Number(rule.min_impressions || 0)) continue;

      const actual = getMetricValue(entity, rule.metric);
      if (actual === null) continue;
      if (!compareMetric(actual, rule.operator, rule.threshold)) continue;

      const roundedActual = Number(actual.toFixed(2));
      const metricLabel = formatMetricArabic(rule.metric);

      if (rule.action === 'pause') {
        actedEntities.add(entity.entity_id);
        decisions.push({
          rule_id: rule.id || null,
          rule_name: rule.name,
          entity_id: entity.entity_id,
          entity_name: entity.name,
          entity_type: entity.entity_type,
          action: 'pause',
          dry_run: dryRun,
          before_state: { status: entity.status, metric: rule.metric, value: roundedActual },
          after_state: { status: 'PAUSED' },
          meta_update: { entityId: entity.entity_id, status: 'PAUSED' },
          severity: 'medium',
          reason: `${metricLabel} = ${roundedActual} (الحد: ${rule.operator} ${rule.threshold}) بعد صرف ${spendCheck.toFixed(2)} ج.`
        });
      } else if (rule.action === 'scale_up_pct' || rule.action === 'scale_down_pct') {
        const curMinor = Number(entity.daily_budget_minor || 0);
        if (curMinor <= 0) continue;
        const rawPct = Math.min(rule.action === 'scale_up_pct' ? maxIncPct : 50, Math.max(5, Number(rule.action_value || 15)));
        const factor = rule.action === 'scale_up_pct' ? (1 + rawPct / 100) : (1 - rawPct / 100);
        const capMinor = Math.round(Number(rule.max_daily_budget_egp || 1000) * 100);
        let nextMinor = Math.round(curMinor * factor);
        if (rule.action === 'scale_up_pct' && capMinor > 0) {
          nextMinor = Math.min(nextMinor, capMinor);
        }
        nextMinor = Math.max(5000, nextMinor); // Minimum 50 EGP daily budget floor
        if (nextMinor === curMinor) continue;

        actedEntities.add(entity.entity_id);
        decisions.push({
          rule_id: rule.id || null,
          rule_name: rule.name,
          entity_id: entity.entity_id,
          entity_name: entity.name,
          entity_type: entity.entity_type,
          action: rule.action,
          dry_run: dryRun,
          before_state: { daily_budget_minor: curMinor, daily_budget_egp: Number((curMinor / 100).toFixed(2)), value: roundedActual },
          after_state: { daily_budget_minor: nextMinor, daily_budget_egp: Number((nextMinor / 100).toFixed(2)) },
          meta_update: { entityId: entity.entity_id, dailyBudgetMinor: nextMinor },
          severity: 'low',
          reason: `${metricLabel} = ${roundedActual}؛ تعديل الميزانية اليومية من ${(curMinor / 100).toFixed(0)} ج إلى ${(nextMinor / 100).toFixed(0)} ج (${rule.action === 'scale_up_pct' ? '+' : '-'}${rawPct}%).`
        });
      } else if (rule.action === 'alert_only') {
        decisions.push({
          rule_id: rule.id || null,
          rule_name: rule.name,
          entity_id: entity.entity_id,
          entity_name: entity.name,
          entity_type: entity.entity_type,
          action: 'alert_only',
          dry_run: dryRun,
          before_state: { metric: rule.metric, value: roundedActual, status: entity.status },
          after_state: { status: entity.status },
          meta_update: null,
          severity: 'medium',
          reason: `تنبيه أداء: ${metricLabel} = ${roundedActual} للإعلان "${entity.name}".`
        });
      }
    }
  }

  return { mode, dryRun, dailySpendGuardTriggered, totalSpendToday, decisions };
}

module.exports = {
  compareMetric,
  getMetricValue,
  isCooldownActive,
  formatMetricArabic,
  evaluateAdsRules
};
