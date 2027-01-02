(function () {
  'use strict';

  const C = window.MasterCloud;
  const S = window.MasterStore;
  const E = S?.escapeHtml || (v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])));
  const root = document.getElementById('fbRoot');

  const TABS = [
    ['analytics', '📊 نظرة عامة والتحليلات'],
    ['messenger', '💬 رسائل ماسنجر'],
    ['comments', '💭 الكومنتات والرد التلقائي'],
    ['ads', '🚀 الإعلانات والأتمتة'],
    ['posts', '✍️ نشر البوستات والجدولة'],
    ['simulator', '🤖 محاكي الذكاء والاختبار'],
    ['settings', '🔌 الربط والإعدادات والأمان']
  ];

  const AI_PROVIDERS = [
    ['hybrid', 'هجين (أفضل مزود متاح + كتالوج المتجر الحي)'],
    ['gemini', 'Google Gemini API'],
    ['openai_compatible', 'OpenAI / مزود متوافق'],
    ['groq', 'Groq Fast API'],
    ['openrouter', 'OpenRouter'],
    ['darkapi', 'DarkAPI الحالي بالمتجر'],
    ['catalog_only', 'الكتالوج الحي فقط (0 API)']
  ];

  const AD_METRICS = [
    ['spend_no_results', 'الصرف بدون أي رسالة أو نتيجة (ج)'],
    ['cost_per_result_7d', 'تكلفة الرسالة / النتيجة (7 أيام - ج)'],
    ['spend_today', 'الصرف اليومي (ج)'],
    ['spend_7d', 'صرف آخر 7 أيام (ج)'],
    ['ctr_7d', 'نسبة النقر CTR (%)'],
    ['cpc_7d', 'تكلفة النقرة CPC (ج)'],
    ['cpm_7d', 'تكلفة الألف ظهور CPM (ج)'],
    ['frequency_7d', 'معدل التكرار Frequency'],
    ['messages_7d', 'عدد الرسائل (7 أيام)']
  ];

  const AD_ACTIONS = [
    ['pause', '⏸ إيقاف تلقائي (Pause)'],
    ['scale_up_pct', '📈 زيادة الميزانية بنسبة (%)'],
    ['scale_down_pct', '📉 خفض الميزانية بنسبة (%)'],
    ['alert_only', '🔔 تنبيه المالك فقط بدون تعديل']
  ];

  const POST_TONES = [
    ['egyptian_sales', 'مبيعات مصري مباشر وجذاب'],
    ['offer_flash', 'عرض خاطف وسريع'],
    ['educational', 'تعليمي يبرز القيمة والفائدة'],
    ['comparison', 'مقارنة باقات ومساعدة على الاختيار']
  ];

  const initialHash = String(window.location?.hash || '').replace(/^#/, '');
  const state = {
    tab: TABS.some(t => t[0] === initialHash) ? initialHash : 'analytics',
    days: 30,
    search: '',
    threadFilter: 'all',
    commentFilter: 'all',
    adTypeFilter: 'all',
    dash: null,
    caps: null,
    diag: null,
    selectedPsid: '',
    threadData: null,
    adAudit: null,
    adCopyPack: null,
    boostPostId: '',
    postDraft: {
      product_id: '',
      tone: 'egyptian_sales',
      custom_brief: '',
      title: '',
      message: '',
      link_url: '',
      image_url: '',
      scheduled_for: '',
      auto_reply_enabled: true
    },
    campaignDraft: {
      product_id: '',
      name: '',
      objective: 'OUTCOME_ENGAGEMENT',
      daily_budget_egp: 150,
      countries: 'EG',
      age_min: 18,
      age_max: 45,
      status: 'PAUSED',
      object_story_id: '',
      headline: '',
      primary_text: '',
      link_url: 'https://master-pi-six.vercel.app/',
      image_url: '',
      cta_type: 'MESSAGE_PAGE'
    },
    simCommentOut: null,
    simMessengerHistory: [],
    simMessengerProduct: '',
    simAdRulesOut: null,
    lastAutopilotReport: null,
    busy: false,
    msg: '',
    msgError: false
  };

  function catalogProducts() {
    return Array.isArray(window.MasterCatalog?.products) ? window.MasterCatalog.products : [];
  }

  function productNameById(id) {
    if (!id) return '—';
    const hit = catalogProducts().find(p => p.id === id);
    return hit ? hit.name : id;
  }

  function productOptionsHtml(selectedId = '', emptyLabel = '— اختر منتجًا من الكتالوج (اختياري) —') {
    const opts = [`<option value="">${E(emptyLabel)}</option>`];
    for (const p of catalogProducts()) {
      opts.push(`<option value="${E(p.id)}"${p.id === selectedId ? ' selected' : ''}>${E(p.name)}</option>`);
    }
    return opts.join('');
  }

  function formatDateTime(ts) {
    if (!ts) return '—';
    try {
      return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(ts));
    } catch {
      return String(ts);
    }
  }

  function num(v, digits = 0) {
    const n = Number(v || 0);
    if (!Number.isFinite(n)) return '0';
    return digits > 0 ? n.toFixed(digits) : Math.round(n).toLocaleString('en-US');
  }

  function notify(text, isError = false) {
    state.msg = String(text || '');
    state.msgError = Boolean(isError);
    const box = document.getElementById('fbMsg');
    if (box) {
      box.hidden = !state.msg;
      box.textContent = state.msg;
      box.dataset.error = String(state.msgError);
    }
  }

  async function adminRpc(op, args = {}) {
    return C.unwrap(C.client.rpc('ms_fb_admin', { op, args }));
  }

  async function adminApi(action, payload = {}) {
    const session = (await C.client.auth.getSession())?.data?.session;
    const token = session?.access_token;
    if (!token) throw new Error('AUTH_REQUIRED');
    const res = await fetch('/api/facebook-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(35000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP_${res.status}`);
    return data;
  }

  async function loadDashboard({ keepMessage = false } = {}) {
    const data = await adminRpc('dashboard', {
      days: state.days,
      search: state.search,
      filter: state.threadFilter,
      comment_filter: state.commentFilter,
      ad_type: state.adTypeFilter
    });
    state.dash = data;
    if (!state.caps) {
      state.caps = await adminApi('capabilities').catch(() => null);
    }
    if (state.selectedPsid) {
      state.threadData = await adminRpc('thread_messages', { psid: state.selectedPsid }).catch(() => null);
    }
    if (!keepMessage) state.msg = '';
    render();
  }

  async function withBusy(label, fn) {
    if (state.busy) return;
    state.busy = true;
    notify(label || 'جارٍ التنفيذ…', false);
    render();
    try {
      await fn();
    } catch (err) {
      notify('حدث خطأ: ' + String(err?.message || err), true);
    } finally {
      state.busy = false;
      render();
    }
  }

  // --- Render Helpers ---
  function renderHeader() {
    const s = state.dash?.settings || {};
    const caps = state.caps?.capabilities || {};
    const mode = s.ads_autopilot_mode || 'dry_run';
    const modeLabel = mode === 'live' ? 'أتمتة الإعلانات: مفعّلة بالكامل' : mode === 'dry_run' ? 'أتمتة الإعلانات: محاكاة آمنة (Dry-Run)' : 'أتمتة الإعلانات: متوقفة';
    const pageConnected = caps.pageTokenConfigured && caps.pageIdConfigured;
    return `
      <div class="wa-head">
        <div>
          <span class="wa-eyebrow">MASTER STORE · FACEBOOK & META ADS CONTROL</span>
          <h1>إدارة فيسبوك والإعلانات المؤتمتة</h1>
          <p>تحكم كامل ومؤتمت في صفحة ${E(s.page_name || 'Master Store')}: نشر وجدولة البوستات بالأسعار الحية، الرد الفوري على أي كومنت + رسالة خاصة، بوت ماسنجر بربط الإعلانات، وإدارة وتحسين إعلانات Meta تلقائيًا.</p>
        </div>
        <div class="wa-head-actions">
          <span class="wa-status-pill" data-state="${pageConnected ? 'connected' : 'qr_pending'}">
            ${pageConnected ? '● متصل بـ Meta Page' : '● بانتظار توكن Meta'}
          </span>
          <span class="fb-pill-meta" data-mode="${E(mode)}">${E(modeLabel)}</span>
          <button type="button" class="fb-btn" data-action="sync-all" ${state.busy ? 'disabled' : ''}>🔄 مزامنة من فيسبوك</button>
          <button type="button" class="fb-btn primary" data-action="run-autopilot" ${state.busy ? 'disabled' : ''}>⚡ تشغيل الأتمتة الآن</button>
          <button type="button" class="fb-btn" data-action="refresh" ${state.busy ? 'disabled' : ''}>تحديث</button>
        </div>
      </div>
      <div id="fbMsg" class="wa-msg" role="status" aria-live="polite" data-error="${String(state.msgError)}"${state.msg ? '' : ' hidden'}>${E(state.msg)}</div>
      <div class="wa-tabs" role="tablist" aria-label="أقسام نظام فيسبوك والإعلانات">
        ${TABS.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.tab === id}" class="${state.tab === id ? 'selected' : ''}" data-tab="${E(id)}">${E(label)}</button>`).join('')}
      </div>
    `;
  }

  function renderAnalyticsTab() {
    const sum = state.dash?.summary || {};
    const s = state.dash?.settings || {};
    const series = Array.isArray(state.dash?.series) ? state.dash.series.slice(-14) : [];
    const topProducts = Array.isArray(state.dash?.top_products) ? state.dash.top_products : [];
    const logs = Array.isArray(state.dash?.ad_rule_logs) ? state.dash.ad_rule_logs.slice(0, 8) : [];
    const avgCpmMsg = Number(sum.ad_messages_7d || 0) > 0
      ? (Number(sum.spend_7d_egp || 0) / Number(sum.ad_messages_7d)).toFixed(1)
      : '—';
    const maxBar = Math.max(1, ...series.map(d => Number(d.comments || 0) + Number(d.private_dms || 0) + Number(d.inbound || 0) + Number(d.posts || 0)));
    const maxProd = Math.max(1, ...topProducts.map(p => Number(p.hits || 0)));

    return `
      <section class="wa-panel">
        <div class="wa-actions-row" style="justify-content:space-between">
          <div class="wa-actions-row">
            <strong>الفترة الزمنية:</strong>
            ${[1, 7, 30, 90].map(d => `<button type="button" class="fb-btn sm${state.days === d ? ' primary' : ''}" data-days="${d}">${d === 1 ? 'اليوم' : `آخر ${d} يوم`}</button>`).join('')}
          </div>
          <small class="wa-card-sub">آخر مزامنة: ${E(formatDateTime(s.last_sync_at))} · آخر دورة أتمتة: ${E(formatDateTime(s.last_cron_at))}</small>
        </div>

        <div class="wa-kpi-grid">
          <div class="wa-kpi"><small>الكومنتات / الردود الآلية</small><b>${num(sum.comments_replied)} / ${num(sum.comments_received)}</b><span>مخفي سبام: ${num(sum.comments_hidden)} · بانتظار: ${num(sum.pending_comments)}</span></div>
          <div class="wa-kpi"><small>الردود الخاصة (Comment -> DM)</small><b>${num(sum.private_dms_sent)}</b><span>تحويل فوري من الكومنت للرسايل</span></div>
          <div class="wa-kpi"><small>رسائل ماسنجر (وارد / ذكاء)</small><b>${num(sum.messages_ai)} / ${num(sum.messages_inbound)}</b><span>رد بشري: ${num(sum.messages_human)} · تحويل للدعم: ${num(sum.handoff_threads)}</span></div>
          <div class="wa-kpi"><small>صرف الإعلانات اليوم</small><b>${num(sum.spend_today_egp, 1)} ${E(s.ads_currency || 'EGP')}</b><span>سقف الأمان اليومي: ${num(s.ads_daily_spend_cap_egp, 0)} ${E(s.ads_currency || 'EGP')}</span></div>
          <div class="wa-kpi"><small>صرف 7 أيام / رسائل الإعلانات</small><b>${num(sum.spend_7d_egp, 0)} / ${num(sum.ad_messages_7d)}</b><span>متوسط سعر الرسالة: ${E(avgCpmMsg)} ${E(s.ads_currency || 'EGP')}</span></div>
          <div class="wa-kpi"><small>البوستات المنشورة والمجدولة</small><b>${num(sum.posts_published)}</b><span>مجدول للنشر التلقائي: ${num(sum.scheduled_posts)}</span></div>
          <div class="wa-kpi"><small>حملات نشطة / قواعد منفذة</small><b>${num(sum.active_campaigns)} / ${num(sum.ad_rules_executed)}</b><span>مجموعات AdSets نشطة: ${num(sum.active_adsets)}</span></div>
          <div class="wa-kpi"><small>عملاء من الإعلانات / روابط شراء</small><b>${num(sum.ad_attributed_contacts)} / ${num(sum.checkout_links_sent)}</b><span>إجمالي جهات الاتصال: ${num(sum.total_contacts)}</span></div>
        </div>

        ${state.lastAutopilotReport ? `
          <div class="fb-audit-box">
            <strong>⚡ نتيجة آخر دورة أتمتة يدوية (${E(formatDateTime(state.lastAutopilotReport.finishedAt))}):</strong>
            بوستات مجدولة نُشرت: ${num(state.lastAutopilotReport.scheduledPostsPublished)} · بوست أوتوبايلوت: ${E(state.lastAutopilotReport.autopostPublished?.productName || 'لا يوجد مستحق حاليًا')} · كومنتات متأخرة عولجت: ${num(state.lastAutopilotReport.missedCommentsProcessed)} · عناصر إعلانية متزامنة: ${num(state.lastAutopilotReport.adsSynced)} · قرارات قواعد الإعلانات: ${num(state.lastAutopilotReport.adDecisions?.length)}
            ${state.lastAutopilotReport.errors?.length ? `\nملاحظات: ${E(state.lastAutopilotReport.errors.join(' | '))}` : ''}
          </div>
        ` : ''}

        <div class="wa-charts-grid">
          <div class="wa-card">
            <h2>نشاط الصفحة والتفاعل اليومي (آخر 14 يومًا)</h2>
            <div class="wa-legend">
              <span><i class="wa-dot fb-bar-comment"></i>كومنتات</span>
              <span><i class="wa-dot fb-bar-dm"></i>رد خاص DM</span>
              <span><i class="wa-dot fb-bar-msg"></i>رسائل ماسنجر</span>
              <span><i class="wa-dot fb-bar-post"></i>منشورات</span>
            </div>
            <div class="wa-bars">
              ${series.length ? series.map(d => {
                const h = v => Math.max(0, Math.round((Number(v || 0) / maxBar) * 120));
                return `
                  <div class="wa-bar-col" title="${E(d.day)}: كومنت ${d.comments} · خاص ${d.private_dms} · رسائل ${d.inbound} · بوست ${d.posts}">
                    <div class="wa-bar-stack">
                      ${d.comments ? `<span class="wa-bar-seg fb-bar-comment" style="height:${Math.max(4, h(d.comments))}px"></span>` : ''}
                      ${d.private_dms ? `<span class="wa-bar-seg fb-bar-dm" style="height:${Math.max(4, h(d.private_dms))}px"></span>` : ''}
                      ${d.inbound ? `<span class="wa-bar-seg fb-bar-msg" style="height:${Math.max(4, h(d.inbound))}px"></span>` : ''}
                      ${d.posts ? `<span class="wa-bar-seg fb-bar-post" style="height:${Math.max(4, h(d.posts))}px"></span>` : ''}
                    </div>
                    <small>${E(String(d.day || '').slice(5))}</small>
                  </div>
                `;
              }).join('') : '<p class="wa-card-sub">ستظهر البيانات اليومية تلقائيًا بمجرد استقبال أول تفاعل أو مزامنة الصفحة.</p>'}
            </div>
          </div>

          <div class="wa-card">
            <h2>أكثر المنتجات طلبًا عبر فيسبوك</h2>
            <div class="wa-prod-list">
              ${topProducts.length ? topProducts.map(p => `
                <div class="wa-prod-row">
                  <div><b>${E(productNameById(p.product_id))}</b><span>${num(p.hits)} استفسار</span></div>
                  <div class="wa-meter"><span style="width:${Math.max(8, Math.round((Number(p.hits || 0) / maxProd) * 100))}%"></span></div>
                </div>
              `).join('') : '<p class="wa-card-sub">لا توجد بيانات استفسارات منتجات بعد.</p>'}
            </div>
          </div>
        </div>

        <div class="wa-card">
          <h2>آخر قرارات قواعد أتمتة الإعلانات</h2>
          ${logs.length ? `
            <div class="wa-table-wrap">
              <table class="wa-table">
                <thead><tr><th>الوقت</th><th>القاعدة</th><th>الإعلان</th><th>الإجراء</th><th>الحالة</th><th>السبب</th></tr></thead>
                <tbody>
                  ${logs.map(l => `
                    <tr>
                      <td>${E(formatDateTime(l.created_at))}</td>
                      <td><b>${E(l.rule_name)}</b></td>
                      <td>${E(l.entity_name)} <small>(${E(l.entity_type)})</small></td>
                      <td><span class="wa-tag">${E(l.action)}</span></td>
                      <td><span class="wa-tag ${l.status === 'executed' ? 'ok' : l.status === 'failed' ? 'optout' : 'handoff'}">${l.dry_run ? 'محاكاة' : E(l.status)}</span></td>
                      <td>${E(l.reason)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : '<p class="wa-card-sub">لم تُسجل قرارات قواعد إعلانات بعد. اضغط "تشغيل الأتمتة الآن" أو اختبرها من تبويب الإعلانات.</p>'}
        </div>
      </section>
    `;
  }

  function renderMessengerTab() {
    const threads = Array.isArray(state.dash?.threads) ? state.dash.threads : [];
    const td = state.threadData;
    const contact = td?.contact || {};
    const thread = td?.thread || {};
    const messages = Array.isArray(td?.messages) ? td.messages : [];

    return `
      <section class="wa-panel">
        <div class="wa-actions-row" style="justify-content:space-between">
          <div class="fb-inline-form" style="flex:1">
            <input type="search" id="fbThreadSearch" placeholder="ابحث بالاسم أو المعرّف أو اسم الإعلان أو المنتج…" value="${E(state.search)}">
            <button type="button" class="fb-btn sm" data-action="search-threads">بحث</button>
          </div>
          <div class="wa-actions-row">
            ${[['all', 'الكل'], ['handoff', 'تحتاج موظف'], ['ad', '🎯 جاي من إعلان'], ['checkout', 'روابط شراء']].map(([f, lbl]) =>
              `<button type="button" class="fb-btn sm${state.threadFilter === f ? ' primary' : ''}" data-thread-filter="${f}">${lbl}</button>`
            ).join('')}
          </div>
        </div>

        <div class="wa-inbox">
          <div class="wa-thread-list">
            ${threads.length ? threads.map(t => `
              <button type="button" class="wa-thread-item${state.selectedPsid === t.psid ? ' active' : ''}" data-select-psid="${E(t.psid)}">
                <div class="wa-thread-top">
                  <b>${E(t.display_name || t.psid)}</b>
                  <small>${E(formatDateTime(t.last_message_at))}</small>
                </div>
                <div class="wa-thread-preview">${E(t.last_preview || '—')}</div>
                <div class="wa-thread-meta">
                  <span class="wa-tag ${t.platform === 'instagram' ? 'fb-tag-ig' : ''}">${t.platform === 'instagram' ? 'IG' : 'Messenger'}</span>
                  ${t.source_ad_id ? `<span class="wa-tag fb-tag-ad">🎯 إعلان: ${E(t.source_ad_name || t.source_ad_id)}</span>` : ''}
                  ${t.status === 'handoff' || t.ai_paused ? '<span class="wa-tag handoff">تدخل بشري</span>' : ''}
                  ${t.lead_product_id ? `<span class="wa-tag ok">${E(productNameById(t.lead_product_id))}</span>` : ''}
                  ${Number(t.unread_count || 0) > 0 ? `<span class="wa-tag optout">${num(t.unread_count)} جديد</span>` : ''}
                </div>
              </button>
            `).join('') : '<p class="wa-card-sub" style="padding:18px">لا توجد محادثات ماسنجر مطابقة بعد. بمجرد ربط Webhook ستظهر كل الرسائل هنا فوريًا.</p>'}
          </div>

          <div class="wa-chat-pane">
            ${state.selectedPsid && contact.psid ? `
              <div class="wa-chat-head">
                <div>
                  <b>${E(contact.display_name || contact.psid)}</b>
                  <div class="wa-thread-meta" style="margin-top:4px">
                    <span>PSID: <code>${E(contact.psid)}</code></span>
                    ${thread.source_ad_id ? `<span class="wa-tag fb-tag-ad">🎯 من إعلان: ${E(thread.source_ad_name || thread.source_ad_id)}</span>` : ''}
                    <span class="wa-tag">${E(thread.lead_stage || 'inquiry')}</span>
                  </div>
                </div>
                <div class="wa-actions-row">
                  <button type="button" class="fb-btn sm${contact.ai_paused ? ' success' : ' danger'}" data-action="toggle-ai-pause" data-psid="${E(contact.psid)}" data-paused="${!contact.ai_paused}">
                    ${contact.ai_paused ? '▶ تشغيل البوت للعميل' : '⏸ إيقاف البوت (تولي بشري)'}
                  </button>
                  <button type="button" class="fb-btn sm" data-action="resolve-thread" data-psid="${E(contact.psid)}">✅ إغلاق التحويل</button>
                </div>
              </div>

              <div class="wa-chat-log">
                ${messages.map(m => `
                  <div class="wa-bubble ${m.direction === 'inbound' ? 'inbound' : 'outbound'}">
                    ${E(m.body)}
                    <small>${m.direction === 'inbound' ? 'العميل' : (m.reply_mode === 'human' ? 'موظف الإدارة' : `البوت (${E(m.provider || 'ai')})`)} · ${E(m.source)} · ${E(formatDateTime(m.created_at))}${m.delivery_status === 'failed' ? ' · ⚠️ فشل الإرسال' : ''}</small>
                  </div>
                `).join('')}
              </div>

              <form class="wa-reply-form" id="fbManualReplyForm">
                <textarea name="text" rows="2" placeholder="اكتب ردًا بشريًا مباشرًا يُرسل للعميل عبر ماسنجر…" required></textarea>
                <div class="wa-actions-row" style="justify-content:space-between">
                  <label class="wa-check" style="padding:6px 10px"><input type="checkbox" name="pause_ai" checked> إيقاف الرد الآلي لهذا العميل مؤقتًا</label>
                  <button type="submit" class="fb-btn primary" ${state.busy ? 'disabled' : ''}>إرسال على ماسنجر 📩</button>
                </div>
              </form>
            ` : '<p class="wa-card-sub" style="padding:20px">اختر محادثة من القائمة اليمنى لعرض السجل الكامل أو الرد يدويًا.</p>'}
          </div>
        </div>
      </section>
    `;
  }

  function renderCommentsTab() {
    const rules = Array.isArray(state.dash?.comment_rules) ? state.dash.comment_rules : [];
    const comments = Array.isArray(state.dash?.comments) ? state.dash.comments : [];

    return `
      <section class="wa-panel">
        <div class="wa-card">
          <h2>⚙️ قواعد الرد التلقائي على الكومنتات والخاص وإخفاء السبام</h2>
          <p class="wa-card-sub">تُنفذ القواعد بالترتيب حسب الأولوية (الأصغر أولًا)، مع أولوية خاصة للقواعد المرتبطة ببوست معين. يدعم الرد العام + إرسال التفاصيل بالأسعار الحية في رسالة خاصة (Private DM) + الإعجاب التلقائي + إخفاء السبام والمنافسين.</p>
          <div class="wa-table-wrap">
            <table class="wa-table">
              <thead><tr><th>الأولوية</th><th>القاعدة</th><th>النوع والكلمات</th><th>الإجراءات</th><th>النمط</th><th>التنفيذات</th><th>تحكم</th></tr></thead>
              <tbody>
                ${rules.map(r => `
                  <tr>
                    <td><b>${num(r.priority)}</b></td>
                    <td><b>${E(r.name)}</b>${r.post_id ? `<br><small>بوست: ${E(r.post_id)}</small>` : ''}${r.product_id ? `<br><small>منتج: ${E(productNameById(r.product_id))}</small>` : ''}</td>
                    <td><span class="wa-tag">${E(r.match_type)}</span><br><small>${E((r.keywords || []).slice(0, 6).join('، ') || 'كل الكومنتات')}</small></td>
                    <td>
                      ${r.action_hide ? '<span class="wa-tag optout">إخفاء تلقائي</span> ' : ''}
                      ${r.action_public_reply ? '<span class="wa-tag ok">رد عام</span> ' : ''}
                      ${r.action_private_dm ? '<span class="wa-tag fb-tag-ad">رسالة خاصة DM</span> ' : ''}
                      ${r.action_like ? '<span class="wa-tag">👍 إعجاب</span>' : ''}
                    </td>
                    <td>${r.reply_mode === 'ai' ? 'ذكاء حي AI' : 'قالب ثابت'}</td>
                    <td>${num(r.hits_count)}</td>
                    <td class="wa-actions-row">
                      <button type="button" class="fb-btn sm" data-action="toggle-comment-rule" data-id="${E(r.id)}" data-enabled="${!r.enabled}">${r.enabled ? 'إيقاف' : 'تفعيل'}</button>
                      <button type="button" class="fb-btn sm danger" data-action="delete-comment-rule" data-id="${E(r.id)}">حذف</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <details>
            <summary style="cursor:pointer;font-weight:700;color:#1857c5">➕ إضافة قاعدة رد تلقائي جديدة للكومنتات</summary>
            <form id="fbCommentRuleForm" class="wa-form" style="margin-top:14px">
              <label>اسم القاعدة<input name="name" required placeholder="مثال: استفسار بوست ChatGPT Plus"></label>
              <label>الأولوية (1–999، الأصغر يُنفذ أولًا)<input name="priority" type="number" min="1" max="999" value="25"></label>
              <label>نوع المطابقة
                <select name="match_type">
                  <option value="keywords">كلمات مفتاحية (Keywords)</option>
                  <option value="all">كل الكومنتات (Catch-All)</option>
                  <option value="spam">سبام / منافس (إخفاء تلقائي)</option>
                  <option value="complaint">شكوى / دعم (تحويل للموظف)</option>
                </select>
              </label>
              <label>نمط الرد
                <select name="reply_mode">
                  <option value="ai">ذكاء اصطناعي حي (يقرأ الأسعار من الكتالوج)</option>
                  <option value="template">قالب ثابت مخصص</option>
                </select>
              </label>
              <label class="wide">الكلمات المفتاحية (مفصولة بفاصلة ،)<input name="keywords" placeholder="بكام, السعر, تفاصيل, مهتم, عايز"></label>
              <label>ربط بمنتج محدد (اختياري)<select name="product_id">${productOptionsHtml('')}</select></label>
              <label>معرّف بوست محدد (اختياري — اتركه فارغًا لكل البوستات)<input name="post_id" placeholder="PAGEID_POSTID"></label>
              <label class="wide">قالب الرد العام (اختياري — يدعم {name} {product} {link})<textarea name="public_template" rows="2" placeholder="منورنا يا {name} 🌸 بعتنالك تفاصيل {product} في الرسايل 📩"></textarea></label>
              <label class="wide">قالب الرسالة الخاصة DM (اختياري لنمط القالب الثابت)<textarea name="private_dm_template" rows="2" placeholder="أهلًا يا {name} 👋 تفاصيل {product} متاحة هنا: {link}"></textarea></label>
              <label class="wa-check"><input type="checkbox" name="action_public_reply" checked> إرسال رد عام على الكومنت</label>
              <label class="wa-check"><input type="checkbox" name="action_private_dm" checked> إرسال رسالة خاصة (Private Reply DM)</label>
              <label class="wa-check"><input type="checkbox" name="action_like" checked> إعجاب تلقائي بالكومنت</label>
              <label class="wa-check"><input type="checkbox" name="action_hide"> إخفاء الكومنت تلقائيًا (للسبام)</label>
              <div class="wide"><button type="submit" class="fb-btn primary">حفظ القاعدة</button></div>
            </form>
          </details>
        </div>

        <div class="wa-card">
          <div class="wa-actions-row" style="justify-content:space-between">
            <h2>💭 سجل الكومنتات الحية (الصفحة + الإعلانات)</h2>
            <div class="wa-actions-row">
              ${[['all', 'الكل'], ['pending', 'بانتظار رد'], ['replied', 'تم الرد'], ['hidden', 'مخفي سبام'], ['handoff', 'تحويل للدعم']].map(([f, lbl]) =>
                `<button type="button" class="fb-btn sm${state.commentFilter === f ? ' primary' : ''}" data-comment-filter="${f}">${lbl}</button>`
              ).join('')}
            </div>
          </div>

          ${comments.length ? comments.map(cm => `
            <div class="fb-comment-card">
              <div class="fb-comment-head">
                <div>
                  <b>${E(cm.author_name || 'مستخدم فيسبوك')}</b>
                  <span class="wa-tag ${cm.platform === 'instagram' ? 'fb-tag-ig' : ''}">${cm.platform === 'instagram' ? 'IG' : 'FB'}</span>
                  <span class="wa-tag ${cm.status === 'replied' ? 'ok' : cm.status === 'hidden' || cm.status === 'failed' ? 'optout' : 'handoff'}">${E(cm.status)}</span>
                  ${cm.is_liked ? '<span class="wa-tag">👍 تم الإعجاب</span>' : ''}
                  ${cm.is_hidden ? '<span class="wa-tag optout">👁️ مخفي</span>' : ''}
                  ${cm.private_dm_status === 'sent' ? '<span class="wa-tag fb-tag-ad">📩 تم إرسال الخاص</span>' : ''}
                </div>
                <small>بوست: <code>${E(cm.post_id)}</code> · ${E(formatDateTime(cm.created_at))}</small>
              </div>
              <div class="fb-comment-body">${E(cm.message)}</div>
              ${(cm.public_reply_text || cm.private_dm_text) ? `
                <div class="fb-comment-replies">
                  ${cm.public_reply_text ? `<div class="fb-reply-box"><strong>الرد العام:</strong>\n${E(cm.public_reply_text)}</div>` : ''}
                  ${cm.private_dm_text ? `<div class="fb-reply-box dm"><strong>الرسالة الخاصة (${E(cm.private_dm_status)}):</strong>\n${E(cm.private_dm_text)}</div>` : ''}
                </div>
              ` : ''}
              ${cm.error_message ? `<small style="color:#a02b24">ملاحظة تقنية: ${E(cm.error_message)}</small>` : ''}
              <form class="fb-inline-form" data-comment-action-form="${E(cm.comment_id)}" data-platform="${E(cm.platform || 'facebook')}">
                <input name="reply_text" placeholder="اكتب ردًا عامًا أو رسالة خاصة يدوية…">
                <button type="button" class="fb-btn sm primary" data-comment-submit="reply">رد عام</button>
                <button type="button" class="fb-btn sm" data-comment-submit="dm">إرسال خاص DM</button>
                <button type="button" class="fb-btn sm ${cm.is_hidden ? 'success' : 'danger'}" data-action="hide-comment" data-comment-id="${E(cm.comment_id)}" data-platform="${E(cm.platform || 'facebook')}" data-hide="${!cm.is_hidden}">${cm.is_hidden ? 'إظهار' : 'إخفاء'}</button>
              </form>
            </div>
          `).join('') : '<p class="wa-card-sub">لا توجد كومنتات مسجلة بعد. بمجرد ربط Meta Webhook أو تشغيل المزامنة ستظهر كل كومنتات الصفحة والإعلانات هنا تلقائيًا.</p>'}
        </div>
      </section>
    `;
  }

  function renderAdsTab() {
    const s = state.dash?.settings || {};
    const sum = state.dash?.summary || {};
    const entities = Array.isArray(state.dash?.ad_entities) ? state.dash.ad_entities : [];
    const rules = Array.isArray(state.dash?.ad_rules) ? state.dash.ad_rules : [];
    const logs = Array.isArray(state.dash?.ad_rule_logs) ? state.dash.ad_rule_logs : [];
    const publishedPosts = (state.dash?.posts || []).filter(p => p.fb_post_id && p.status === 'published');
    const mode = s.ads_autopilot_mode || 'dry_run';
    const cap = Math.max(1, Number(s.ads_daily_spend_cap_egp || 500));
    const spent = Number(sum.spend_today_egp || 0);
    const pct = Math.min(100, Math.round((spent / cap) * 100));
    const cd = state.campaignDraft;

    return `
      <section class="wa-panel">
        <div class="fb-spend-box">
          <div class="fb-spend-top">
            <div>
              <strong>🛡️ وضع أتمتة الإعلانات وحماية الميزانية اليومية</strong>
              <div class="wa-card-sub">الصرف اليوم: <b>${num(spent, 2)} ${E(s.ads_currency || 'EGP')}</b> من سقف الأمان اليومي <b>${num(cap, 0)} ${E(s.ads_currency || 'EGP')}</b> (${pct}%) — عند بلوغ السقف يتم إيقاف الحملات النشطة تلقائيًا وتنبيهك فورًا.</div>
            </div>
            <div class="fb-mode-group">
              <button type="button" data-ads-mode="off" class="${mode === 'off' ? 'active' : ''}">إيقاف</button>
              <button type="button" data-ads-mode="dry_run" class="${mode === 'dry_run' ? 'active' : ''}">محاكاة آمنة (Dry-Run)</button>
              <button type="button" data-ads-mode="live" class="${mode === 'live' ? 'active' : ''}">أتمتة كاملة (Live)</button>
            </div>
          </div>
          <div class="fb-spend-bar" data-warn="${pct >= 80}"><span style="width:${pct}%"></span></div>
          <div class="wa-actions-row">
            <button type="button" class="fb-btn primary" data-action="sync-all" ${state.busy ? 'disabled' : ''}>🔄 مزامنة الإعلانات والنتائج من Meta</button>
            <button type="button" class="fb-btn success" data-action="run-ads-rules" ${state.busy ? 'disabled' : ''}>⚡ فحص وتنفيذ القواعد الآن</button>
            <button type="button" class="fb-btn" data-action="analyze-ads" ${state.busy ? 'disabled' : ''}>🧠 تحليل الأداء بالذكاء الاصطناعي (Media Buyer)</button>
          </div>
        </div>

        ${state.adAudit ? `<div class="fb-audit-box"><strong>🧠 تقرير خبير الإعلانات الذكي (${E(state.adAudit.mode)}):</strong>\n\n${E(state.adAudit.summary)}</div>` : ''}

        <div class="wa-card">
          <div class="wa-actions-row" style="justify-content:space-between">
            <h2>📊 الحملات والمجموعات الإعلانية (Meta Ads)</h2>
            <div class="wa-actions-row">
              ${[['all', 'الكل'], ['campaign', 'الحملات'], ['adset', 'المجموعات AdSets'], ['ad', 'الإعلانات Ads']].map(([t, lbl]) =>
                `<button type="button" class="fb-btn sm${state.adTypeFilter === t ? ' primary' : ''}" data-ad-type="${t}">${lbl}</button>`
              ).join('')}
            </div>
          </div>

          ${entities.length ? `
            <div class="wa-table-wrap">
              <table class="wa-table">
                <thead>
                  <tr><th>النوع / الاسم</th><th>الحالة</th><th>الميزانية اليومية</th><th>صرف اليوم / 7 أيام</th><th>الظهور / CTR</th><th>الرسائل</th><th>سعر الرسالة</th><th>ربط بمنتج</th><th>تحكم مباشر</th></tr>
                </thead>
                <tbody>
                  ${entities.map(e => {
                    const isActive = String(e.status).toUpperCase() === 'ACTIVE';
                    const budgetEgp = Math.round(Number(e.daily_budget_minor || 0) / 100);
                    return `
                      <tr>
                        <td><span class="wa-tag">${E(e.entity_type)}</span> <b>${E(e.name)}</b><br><small>ID: ${E(e.entity_id)}</small></td>
                        <td><span class="wa-tag ${isActive ? 'fb-tag-active' : 'fb-tag-paused'}">${E(e.status)}</span></td>
                        <td>
                          ${budgetEgp > 0 ? `
                            <div class="wa-actions-row" style="gap:4px">
                              <input class="fb-budget-input" type="number" min="50" step="10" value="${budgetEgp}" data-budget-input="${E(e.entity_id)}">
                              <button type="button" class="fb-btn sm" data-action="save-ad-budget" data-entity-id="${E(e.entity_id)}">حفظ</button>
                            </div>
                          ` : '<small>ميزانية الحملة</small>'}
                        </td>
                        <td>${num(e.spend_today, 1)} / <b>${num(e.spend_7d, 1)}</b></td>
                        <td>${num(e.impressions_7d)}<br><small>CTR ${num(e.ctr_7d, 2)}%</small></td>
                        <td><b>${num(e.messages_7d)}</b></td>
                        <td><b>${Number(e.cost_per_result_7d || 0) > 0 ? num(e.cost_per_result_7d, 1) + ' ج' : '—'}</b></td>
                        <td>
                          <select data-link-ad-product="${E(e.entity_id)}" style="max-width:140px;padding:4px 6px;font-size:11px">
                            ${productOptionsHtml(e.product_id || '', '— غير مرتبط —')}
                          </select>
                        </td>
                        <td>
                          <button type="button" class="fb-btn sm ${isActive ? 'danger' : 'success'}" data-action="toggle-ad-status" data-entity-id="${E(e.entity_id)}" data-next-status="${isActive ? 'PAUSED' : 'ACTIVE'}">
                            ${isActive ? '⏸ إيقاف' : '▶ تشغيل'}
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : '<p class="wa-card-sub">لا توجد حملات متزامنة بعد. اربط FB_ADS_ACCESS_TOKEN و Ad Account ID ثم اضغط "مزامنة الإعلانات والنتائج من Meta"، أو أنشئ حملة جديدة من النموذج أدناه.</p>'}
        </div>

        <div class="wa-card">
          <h2>🚀 إطلاق حملة إعلانية جديدة أو ترويج بوست (مع كتابة إعلان بالذكاء الاصطناعي)</h2>
          <form id="fbCreateCampaignForm" class="wa-form">
            <label>المنتج من كتالوج Master Store (للسعر الحي وربط رسائل الإعلان)
              <select name="product_id" id="fbAdProductSelect">${productOptionsHtml(cd.product_id)}</select>
            </label>
            <label>هدف الحملة (Meta ODAX)
              <select name="objective">
                <option value="OUTCOME_ENGAGEMENT"${cd.objective === 'OUTCOME_ENGAGEMENT' ? ' selected' : ''}>رسائل ماسنجر وتفاعل (موصى به للمبيعات)</option>
                <option value="OUTCOME_TRAFFIC"${cd.objective === 'OUTCOME_TRAFFIC' ? ' selected' : ''}>زيارات مباشرة لصفحة المنتج بالموقع</option>
                <option value="OUTCOME_SALES"${cd.objective === 'OUTCOME_SALES' ? ' selected' : ''}>مبيعات وتحويلات (Sales)</option>
                <option value="OUTCOME_LEADS"${cd.objective === 'OUTCOME_LEADS' ? ' selected' : ''}>عملاء محتملين (Leads)</option>
              </select>
            </label>
            <div class="wide wa-actions-row">
              <button type="button" class="fb-btn primary" data-action="generate-ad-copy" ${state.busy ? 'disabled' : ''}>✨ توليد 3 نسخ إعلانية مصرية احترافية بالذكاء الاصطناعي</button>
              <small class="wa-card-sub">يقرأ السعر الحي والضمان مباشرة من قاعدة البيانات بدون اختراع أي رقم.</small>
            </div>

            ${state.adCopyPack?.variants?.length ? `
              <div class="wide fb-variant-grid">
                ${state.adCopyPack.variants.map((v, idx) => `
                  <div class="fb-variant-card">
                    <h4>${E(v.angle)}</h4>
                    <b>${E(v.headline)}</b>
                    <p>${E(v.primary_text)}</p>
                    <button type="button" class="fb-btn sm primary" data-pick-ad-variant="${idx}">استخدام هذه النسخة</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <label>اسم الحملة<input name="name" required value="${E(cd.name)}" placeholder="مثال: Master Store — ChatGPT Plus رسائل"></label>
            <label>الميزانية اليومية (${E(s.ads_currency || 'EGP')})<input name="daily_budget_egp" type="number" min="50" step="10" value="${E(cd.daily_budget_egp)}"></label>
            <label>الدول المستهدفة (رموز ISO مفصولة بفاصلة)<input name="countries" value="${E(cd.countries)}" placeholder="EG, SA, AE"></label>
            <label>حالة الإطلاق
              <select name="status">
                <option value="PAUSED"${cd.status !== 'ACTIVE' ? ' selected' : ''}>متوقفة للمراجعة أولًا (PAUSED — موصى به)</option>
                <option value="ACTIVE"${cd.status === 'ACTIVE' ? ' selected' : ''}>نشطة فورًا (ACTIVE)</option>
              </select>
            </label>
            <label>العمر من<input name="age_min" type="number" min="18" max="65" value="${E(cd.age_min)}"></label>
            <label>العمر إلى<input name="age_max" type="number" min="18" max="65" value="${E(cd.age_max)}"></label>
            <label class="wide">ترويج بوست منشور حاليًا (اختياري — اتركه فارغًا لإنشاء إعلان جديد بنص مخصص)
              <select name="object_story_id">
                <option value="">— إنشاء إعلان جديد بالنص أدناه —</option>
                ${publishedPosts.map(p => `<option value="${E(p.fb_post_id)}"${cd.object_story_id === p.fb_post_id ? ' selected' : ''}>${E(p.title || p.message.slice(0, 65))} (${E(p.fb_post_id)})</option>`).join('')}
              </select>
            </label>
            <label>عنوان الإعلان (Headline)<input name="headline" value="${E(cd.headline)}" placeholder="اشتراك أصلي بسعر محدث وضمان واضح"></label>
            <label>زر الإجراء (CTA)
              <select name="cta_type">
                <option value="MESSAGE_PAGE"${cd.cta_type === 'MESSAGE_PAGE' ? ' selected' : ''}>إرسال رسالة (Messenger)</option>
                <option value="SHOP_NOW"${cd.cta_type === 'SHOP_NOW' ? ' selected' : ''}>تسوق الآن (Shop Now)</option>
                <option value="LEARN_MORE"${cd.cta_type === 'LEARN_MORE' ? ' selected' : ''}>اعرف المزيد (Learn More)</option>
              </select>
            </label>
            <label class="wide">النص الأساسي للإعلان (Primary Text)<textarea name="primary_text" rows="4" placeholder="اكتب النص الإعلاني أو اضغط زر التوليد بالذكاء الاصطناعي بالأعلى…">${E(cd.primary_text)}</textarea></label>
            <label>رابط الوجهة<input name="link_url" value="${E(cd.link_url)}"></label>
            <label>رابط صورة الإعلان HTTPS (اختياري)<input name="image_url" value="${E(cd.image_url)}" placeholder="https://..."></label>
            <div class="wide"><button type="submit" class="fb-btn success" ${state.busy ? 'disabled' : ''}>🚀 إنشاء الحملة على Meta Ads</button></div>
          </form>
        </div>

        <div class="fb-split-2">
          <div class="wa-card">
            <h2>⚡ قواعد الأتمتة الذكية للإعلانات</h2>
            <div class="wa-table-wrap">
              <table class="wa-table">
                <thead><tr><th>القاعدة</th><th>الشرط</th><th>الإجراء</th><th>التنفيذ</th><th>تحكم</th></tr></thead>
                <tbody>
                  ${rules.map(r => `
                    <tr>
                      <td><b>${E(r.name)}</b><br><small>هدف: ${E(r.target_type)} · تهدئة: ${num(r.cooldown_hours)} س</small></td>
                      <td>${E(r.metric)} ${E(r.operator)} <b>${E(r.threshold)}</b><br><small>حد صرف: ${num(r.min_spend_egp)} ج · ظهور: ${num(r.min_impressions)}</small></td>
                      <td><span class="wa-tag ${r.action === 'pause' ? 'optout' : r.action === 'scale_up_pct' ? 'ok' : 'handoff'}">${E(r.action)}${Number(r.action_value) ? ` (${r.action_value}%)` : ''}</span></td>
                      <td>${num(r.times_triggered)}</td>
                      <td class="wa-actions-row">
                        <button type="button" class="fb-btn sm" data-action="toggle-ad-rule" data-id="${E(r.id)}" data-enabled="${!r.enabled}">${r.enabled ? 'إيقاف' : 'تفعيل'}</button>
                        <button type="button" class="fb-btn sm danger" data-action="delete-ad-rule" data-id="${E(r.id)}">حذف</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            <details>
              <summary style="cursor:pointer;font-weight:700;color:#1857c5">➕ إضافة قاعدة أتمتة إعلانات جديدة</summary>
              <form id="fbAdRuleForm" class="wa-form" style="margin-top:12px">
                <label class="wide">اسم القاعدة<input name="name" required placeholder="مثال: إيقاف لو تكلفة الرسالة زادت عن 30 ج"></label>
                <label>المستوى المستهدف
                  <select name="target_type"><option value="adset">مجموعة إعلانية (AdSet)</option><option value="campaign">حملة (Campaign)</option><option value="ad">إعلان (Ad)</option></select>
                </label>
                <label>المؤشر
                  <select name="metric">${AD_METRICS.map(([k, lbl]) => `<option value="${k}">${E(lbl)}</option>`).join('')}</select>
                </label>
                <label>المقارنة
                  <select name="operator"><option value="gt">أكبر من (&gt;)</option><option value="gte">أكبر أو يساوي (&gt;=)</option><option value="lt">أقل من (&lt;)</option><option value="lte">أقل أو يساوي (&lt;=)</option></select>
                </label>
                <label>القيمة الحدية<input name="threshold" type="number" step="0.1" value="30" required></label>
                <label>الحد الأدنى للصرف قبل التقييم (ج)<input name="min_spend_egp" type="number" value="80"></label>
                <label>الحد الأدنى للظهور<input name="min_impressions" type="number" value="800"></label>
                <label>الإجراء
                  <select name="action">${AD_ACTIONS.map(([k, lbl]) => `<option value="${k}">${E(lbl)}</option>`).join('')}</select>
                </label>
                <label>نسبة التعديل % (للزيادة/الخفض)<input name="action_value" type="number" min="0" max="50" value="20"></label>
                <label>سقف الميزانية اليومية الأقصى (ج)<input name="max_daily_budget_egp" type="number" value="1000"></label>
                <label>فترة التهدئة بين التنفيذين (ساعات)<input name="cooldown_hours" type="number" min="1" max="168" value="24"></label>
                <div class="wide"><button type="submit" class="fb-btn primary">حفظ قاعدة الإعلان</button></div>
              </form>
            </details>
          </div>

          <div class="wa-card">
            <h2>📜 سجل تنفيذ قواعد الإعلانات</h2>
            <div class="wa-table-wrap">
              <table class="wa-table">
                <thead><tr><th>الوقت</th><th>الإعلان</th><th>الإجراء</th><th>الوضع</th><th>السبب</th></tr></thead>
                <tbody>
                  ${logs.length ? logs.slice(0, 20).map(l => `
                    <tr>
                      <td><small>${E(formatDateTime(l.created_at))}</small></td>
                      <td><b>${E(l.entity_name)}</b></td>
                      <td><span class="wa-tag">${E(l.action)}</span></td>
                      <td><span class="wa-tag ${l.status === 'executed' ? 'ok' : l.status === 'failed' ? 'optout' : 'handoff'}">${l.dry_run ? 'محاكاة' : E(l.status)}</span></td>
                      <td><small>${E(l.reason)}</small></td>
                    </tr>
                  `).join('') : '<tr><td colspan="5">لا يوجد سجل تنفيذ حتى الآن.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderPostsTab() {
    const s = state.dash?.settings || {};
    const posts = Array.isArray(state.dash?.posts) ? state.dash.posts : [];
    const pd = state.postDraft;

    return `
      <section class="wa-panel">
        <div class="wa-card">
          <div class="wa-actions-row" style="justify-content:space-between">
            <div>
              <h2>🤖 النشر التلقائي المستمر للبوستات (Content Autopilot)</h2>
              <p class="wa-card-sub">عند التفعيل، يختار النظام تلقائيًا منتجًا متاحًا من كتالوج Master Store لم يُنشر مؤخرًا، يكتب بوست مصري احترافي بالأسعار الحية، وينشره على الصفحة مع تفعيل الرد التلقائي على كل الكومنتات.</p>
            </div>
            <button type="button" class="fb-btn success" data-action="force-autopost" ${state.busy ? 'disabled' : ''}>⚡ ولّد وانشر بوست تلقائي الآن</button>
          </div>
          <form id="fbAutopostForm" class="wa-form">
            <label class="wa-check wide"><input type="checkbox" name="autopost_enabled"${s.autopost_enabled ? ' checked' : ''}> تفعيل النشر التلقائي للبوستات عبر الجدولة المدمجة (كل 15 دقيقة فحص)</label>
            <label>الحد الأقصى للبوستات يوميًا<input name="autopost_daily_cap" type="number" min="1" max="10" value="${num(s.autopost_daily_cap || 2)}"></label>
            <label>الفاصل الزمني بين كل بوست تلقائي (ساعات)<input name="autopost_interval_hours" type="number" min="1" max="168" value="${num(s.autopost_interval_hours || 8)}"></label>
            <label>أسلوب كتابة البوستات
              <select name="autopost_tone">${POST_TONES.map(([k, lbl]) => `<option value="${k}"${(s.autopost_tone || 'egyptian_sales') === k ? ' selected' : ''}>${E(lbl)}</option>`).join('')}</select>
            </label>
            <label>ساعات الهدوء (لا ينشر فيها تلقائيًا — بتوقيت القاهرة)
              <div class="wa-actions-row">
                <input name="quiet_hours_start" type="number" min="0" max="23" value="${num(s.quiet_hours_start ?? 2)}" style="width:76px">
                <span>إلى</span>
                <input name="quiet_hours_end" type="number" min="0" max="23" value="${num(s.quiet_hours_end ?? 9)}" style="width:76px">
              </div>
            </label>
            <label class="wa-check"><input type="checkbox" name="autopost_include_price"${s.autopost_include_price !== false ? ' checked' : ''}> تضمين السعر الحي بالجنيه المصري في البوست</label>
            <label class="wa-check"><input type="checkbox" name="autopost_include_link"${s.autopost_include_link !== false ? ' checked' : ''}> تضمين رابط الطلب المباشر للمنتج</label>
            <div class="wide"><button type="submit" class="fb-btn primary">حفظ إعدادات النشر التلقائي</button></div>
          </form>
        </div>

        <div class="wa-card">
          <h2>✍️ محرر المنشورات الذكي والجدولة</h2>
          <form id="fbPostComposerForm" class="wa-form">
            <label>اختر منتجًا من المتجر (لجلب السعر الحي تلقائيًا)
              <select name="product_id" id="fbPostProductSelect">${productOptionsHtml(pd.product_id)}</select>
            </label>
            <label>أسلوب البوست
              <select name="tone">${POST_TONES.map(([k, lbl]) => `<option value="${k}"${pd.tone === k ? ' selected' : ''}>${E(lbl)}</option>`).join('')}</select>
            </label>
            <label class="wide">توجيه إضافي للذكاء الاصطناعي (اختياري)<input name="custom_brief" value="${E(pd.custom_brief)}" placeholder="مثال: ركّز على سرعة التفعيل وضمان كامل المدة ومناسب لصناع المحتوى"></label>
            <div class="wide wa-actions-row">
              <button type="button" class="fb-btn primary" data-action="generate-post" ${state.busy ? 'disabled' : ''}>✨ اكتب بوست احترافي بالذكاء الاصطناعي</button>
            </div>
            <label class="wide">نص المنشور<textarea name="message" rows="6" required placeholder="اكتب نص البوست أو اضغط زر التوليد بالذكاء الاصطناعي…">${E(pd.message)}</textarea></label>
            <label>رابط الطلب (اختياري)<input name="link_url" value="${E(pd.link_url)}" placeholder="https://master-pi-six.vercel.app/products/..."></label>
            <label>رابط صورة HTTPS (اختياري)<input name="image_url" value="${E(pd.image_url)}" placeholder="https://..."></label>
            <label>موعد الجدولة (للنشر المجدول فقط)<input name="scheduled_for" type="datetime-local" value="${E(pd.scheduled_for)}"></label>
            <label class="wa-check"><input type="checkbox" name="auto_reply_enabled"${pd.auto_reply_enabled !== false ? ' checked' : ''}> تفعيل الرد التلقائي على كومنتات هذا البوست</label>
            <div class="wide wa-actions-row">
              <button type="button" class="fb-btn success" data-post-submit="publish" ${state.busy ? 'disabled' : ''}>📢 نشر فوري على فيسبوك</button>
              <button type="button" class="fb-btn primary" data-post-submit="schedule" ${state.busy ? 'disabled' : ''}>⏰ جدولة للنشر التلقائي</button>
              <button type="button" class="fb-btn" data-post-submit="draft" ${state.busy ? 'disabled' : ''}>💾 حفظ كمسودة</button>
            </div>
          </form>
        </div>

        <div class="wa-card">
          <h2>📚 سجل البوستات (المنشورة والمجدولة والمسودات)</h2>
          <div class="wa-table-wrap">
            <table class="wa-table">
              <thead><tr><th>الحالة / المصدر</th><th>النص</th><th>التفاعل</th><th>الوقت</th><th>إجراءات</th></tr></thead>
              <tbody>
                ${posts.length ? posts.map(p => `
                  <tr>
                    <td>
                      <span class="wa-tag ${p.status === 'published' ? 'ok' : p.status === 'failed' ? 'optout' : 'handoff'}">${E(p.status)}</span>
                      <br><small>${E(p.source)}</small>
                    </td>
                    <td style="max-width:360px"><b>${E(p.title || productNameById(p.product_id))}</b><br><small>${E(String(p.message || '').slice(0, 140))}${String(p.message || '').length > 140 ? '…' : ''}</small>${p.error_message ? `<br><small style="color:#a02b24">${E(p.error_message)}</small>` : ''}</td>
                    <td>👍 ${num(p.likes_count)} · 💬 ${num(p.comments_count)} · ↗ ${num(p.shares_count)}</td>
                    <td><small>${p.status === 'scheduled' ? 'مجدول: ' + E(formatDateTime(p.scheduled_for)) : E(formatDateTime(p.published_at || p.created_at))}</small></td>
                    <td class="wa-actions-row">
                      ${p.fb_post_id ? `<button type="button" class="fb-btn sm primary" data-action="boost-post" data-fb-post-id="${E(p.fb_post_id)}" data-product-id="${E(p.product_id || '')}">🚀 ترويج كإعلان</button>` : ''}
                      <button type="button" class="fb-btn sm danger" data-action="delete-post" data-id="${E(p.id)}" data-fb-post-id="${E(p.fb_post_id || '')}">حذف</button>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="5">لا توجد منشورات بعد. جرّب توليد أول بوست ذكي من الأعلى!</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;
  }

  function renderSimulatorTab() {
    const co = state.simCommentOut;
    const ar = state.simAdRulesOut;
    return `
      <section class="wa-panel">
        <div class="fb-sim-grid">
          <div class="wa-card">
            <h2>💭 محاكي الرد التلقائي على الكومنتات + الخاص + السبام</h2>
            <p class="wa-card-sub">جرّب أي تعليق (مثل: "بكام ChatGPT Plus؟" أو تعليق سبام "عندي أرخص تواصل معايا 01012345678") لترى قرار النظام الفوري قبل ربط الصفحة.</p>
            <form id="fbSimCommentForm" class="wa-form">
              <label>اسم المعلّق<input name="author_name" value="محمد علي"></label>
              <label>منتج البوست (اختياري)<select name="product_id">${productOptionsHtml('')}</select></label>
              <label class="wide">نص الكومنت<textarea name="text" rows="2" required placeholder="بكام اشتراك ChatGPT Plus؟ وهل فيه ضمان؟"></textarea></label>
              <div class="wide"><button type="submit" class="fb-btn primary" ${state.busy ? 'disabled' : ''}>اختبار رد الكومنت</button></div>
            </form>
            ${co ? `
              <div class="fb-sim-out">
                <div><b>القرار:</b> <span class="wa-tag ${co.shouldHide ? 'optout' : co.setHandoff ? 'handoff' : 'ok'}">${co.shouldHide ? 'إخفاء سبام تلقائي' : co.setHandoff ? 'تحويل للدعم البشري' : 'رد تلقائي + خاص'}</span> · القاعدة: ${E(co.matchedRuleName || '—')} · ${co.shouldLike ? '👍 إعجاب' : ''}</div>
                ${co.publicReply ? `<div class="fb-reply-box"><strong>الرد العام تحت الكومنت:</strong>\n${E(co.publicReply)}</div>` : ''}
                ${co.privateDm ? `<div class="fb-reply-box dm"><strong>الرسالة الخاصة التلقائية (Messenger DM):</strong>\n${E(co.privateDm)}</div>` : ''}
                ${co.reason ? `<small>سبب الفلترة: ${E(co.reason)}</small>` : ''}
              </div>
            ` : ''}
          </div>

          <div class="wa-card">
            <h2>💬 محاكي بوت ماسنجر (مع محاكاة دخول من إعلان)</h2>
            <p class="wa-card-sub">اختبر محادثة كاملة متعددة الرسائل بالأسعار الحية من قاعدة بيانات Master Store، مع محاكاة وصول العميل من إعلان محدد.</p>
            <form id="fbSimMessengerForm" class="wa-form">
              <label class="wide">محاكاة قدوم العميل من إعلان منتج (Click-to-Messenger Ad)
                <select name="product_id">${productOptionsHtml(state.simMessengerProduct, '— بدون إعلان محدد —')}</select>
              </label>
              <label class="wide">رسالة العميل<textarea name="text" rows="2" required placeholder="السلام عليكم، التفاصيل والأسعار إيه؟"></textarea></label>
              <div class="wide wa-actions-row">
                <button type="submit" class="fb-btn primary" ${state.busy ? 'disabled' : ''}>إرسال للمحاكي</button>
                <button type="button" class="fb-btn sm" data-action="clear-sim-chat">مسح المحادثة</button>
              </div>
            </form>
            <div class="wa-chat-log" style="max-height:280px">
              ${state.simMessengerHistory.length ? state.simMessengerHistory.map(m => `
                <div class="wa-bubble ${m.role === 'user' ? 'inbound' : 'outbound'}">${E(m.content)}<small>${m.role === 'user' ? 'العميل' : `البوت (${E(m.provider || 'ai')})`}</small></div>
              `).join('') : '<p class="wa-card-sub">أرسل أول رسالة لبدء المحاكاة الحية.</p>'}
            </div>
          </div>
        </div>

        <div class="wa-card">
          <div class="wa-actions-row" style="justify-content:space-between">
            <div>
              <h2>⚡ محاكي قواعد أتمتة الإعلانات (Dry-Run بدون أي تعديل فعلي)</h2>
              <p class="wa-card-sub">يختبر قواعد الإعلانات المفعّلة لديك على إعلاناتك المتزامنة (أو بيانات تجريبية واقعية إن لم تُربط Meta Ads بعد).</p>
            </div>
            <button type="button" class="fb-btn primary" data-action="sim-ad-rules" ${state.busy ? 'disabled' : ''}>تشغيل محاكاة قواعد الإعلانات</button>
          </div>
          ${ar ? `
            <div class="fb-sim-out">
              <div><b>إجمالي الصرف اليومي المختبَر:</b> ${num(ar.totalSpendToday, 2)} ج · <b>تفعيل حارس الصرف اليومي:</b> ${ar.dailySpendGuardTriggered ? 'نعم ⚠️' : 'لا ✅'} · <b>عدد القرارات:</b> ${num(ar.decisions?.length)}</div>
              ${ar.decisions?.length ? ar.decisions.map(d => `
                <div class="fb-reply-box dm"><b>${E(d.rule_name)}</b> → [${E(d.action)}] على "${E(d.entity_name)}"\n${E(d.reason)}</div>
              `).join('') : '<p>لم تتطابق أي قاعدة مع الأرقام الحالية (كل الإعلانات ضمن الحدود الآمنة).</p>'}
            </div>
          ` : ''}
        </div>
      </section>
    `;
  }

  function renderSettingsTab() {
    const s = state.dash?.settings || {};
    const caps = state.caps?.capabilities || {};
    const aiProviders = state.caps?.ai || {};
    const webhookUrl = state.caps?.webhookUrl || `${window.location.origin}/api/facebook-webhook`;

    const capItems = [
      ['FB_PAGE_ACCESS_TOKEN', caps.pageTokenConfigured],
      ['FB_ADS_ACCESS_TOKEN', caps.adsTokenConfigured],
      ['FB_APP_SECRET (توقيع Webhook)', caps.appSecretConfigured],
      ['FB_VERIFY_TOKEN (التحقق)', caps.verifyTokenConfigured],
      ['Page ID مضبوط', caps.pageIdConfigured],
      ['Ad Account ID مضبوط', caps.adAccountConfigured],
      ['CRON_SECRET / Worker Bridge', caps.cronSecretConfigured],
      ['Supabase Worker Bridge', caps.supabaseWorkerConfigured],
      ['AI Providers Active', Object.values(aiProviders).some(Boolean)]
    ];

    return `
      <section class="wa-panel">
        <div class="wa-card">
          <div class="wa-actions-row" style="justify-content:space-between">
            <div>
              <h2>🔌 حالة الربط بـ Meta Graph & Marketing API</h2>
              <p class="wa-card-sub">التوكنات السرية تُحفظ فقط في متغيرات البيئة على Vercel ولا تظهر أبدًا في المتصفح.</p>
            </div>
            <button type="button" class="fb-btn primary" data-action="test-connection" ${state.busy ? 'disabled' : ''}>🔌 اختبار الاتصال الحي بـ Meta API</button>
          </div>
          <div class="wa-cap-grid">
            ${capItems.map(([label, ok]) => `
              <div class="wa-cap-item"><span>${E(label)}</span><span class="wa-tag ${ok ? 'ok' : 'handoff'}">${ok ? 'جاهز ✓' : 'غير مضبوط'}</span></div>
            `).join('')}
          </div>
          ${state.diag ? `
            <div class="fb-audit-box">
              <strong>نتيجة الاختبار الحي:</strong> ${state.diag.ok ? '✅ تم الاتصال بنجاح' : '⚠️ يحتاج استكمال الربط'}
              ${state.diag.page ? `\n• الصفحة: ${E(state.diag.page.name)} (ID: ${E(state.diag.page.id)}) · متابعين: ${num(state.diag.page.followers_count)}${state.diag.page.ig_username ? ` · إنستجرام: @${E(state.diag.page.ig_username)}` : ''}` : ''}
              ${state.diag.adAccount ? `\n• الحساب الإعلاني: ${E(state.diag.adAccount.name)} (${E(state.diag.adAccount.id)}) · العملة: ${E(state.diag.adAccount.currency)}` : ''}
              ${state.diag.errors?.length ? `\n• ملاحظات: ${E(state.diag.errors.join(' | '))}` : ''}
            </div>
          ` : ''}

          <div>
            <strong>رابط Meta Webhook الرسمي (ضعه في Meta App → Webhooks → Page & Instagram):</strong>
            <div class="fb-code-copy" style="margin-top:6px">
              <code id="fbWebhookUrlCode">${E(webhookUrl)}</code>
              <button type="button" class="fb-btn sm" data-action="copy-webhook">نسخ الرابط</button>
            </div>
          </div>

          <details>
            <summary style="cursor:pointer;font-weight:700;color:#1857c5">📋 خطوات ربط تطبيق Meta الرسمي (مرة واحدة خلال 5 دقائق)</summary>
            <ol class="fb-steps-list" style="margin-top:10px">
              <li>من <b>Meta Business Suite → Business Settings → System Users</b> أنشئ System User بصلاحية Admin وأضف له الصفحة + الحساب الإعلاني.</li>
              <li>ولّد Token بالصلاحيات: <code>pages_manage_posts</code>, <code>pages_manage_engagement</code>, <code>pages_read_engagement</code>, <code>pages_messaging</code>, <code>ads_management</code>, <code>ads_read</code>, <code>instagram_basic</code>, <code>instagram_manage_comments</code>, <code>instagram_manage_messages</code>.</li>
              <li>في إعدادات <b>Vercel → Settings → Environment Variables</b> أضف: <code>FB_PAGE_ACCESS_TOKEN</code>، <code>FB_ADS_ACCESS_TOKEN</code>، <code>FB_APP_SECRET</code>، <code>FB_VERIFY_TOKEN</code>، <code>CRON_SECRET</code> (أو استخدم <code>WA_WORKER_SECRET</code> الحالي).</li>
              <li>في <b>Meta Developers → Webhooks → Page</b> ضع رابط الـ Webhook أعلاه مع نفس <code>FB_VERIFY_TOKEN</code> واشترك في الحقول: <code>feed</code>, <code>messages</code>, <code>messaging_postbacks</code>, <code>messaging_referrals</code>.</li>
              <li>أدخل <b>Page ID</b> و <b>Ad Account ID (act_...)</b> في النموذج أدناه واضغط حفظ ثم "اختبار الاتصال الحي".</li>
            </ol>
          </details>
        </div>

        <div class="wa-card">
          <h2>⚙️ الإعدادات العامة وضوابط الأمان والذكاء</h2>
          <form id="fbSettingsForm" class="wa-form">
            <label>معرّف صفحة فيسبوك (Page ID)<input name="page_id" value="${E(s.page_id || '')}" placeholder="مثال: 61597364887243"></label>
            <label>اسم الصفحة<input name="page_name" value="${E(s.page_name || 'Master Store')}"></label>
            <label>معرّف الحساب الإعلاني (Ad Account ID)<input name="ad_account_id" value="${E(s.ad_account_id || '')}" placeholder="مثال: act_1234567890"></label>
            <label>معرّف Meta Pixel (اختياري)<input name="pixel_id" value="${E(s.pixel_id || '')}"></label>
            <label>معرّف حساب إنستجرام التجاري (اختياري)<input name="ig_account_id" value="${E(s.ig_account_id || '')}"></label>
            <label>عملة الحساب الإعلاني<input name="ads_currency" value="${E(s.ads_currency || 'EGP')}"></label>

            <label>سقف الصرف اليومي الأقصى للإعلانات (Kill-Switch)<input name="ads_daily_spend_cap_egp" type="number" min="0" step="10" value="${E(s.ads_daily_spend_cap_egp ?? 500)}"></label>
            <label>أقصى نسبة زيادة ميزانية في المرة (%)<input name="ads_max_budget_increase_pct" type="number" min="5" max="50" value="${E(s.ads_max_budget_increase_pct ?? 20)}"></label>
            <label>الحد الأقصى للردود الآلية في الساعة (حماية من الحظر)<input name="max_replies_per_hour" type="number" min="5" max="500" value="${E(s.max_replies_per_hour ?? 60)}"></label>
            <label>مزود الذكاء الاصطناعي
              <select name="ai_provider">${AI_PROVIDERS.map(([k, lbl]) => `<option value="${k}"${(s.ai_provider || 'hybrid') === k ? ' selected' : ''}>${E(lbl)}</option>`).join('')}</select>
            </label>
            <label class="wide">موديل ذكاء مخصص (اختياري — اتركه فارغًا للاختيار التلقائي الأفضل)<input name="ai_model" value="${E(s.ai_model || '')}"></label>
            <label class="wide">شخصية موظف المبيعات (System Persona)<textarea name="system_persona" rows="3">${E(s.system_persona || '')}</textarea></label>
            <label class="wide">الرد العام الافتراضي للكومنتات<input name="comment_public_fallback" value="${E(s.comment_public_fallback || '')}"></label>
            <label class="wide">كلمات السبام والمنافسين المحظورة للإخفاء التلقائي (مفصولة بفاصلة)<input name="blocked_keywords" value="${E((s.blocked_keywords || []).join(', '))}"></label>

            <label class="wa-check"><input type="checkbox" name="bot_enabled"${s.bot_enabled !== false ? ' checked' : ''}> تفعيل البوت والرد الآلي العام</label>
            <label class="wa-check"><input type="checkbox" name="messenger_auto_reply_enabled"${s.messenger_auto_reply_enabled !== false ? ' checked' : ''}> الرد التلقائي على رسائل ماسنجر وإنستجرام</label>
            <label class="wa-check"><input type="checkbox" name="comment_auto_reply_enabled"${s.comment_auto_reply_enabled !== false ? ' checked' : ''}> الرد العام التلقائي على الكومنتات</label>
            <label class="wa-check"><input type="checkbox" name="comment_private_dm_enabled"${s.comment_private_dm_enabled !== false ? ' checked' : ''}> إرسال رسالة خاصة تلقائية (Private DM) للمعلّق</label>
            <label class="wa-check"><input type="checkbox" name="comment_auto_like_enabled"${s.comment_auto_like_enabled !== false ? ' checked' : ''}> إعجاب تلقائي بالكومنتات</label>
            <label class="wa-check"><input type="checkbox" name="comment_auto_hide_spam"${s.comment_auto_hide_spam !== false ? ' checked' : ''}> إخفاء تلقائي للسبام والمنافسين</label>
            <label class="wa-check wide"><input type="checkbox" name="notify_owner_whatsapp"${s.notify_owner_whatsapp !== false ? ' checked' : ''}> إرسال التنبيهات الحرجة (سقف الصرف / شكاوى / إيصالات) إلى تنبيهات المالك بواتساب</label>

            <div class="wide"><button type="submit" class="fb-btn primary" ${state.busy ? 'disabled' : ''}>💾 حفظ جميع الإعدادات</button></div>
          </form>
        </div>
      </section>
    `;
  }

  function render() {
    if (!root) return;
    if (!state.dash) return;
    let body = '';
    if (state.tab === 'analytics') body = renderAnalyticsTab();
    else if (state.tab === 'messenger') body = renderMessengerTab();
    else if (state.tab === 'comments') body = renderCommentsTab();
    else if (state.tab === 'ads') body = renderAdsTab();
    else if (state.tab === 'posts') body = renderPostsTab();
    else if (state.tab === 'simulator') body = renderSimulatorTab();
    else if (state.tab === 'settings') body = renderSettingsTab();
    root.innerHTML = renderHeader() + body;
  }

  function splitCsv(val) {
    return String(val || '').split(/[،,]+/).map(s => s.trim()).filter(Boolean);
  }

  function syncDraftFromForm(formId, targetObj) {
    const form = document.getElementById(formId);
    if (!form) return;
    const fd = new FormData(form);
    for (const [k, v] of fd.entries()) targetObj[k] = String(v);
  }

  // --- Event Delegation (100% CSP Compliant) ---
  root?.addEventListener('click', async (ev) => {
    const tabBtn = ev.target.closest('[data-tab]');
    if (tabBtn) {
      state.tab = tabBtn.dataset.tab;
      try { history.replaceState(null, '', '#' + state.tab); } catch {}
      render();
      return;
    }

    const daysBtn = ev.target.closest('[data-days]');
    if (daysBtn) {
      state.days = Number(daysBtn.dataset.days) || 30;
      await withBusy('جارٍ تحديث الإحصائيات…', () => loadDashboard({ keepMessage: false }));
      return;
    }

    const tFilter = ev.target.closest('[data-thread-filter]');
    if (tFilter) {
      state.threadFilter = tFilter.dataset.threadFilter;
      await withBusy('جارٍ التصفية…', () => loadDashboard({ keepMessage: false }));
      return;
    }

    const cFilter = ev.target.closest('[data-comment-filter]');
    if (cFilter) {
      state.commentFilter = cFilter.dataset.commentFilter;
      await withBusy('جارٍ تصفية الكومنتات…', () => loadDashboard({ keepMessage: false }));
      return;
    }

    const adType = ev.target.closest('[data-ad-type]');
    if (adType) {
      state.adTypeFilter = adType.dataset.adType;
      await withBusy('جارٍ تحميل العناصر الإعلانية…', () => loadDashboard({ keepMessage: false }));
      return;
    }

    const psidBtn = ev.target.closest('[data-select-psid]');
    if (psidBtn) {
      state.selectedPsid = psidBtn.dataset.selectPsid;
      await withBusy('جارٍ فتح المحادثة…', async () => {
        state.threadData = await adminRpc('thread_messages', { psid: state.selectedPsid });
      });
      return;
    }

    const adsModeBtn = ev.target.closest('[data-ads-mode]');
    if (adsModeBtn) {
      const nextMode = adsModeBtn.dataset.adsMode;
      await withBusy('جارٍ تحديث وضع أتمتة الإعلانات…', async () => {
        await adminRpc('update_settings', { ads_autopilot_mode: nextMode });
        await loadDashboard({ keepMessage: true });
        notify(`تم تحديث وضع أتمتة الإعلانات إلى: ${nextMode === 'live' ? 'أتمتة كاملة (Live)' : nextMode === 'dry_run' ? 'محاكاة آمنة (Dry-Run)' : 'متوقف'}`);
      });
      return;
    }

    const pickVar = ev.target.closest('[data-pick-ad-variant]');
    if (pickVar) {
      const idx = Number(pickVar.dataset.pickAdVariant);
      const v = state.adCopyPack?.variants?.[idx];
      if (v) {
        syncDraftFromForm('fbCreateCampaignForm', state.campaignDraft);
        state.campaignDraft.headline = v.headline;
        state.campaignDraft.primary_text = v.primary_text;
        state.campaignDraft.cta_type = v.cta_type || 'MESSAGE_PAGE';
        state.campaignDraft.link_url = state.adCopyPack.linkUrl || state.campaignDraft.link_url;
        if (!state.campaignDraft.name) state.campaignDraft.name = `Master Store — ${state.adCopyPack.productName || 'حملة جديدة'}`;
        notify('تم تعبئة النسخة الإعلانية بنجاح ✨ راجعها ثم اضغط إنشاء الحملة.');
        render();
      }
      return;
    }

    const postSubmit = ev.target.closest('[data-post-submit]');
    if (postSubmit) {
      const mode = postSubmit.dataset.postSubmit;
      const form = document.getElementById('fbPostComposerForm');
      if (!form) return;
      const fd = new FormData(form);
      const payload = {
        mode,
        product_id: String(fd.get('product_id') || ''),
        title: productNameById(String(fd.get('product_id') || '')) + ' — منشور فيسبوك',
        message: String(fd.get('message') || '').trim(),
        link_url: String(fd.get('link_url') || '').trim(),
        image_url: String(fd.get('image_url') || '').trim(),
        scheduled_for: fd.get('scheduled_for') ? new Date(String(fd.get('scheduled_for'))).toISOString() : '',
        auto_reply_enabled: form.querySelector('[name="auto_reply_enabled"]')?.checked !== false
      };
      if (!payload.message) return notify('اكتب نص المنشور أولًا.', true);
      if (mode === 'schedule' && !payload.scheduled_for) return notify('اختر تاريخ ووقت الجدولة أولًا.', true);
      await withBusy(mode === 'publish' ? 'جارٍ النشر على صفحة فيسبوك…' : 'جارٍ حفظ المنشور…', async () => {
        await adminApi('publish_post', payload);
        state.postDraft.message = '';
        await loadDashboard({ keepMessage: true });
        notify(mode === 'publish' ? 'تم نشر البوست على صفحة فيسبوك بنجاح 🎉' : mode === 'schedule' ? 'تمت جدولة البوست للنشر التلقائي ⏰' : 'تم حفظ المسودة بنجاح 💾');
      });
      return;
    }

    const commentSubmit = ev.target.closest('[data-comment-submit]');
    if (commentSubmit) {
      const form = commentSubmit.closest('[data-comment-action-form]');
      const commentId = form?.dataset.commentActionForm;
      const platform = form?.dataset.platform || 'facebook';
      const text = form?.querySelector('[name="reply_text"]')?.value?.trim();
      if (!commentId || !text) return notify('اكتب نص الرد أولًا.', true);
      const act = commentSubmit.dataset.commentSubmit === 'dm' ? 'send_private_dm' : 'reply_comment';
      await withBusy(act === 'send_private_dm' ? 'جارٍ إرسال الرسالة الخاصة…' : 'جارٍ إرسال الرد العام…', async () => {
        await adminApi(act, { comment_id: commentId, text, platform });
        await loadDashboard({ keepMessage: true });
        notify(act === 'send_private_dm' ? 'تم إرسال الرسالة الخاصة للمعلّق 📩' : 'تم إرسال الرد العام على الكومنت ✅');
      });
      return;
    }

    const actBtn = ev.target.closest('[data-action]');
    if (!actBtn) return;
    const action = actBtn.dataset.action;

    if (action === 'refresh') {
      await withBusy('جارٍ تحديث البيانات…', () => loadDashboard({ keepMessage: false }));
    } else if (action === 'search-threads') {
      state.search = document.getElementById('fbThreadSearch')?.value?.trim() || '';
      await withBusy('جارٍ البحث…', () => loadDashboard({ keepMessage: false }));
    } else if (action === 'sync-all') {
      await withBusy('جارٍ مزامنة البوستات والإعلانات من Meta…', async () => {
        const res = await adminApi('sync_all');
        await loadDashboard({ keepMessage: true });
        notify(`تمت المزامنة: ${num(res.postsSynced)} بوست · ${num(res.adsSynced)} عنصر إعلاني${res.errors?.length ? ' · ' + res.errors.join(' | ') : ''}`, !res.ok);
      });
    } else if (action === 'run-autopilot' || action === 'run-ads-rules' || action === 'force-autopost') {
      await withBusy('جارٍ تشغيل دورة الأتمتة…', async () => {
        const res = await adminApi('run_autopilot_now', {
          force_autopost: action === 'force-autopost',
          skip_posts: action === 'run-ads-rules',
          skip_comments: action === 'run-ads-rules'
        });
        state.lastAutopilotReport = res.report;
        await loadDashboard({ keepMessage: true });
        notify(`اكتملت دورة الأتمتة ⚡ قرارات الإعلانات: ${num(res.report?.adDecisions?.length)} · بوستات: ${num((res.report?.scheduledPostsPublished || 0) + (res.report?.autopostPublished ? 1 : 0))}`);
      });
    } else if (action === 'test-connection') {
      await withBusy('جارٍ اختبار الاتصال الحي بـ Meta Graph API…', async () => {
        const res = await adminApi('test_connection');
        state.diag = res.diagnostic;
        state.caps = await adminApi('capabilities').catch(() => state.caps);
        await loadDashboard({ keepMessage: true });
        notify(res.ok ? 'الاتصال بـ Meta API ناجح ✅' : 'تعذر الاتصال ببعض الصلاحيات — راجع التفاصيل أدناه.', !res.ok);
      });
    } else if (action === 'copy-webhook') {
      const url = document.getElementById('fbWebhookUrlCode')?.textContent || '';
      try { await navigator.clipboard.writeText(url); notify('تم نسخ رابط الـ Webhook 📋'); } catch { notify(url); }
    } else if (action === 'toggle-ai-pause') {
      const psid = actBtn.dataset.psid;
      const aiPaused = actBtn.dataset.paused === 'true';
      await withBusy('جارٍ تحديث حالة البوت…', async () => {
        await adminRpc('update_contact', { psid, ai_paused: aiPaused, status: aiPaused ? 'handoff' : 'open' });
        await loadDashboard({ keepMessage: true });
        notify(aiPaused ? 'تم إيقاف البوت لهذا العميل وتولي المحادثة يدويًا.' : 'تمت إعادة تشغيل الرد الآلي لهذا العميل.');
      });
    } else if (action === 'resolve-thread') {
      await withBusy('جارٍ إغلاق حالة التحويل…', async () => {
        await adminRpc('update_contact', { psid: actBtn.dataset.psid, status: 'open', ai_paused: false });
        await loadDashboard({ keepMessage: true });
        notify('تمت إعادة المحادثة للوضع المفتوح ✅');
      });
    } else if (action === 'toggle-comment-rule') {
      await withBusy('جارٍ تحديث القاعدة…', async () => {
        await adminRpc('upsert_comment_rule', { id: actBtn.dataset.id, enabled: actBtn.dataset.enabled === 'true' });
        await loadDashboard({ keepMessage: true });
        notify('تم تحديث حالة القاعدة ✅');
      });
    } else if (action === 'delete-comment-rule') {
      await withBusy('جارٍ حذف القاعدة…', async () => {
        await adminRpc('delete_comment_rule', { id: actBtn.dataset.id });
        await loadDashboard({ keepMessage: true });
        notify('تم حذف القاعدة.');
      });
    } else if (action === 'hide-comment') {
      await withBusy('جارٍ تحديث حالة إخفاء الكومنت…', async () => {
        await adminApi('hide_comment', {
          comment_id: actBtn.dataset.commentId,
          platform: actBtn.dataset.platform || 'facebook',
          is_hidden: actBtn.dataset.hide === 'true'
        });
        await loadDashboard({ keepMessage: true });
        notify(actBtn.dataset.hide === 'true' ? 'تم إخفاء الكومنت بنجاح 👁️' : 'تم إظهار الكومنت بنجاح.');
      });
    } else if (action === 'toggle-ad-status') {
      await withBusy('جارٍ تحديث حالة الإعلان على Meta…', async () => {
        await adminApi('update_ad_entity', { entity_id: actBtn.dataset.entityId, status: actBtn.dataset.nextStatus });
        await loadDashboard({ keepMessage: true });
        notify(`تم تحديث حالة العنصر الإعلاني إلى ${actBtn.dataset.nextStatus} ✅`);
      });
    } else if (action === 'save-ad-budget') {
      const entityId = actBtn.dataset.entityId;
      const input = root.querySelector(`[data-budget-input="${CSS.escape(entityId)}"]`);
      const val = Number(input?.value || 0);
      if (val < 50) return notify('الحد الأدنى للميزانية اليومية 50 ج.', true);
      await withBusy('جارٍ تعديل الميزانية اليومية على Meta…', async () => {
        await adminApi('update_ad_entity', { entity_id: entityId, daily_budget_egp: val });
        await loadDashboard({ keepMessage: true });
        notify(`تم تعديل الميزانية اليومية إلى ${val} ج بنجاح 💰`);
      });
    } else if (action === 'toggle-ad-rule') {
      await withBusy('جارٍ تحديث قاعدة الإعلان…', async () => {
        await adminRpc('upsert_ad_rule', { id: actBtn.dataset.id, enabled: actBtn.dataset.enabled === 'true' });
        await loadDashboard({ keepMessage: true });
        notify('تم تحديث قاعدة الإعلان ✅');
      });
    } else if (action === 'delete-ad-rule') {
      await withBusy('جارٍ حذف قاعدة الإعلان…', async () => {
        await adminRpc('delete_ad_rule', { id: actBtn.dataset.id });
        await loadDashboard({ keepMessage: true });
        notify('تم حذف القاعدة.');
      });
    } else if (action === 'analyze-ads') {
      await withBusy('جارٍ تحليل أداء الإعلانات بالذكاء الاصطناعي…', async () => {
        state.adAudit = await adminApi('analyze_ads');
        notify('تم إنشاء تقرير تحليل الإعلانات بنجاح 🧠');
      });
    } else if (action === 'generate-ad-copy') {
      syncDraftFromForm('fbCreateCampaignForm', state.campaignDraft);
      await withBusy('جارٍ توليد 3 نسخ إعلانية بالأسعار الحية…', async () => {
        state.adCopyPack = await adminApi('generate_ad_copy', {
          product_id: state.campaignDraft.product_id,
          objective: state.campaignDraft.objective
        });
        notify('تم توليد 3 نسخ إعلانية احترافية ✨ اختر النسخة الأنسب.');
      });
    } else if (action === 'generate-post') {
      syncDraftFromForm('fbPostComposerForm', state.postDraft);
      await withBusy('جارٍ كتابة بوست احترافي بالأسعار الحية…', async () => {
        const res = await adminApi('generate_post', {
          product_id: state.postDraft.product_id,
          tone: state.postDraft.tone,
          custom_brief: state.postDraft.custom_brief
        });
        state.postDraft.product_id = res.productId || state.postDraft.product_id;
        state.postDraft.title = res.title || '';
        state.postDraft.message = res.message || '';
        state.postDraft.link_url = res.linkUrl || '';
        state.postDraft.image_url = res.imageUrl || '';
        notify(`تم توليد بوست لـ ${res.productName || 'المنتج'} بنجاح ✨ راجعه واضغط نشر أو جدولة.`);
      });
    } else if (action === 'boost-post') {
      state.campaignDraft.object_story_id = actBtn.dataset.fbPostId || '';
      state.campaignDraft.product_id = actBtn.dataset.productId || '';
      state.campaignDraft.name = `ترويج بوست — ${productNameById(actBtn.dataset.productId || '')}`;
      state.tab = 'ads';
      notify('تم تجهيز البوست للترويج الإعلاني في تبويب الإعلانات 🚀');
      render();
    } else if (action === 'delete-post') {
      await withBusy('جارٍ حذف المنشور…', async () => {
        await adminApi('delete_post', { id: actBtn.dataset.id, fb_post_id: actBtn.dataset.fbPostId });
        await loadDashboard({ keepMessage: true });
        notify('تم حذف المنشور.');
      });
    } else if (action === 'clear-sim-chat') {
      state.simMessengerHistory = [];
      render();
    } else if (action === 'sim-ad-rules') {
      await withBusy('جارٍ محاكاة قواعد الإعلانات…', async () => {
        const res = await adminApi('simulate', { mode: 'ad_rules' });
        state.simAdRulesOut = res.result;
        notify('اكتملت محاكاة قواعد الإعلانات بأمان ✅');
      });
    }
  });

  root?.addEventListener('change', async (ev) => {
    const prodSel = ev.target.closest('[data-link-ad-product]');
    if (prodSel) {
      const entityId = prodSel.dataset.linkAdProduct;
      const productId = prodSel.value;
      await withBusy('جارٍ ربط الإعلان بالمنتج…', async () => {
        await adminRpc('update_ad_entity_local', { entity_id: entityId, product_id: productId });
        notify('تم ربط الإعلان بالمنتج — سيعرف بوت ماسنجر المنتج تلقائيًا عند دخول العميل من هذا الإعلان 🎯');
      });
    }
  });

  root?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;

    if (form.id === 'fbManualReplyForm') {
      const fd = new FormData(form);
      const text = String(fd.get('text') || '').trim();
      const pauseAi = form.querySelector('[name="pause_ai"]')?.checked === true;
      if (!text || !state.selectedPsid) return;
      await withBusy('جارٍ إرسال الرسالة عبر ماسنجر…', async () => {
        await adminApi('send_messenger', { psid: state.selectedPsid, text, pause_ai: pauseAi });
        await loadDashboard({ keepMessage: true });
        notify('تم إرسال الرد على ماسنجر بنجاح 📩');
      });
      return;
    }

    if (form.id === 'fbCommentRuleForm') {
      const fd = new FormData(form);
      await withBusy('جارٍ حفظ قاعدة الكومنتات…', async () => {
        await adminRpc('upsert_comment_rule', {
          name: String(fd.get('name') || '').trim(),
          priority: Number(fd.get('priority') || 50),
          match_type: String(fd.get('match_type') || 'keywords'),
          reply_mode: String(fd.get('reply_mode') || 'ai'),
          keywords: splitCsv(fd.get('keywords')),
          product_id: String(fd.get('product_id') || ''),
          post_id: String(fd.get('post_id') || '').trim(),
          public_template: String(fd.get('public_template') || ''),
          private_dm_template: String(fd.get('private_dm_template') || ''),
          action_public_reply: form.querySelector('[name="action_public_reply"]')?.checked === true,
          action_private_dm: form.querySelector('[name="action_private_dm"]')?.checked === true,
          action_like: form.querySelector('[name="action_like"]')?.checked === true,
          action_hide: form.querySelector('[name="action_hide"]')?.checked === true
        });
        await loadDashboard({ keepMessage: true });
        notify('تمت إضافة قاعدة الرد التلقائي بنجاح ✅');
      });
      return;
    }

    if (form.id === 'fbAdRuleForm') {
      const fd = new FormData(form);
      await withBusy('جارٍ حفظ قاعدة الإعلانات…', async () => {
        await adminRpc('upsert_ad_rule', {
          name: String(fd.get('name') || '').trim(),
          target_type: String(fd.get('target_type') || 'adset'),
          metric: String(fd.get('metric') || 'cost_per_result_7d'),
          operator: String(fd.get('operator') || 'gt'),
          threshold: Number(fd.get('threshold') || 30),
          min_spend_egp: Number(fd.get('min_spend_egp') || 50),
          min_impressions: Number(fd.get('min_impressions') || 500),
          action: String(fd.get('action') || 'pause'),
          action_value: Number(fd.get('action_value') || 0),
          max_daily_budget_egp: Number(fd.get('max_daily_budget_egp') || 1000),
          cooldown_hours: Number(fd.get('cooldown_hours') || 24)
        });
        await loadDashboard({ keepMessage: true });
        notify('تمت إضافة قاعدة أتمتة الإعلانات بنجاح ⚡');
      });
      return;
    }

    if (form.id === 'fbCreateCampaignForm') {
      const fd = new FormData(form);
      syncDraftFromForm('fbCreateCampaignForm', state.campaignDraft);
      await withBusy('جارٍ إنشاء الحملة الإعلانية على Meta Ads…', async () => {
        const res = await adminApi('create_campaign', {
          product_id: String(fd.get('product_id') || ''),
          name: String(fd.get('name') || '').trim(),
          objective: String(fd.get('objective') || 'OUTCOME_ENGAGEMENT'),
          daily_budget_egp: Number(fd.get('daily_budget_egp') || 150),
          countries: splitCsv(fd.get('countries') || 'EG').map(c => c.toUpperCase()),
          age_min: Number(fd.get('age_min') || 18),
          age_max: Number(fd.get('age_max') || 45),
          status: String(fd.get('status') || 'PAUSED'),
          object_story_id: String(fd.get('object_story_id') || '').trim(),
          headline: String(fd.get('headline') || '').trim(),
          primary_text: String(fd.get('primary_text') || '').trim(),
          link_url: String(fd.get('link_url') || '').trim(),
          image_url: String(fd.get('image_url') || '').trim(),
          cta_type: String(fd.get('cta_type') || 'MESSAGE_PAGE')
        });
        await loadDashboard({ keepMessage: true });
        notify(`تم إنشاء الحملة الإعلانية بنجاح على Meta 🚀 (Campaign ID: ${res.campaignId})`);
      });
      return;
    }

    if (form.id === 'fbAutopostForm') {
      const fd = new FormData(form);
      await withBusy('جارٍ حفظ إعدادات النشر التلقائي…', async () => {
        await adminRpc('update_settings', {
          autopost_enabled: form.querySelector('[name="autopost_enabled"]')?.checked === true,
          autopost_daily_cap: Number(fd.get('autopost_daily_cap') || 2),
          autopost_interval_hours: Number(fd.get('autopost_interval_hours') || 8),
          autopost_tone: String(fd.get('autopost_tone') || 'egyptian_sales'),
          quiet_hours_start: Number(fd.get('quiet_hours_start') ?? 2),
          quiet_hours_end: Number(fd.get('quiet_hours_end') ?? 9),
          autopost_include_price: form.querySelector('[name="autopost_include_price"]')?.checked === true,
          autopost_include_link: form.querySelector('[name="autopost_include_link"]')?.checked === true
        });
        await loadDashboard({ keepMessage: true });
        notify('تم حفظ إعدادات النشر التلقائي بنجاح ✅');
      });
      return;
    }

    if (form.id === 'fbSimCommentForm') {
      const fd = new FormData(form);
      await withBusy('جارٍ محاكاة الرد على الكومنت…', async () => {
        const res = await adminApi('simulate', {
          mode: 'comment',
          author_name: String(fd.get('author_name') || 'أحمد'),
          product_id: String(fd.get('product_id') || ''),
          text: String(fd.get('text') || '').trim()
        });
        state.simCommentOut = res.result;
        notify('تم تنفيذ المحاكاة بنجاح 🤖');
      });
      return;
    }

    if (form.id === 'fbSimMessengerForm') {
      const fd = new FormData(form);
      const text = String(fd.get('text') || '').trim();
      const productId = String(fd.get('product_id') || '');
      state.simMessengerProduct = productId;
      if (!text) return;
      await withBusy('جارٍ توليد رد ماسنجر…', async () => {
        const res = await adminApi('simulate', {
          mode: 'messenger',
          product_id: productId,
          text,
          history: state.simMessengerHistory
        });
        state.simMessengerHistory.push({ role: 'user', content: text });
        state.simMessengerHistory.push({ role: 'assistant', content: res.result?.text || '—', provider: res.result?.provider || 'ai' });
        notify('تم توليد الرد بنجاح 💬');
      });
      return;
    }

    if (form.id === 'fbSettingsForm') {
      const fd = new FormData(form);
      await withBusy('جارٍ حفظ إعدادات فيسبوك والإعلانات…', async () => {
        await adminRpc('update_settings', {
          page_id: String(fd.get('page_id') || '').trim(),
          page_name: String(fd.get('page_name') || '').trim(),
          ad_account_id: String(fd.get('ad_account_id') || '').trim(),
          pixel_id: String(fd.get('pixel_id') || '').trim(),
          ig_account_id: String(fd.get('ig_account_id') || '').trim(),
          ads_currency: String(fd.get('ads_currency') || 'EGP').trim(),
          ads_daily_spend_cap_egp: Number(fd.get('ads_daily_spend_cap_egp') || 500),
          ads_max_budget_increase_pct: Number(fd.get('ads_max_budget_increase_pct') || 20),
          max_replies_per_hour: Number(fd.get('max_replies_per_hour') || 60),
          ai_provider: String(fd.get('ai_provider') || 'hybrid'),
          ai_model: String(fd.get('ai_model') || '').trim(),
          system_persona: String(fd.get('system_persona') || '').trim(),
          comment_public_fallback: String(fd.get('comment_public_fallback') || '').trim(),
          blocked_keywords: splitCsv(fd.get('blocked_keywords')),
          bot_enabled: form.querySelector('[name="bot_enabled"]')?.checked === true,
          messenger_auto_reply_enabled: form.querySelector('[name="messenger_auto_reply_enabled"]')?.checked === true,
          comment_auto_reply_enabled: form.querySelector('[name="comment_auto_reply_enabled"]')?.checked === true,
          comment_private_dm_enabled: form.querySelector('[name="comment_private_dm_enabled"]')?.checked === true,
          comment_auto_like_enabled: form.querySelector('[name="comment_auto_like_enabled"]')?.checked === true,
          comment_auto_hide_spam: form.querySelector('[name="comment_auto_hide_spam"]')?.checked === true,
          notify_owner_whatsapp: form.querySelector('[name="notify_owner_whatsapp"]')?.checked === true
        });
        state.caps = await adminApi('capabilities').catch(() => state.caps);
        await loadDashboard({ keepMessage: true });
        notify('تم حفظ جميع الإعدادات بنجاح 💾');
      });
    }
  });

  async function boot() {
    if (!root || !C?.client) return;
    try {
      const session = (await C.client.auth.getSession())?.data?.session;
      if (!session?.access_token) {
        root.innerHTML = `<div class="wa-panel"><h2>تسجيل الدخول مطلوب</h2><p>هذه المساحة خاصة بإدارة MASTER STORE فقط.</p><a class="fb-btn primary" href="account.html">تسجيل الدخول</a></div>`;
        return;
      }
      await loadDashboard();
    } catch (err) {
      const msg = String(err?.message || err);
      root.innerHTML = `<div class="wa-panel"><h2>تعذر فتح لوحة فيسبوك والإعلانات</h2><p>${E(msg.includes('ADMIN_REQUIRED') ? 'حسابك الحالي لا يملك صلاحية الإدارة.' : msg)}</p><a class="fb-btn" href="management.html">العودة للوحة الإدارة</a></div>`;
    }
  }

  boot();
})();
