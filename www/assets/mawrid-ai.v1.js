/* MAWRID — المساعد الذكي عبر Groq (من خلال دالة ai-gateway في Supabase)
   A1: مساعد التاجر يجاوب بالذكاء لما البحث المحلي ما يلقى نتيجة أو ما يفهم السؤال.
   A2: زر «اكتب الوصف» في نماذج المنتج (إضافة وتعديل).
   - التطبيق ما فيه أي مفتاح. الطلب يمشي بجلسة المستخدم نفسه.
   - ما بنرسل بيانات شخصية: الأرقام الطويلة والبريد بتتشال قبل الإرسال، وهنا وفي الدالة.
   - لو الدالة لسه ما اتنشرت أو المفتاح ما اتضاف، الميزة بتختفي بهدوء والتطبيق يشتغل زي قبل. */
(function () {
  "use strict";
  if (window.mwAI) return;

  var FN = "ai-gateway";
  var PROBE_TTL = 10 * 60 * 1000;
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
    hint: "الوصف المقترح يعتمد على البيانات التي كتبتها فقط. راجعه قبل الحفظ."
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
    if (probe.ready !== null && now - probe.at < PROBE_TTL) return Promise.resolve(probe.ready);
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

  /* ---------- A1: مساعد التاجر ---------- */
  var ASK_KIND = "تبحث عن منتج أم عن مورد؟ اكتب اسمه.";
  // رد المساعد المحلي حين يظن السؤال عن الحسابات أو الطلبات (مثل «كيف أوثق حسابي»).
  // الذكاء لا يرى أي بيانات، فيشرح مكان الخدمة في التطبيق فقط.
  var PRIV = /^لا أستطيع عرض الطلبات أو الحسابات/;
  var AI_DOWN = /^ما قدرت أجهز إجابة/;
  var tagNext = 0;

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
        var r = await local.respond(message, ctx);
        var why = needsAI(r, ctx);
        if (!why) return r;
        if (!(await ready())) return r;
        var d = await call({ task: "chat", role: role(), message: scrub(message, 500), history: history(ctx), note: why });
        if (d.ok && d.text) { tagNext++; return { text: d.text }; }
        if (d.error === "rate_limited") return { text: (r && r.text ? r.text + "\n\n" : "") + T.limit }; // نتيجة فاضية، فالنص يكفي
        if (d.error === "not_ready") markOff();
        return r;
      }
    });
    if (typeof M.on === "function") {
      M.on("message", function (m) {
        if (!tagNext || !m || m.role !== "assistant") return;
        tagNext--;
        setTimeout(function () {
          var list = document.querySelectorAll(".mdai-body .mdai-m--bot");
          var w = list[list.length - 1];
          if (!w || w.classList.contains("mw-ai-a")) return;
          w.classList.add("mw-ai-a");
          var b = document.createElement("div");
          b.className = "mw-ai-tag";
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg><span></span>';
          b.lastChild.textContent = T.badge;
          w.insertBefore(b, w.firstChild);
        }, 0);
      });
    }
    M.__mwAI = true;
    return true;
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
    if (wrapEngine() || ++tries > 40) return;
    setTimeout(waitEngine, 250);
  })();

  var mo = new MutationObserver(function () { clearTimeout(mo.__t); mo.__t = setTimeout(attach, 60); });
  function start() {
    attach();
    mo.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();

  window.mwAI = { call: call, ready: ready, scrub: scrub, needsAI: needsAI, _probe: probe };
})();
