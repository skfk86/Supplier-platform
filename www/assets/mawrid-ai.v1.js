/* MAWRID — المساعد الذكي عبر Groq (من خلال دالة ai-gateway في Supabase)
   A1: مساعد التاجر يجاوب بالذكاء لما البحث المحلي ما يلقى نتيجة أو ما يفهم السؤال.
   A2: زر «اكتب الوصف» في نماذج المنتج (إضافة وتعديل).
   A3: المساعد يحلل بيانات المستخدم نفسه: ملخص مبيعات المورد واقتراح الأسعار، مقارنة عروض منتج
       وتجهيز طلب تسعير للتاجر، وحالة الطلبات والفاضل على المستخدم. القراءة بصلاحيات المستخدم بس
       (دوال ai_ctx_* في قاعدة البيانات)، وطلب التسعير بيتعبأ والمستخدم يرسله بنفسه.
   - التطبيق ما فيه أي مفتاح. الطلب يمشي بجلسة المستخدم نفسه.
   - ما بنرسل بيانات شخصية: الأرقام الطويلة والبريد بتتشال قبل الإرسال، وهنا وفي الدالة.
   - لو الدالة لسه ما اتنشرت أو المفتاح ما اتضاف، الميزة بتختفي بهدوء والتطبيق يشتغل زي قبل. */
(function () {
  "use strict";
  if (window.mwAI) return;

  var FN = "ai-gateway";
  var PROBE_TTL = 10 * 60 * 1000;
  var PROBE_OFF_TTL = 60 * 1000;
  var probe = { at: 0, ready: null, p: null };

  var T = {
    badge: "إجابة من المساعد الذكي",
    limit: "وصلت للحد اليومي لاستخدام المساعد الذكي. حاول مرة أخرى غدًا.",
    off: "المساعد الذكي غير مفعّل بعد.",
    net: "تعذّر الوصول للمساعد الذكي. تحقق من الإنترنت وحاول مرة أخرى.",
    fail: "تعذّر إكمال الطلب الآن. حاول مرة أخرى بعد قليل.",
    needName: "اكتب اسم المنتج أولًا، عشان أكتب وصفًا مناسبًا.",
    write: "اكتب الوصف بالذكاء",
    improve: "حسّن الوصف بالذكاء",
    busy: "جارٍ الكتابة…",
    undo: "رجّع الوصف السابق",
    done: "كتبت الوصف. راجعه وعدّله قبل الحفظ.",
    hint: "الوصف المقترح يعتمد على البيانات التي كتبتها فقط. راجعه قبل الحفظ.",
    dataBadge: "من بياناتك في مَوْرِد",
    dataLimit: "وصلت للحد اليومي لأسئلة بياناتك. حاول مرة أخرى غدًا.",
    typing: "المساعد بيكتب…",
    cmpAsk: "اكتب اسم المنتج والكمية، مثل: «500 كجم سكر». بقارن ليك عروض الموردين الحقيقية في مَوْرِد وأقولك الأنسب.",
    dataOff: "قراءة بياناتك بالمساعد لسه ما اتفعّلت.",
    rfqOpen: "افتح طلب التسعير",
    rfqHint: "النموذج بيتعبأ بالمعلومات دي، وإنت تراجعه وترسله بنفسك.",
    rfqQty: "الكمية",
    rfqUnit: "الوحدة",
    rfqDate: "التسليم",
    chipsLabel: "أسئلة عن بياناتك"
  };

  function scrub(s, max) {
    return String(s == null ? "" : s)
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[بريد]")
      .replace(/\+?\d[\d\s-]{5,}\d/g, function (m) { return m.replace(/\D/g, "").length >= 7 ? "[رقم]" : m; })
      .replace(/[٠-٩]{7,}/g, "[رقم]")
      .replace(/\s+/g, " ").trim().slice(0, max);
  }

  function client() {
    try { return typeof supa !== "undefined" && supa && supa.functions ? supa : null; } catch (e) { return null; }
  }
  function loggedIn() {
    try { return typeof user !== "undefined" && !!user; } catch (e) { return false; }
  }
  function role() {
    try { return user && user.role === "supplier" ? "supplier" : "buyer"; } catch (e) { return "buyer"; }
  }
  function say(m) { try { if (typeof toast === "function") toast(m); } catch (e) {} }

  async function errCode(r) {
    var st = 0, code = "";
    try {
      var c = r.error && r.error.context;
      st = c && c.status || 0;
      if (c && typeof c.json === "function") { var j = await c.json(); code = j && j.error || ""; }
    } catch (e) {}
    if (code) return code;
    if (st === 404) return "not_ready";
    if (st === 429) return "rate_limited";
    if (st === 401) return "unauthorized";
    var m = String(r.error && r.error.message || "");
    if (/Failed to send a request|Failed to fetch|NetworkError|Load failed/i.test(m)) return "network";
    return "unknown";
  }

  async function call(body) {
    var sb = client();
    if (!sb || !loggedIn()) return { ok: false, error: "unauthorized" };
    try {
      var r = await sb.functions.invoke(FN, { body: body });
      if (r.error) return { ok: false, error: await errCode(r) };
      var d = r.data;
      if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = null; } }
      if (!d || d.ok !== true) return { ok: false, error: d && d.error || "unknown" };
      return d;
    } catch (e) {
      return { ok: false, error: "network" };
    }
  }

  /* هل المساعد الذكي جاهز؟ نسأل الدالة مرة كل 10 دقائق (ping ما بيستهلك من الحد ولا بيكلّم Groq). */
  function ready() {
    if (!client() || !loggedIn()) return Promise.resolve(false);
    var now = Date.now();
    // «جاهز» يتحفظ 10 دقائق، و«ما جاهز» دقيقة بس، عشان لو الدالة اتصلحت المساعد يلقطها بسرعة.
    if (probe.ready !== null && now - probe.at < (probe.ready ? PROBE_TTL : PROBE_OFF_TTL)) return Promise.resolve(probe.ready);
    if (probe.p) return probe.p;
    probe.p = call({ task: "ping" }).then(function (d) {
      probe.ready = !!(d && d.ok && d.ready);
      probe.at = Date.now();
      probe.p = null;
      document.documentElement.classList.toggle("mw-ai-on", probe.ready);
      return probe.ready;
    });
    return probe.p;
  }
  function markOff() { probe.ready = false; probe.at = Date.now(); document.documentElement.classList.remove("mw-ai-on"); }

  function errText(code) {
    if (code === "rate_limited") return T.limit;
    if (code === "not_ready") { markOff(); return T.off; }
    if (code === "network") return T.net;
    return T.fail;
  }

  /* ---------- A3: أسئلة البيانات ---------- */
  var DATA_OFF = false;
  var INTENTS = [
    ["rfq", /(جه?ّ?ز|جهزلي|اعمل|اعملي|أنشئ|انشئ|ابدأ|سوّي|سوي|اكتب)[^\n]{0,15}طلب\s*(عرض\s*)?(تسعير|أسعار|اسعار)/],
    ["compare", /(قارن|قارنلي|مقارنة)[^\n]{0,12}عروض|(أحسن|احسن|أفضل|افضل|أرخص|ارخص)\s+(عرض|العروض)/],
    ["sales", /مبيعاتي|مبيعات\s*(الشهر|الأسبوع|الاسبوع|اليوم)|(أكثر|اكثر)\s+(منتج|منتجات|المنتجات)[^\n]{0,15}(مبيع|بيع|بيتباع|يتباع|تباع|طلب)|اقترح\s*(لي\s*)?(سعر|أسعار|اسعار|تسعير)|كم\s+بعت|إيراداتي|ايراداتي|أرباحي|ارباحي/],
    ["pending", /(شنو|ايش|إيش|وش|ماذا|شو)\s+(الفاضل|المتبقي|المطلوب|الباقي)|(الفاضل|المطلوب|الباقي)\s+(عل(ي|يّ)|من(ي|ّي))|(شنو|ايش|إيش)\s+عل(ي|يّ)(?=\s|$|[؟?])/],
    ["orders", /وين\s+(طلبي|طلبيتي|الطلب|طلباتي)|حال(ة|ت)\s+(طلبي|الطلب|طلباتي|طلبيتي)|طلبي\s+(وصل|وين|اتأخر|متأخر)|(متى|متين)\s+(يوصل|بيصل)\s+طلبي|آخر\s+طلباتي|اخر\s+طلباتي|^طلباتي$/]
  ];
  function dataIntent(msg, ctx) {
    if (DATA_OFF || (ctx && ctx.source === "suggestion")) return "";
    var m = String(msg || "").trim();
    for (var i = 0; i < INTENTS.length; i++) if (INTENTS[i][1].test(m)) return INTENTS[i][0];
    return "";
  }

  var tagQ = [];
  var CMP_SUG = { recommend: 1, compare_prices: 1 };
  var CMP_WAIT = 10 * 60 * 1000;
  var cmpWait = null;

  async function askData(message, intent, ctx) {
    if (!(await ready())) return null;
    var d = await call({ task: "assist", intent: intent, role: role(), message: scrub(message, 500), history: history(ctx) });
    if (d.ok && d.text) {
      tagQ.push({ label: T.dataBadge, draft: d.rfq_draft || null });
      return { text: d.text };
    }
    if (d.error === "rate_limited") return { text: T.dataLimit };
    if (d.error === "data_not_ready") { DATA_OFF = true; document.documentElement.classList.remove("mw-ai-data"); return null; }
    if (d.error === "not_ready") markOff();
    return null;
  }

  function draftCard(dr) {
    var box = document.createElement("div");
    box.className = "mw-rfq";
    var h = document.createElement("div");
    h.className = "mw-rfq-h";
    h.textContent = dr.product_name;
    box.appendChild(h);
    var facts = [[T.rfqQty, dr.quantity != null ? Number(dr.quantity).toLocaleString("en-US") + (dr.unit ? " " + dr.unit : "") : ""], [T.rfqDate, dr.delivery_date || ""]];
    var ul = document.createElement("div");
    ul.className = "mw-rfq-f";
    facts.forEach(function (f) {
      if (!f[1]) return;
      var r = document.createElement("span");
      var b = document.createElement("b"); b.textContent = f[0];
      r.appendChild(b); r.appendChild(document.createTextNode(" " + f[1]));
      ul.appendChild(r);
    });
    if (ul.childNodes.length) box.appendChild(ul);
    if (dr.specifications) { var sp = document.createElement("div"); sp.className = "mw-rfq-s"; sp.textContent = dr.specifications; box.appendChild(sp); }
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mw-rfq-b";
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/></svg><span></span>';
    btn.lastChild.textContent = T.rfqOpen;
    btn.addEventListener("click", function () { openRfq(dr); });
    box.appendChild(btn);
    var hint = document.createElement("div");
    hint.className = "mw-rfq-n";
    hint.textContent = T.rfqHint;
    box.appendChild(hint);
    return box;
  }

  function openRfq(dr) {
    var go2 = window.rfqFor;
    if (typeof go2 !== "function") { say(T.fail); return; }
    try { if (window.MADAD_AI && window.MADAD_AI.minimize) window.MADAD_AI.minimize(); } catch (e) {}
    go2(dr.product_name, 0);
    var n = 0;
    (function fill() {
      var q = document.getElementById("rq"), s = document.getElementById("rs"), dd = document.getElementById("rd");
      if (!q) { if (++n < 30) setTimeout(fill, 100); return; }
      var set = function (el, v) { if (el && v && !el.value) { el.value = v; try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {} } };
      set(q, dr.quantity != null ? String(dr.quantity) : "");
      var spec = [dr.unit ? T.rfqUnit + ": " + dr.unit : "", dr.specifications || ""].filter(Boolean).join("\n");
      set(s, spec);
      if (dd && dr.delivery_date && dd.min && dr.delivery_date < dd.min) dr = Object.assign({}, dr, { delivery_date: "" });
      set(dd, dr.delivery_date || "");
      try { (q.value ? (s || q) : q).focus(); } catch (e) {}
    })();
  }

  var CHIPS = {
    supplier: [
      { t: "ملخص مبيعاتي هذا الشهر", send: 1 },
      { t: "أكثر منتجاتي مبيعًا", send: 1, q: "شنو أكثر منتجاتي مبيعًا؟" },
      { t: "اقترح أسعار لمنتجاتي", send: 1 },
      { t: "شنو الفاضل عليّ؟", send: 1 }
    ],
    buyer: [
      { t: "وين طلبي؟", send: 1 },
      { t: "شنو الفاضل عليّ؟", send: 1 },
      { t: "قارن عروض منتج", q: "قارن عروض " },
      { t: "جهّز طلب تسعير", q: "جهّز طلب تسعير " }
    ]
  };

  function chipsBar() {
    var foot = document.querySelector(".mdai-panel .mdai-foot");
    if (!foot) return;
    var r = role();
    var old = document.querySelector(".mw-dq");
    if (old && old.dataset.role === r) return;
    if (old) old.remove();
    var bar = document.createElement("div");
    bar.className = "mw-dq";
    bar.dataset.role = r;
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", T.chipsLabel);
    CHIPS[r].forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "mw-dq-c";
      b.style.setProperty("--i", i);
      b.textContent = c.t;
      b.addEventListener("click", function () {
        var inp = foot.querySelector(".mdai-in");
        if (!inp) return;
        inp.value = c.q || c.t;
        try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
        if (c.send) {
          if (typeof foot.requestSubmit === "function") foot.requestSubmit();
          else foot.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        } else {
          inp.focus();
          try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
        }
      });
      bar.appendChild(b);
    });
    foot.parentNode.insertBefore(bar, foot);
  }

  function syncData() {
    if (!document.querySelector(".mdai-panel .mdai-foot")) return;
    guardBusy();
    ready().then(function (ok) {
      document.documentElement.classList.toggle("mw-ai-data", ok && !DATA_OFF && loggedIn());
      if (ok && !DATA_OFF) chipsBar();
    });
  }

  /* ---------- A1: مساعد التاجر ---------- */
  var ASK_KIND = "تبحث عن منتج أم عن مورد؟ اكتب اسمه.";
  // رد المساعد المحلي حين يظن السؤال عن الحسابات أو الطلبات (مثل «كيف أوثق حسابي»).
  // الذكاء لا يرى أي بيانات، فيشرح مكان الخدمة في التطبيق فقط.
  var PRIV = /^لا أستطيع عرض الطلبات أو الحسابات/;
  var AI_DOWN = /^ما قدرت أجهز إجابة/;

  function needsAI(r, ctx) {
    if (ctx && ctx.source === "suggestion") return null;
    if (!r || typeof r !== "object") return null;
    if (r.text === ASK_KIND) return "unclear";
    if (r.text && PRIV.test(r.text)) return "account_help";
    // نسخة MADAD-ai فيها مساعد DeepSeek (دالة mawrid-ai). لو ما رد، Groq يكون الاحتياطي.
    if (r.text && AI_DOWN.test(r.text)) return "unclear";
    var res = r.result;
    if (res && res.status === "empty" && (!r.text || /^لم أجد نتائج مطابقة/.test(r.text))) return "no_results";
    return null;
  }

  function history(ctx) {
    var all = ctx && Array.isArray(ctx.history) ? ctx.history : [];
    var out = [];
    all.forEach(function (m) {
      if (!m || (m.role !== "user" && m.role !== "assistant")) return;
      if (m.meta && m.meta.welcome) return;
      out.push({ role: m.role, content: scrub(m.text, 500) });
    });
    if (out.length && out[out.length - 1].role === "user") out.pop(); // الرسالة الحالية بتترسل براها
    return out.slice(-6);
  }

  function wrapEngine() {
    var M = window.MADAD_AI;
    if (!M || !M.localEngine || typeof M.registerEngine !== "function" || M.__mwAI) return !!(M && M.__mwAI);
    var local = M.localEngine;
    M.registerEngine({
      respond: async function (message, ctx) {
        var stop = typingOn();
        try { return await respondInner(message, ctx); } finally { stop(); }
      }
    });
    async function respondInner(message, ctx) {
        // زرّا «ما أنسب مورد لي؟» و«قارن الأسعار» الجاهزين: لو أسئلة البيانات شغالة، نسأل عن المنتج
        // ونودّي الرد الجاي لمقارنة العروض الحقيقية بدل الحساب المحلي.
        var sug = ctx && ctx.source === "suggestion";
        if (sug) cmpWait = null;
        if (sug && CMP_SUG[ctx.intent] && !DATA_OFF && (await ready())) {
          cmpWait = { at: Date.now(), label: String(message || ""), intent: ctx.intent };
          return { text: T.cmpAsk };
        }
        if (cmpWait && !sug) {
          var cw = cmpWait;
          cmpWait = null;
          if (Date.now() - cw.at < CMP_WAIT && !dataIntent(message, ctx)) {
            var cr = await askData("قارن عروض " + String(message || "").trim(), "compare", ctx);
            if (cr) return cr;
            // ما اشتغل: نرجع لنفس مسار المساعد المحلي كأن الزر اتضغط هسي.
            await local.respond(cw.label, { source: "suggestion", intent: cw.intent, history: ctx && ctx.history });
            return local.respond(message, ctx);
          }
        }
        var intent = dataIntent(message, ctx);
        if (intent) {
          var dr = await askData(message, intent, ctx);
          if (dr) return dr;
        }
        var r = await local.respond(message, ctx);
        var why = needsAI(r, ctx);
        if (!why) return r;
        if (!(await ready())) return r;
        var d = await call({ task: "chat", role: role(), message: scrub(message, 500), history: history(ctx), note: why });
        if (d.ok && d.text) { tagQ.push({ label: T.badge, draft: null }); return { text: d.text }; }
        if (d.error === "rate_limited") return { text: (r && r.text ? r.text + "\n\n" : "") + T.limit }; // نتيجة فاضية، فالنص يكفي
        if (d.error === "not_ready") markOff();
        return r;
    }
    if (typeof M.on === "function") {
      M.on("message", function (m) {
        if (m && m.role === "assistant") setTimeout(showAnswer, 30);
        if (!tagQ.length || !m || m.role !== "assistant") return;
        var tg = tagQ.shift();
        setTimeout(function () {
          var list = document.querySelectorAll(".mdai-body .mdai-m--bot");
          var w = list[list.length - 1];
          if (!w || w.classList.contains("mw-ai-a")) return;
          w.classList.add("mw-ai-a");
          var b = document.createElement("div");
          b.className = "mw-ai-tag";
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg><span></span>';
          b.lastChild.textContent = tg.label;
          w.insertBefore(b, w.firstChild);
          if (tg.draft) w.appendChild(draftCard(tg.draft));
        }, 0);
      });
    }
    M.__mwAI = true;
    return true;
  }

  /* ---------- مؤشر الكتابة ---------- */
  // المساعد الأصلي ما عنده مؤشر انتظار. أثناء الرد بنعرض فقاعة نقاط، ونقفل الإرسال والأزرار
  // عشان الرسائل ما تتراكم. النقاط بتظهر بعد 250ms بس، عشان الردود المحلية السريعة ما ترمش.
  var busy = 0;
  function mdaiBody() { return document.querySelector("#mdai .mdai-body"); }
  function scrollEnd() { var b = mdaiBody(); if (b) b.scrollTop = b.scrollHeight; }
  function typingOn() {
    busy++;
    var root = document.getElementById("mdai");
    if (root) root.classList.add("mw-busy");
    var send = document.querySelector("#mdai .mdai-send");
    if (send) send.disabled = true;
    var el = null;
    var t = setTimeout(function () {
      var b = mdaiBody();
      if (!b) return;
      el = document.createElement("div");
      el.className = "mw-typing";
      el.setAttribute("role", "status");
      el.setAttribute("aria-label", T.typing);
      el.innerHTML = "<span></span><span></span><span></span>";
      b.appendChild(el);
      scrollEnd();
    }, 250);
    return function () {
      clearTimeout(t);
      if (el && el.parentNode) el.parentNode.removeChild(el);
      busy = Math.max(0, busy - 1);
      if (busy) return;
      if (root) root.classList.remove("mw-busy");
      var inp = document.querySelector("#mdai .mdai-in");
      if (send) send.disabled = !(inp && inp.value.trim());
    };
  }
  // الرد الطويل: نوريك أوله بدل آخره. القصير: ننزل لآخر المحادثة.
  function showAnswer() {
    var b = mdaiBody();
    if (!b) return;
    var list = b.querySelectorAll(".mdai-m--bot");
    var w = list[list.length - 1];
    if (!w) return;
    if (w.offsetHeight > b.clientHeight - 40) b.scrollTop += w.getBoundingClientRect().top - b.getBoundingClientRect().top - 8;
    else scrollEnd();
  }
  // أثناء الانتظار: Enter والإرسال والأزرار الجاهزة ما بتشتغل.
  function guardBusy() {
    var root = document.getElementById("mdai");
    if (!root || root.__mwGuard) return;
    root.__mwGuard = true;
    function stopIt(e) { e.preventDefault(); e.stopImmediatePropagation(); }
    root.addEventListener("submit", function (e) { if (busy) stopIt(e); }, true);
    root.addEventListener("keydown", function (e) { if (busy && e.key === "Enter" && !e.shiftKey && e.target && e.target.classList && e.target.classList.contains("mdai-in")) stopIt(e); }, true);
    root.addEventListener("click", function (e) {
      if (!busy) return;
      var c = e.target && e.target.closest && e.target.closest("button[data-intent], .mw-dq-c, .mdai-send");
      if (c) stopIt(e);
    }, true);
  }

  /* ---------- A2: زر «اكتب الوصف» ---------- */
  var FORMS = [
    { d: "a_d", n: "a_n", c: "a_c", u: "a_u", b: "a_b", o: "a_o", s: "a_s" },
    { d: "ep-d", n: "ep-n", c: "ep-c" },
    { d: "pa-d", n: "pa-n", c: "pa-c", u: "pa-u" }
  ];
  function $id(i) { return i ? document.getElementById(i) : null; }
  function val(i) {
    var e = $id(i);
    if (!e) return "";
    if (e.tagName === "SELECT") { var o = e.options[e.selectedIndex]; return o ? o.text : ""; }
    return e.value || "";
  }

  function setBusy(btn, on) {
    btn.disabled = on;
    btn.classList.toggle("is-busy", on);
    btn.setAttribute("aria-busy", on ? "true" : "false");
    btn.querySelector(".mw-aid-l").textContent = on ? T.busy : (btn.__ta.value.trim() ? T.improve : T.write);
  }

  async function describe(f, btn) {
    var ta = btn.__ta;
    var name = scrub(val(f.n), 100);
    if (name.length < 2) { say(T.needName); var ni = $id(f.n); if (ni) ni.focus(); return; }
    setBusy(btn, true);
    var d = await call({
      task: "describe",
      product: {
        name: name,
        category: scrub(val(f.c), 60),
        unit: scrub(val(f.u), 40),
        brand: scrub(val(f.b), 60),
        origin: scrub(val(f.o), 60),
        shelf: scrub(val(f.s), 40),
        current: scrub(ta.value, 400)
      }
    });
    setBusy(btn, false);
    if (!d.ok || !d.text) { say(errText(d.error)); if (d.error === "not_ready") hideAll(); return; }
    var prev = ta.value;
    ta.value = d.text;
    try { ta.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
    ta.classList.remove("mw-aid-fill"); void ta.offsetWidth; ta.classList.add("mw-aid-fill");
    btn.querySelector(".mw-aid-l").textContent = T.improve;
    say(T.done);
    var u = btn.parentNode.querySelector(".mw-aid-undo");
    if (u) {
      u.hidden = false;
      clearTimeout(u.__t);
      u.onclick = function () { ta.value = prev; u.hidden = true; ta.focus(); };
      u.__t = setTimeout(function () { u.hidden = true; }, 15000);
    }
  }

  function hideAll() {
    Array.prototype.forEach.call(document.querySelectorAll(".mw-aid"), function (x) { x.hidden = true; });
  }

  function attach() {
    FORMS.forEach(function (f) {
      var ta = $id(f.d);
      if (!ta || ta.dataset.mwAid) return;
      ta.dataset.mwAid = "1";
      var bar = document.createElement("div");
      bar.className = "mw-aid";
      bar.hidden = true;
      bar.innerHTML =
        '<button type="button" class="mw-aid-b"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg><span class="mw-aid-l"></span></button>' +
        '<button type="button" class="mw-aid-undo" hidden></button>' +
        '<div class="mw-aid-h"></div>';
      var btn = bar.querySelector(".mw-aid-b");
      btn.__ta = ta;
      btn.querySelector(".mw-aid-l").textContent = ta.value.trim() ? T.improve : T.write;
      bar.querySelector(".mw-aid-undo").textContent = T.undo;
      bar.querySelector(".mw-aid-h").textContent = T.hint;
      btn.addEventListener("click", function () { describe(f, btn); });
      ta.parentNode.insertBefore(bar, ta);
      ready().then(function (ok) { bar.hidden = !ok; });
    });
  }

  /* ---------- التشغيل ---------- */
  var tries = 0;
  (function waitEngine() {
    if (wrapEngine()) { syncData(); return; }
    if (++tries > 40) return;
    setTimeout(waitEngine, 250);
  })();

  var mo = new MutationObserver(function () { clearTimeout(mo.__t); mo.__t = setTimeout(function () { attach(); syncData(); }, 60); });
  function start() {
    attach();
    syncData();
    mo.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();

  window.mwAI = { call: call, ready: ready, scrub: scrub, needsAI: needsAI, dataIntent: dataIntent, openRfq: openRfq, _probe: probe };
})();
