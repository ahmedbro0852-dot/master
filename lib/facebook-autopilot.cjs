'use strict';

const db = require('./facebook-db.cjs');
const meta = require('./facebook-meta.cjs');
const fbAi = require('./facebook-ai.cjs');
const adsRules = require('./facebook-ads-rules.cjs');
const { processCommentEvent } = require('../api/facebook-webhook.js')._internals;

async function runAutopilotCycle({
  forceAutopost = false,
  skipAds = false,
  skipPosts = false,
  skipComments = false,
  env = process.env,
  fetcher = fetch,
  dbClient = db,
  metaClient = meta,
  aiClient = fbAi
} = {}) {
  const report = {
    startedAt: new Date().toISOString(),
    scheduledPostsPublished: 0,
    autopostPublished: null,
    missedCommentsProcessed: 0,
    adsSynced: 0,
    adsMode: 'off',
    dailySpendGuardTriggered: false,
    adDecisions: [],
    errors: []
  };

  // 1. Scheduled Posts + Autonomous Content Publisher
  if (!skipPosts) {
    try {
      const dueState = await dbClient.workerRpc('due_posts', {}, { fetcher, env });
      const settings = dueState?.settings || {};
      const creds = metaClient.resolveCredentials(settings, env);

      // Publish any scheduled posts whose time has arrived
      for (const post of dueState?.due || []) {
        if (!creds.pageToken || !creds.pageId) {
          report.errors.push('scheduled_post_skipped: Meta Page token/ID missing');
          break;
        }
        try {
          const pub = await metaClient.publishPagePost({
            pageId: creds.pageId,
            accessToken: creds.pageToken,
            message: post.message,
            link: post.link_url || '',
            imageUrl: post.image_url || '',
            fetcher
          });
          await dbClient.workerRpc('mark_post_result', {
            id: post.id,
            fb_post_id: pub.fbPostId,
            status: 'published',
            error_message: ''
          }, { fetcher, env });
          report.scheduledPostsPublished++;
        } catch (err) {
          await dbClient.workerRpc('mark_post_result', {
            id: post.id,
            status: 'failed',
            error_message: String(err?.message || 'publish_failed').slice(0, 400)
          }, { fetcher, env }).catch(() => {});
          report.errors.push(`scheduled_post_${post.id}: ${err.message}`);
        }
      }

      // Autonomous Product Post Generator & Publisher
      const postsToday = Number(dueState?.posts_today || 0) + report.scheduledPostsPublished;
      const dailyCap = Number(settings.autopost_daily_cap || 2);
      const intervalMs = Math.max(1, Number(settings.autopost_interval_hours || 8)) * 3600 * 1000;
      const lastAutoMs = settings.last_autopost_at ? Date.parse(settings.last_autopost_at) : 0;
      const intervalReady = !lastAutoMs || (Date.now() - lastAutoMs) >= intervalMs;
      const quietNow = aiClient.isWithinQuietHours(settings);

      const shouldAutoPost = forceAutopost || (
        settings.autopost_enabled === true &&
        !quietNow &&
        postsToday < dailyCap &&
        intervalReady
      );

      if (shouldAutoPost) {
        if (!creds.pageToken || !creds.pageId) {
          report.errors.push('autopost_skipped: Meta Page token/ID missing');
        } else {
          try {
            const generated = await aiClient.generateFacebookPost({
              tone: settings.autopost_tone || 'egyptian_sales',
              recentProductIds: dueState?.recent_product_ids || [],
              settings,
              fetcher
            });
            const pub = await metaClient.publishPagePost({
              pageId: creds.pageId,
              accessToken: creds.pageToken,
              message: generated.message,
              link: settings.autopost_include_link !== false ? generated.linkUrl : '',
              imageUrl: generated.imageUrl || '',
              fetcher
            });
            await dbClient.workerRpc('mark_post_result', {
              fb_post_id: pub.fbPostId,
              source: 'autopilot',
              product_id: generated.productId,
              title: generated.title,
              message: generated.message,
              link_url: generated.linkUrl || '',
              image_url: generated.imageUrl || '',
              status: 'published',
              metadata: { mode: generated.mode, provider: generated.provider, model: generated.model }
            }, { fetcher, env });
            report.autopostPublished = {
              fbPostId: pub.fbPostId,
              productId: generated.productId,
              productName: generated.productName
            };
          } catch (err) {
            report.errors.push(`autopost: ${err.message}`);
          }
        }
      }
    } catch (err) {
      report.errors.push(`posts_stage: ${err.message}`);
    }
  }

  // 2. Fetch automation state (settings + ad entities + rules + recent posts)
  let state;
  try {
    state = await dbClient.workerRpc('get_ads_automation_state', {}, { fetcher, env });
  } catch (err) {
    report.errors.push(`load_state: ${err.message}`);
    return report;
  }

  const settings = state?.settings || {};
  const creds = metaClient.resolveCredentials(settings, env);

  // 3. Missed-Comments Backup Poll (safety net if Meta webhook missed a comment)
  if (!skipComments && settings.bot_enabled !== false && settings.comment_auto_reply_enabled !== false && creds.pageToken) {
    const recentPosts = Array.isArray(state?.recent_posts) ? state.recent_posts.slice(0, 5) : [];
    for (const post of recentPosts) {
      if (!post?.fb_post_id) continue;
      try {
        const comments = await metaClient.listPostComments({
          postId: post.fb_post_id,
          accessToken: creds.pageToken,
          limit: 10,
          fetcher
        });
        for (const c of comments) {
          if (!c.comment_id || !c.message || c.is_hidden) continue;
          const res = await processCommentEvent({
            commentId: c.comment_id,
            postId: post.fb_post_id,
            postMessage: post.message || '',
            parentCommentId: c.parent_comment_id || '',
            authorId: c.author_id || '',
            authorName: c.author_name || '',
            message: c.message,
            platform: 'facebook',
            metadata: { via: 'cron_poll' },
            env,
            fetcher,
            dbClient,
            metaClient,
            aiClient
          });
          if (res?.ok) report.missedCommentsProcessed++;
        }
      } catch (err) {
        report.errors.push(`poll_comments_${post.fb_post_id}: ${err.message}`);
      }
    }
  }

  // 4. Meta Ads Live Sync + Automated Optimization Rules + Daily Spend Kill-Switch
  if (!skipAds) {
    let entities = Array.isArray(state?.ad_entities) ? state.ad_entities : [];
    if (creds.adsToken && creds.adAccountId) {
      try {
        const fresh = await metaClient.syncAllAdsFromMeta({
          adAccountId: creds.adAccountId,
          accessToken: creds.adsToken,
          fetcher
        });
        await dbClient.workerRpc('sync_ad_entities', { entities: fresh }, { fetcher, env });
        report.adsSynced = fresh.length;
        // Preserve product_id & last_rule_action_at from previous DB state
        const prevMap = new Map(entities.map(e => [e.entity_id, e]));
        entities = fresh.map(e => ({
          ...e,
          product_id: prevMap.get(e.entity_id)?.product_id || '',
          last_rule_action_at: prevMap.get(e.entity_id)?.last_rule_action_at || null
        }));
      } catch (err) {
        report.errors.push(`ads_sync: ${err.message}`);
      }
    }

    const evalResult = adsRules.evaluateAdsRules({
      entities,
      rules: Array.isArray(state?.ad_rules) ? state.ad_rules : [],
      settings
    });
    report.adsMode = evalResult.mode;
    report.dailySpendGuardTriggered = evalResult.dailySpendGuardTriggered;

    for (const d of evalResult.decisions) {
      let execStatus = d.dry_run ? 'simulated' : 'executed';
      let execReason = d.reason;

      if (!d.dry_run && d.meta_update) {
        if (!creds.adsToken) {
          execStatus = 'failed';
          execReason = `${d.reason} (فشل التنفيذ: FB_ADS_ACCESS_TOKEN غير مضبوط)`;
        } else {
          try {
            await metaClient.updateAdEntity({
              ...d.meta_update,
              accessToken: creds.adsToken,
              fetcher
            });
          } catch (err) {
            execStatus = 'failed';
            execReason = `${d.reason} (خطأ Meta: ${err.message})`;
            report.errors.push(`ad_rule_${d.entity_id}: ${err.message}`);
          }
        }
      }

      await dbClient.workerRpc('log_ad_rule_execution', {
        rule_id: d.rule_id || '',
        rule_name: d.rule_name,
        entity_id: d.entity_id,
        entity_name: d.entity_name,
        entity_type: d.entity_type,
        action: d.action,
        dry_run: d.dry_run,
        status: execStatus,
        before_state: d.before_state,
        after_state: d.after_state,
        reason: execReason
      }, { fetcher, env }).catch(() => {});

      if (d.severity === 'high' || d.action === 'alert_only' || (execStatus === 'executed' && d.action === 'pause')) {
        await dbClient.workerRpc('owner_alert', {
          ref_id: d.entity_id,
          display_name: 'نظام أتمتة إعلانات فيسبوك',
          kind: 'special_request',
          severity: d.severity || 'medium',
          summary: `${d.dry_run ? '[محاكاة] ' : ''}${d.rule_name} — ${d.entity_name}`,
          customer_message: execReason,
          bot_reply: `الإجراء: ${d.action} (${execStatus})`,
          metadata: { entity_id: d.entity_id, dry_run: d.dry_run }
        }, { fetcher, env }).catch(() => {});
      }

      report.adDecisions.push({
        rule: d.rule_name,
        entity_id: d.entity_id,
        entity_name: d.entity_name,
        action: d.action,
        status: execStatus,
        dry_run: d.dry_run,
        reason: execReason
      });
    }
  }

  await dbClient.workerRpc('touch_cron', {}, { fetcher, env }).catch(() => {});
  report.finishedAt = new Date().toISOString();
  return report;
}

module.exports = {
  runAutopilotCycle
};
