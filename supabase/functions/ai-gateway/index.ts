// MAWRID ai-gateway — Supabase Edge Function (Deno)
// المساعد الذكي لمَوْرِد عبر Groq (واجهة متوافقة مع OpenAI).
//
// - مفتاح المزوّد في Secrets بس (GROQ_API_KEY). ما في أي مفتاح داخل التطبيق.
// - كل طلب لازم يكون من مستخدم مسجّل دخول (JWT)، ويشتغل بصلاحياته هو. ما بيستعمل service_role.
// - حد يومي لكل مستخدم عبر الدالة ai_take_quota في قاعدة البيانات. لو الدالة ما موجودة، الطلب بيترفض.
// - المزوّد والموديل إعدادات (Secrets)، وفي مزوّد احتياطي اختياري، فتقدر تغيّرهم بدون تحديث التطبيق.
// - ملف واحد بدون مكتبات خارجية، فبتقدر تنسخو وتلصقو في محرر Supabase مباشرة.

type Msg = { role: "user" | "assistant"; content: string };
type Provider = { name: string; baseUrl: string; model: string; key: string };

const env = (k: string, d = ""): string => (Deno.env.get(k) ?? d).trim();
const int = (k: string, d: number): number => {
  const n = parseInt(env(k), 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
const fail = (status: number, error: string): Response => json(status, { ok: false, error });

// ---------- الإعدادات ----------
function providers(): Provider[] {
  const list: Provider[] = [];
  const primaryKey = env("GROQ_API_KEY") || env("AI_API_KEY");
  if (primaryKey) {
    list.push({
      name: env("AI_PROVIDER", "groq"),
      baseUrl: env("AI_BASE_URL", "https://api.groq.com/openai/v1").replace(/\/+$/, ""),
      model: env("AI_MODEL", "llama-3.3-70b-versatile"),
      key: primaryKey,
    });
  }
  const fbKey = env("AI_FALLBACK_API_KEY");
  const fbUrl = env("AI_FALLBACK_BASE_URL");
  const fbModel = env("AI_FALLBACK_MODEL");
  if (fbKey && fbUrl && fbModel) {
    list.push({ name: env("AI_FALLBACK_PROVIDER", "fallback"), baseUrl: fbUrl.replace(/\/+$/, ""), model: fbModel, key: fbKey });
  }
  return list;
}

const LIMITS: Record<string, number> = {
  chat: int("AI_DAILY_CHAT", 30),
  describe: int("AI_DAILY_DESCRIBE", 20),
};

// ---------- تنظيف المدخلات ----------
// نشيل أي رقم طويل (هاتف، حساب) وأي بريد قبل ما نرسل للمزوّد.
export function scrub(s: unknown, max: number): string {
  return String(s ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[بريد]")
    .replace(/(?:\+?\d[\d\s-]{5,}\d)/g, (m) => (m.replace(/\D/g, "").length >= 7 ? "[رقم]" : m))
    .replace(/[٠-٩]{7,}/g, "[رقم]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function cleanOut(s: string, max: number): string {
  return String(s || "")
    .replace(/\*\*|__|```/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

// ---------- التعليمات ----------
const APP_FACTS = [
  "مَوْرِد سوق جملة سوداني يربط التجار (المشترين) بالموردين والمصانع.",
  "المشتري يبحث عن المنتجات والموردين، ويقارن حتى 3 منتجات من زر «قارن» في صفحة المنتج.",
  "المشتري يقدر يراسل المورد قبل الطلب من صفحة المنتج، ويرسل طلب عرض سعر للكميات الكبيرة.",
  "الطلب يمر بمراحل: إرسال الطلب، الدفع حسب التعليمات في شاشة الطلب، التجهيز، التسليم برمز التسليم.",
  "بيانات الدفع الصحيحة تظهر في شاشة الطلب داخل التطبيق فقط.",
  "المورد يضيف منتجاته من لوحة المورد، ويحدد السعر والحد الأدنى للطلب والكمية وشرائح الأسعار.",
  "المورد يقدر يوثّق حسابه، والمصنع يقدر يطلب «اعتماد المصنع» من القائمة الجانبية برفع المستندات ومراجعة الإدارة.",
].join("\n- ");

function chatSystem(role: string): string {
  const who = role === "supplier" ? "مورد أو مصنع" : "تاجر يشتري بالجملة";
  return [
    "أنت «مساعد مَوْرِد»، مساعد ذكي داخل تطبيق مَوْرِد. المستخدم الآن " + who + ".",
    "معلومات عن التطبيق:\n- " + APP_FACTS,
    "القواعد:",
    "1. أجب بالعربية الواضحة وبإيجاز، في حدود 120 كلمة، بجمل قصيرة أو نقاط قليلة.",
    "2. لا تخترع منتجات أو أسعار أو موردين أو كميات أو مواعيد أو أرقام حسابات أو أرقام هواتف. أنت لا ترى قاعدة البيانات.",
    "3. لو سأل عن منتج أو سعر أو مورد محدد، قل إنك لم تجده في نتائج البحث، واقترح عليه أن يكتب اسم المنتج أو المورد بصيغة أخرى أو أعم.",
    "4. لا تطلب أي بيانات شخصية، ولا تطلب منه أن يحوّل مالًا لأي حساب. حذّره من التحويل لأي حساب يُرسل في الدردشة.",
    "5. لا تقدّم رأيًا قانونيًا أو ماليًا ملزمًا. النصائح التجارية العامة مسموحة.",
    "6. لو السؤال خارج التجارة والتطبيق تمامًا، اعتذر بلطف في جملة ووجّهه لما تقدر تساعد فيه.",
    "7. نص عادي بدون رموز تنسيق ولا إيموجي.",
  ].join("\n");
}

const DESCRIBE_SYSTEM = [
  "أنت كاتب أوصاف منتجات لسوق جملة سوداني اسمه مَوْرِد.",
  "اكتب وصفًا للمنتج من جملتين إلى أربع جمل، في حدود 60 كلمة، بالعربية الفصحى البسيطة.",
  "الوصف يوضح الاستخدام والفائدة للتاجر، ويذكر فقط المعلومات المعطاة لك.",
  "لا تخترع مواصفات أو شهادات أو نسب أو أحجام أو أسعار أو مدد صلاحية غير مذكورة، ولا تكتب أرقام هواتف أو روابط.",
  "بدون مبالغة، وبدون عناوين أو رموز تنسيق أو إيموجي. اكتب الوصف فقط.",
].join("\n");

// ---------- Supabase (بصلاحيات المستخدم) ----------
async function getUser(supaUrl: string, apikey: string, auth: string): Promise<string | null> {
  const r = await fetch(supaUrl + "/auth/v1/user", { headers: { Authorization: auth, apikey } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && typeof u.id === "string" ? u.id : null;
}

async function takeQuota(supaUrl: string, apikey: string, auth: string, kind: string): Promise<number | null> {
  const r = await fetch(supaUrl + "/rest/v1/rpc/ai_take_quota", {
    method: "POST",
    headers: { Authorization: auth, apikey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_kind: kind }),
  });
  if (!r.ok) return null;
  const n = await r.json().catch(() => null);
  return typeof n === "number" ? n : null;
}

// ---------- المزوّد ----------
async function complete(p: Provider, messages: unknown[], maxTokens: number): Promise<{ text: string } | { status: number }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), int("AI_TIMEOUT_MS", 20000));
  try {
    const r = await fetch(p.baseUrl + "/chat/completions", {
      method: "POST",
      signal: ctl.signal,
      headers: { Authorization: "Bearer " + p.key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: p.model, messages, temperature: 0.4, max_tokens: maxTokens }),
    });
    if (!r.ok) return { status: r.status };
    const j = await r.json().catch(() => null);
    const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    return typeof text === "string" && text.trim() ? { text } : { status: 502 };
  } catch (_e) {
    return { status: 504 };
  } finally {
    clearTimeout(t);
  }
}

async function run(messages: unknown[], maxTokens: number): Promise<{ text: string; provider: string } | null> {
  for (const p of providers()) {
    const r = await complete(p, messages, maxTokens);
    if ("text" in r) return { text: r.text, provider: p.name };
    // 400/401/403 خطأ إعدادات: ما في فايدة من نفس المزوّد، نجرب الاحتياطي لو موجود.
  }
  return null;
}

// ---------- بناء الطلب ----------
export function buildChat(body: any): unknown[] | null {
  const role = body && body.role === "supplier" ? "supplier" : "buyer";
  const q = scrub(body && body.message, 500);
  if (q.length < 2) return null;
  const hist: Msg[] = (Array.isArray(body && body.history) ? body.history : [])
    .slice(-6)
    .map((m: any) => ({ role: m && m.role === "assistant" ? "assistant" : "user", content: scrub(m && m.content, 500) } as Msg))
    .filter((m: Msg) => m.content.length > 0);
  const note = body && body.note;
  const extra = note === "no_results"
    ? "\n(ملاحظة: بحث التطبيق ما لقى نتائج لهذه الرسالة.)"
    : note === "account_help"
      ? "\n(ملاحظة: السؤال عن الحساب أو الطلبات. أنت لا ترى أي بيانات للمستخدم؛ اشرح فقط أين يجد ذلك في التطبيق.)"
      : "";
  return [{ role: "system", content: chatSystem(role) }, ...hist, { role: "user", content: q + extra }];
}

export function buildDescribe(body: any): unknown[] | null {
  const p = (body && body.product) || {};
  const name = scrub(p.name, 100);
  if (name.length < 2) return null;
  const lines = [
    "اسم المنتج: " + name,
    p.category ? "القسم: " + scrub(p.category, 60) : "",
    p.unit ? "وحدة البيع: " + scrub(p.unit, 40) : "",
    p.brand ? "العلامة التجارية: " + scrub(p.brand, 60) : "",
    p.origin ? "بلد أو مكان الصنع: " + scrub(p.origin, 60) : "",
    p.shelf ? "مدة الصلاحية: " + scrub(p.shelf, 40) : "",
    p.current ? "وصف المورد الحالي (حسّنه ولا تضف معلومات جديدة): " + scrub(p.current, 400) : "",
  ].filter(Boolean);
  return [{ role: "system", content: DESCRIBE_SYSTEM }, { role: "user", content: lines.join("\n") }];
}

// ---------- المعالج ----------
export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail(405, "method");

  const supaUrl = env("SUPABASE_URL");
  const apikey = env("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "";
  const auth = req.headers.get("Authorization") || "";
  if (!supaUrl || !apikey || !/^Bearer\s+\S+/.test(auth)) return fail(401, "unauthorized");

  let body: any;
  try {
    body = await req.json();
  } catch (_e) {
    return fail(400, "bad_request");
  }
  const task = body && body.task;

  const uid = await getUser(supaUrl, apikey, auth);
  if (!uid) return fail(401, "unauthorized");

  if (task === "ping") return json(200, { ok: true, ready: providers().length > 0 });
  if (task !== "chat" && task !== "describe") return fail(400, "bad_request");
  if (!providers().length) return fail(503, "not_ready");

  const messages = task === "chat" ? buildChat(body) : buildDescribe(body);
  if (!messages) return fail(400, "bad_request");

  const used = await takeQuota(supaUrl, apikey, auth, task);
  if (used === null) return fail(503, "not_ready");
  if (used > LIMITS[task]) return json(429, { ok: false, error: "rate_limited", limit: LIMITS[task] });

  const out = await run(messages, task === "chat" ? 450 : 220);
  if (!out) return fail(502, "upstream");
  const text = cleanOut(out.text, task === "chat" ? 1400 : 600);
  return json(200, { ok: true, text, left: Math.max(0, LIMITS[task] - used) });
}

if (typeof Deno !== "undefined" && typeof Deno.serve === "function" && !(globalThis as any).__MW_TEST__) {
  Deno.serve(handle);
}
