/* MAWRID clarity fixes v1
 * 1) Buyer wallet: the big number is order value, not money held. Say so.
 * 2) RFQ "إرسال إلى": hide deleted users and test accounts from the supplier list.
 * 3) Account section strip: sticks under the header with a solid background,
 *    so it is never half hidden behind the see-through header.
 * Remove: delete this file, mawrid-clar.v1.css and their lines in index.html.
 */
(function () {
  "use strict";
  var W = window;

  /* ---------- 1) buyer wallet wording ---------- */
  var BUYER_SUB = "مدفوعاتك وحساب استلام المبالغ المستردة ونشاطك المالي في مكان واحد.";
  var HL_OLD = "قيمة الطلبات النشطة", HL_NEW = "قيمة طلباتك الجارية";
  var NOTE = "مجموع قيمة طلباتك التي لم تكتمل بعد، وليس رصيدًا لديك.";
  var SH_NEW = "تفاصيل طلباتك ومدفوعاتك";
  function txt(el) { return (el && el.textContent || "").trim(); }
  function fixWallet(root) {
    var w = root.querySelector ? root.querySelectorAll(".wlt-buyer") : [];
    for (var i = 0; i < w.length; i++) {
      var box = w[i];
      var p = box.querySelector(".wlt-h p");
      if (p && txt(p).indexOf("رصيدك") === 0) p.textContent = BUYER_SUB;
      var hl = box.querySelectorAll(".wc-hl");
      for (var j = 0; j < hl.length; j++) {
        var h = hl[j];
        if (txt(h) !== HL_OLD) continue;
        h.textContent = HL_NEW;
        var mid = h.closest(".wc-mid");
        if (mid) {
          mid.classList.add("mw-wc-ord");
          if (!mid.querySelector(".mw-wc-note")) {
            var n = document.createElement("p");
            n.className = "mw-wc-note";
            n.textContent = NOTE;
            mid.appendChild(n);
          }
        }
      }
      var sh = box.querySelectorAll(".wc-sh");
      for (var k = 0; k < sh.length; k++) {
        if (txt(sh[k]) === "تفاصيل الأرصدة") {
          sh[k].textContent = SH_NEW;
          var sum = sh[k].closest(".wc-sum");
          if (sum) sum.setAttribute("aria-label", SH_NEW);
        }
      }
    }
  }

  /* ---------- 2) RFQ supplier list ---------- */
  // Deleted accounts come back from the server with this placeholder name.
  // Test accounts are recognised by name only; the lasting fix is a flag on the server.
  var DELETED = /^(مستخدم محذوف|حساب محذوف|deleted user|deleted account)$/i;
  var TEST = /(^|[\s_.-])(push)?test(er|ing)?($|[\s_.-])|pushtest|تجربة|تجريبي/i;
  function okSup(s) {
    var nm = String(s && s.display_name || "").trim();
    if (!nm) return true;
    return !DELETED.test(nm) && !TEST.test(nm);
  }
  W.mwSupOk = okSup;
  function wrapRfq() {
    var orig = W.rfqSupHtml;
    if (typeof orig !== "function" || orig.__mw) return !!(orig && orig.__mw);
    var f = function (msg) {
      try {
        /* RFQ_SUPS is a top-level `let` in app.js, shared with this script */
        if (!msg && Array.isArray(RFQ_SUPS)) {
          var keep = RFQ_SUPS.filter(okSup);
          if (keep.length !== RFQ_SUPS.length) RFQ_SUPS = keep;
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
    f.__mw = true;
    W.rfqSupHtml = f;
    return true;
  }

  /* ---------- 3) sticky section strip ---------- */
  function hdrH() {
    var h = document.querySelector("header");
    if (!h) return 0;
    var cs = getComputedStyle(h);
    if (cs.position !== "sticky" && cs.position !== "fixed") return 0;
    return Math.round(h.getBoundingClientRect().height) || 0;
  }
  function fixStrip(root) {
    var s = root.querySelectorAll ? root.querySelectorAll(".stb[aria-label='أقسام المزيد']") : [];
    if (!s.length) return;
    document.documentElement.style.setProperty("--mw-hdr-h", hdrH() + "px");
    for (var i = 0; i < s.length; i++) s[i].classList.add("mw-stb-st");
  }

  /* ---------- run ---------- */
  function run() { try { fixWallet(document); } catch (e) {} try { fixStrip(document); } catch (e) {} }
  var q = false;
  function sched() { if (q) return; q = true; (W.requestAnimationFrame || setTimeout)(function () { q = false; run(); }); }
  function start() {
    if (!wrapRfq()) { var n = 0, t = setInterval(function () { if (wrapRfq() || ++n > 40) clearInterval(t); }, 250); }
    run();
    try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    W.addEventListener("resize", function () { document.documentElement.style.setProperty("--mw-hdr-h", hdrH() + "px"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  W.__mwClar = { fixWallet: fixWallet, fixStrip: fixStrip, okSup: okSup, wrapRfq: wrapRfq };
})();
