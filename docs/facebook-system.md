# نظام التحكم المؤتمت في فيسبوك وإعلانات Meta (MASTER STORE)

## 1. نظرة عامة على النظام

نظام متكامل داخل لوحة إدارة **MASTER STORE** (قسم `07 / فيسبوك والإعلانات` عبر `/facebook-admin.html`) متصل مباشرة بـ **Meta Graph API v22.0** و **Meta Marketing API** وقاعدة بيانات **Supabase** والكتالوج الحي (`catalog.js` + `master_store_plans`) ومحرك المبيعات الذكي (`lib/whatsapp-ai.cjs`).

> **ملاحظة التزام:** هذا النظام مخصص لإدارة صفحة فيسبوك الرسمية وإعلانات Meta (فيسبوك وإنستجرام) فقط، ولا يفعّل أو يعدّل نظام بوسترات/بوب-أب إعلانات الموقع الملغاة (`site-ads.js`).

### المكونات الرئيسية
- **قاعدة البيانات والـ RPCs المحمية بـ RLS**: [`supabase/migrations/20270102180000_facebook_ads_automation_system.sql`](../supabase/migrations/20270102180000_facebook_ads_automation_system.sql)
- **طبقة Meta Graph & Marketing API**: [`lib/facebook-meta.cjs`](../lib/facebook-meta.cjs)
- **محرك الذكاء الاصطناعي والردود والبوستات والإعلانات**: [`lib/facebook-ai.cjs`](../lib/facebook-ai.cjs)
- **محرك قواعد أتمتة الإعلانات وحماية الميزانية**: [`lib/facebook-ads-rules.cjs`](../lib/facebook-ads-rules.cjs)
- **منسّق دورة الأتمتة المجدولة (Autopilot)**: [`lib/facebook-autopilot.cjs`](../lib/facebook-autopilot.cjs)
- **Webhook الاستقبال الفوري (كومنتات + ماسنجر + إنستجرام)**: [`api/facebook-webhook.js`](../api/facebook-webhook.js)
- **واجهة الإدارة API**: [`api/facebook-admin.js`](../api/facebook-admin.js)
- **جدولة الأتمتة التلقائية كل 15 دقيقة**: [`api/facebook-cron.js`](../api/facebook-cron.js)
- **لوحة التحكم الإدارية**: [`facebook-admin.html`](../facebook-admin.html) · [`facebook-admin.js`](../facebook-admin.js) · [`facebook-admin.css`](../facebook-admin.css)

---

## 2. القدرات المؤتمتة الكاملة

1. **نشر البوستات وجدولتها والأوتوبايلوت (`posts`)**:
   - توليد منشورات احترافية بالعامية المصرية باستخدام الأسعار الحية والضمان والرابط الرسمي مباشرة من المتجر.
   - نشر فوري، جدولة بتاريخ ووقت، أو **Content Autopilot** ينشر تلقائيًا بحد يومي وفاصل زمني وساعات هدوء بتوقيت القاهرة دون تكرار المنتجات الأخيرة.
   - ترويج أي بوست منشور مباشرة كإعلان Meta بضغطة زر.
2. **الرد التلقائي على أي كومنت + رسالة خاصة DM + حماية السبام (`comments`)**:
   - استقبال فوري لكل تعليقات الصفحة والإعلانات عبر Webhook مع فحص احتياطي كل 15 دقيقة.
   - حماية ضد الحلقات اللانهائية (تجاهل تعليقات الصفحة نفسها) ومنع التكرار (`UNIQUE comment_id`).
   - إخفاء تلقائي للسبام، الروابط الخارجية، وتعليقات المنافسين التي تحاول خطف العملاء.
   - رد عام مصري متنوع + **رسالة خاصة فورية في ماسنجر (Private Reply)** بالتفاصيل والأسعار الحية ورابط الطلب + إعجاب تلقائي.
   - تحويل الشكاوى ومشاكل الدفع تلقائيًا للدعم البشري مع تنبيه فوري للمالك في `wa_owner_alerts`.
3. **بوت ماسنجر الذكي مع تتبع الإعلان (`messenger`)**:
   - التقاط `referral.ad_id` عند دخول العميل من إعلان Click-to-Messenger، مما يمكّن الذكاء الاصطناعي من معرفة المنتج المُعلن عنه فورًا وتتبّع العملاء القادمين من كل إعلان.
   - دعم مؤشر الكتابة `typing_on`، أزرار الرد السريع Quick Replies، تحويل صور إيصالات التحويل تلقائيًا للدعم، وإمكانية تولي المحادثة يدويًا من الصندوق.
4. **التحكم في إعلانات Meta والأتمتة الذكية (`ads`)**:
   - مزامنة الحملات والمجموعات الإعلانية والإعلانات مع الإحصائيات الحية (الصرف، الظهور، CTR، CPC، CPM، الرسائل، سعر الرسالة).
   - إنشاء حملات جديدة (رسائل / زيارات / مبيعات / عملاء) مع مولّد 3 نسخ إعلانية بالذكاء الاصطناعي، وتشغيل/إيقاف وتعديل الميزانية اليومية مباشرة.
   - **قواعد أتمتة الإعلانات**:
     - حارس سقف الصرف اليومي (Kill-Switch) يوقف الحملات النشطة فور تجاوز السقف المحدد.
     - إيقاف المجموعات الإعلانية الخاسرة (صرف بدون نتائج أو تكلفة رسالة مرتفعة).
     - تكبير الميزانية تلقائيًا للإعلانات الرابحة بنسبة آمنة وسقف أقصى وفترة تهدئة 24 ساعة.
     - وضع **محاكاة آمنة (Dry-Run)** افتراضي قابل للتحويل إلى **أتمتة كاملة (Live)** بضغطة زر.
   - محلّل أداء بالذكاء الاصطناعي (AI Media Buyer Audit).

---

## 3. متغيرات البيئة المطلوبة على Vercel (لا تشاركها في الدردشة أبدًا)

أضف المتغيرات التالية في **Vercel → Project (`master`) → Settings → Environment Variables**:

- `FB_PAGE_ACCESS_TOKEN`: توكن دائم (System User / Never-Expiring Page Token) بصلاحيات الصفحة والتعليقات وماسنجر.
- `FB_ADS_ACCESS_TOKEN`: توكن System User بصلاحيات `ads_management` و `ads_read` (إذا كان نفس التوكن الأول يمكن تركه فارغًا وسيرثه تلقائيًا).
- `FB_APP_SECRET`: مفتاح App Secret من لوحة Meta Developers للتحقق من توقيع `X-Hub-Signature-256`.
- `FB_VERIFY_TOKEN`: نص عشوائي للتحقق من Webhook (تضعه نفسه في Meta Developers).
- `FB_PAGE_ID` *(اختياري — يمكن ضبطه أيضًا من لوحة الإدارة)*: معرّف صفحة فيسبوك (مثل `61597364887243`).
- `FB_AD_ACCOUNT_ID` *(اختياري — يمكن ضبطه أيضًا من لوحة الإدارة)*: معرّف الحساب الإعلاني بصيغة `act_XXXXXXXXXX`.
- `CRON_SECRET`: مفتاح عشوائي (32 حرفًا فأكثر) لحماية تشغيل `/api/facebook-cron` عبر Vercel Schedules.

*(متغيرات الذكاء الاصطناعي `GEMINI_API_KEY` / `AI_API_KEY` / `DARKAPI_API_KEY` و `WA_WORKER_SECRET` مضبوطة بالفعل في Vercel ويعيد النظام استخدامها تلقائيًا!)*

---

## 4. خطوات الربط السريع في Meta Developers

1. افتح **Meta Business Suite → Business Settings → System Users** وأنشئ System User بصلاحية Admin واربطه بصفحة **Master Store** والحساب الإعلاني.
2. أنشئ Token بالصلاحيات:
   `pages_manage_posts`, `pages_manage_engagement`, `pages_read_engagement`, `pages_messaging`, `ads_management`, `ads_read`, `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`.
3. في **Meta Developers → Webhooks → Page**:
   - Callback URL: `https://master-pi-six.vercel.app/api/facebook-webhook`
   - Verify Token: نفس قيمة `FB_VERIFY_TOKEN`.
   - Subscribe Fields: `feed`, `messages`, `messaging_postbacks`, `messaging_referrals`.
4. افتح `/facebook-admin.html` → تبويب **🔌 الربط والإعدادات** → أدخل `Page ID` و `Ad Account ID` → اضغط **حفظ** ثم **اختبار الاتصال الحي بـ Meta API**.
