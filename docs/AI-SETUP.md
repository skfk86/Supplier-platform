# تشغيل المساعد الذكي عبر Groq

هذا الملف يشرح تشغيل المساعد الذكي على مشروع Supabase الحي (**Mawrid-trade**). الكود في المستودع جاهز، والميزة مخفية في التطبيق لحد ما الخطوات دي تكتمل.

> **تنبيه:** مفتاح Groq سرّي. يُكتب فقط في أسرار Supabase، ولا يُرسل في أي دردشة، ولا يُحفظ في المستودع أو التطبيق.

## مع مساعد DeepSeek في هذا المستودع

هنا مساعد DeepSeek (دالة `mawrid-ai` بالسر `DEEPSEEK_API_KEY`) يرد أولًا على الأسئلة العامة. Groq احتياطي له، ويرد كمان لما البحث ما يلقى نتيجة، وهو اللي يكتب أوصاف المنتجات. الاثنين يشتغلوا مع بعض، وأي واحد ما متضبط يتجاهله التطبيق.

## كيف يعمل

```
الجوال (مساعد التاجر / زر الوصف)
   └─ supa.functions.invoke('ai-gateway')  ← بتسجيل دخول المستخدم
        ├─ يتأكد من المستخدم (auth/v1/user)
        ├─ يخصم من الحد اليومي (rpc ai_take_quota)
        ├─ assist: يقرأ بيانات المستخدم نفسه (rpc ai_ctx_*) بتوكنه هو
        └─ يكلّم Groq (OpenAI-compatible) بمفتاح من الأسرار
```

| المهمة | متى | الحد الافتراضي |
|---|---|---|
| `chat` | بحث المساعد ما لقى نتيجة، أو ما فهم السؤال، أو سؤال عن الحساب | 30 في اليوم |
| `describe` | زر «اكتب الوصف بالذكاء» | 20 في اليوم |
| `assist` | أسئلة بيانات المستخدم نفسه: مبيعاته، طلباته، الفاضل عليه، مقارنة العروض، تجهيز طلب تسعير | 20 في اليوم |
| `ping` | فحص الجاهزية، ما يخصم ولا يكلّم Groq | بدون حد |

## الخطوات

### 1. تشغيل ملف SQL

افتح Supabase ← SQL Editor في مشروع Mawrid-trade، وألصق محتوى [`docs/sql/ai-quota.sql`](sql/ai-quota.sql) وشغّله. آخر سطر يرجع `table_ok` و`fn_ok` و`anon_blocked` ولازم الثلاثة `true`.

### 2. مفتاح Groq

ادخل console.groq.com ← API Keys ← Create API Key. انسخ المفتاح مباشرة للخطوة الجاية.

### 3. إضافة المفتاح للأسرار

من لوحة Supabase: Edge Functions ← Secrets ← Add new secret، الاسم `GROQ_API_KEY` والقيمة المفتاح.

أو من الطرفية:

```bash
npx supabase secrets set GROQ_API_KEY=المفتاح_هنا --project-ref zqbaogmmeapfhwnegfau
```

### 4. نشر الدالة

من لوحة Supabase: Edge Functions ← Deploy a new function ← Via Editor، الاسم `ai-gateway`، وألصق محتوى [`supabase/functions/ai-gateway/index.ts`](../supabase/functions/ai-gateway/index.ts) كاملًا، ثم Deploy. خلي **Verify JWT** شغّال.

أو من الطرفية داخل المستودع:

```bash
npx supabase functions deploy ai-gateway --project-ref zqbaogmmeapfhwnegfau
```

### 4.5 قراءة بيانات المستخدم (مهمة `assist`)

بعد ما الخطوات 1 لحد 4 تكون اشتغلت:

1. في SQL Editor لمشروع Mawrid-trade، ألصق محتوى [`docs/sql/ai-data.sql`](sql/ai-data.sql) وشغّله. آخر سطر يرجع 6 أعمدة، ولازم كلها `true`: `quota_data_ok` و`sales_invoker` و`orders_invoker` و`offers_invoker` و`signed_in_ok` و`anon_blocked`.
2. أعد نشر `ai-gateway` بآخر نسخة من `index.ts` (نفس الخطوة 4). **Verify JWT** يفضل شغّال.

الدوال الثلاثة (`ai_ctx_supplier_sales` و`ai_ctx_my_orders` و`ai_ctx_offers`) للقراءة فقط وتعمل بصلاحيات المستخدم، وتفلتر بـ`auth.uid()` جوه كل استعلام. قبل الخطوة دي التطبيق بيرجع للمساعد العادي تلقائيًا.

### 5. التجربة

افتح التطبيق بحساب عادي، واسأل «مساعد التاجر» سؤالًا عامًا. ثم جرّب الزر في إضافة منتج. القائمة الكاملة في [`QA-CHECKLIST.md`](QA-CHECKLIST.md).

## إعدادات اختيارية (أسرار)

| السر | الافتراضي | الفائدة |
|---|---|---|
| `AI_MODEL` | `openai/gpt-oss-120b` | نموذج Groq. اكتب اسم نموذج موجود في حسابك بالضبط (قائمة النماذج في لوحة Groq). `openai/gpt-oss-20b` أسرع وأرخص |
| `AI_REASONING_EFFORT` | `low` | مقدار «التفكير» قبل الرد لنماذج gpt-oss (`low` أو `medium` أو `high`). اكتب `off` عشان ما يترسل الخيار ده للمزوّد أصلًا |
| `AI_REASONING_TOKENS` | `1200` | كلمات إضافية للتفكير فوق طول الرد، عشان الرد ما يطلع فاضي |
| `AI_DAILY_CHAT` | `30` | أسئلة المساعد لكل مستخدم في اليوم |
| `AI_DAILY_DESCRIBE` | `20` | أوصاف المنتجات لكل مستخدم في اليوم |
| `AI_DAILY_DATA` | `20` | أسئلة البيانات (`assist`) لكل مستخدم في اليوم |
| `AI_TIMEOUT_MS` | `20000` | أقصى انتظار للرد |
| `AI_PROVIDER` / `AI_BASE_URL` / `AI_API_KEY` | Groq | لتغيير المزوّد بأي خدمة متوافقة مع OpenAI |
| `AI_FALLBACK_API_KEY` / `AI_FALLBACK_BASE_URL` / `AI_FALLBACK_MODEL` | فارغ | مزوّد احتياطي لو Groq وقف |

## لو المساعد ما اشتغل

1. افتح Supabase ← Edge Functions ← `ai-gateway` ← **Logs**.
2. أي مشكلة بتظهر في سطر يبدأ بـ `[ai-gateway]`، فيه اسم النموذج ورقم رد Groq وأول 300 حرف من رسالته. المفتاح ما بيظهر في السجل أبدًا.

| الرسالة في السجل | المعنى والحل |
|---|---|
| `HTTP 404` مع `model_not_found` | اسم النموذج غلط أو مش متاح لمفتاحك. صحّح `AI_MODEL` |
| `HTTP 401` | المفتاح غلط. احفظ مفتاح Groq من جديد في `GROQ_API_KEY` |
| `HTTP 429` | خلص حد Groq المجاني مؤقتًا. انتظر شوية |
| `empty answer` مع `finish_reason length` | الرد اتقطع. زِد `AI_REASONING_TOKENS` |
| `no provider key` | ما في سر `GROQ_API_KEY` أصلًا |

التطبيق بيسأل الدالة «جاهز؟» مرة كل 10 دقائق لو الرد نعم، وكل دقيقة لو الرد لا. يعني بعد ما تصلح الإعدادات، اقفل المساعد وافتحه بعد دقيقة.

## الإيقاف

احذف السر `GROQ_API_KEY` أو الدالة. التطبيق يخفي الميزة تلقائيًا خلال 10 دقائق ويرجع «مساعد التاجر» للبحث المحلي فقط.
