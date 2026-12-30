# نظام واتساب الذكي والإحصائيات وحملات العملاء السابقين (MASTER STORE)

## 1. ملخص النظام المتكامل

تم تصميم النظام ليعمل بتكامل كامل مع قاعدة بيانات المتجر (Supabase) والكتالوج الحي (`catalog.js` + `master_store_plans` + `master_store_discount_rules` + `warranty.html`) دون تكرار أو تضارب في الأسعار، ودون إعادة تفعيل إعلانات البوسترات الملغاة في الموقع.

المكونات الرئيسية:
- **قاعدة البيانات والـ RPCs**: [`supabase/migrations/20261231000000_whatsapp_ai_crm_system.sql`](../supabase/migrations/20261231000000_whatsapp_ai_crm_system.sql)
- **محرك الذكاء الاصطناعي والبيع الهجين**: [`lib/whatsapp-ai.cjs`](../lib/whatsapp-ai.cjs)
- **ضوابط مكافحة الحظر والتنسيق**: [`lib/whatsapp-antiban.cjs`](../lib/whatsapp-antiban.cjs)
- **Webhook الرسمي لـ Meta Cloud API على Vercel**: [`api/whatsapp-webhook.js`](../api/whatsapp-webhook.js)
- **واجهة الإدارة والمحاكي وتوليد الحملات**: [`api/whatsapp-admin.js`](../api/whatsapp-admin.js)
- **العامل المستمر لـ WhatsApp Web (Baileys QR)**: [`whatsapp-worker/index.js`](../whatsapp-worker/index.js)
- **لوحة الإدارة والإحصائيات والـ QR**: [`whatsapp-admin.html`](../whatsapp-admin.html) و [`whatsapp-admin.js`](../whatsapp-admin.js)

---

## 2. شرح طرق التشغيل الأربعة (والمقارنة الصريحة)

### أ) النظام الهجين (`hybrid` — الموصى به)
- يجمع بين أفضل مزايا النظامين:
  - محرك ذكاء هجين يرد بأسلوب **موظف مبيعات وخدمة عملاء مصري طبيعي**، مع قراءة سياق العميل السابق في الـ CRM وأحدث 16 رسالة (بما فيها الإعلان الذي يرد عليه العميل) ومؤشر كتابة + تأخير تجميع الرسائل المتلاحقة (`3.5` ثوانٍ) حتى يبدو الرد طبيعيًا تمامًا.
  - عند عدم إعداد أي مفتاح ذكاء اصطناعي، يعتمد فورًا على الكتالوج الحي المجاني 100% بالأسعار المحدثة دون توقف.
  - يدعم استقبال والرد عبر **Baileys (QR)** من خلال خادم مستمر (Railway/VPS/جهازك) أو عبر **Meta Cloud API** الرسمي على Vercel.
  - يحوّل الشكاوى أو طلبات تأكيد التحويل المالي تلقائيًا إلى التدخل البشري (`handoff`).

### ب) WhatsApp Web عبر Baileys (`baileys` — QR Code)
- **التكلفة**: 0 رسوم لكل رسالة من Meta.
- **الاستضافة**: **لا يعمل على Vercel Serverless** لأنه يتطلب اتصال WebSocket دائم؛ يُشغّل عبر [`whatsapp-worker/`](../whatsapp-worker/Dockerfile) على Railway أو VPS أو Docker على جهازك.
- **ضوابط الإرسال اليومي الآمن (مضبوطة افتراضيًا على 2–5 إعلانات يوميًا)**:
  - سقف يومي افتراضي **5 رسائل/يوم** وسقف في الساعة **2 رسالة/ساعة** (قابل للتعديل من لوحة الإدارة).
  - فاصل عشوائي طويل بين الرسائل (**180–480 ثانية / 3–8 دقائق**) مع استراحة دقيقتين كل 10 رسائل.
  - ساعات هدوء تلقائية بتوقيت القاهرة (**10 مساءً – 10 صباحًا**)، أي يرسل فقط في أوقات العمل النهارية.
  - تنويع 3 صيغ مختلفة لكل حملة + تخصيص `{name}` و `{product}` وتسجيل كل إعلان في سجل المحادثة ليكمل الموظف الذكي البيع عندما يرد العميل.
  - سطر إيقاف إلزامي (`إيقاف`) يستبعد العميل فورًا وبشكل دائم عند الرد به.
  - قاطع أمان تلقائي (`safety_paused`) يوقف الحملة عند فشل 3 رسائل متتالية أو ظهور إشارة تقييد.

### ج) Meta WhatsApp Cloud API الرسمي (`meta_cloud`)
- **التكلفة (تحديث أكتوبر 2026)**: أول **1,000 رسالة خدمة شهريًا مجانية** (للردود داخل نافذة 24 ساعة بعد مراسلة العميل)، وما بعد ذلك وكذلك جميع رسائل الحملات التسويقية (Marketing Templates) للعملاء السابقين تُحاسَب بالرسالة من Meta حسب الدولة.
- **الاستضافة**: يعمل بالكامل على Vercel عبر `/api/whatsapp-webhook` بدون خادم إضافي، وهو الأعلى أمانًا ضد الحظر عند الالتزام بموافقة العملاء.

### د) الوضع اليدوي الآمن (`assisted` — 0% خطر حظر الأتمتة)
- يقوم النظام بتجميع العملاء السابقين وتوليد الصيغ والردود الذكية، ثم تفتح الإدارة **طابور `wa.me` الآمن** وتضغط إرسال يدويًا عميلًا بعميل مع تسجيل التقدم والإحصائيات في قاعدة البيانات.

---

## 3. متغيرات البيئة (لا ترسل المفاتيح في الدردشة أبدًا)

> **تنبيه أمني**: احتفظ بجميع مفاتيح API داخل إعدادات Environment Variables في Vercel أو Railway أو ملف `.env` المحلي فقط، ولا تشاركها في أي محادثة أو commit.

### في Vercel (لموقع المتجر و `/api/whatsapp-webhook` و `/api/whatsapp-admin`):
- `SUPABASE_URL`: `https://gmysuhoebcapigdidnnv.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY`: مفتاح Service Role من Supabase (للسيرفر فقط، لا يظهر في المتصفح).
- `WHATSAPP_VERIFY_TOKEN`: نص تحقق عشوائي تضعه نفسه في لوحة Meta Webhook.
- `WHATSAPP_APP_SECRET`: App Secret من لوحة تطبيق Meta (للتحقق من توقيع `X-Hub-Signature-256`).
- `WHATSAPP_ACCESS_TOKEN` و `WHATSAPP_PHONE_NUMBER_ID`: فقط في حال ربط Meta Cloud API الرسمي.
- **مزود الذكاء الاصطناعي (اختر واحدًا أو أكثر)**:
  - `GEMINI_API_KEY` (يدعم الباقة المجانية من Google AI Studio)
  - `GROQ_API_KEY` (باقة مجانية سريعة)
  - `OPENROUTER_API_KEY` (يدعم موديلات `:free`)
  - `DARKAPI_API_KEY` (المفتاح الحالي لمساعد المتجر)
  - أو `AI_BASE_URL` + `AI_API_KEY` + `AI_MODEL` لأي مزود متوافق مع OpenAI.

### في Railway / VPS / جهازك (للعامل المستمر `whatsapp-worker`):
انسخ [`whatsapp-worker/.env.example`](../whatsapp-worker/.env.example) إلى `.env`:
- `SUPABASE_SERVICE_ROLE_KEY`
- `BAILEYS_AUTH_DIR=/data/baileys-auth` (مع ربط Volume دائم على Railway حتى لا تفقد جلسة الـ QR عند إعادة التشغيل)
- اختياري: `OLLAMA_BASE_URL=http://127.0.0.1:11434/v1` و `OLLAMA_MODEL=qwen2.5:7b` لذكاء محلي مجاني 100% وبلا حدود!

---

## 4. خطوات التفعيل السريعة

1. **تطبيق Migration قاعدة البيانات** على Supabase: نفّذ محتوى [`supabase/migrations/20261231000000_whatsapp_ai_crm_system.sql`](../supabase/migrations/20261231000000_whatsapp_ai_crm_system.sql).
2. **افتح لوحة النظام**: `/whatsapp-admin.html` من القائمة الجانبية في لوحة الإدارة (`06 / بوت واتساب والإحصائيات`).
3. **اختبر الذكاء أولًا** من تبويب **🤖 محاكي الرد الذكي** للتأكد من الأسعار الحية وردود البيع بالعامية المصرية.
4. **اربط القناة**:
   - لـ **Baileys QR**: انشر خدمة من المستودع باستخدام `whatsapp-worker/railway.toml` (أو شغّل `cd whatsapp-worker && npm install && npm start`) وامسح رمز الـ QR الظاهر داخل تبويب **🔌 الربط والـ QR والحماية**.
   - لـ **Meta Cloud API**: ضع رابط Webhook في لوحة Meta على `https://master-pi-six.vercel.app/api/whatsapp-webhook`.
