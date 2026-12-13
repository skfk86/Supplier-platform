/* MAWRID order details polish v1 (design only).
 * Changes words and layout on #order/<n>. Buttons call the same app functions as before.
 * Remove: delete this file, mawrid-od.v1.css and their lines in index.html. */
(function () {
  "use strict";
  var SVG_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>';
  var SVG_CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var SVG_RE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>';

  /* what the app writes, and what the buyer should read instead */
  var STATES = [
    { re: /رفض المورد/, t: "رفض المورد هذا الطلب", p: "لن يُجهَّز هذا الطلب ولن يُسلَّم.", ic: SVG_X },
    { re: /انتهت مهلة 12 ساعة|انتهاء مهلة الدفع/, t: "أُلغي الطلب لأن الدفع لم يُؤكَّد", p: "مرت 12 ساعة دون تأكيد سداد المبلغ، فأُغلق الطلب.", ic: SVG_CLOCK, pay: true },
    { re: /انتهت مهلة/, t: "انتهت مهلة رد المورد", p: "لم يرد المورد في الوقت المحدد، فأُغلق الطلب.", ic: SVG_CLOCK },
    { re: /أُلغي/, t: "أُلغي هذا الطلب", p: "أُغلق الطلب ولن يُجهَّز أو يُسلَّم.", ic: SVG_X }
  ];

  function onOrder() { return /^#\/?order\/[^/]+/.test(String(location.hash || "")); }
  function role() { try { return typeof user !== "undefined" && user ? user.role : ""; } catch (e) { return ""; } }
  function txt(el) { return (el && el.textContent || "").replace(/\s+/g, " ").trim(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function amount(span) {
    if (!span || span.querySelector(".mw-od-amt")) return;
    var m = /^(.*\d)\s*ج\.س$/.exec(txt(span));
    if (!m) return;
    span.innerHTML = '<b class="mw-od-amt"><bdi>' + esc(m[1]) + "</bdi><small>ج.س</small></b>";
  }
  function totals(root) {
    var rows = root.querySelectorAll(".od2-hero .od-tots .tot, .od2-hero .od-tots .row");
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], s = r.children;
      if (s.length < 2) continue;
      var lab = s[0];
      if (!lab.classList.contains("mw-od-tl")) {
        var m = /^(.+?)\s*\((.+)\)$/.exec(txt(lab));
        lab.classList.add("mw-od-tl");
        if (m) lab.innerHTML = esc(m[1]) + "<small>" + esc(m[2]) + "</small>";
        lab.removeAttribute("style");
      }
      amount(s[s.length - 1]);
    }
    var hero = root.querySelector(".od2-hero");
    if (hero) hero.classList.toggle("mw-od-bad", !!hero.querySelector(".od2-st .pill.bad"));
  }

  function states(root) {
    if (role() !== "buyer") return;
    var fu = root.querySelector("#od-s-fu");
    if (!fu) return;
    var blocks = fu.querySelectorAll(".od-fs"), made = 0, multi = blocks.length > 1;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.querySelector(".mw-od-state")) { made++; continue; }
      var why = b.querySelectorAll(".od-why");
      if (!why.length) continue;
      var all = "";
      for (var k = 0; k < why.length; k++) all += " " + txt(why[k]);
      var st = null;
      for (var j = 0; j < STATES.length; j++) if (STATES[j].re.test(all)) { st = STATES[j]; break; }
      if (!st) continue;
      var box = document.createElement("div");
      box.className = "mw-od-state" + (st.pay ? " wait" : "");
      box.setAttribute("role", "status");
      box.innerHTML = '<span class="ic">' + st.ic + '</span><div><b></b><p></p></div>';
      box.querySelector("b").textContent = multi ? st.t.replace("هذا الطلب", "طلبك") : st.t;
      box.querySelector("p").textContent = st.p;
      for (k = 0; k < why.length; k++) why[k].hidden = true;
      var gh = b.querySelector(".od-gh");
      if (gh && gh.nextSibling) b.insertBefore(box, gh.nextSibling); else b.appendChild(box);
      made++;
    }
    var none = fu.querySelector(".od-none");
    if (none && made) none.classList.add("mw-od-hide");
    var re = fu.querySelector('.cta .btn[onclick^="reorder("]');
    if (re && !re.classList.contains("mw-od-re")) {
      re.classList.add("mw-od-re");
      re.innerHTML = SVG_RE + "<span>" + esc(txt(re)) + "</span>";
      var h = document.createElement("p");
      h.className = "mw-od-rehint";
      h.textContent = "تُضاف المنتجات نفسها إلى سلتك، فتراجعها قبل إرسال طلب جديد.";
      re.parentNode.parentNode.insertBefore(h, re.parentNode.nextSibling);
    }
  }

  var IO = null, NAV = null;
  function tabs(root) {
    var nav = root.querySelector(".od2-jn");
    if (!nav) return;
    nav.classList.add("mw-od-jn");
    if (nav === NAV) return;
    NAV = nav;
    if (IO) { try { IO.disconnect(); } catch (e) {} IO = null; }
    var btns = nav.querySelectorAll("button"), map = {};
    for (var i = 0; i < btns.length; i++) {
      var m = /odJump\('([^']+)'\)/.exec(btns[i].getAttribute("onclick") || "");
      if (m) map[m[1]] = btns[i];
      btns[i].addEventListener("click", function () { mark(this); });
    }
    function mark(b) {
      for (var j = 0; j < btns.length; j++) btns[j].setAttribute("aria-current", btns[j] === b ? "true" : "false");
    }
    if (btns[0]) mark(btns[0]);
    if (!("IntersectionObserver" in window)) return;
    IO = new IntersectionObserver(function (es) {
      var best = null;
      for (var j = 0; j < es.length; j++) if (es[j].isIntersecting && (!best || es[j].boundingClientRect.top < best.boundingClientRect.top)) best = es[j];
      if (best && map[best.target.id]) mark(map[best.target.id]);
    }, { rootMargin: "-30% 0px -60% 0px" });
    for (var id in map) { var sec = document.getElementById(id); if (sec) IO.observe(sec); }
  }

  function run() {
    if (!onOrder()) { if (IO) { try { IO.disconnect(); } catch (e) {} IO = null; NAV = null; } return; }
    var root = document.querySelector(".wrap.od");
    if (!root) return;
    try { totals(root); } catch (e) {}
    try { states(root); } catch (e) {}
    try { tabs(root); } catch (e) {}
  }
  var q = false;
  function sched() { if (q) return; q = true; (window.requestAnimationFrame || setTimeout)(function () { q = false; run(); }); }
  function start() {
    run();
    window.addEventListener("hashchange", sched);
    try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.__mwOd = { run: run };
})();
