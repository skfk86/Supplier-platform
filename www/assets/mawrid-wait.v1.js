/* [MAWRID-WAIT] كرت "جاري البحث عن مورد" للطلبات بانتظار رد المورد.
 * يغلّف bxCard: الطلبات في حالة awaiting_response تُعرض بكرت بحث متحرك،
 * وتفاصيل الطلب (المورد، المنتجات، القيمة، المحادثة، الإلغاء) تحت "عرض تفاصيل الطلب".
 * باقي الحالات بدون أي تغيير. للإزالة: احذف هذا الملف وسطره في index.html. */
(function () {
  "use strict";
  if (typeof bxCard !== "function") return;
  var orig = bxCard;
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  var STEPS = ["إرسال الطلب", "تأكيد المورد", "الفاتورة", "الدفع"];

  function dueLine(x) {
    try {
      if (!x || !x.ca || typeof P4_RESP_MS !== "number") return "";
      var d = +new Date(x.ca);
      if (!isFinite(d)) return "";
      var due = d + P4_RESP_MS;
      if (Date.now() >= due) return '<p class="mw-due mw-late" role="status">انتهت مهلة رد المورد، ويُحدَّث وضع الطلب تلقائيًا خلال دقيقة.</p>';
      var when = typeof p4MiDt === "function" ? p4MiDt(due) : "";
      return when ? '<p class="mw-due">مهلة رد المورد حتى <bdi>' + esc(when) + "</bdi></p>" : "";
    } catch (e) { return ""; }
  }

  function waitCard(I) {
    var o = I.o, sid = I.sid, x = I.x;
    var its = o.items.filter(function (i) { return itSup(i) == sid; });
    var tot = its.reduce(function (a, i) { return a + i.u * i.q; }, 0);
    var sp = sup(sid), nm = esc(sp ? sp.n : "مورد محذوف"), n = o.sh || o.n, key = o.n + "_" + sid;
    var parts = bxParts(p4BuyerSec1(o, sid, x));
    var chat = window.chatSecBtn ? window.chatSecBtn(o, sid) : "";
    var first = its[0];
    var sum = first ? esc(itName(first)) + " × " + esc(String(first.q)) + (its.length > 1 ? " و" + (its.length - 1) + " منتج آخر" : "") : "";
    var itLi = function (i) {
      return '<li class="so-it"><span class="so-in">' + esc(itName(i)) + '</span><span class="so-iq">الكمية: <b>' + esc(String(i.q)) + "</b></span></li>";
    };
    var steps = STEPS.map(function (l, k) {
      return '<li class="' + (k === 0 ? "done" : k === 1 ? "now" : "") + '"><i></i><span>' + l + "</span></li>";
    }).join("");
    var multi = Object.keys(o.st).length > 1 ? '<span class="so-d">ضمن طلب من ' + Object.keys(o.st).length + " موردين</span>" : "";
    var acts = parts.main.concat(chat ? [chat] : []).join("");
    return '<article class="panel so bx cc-new mw-wait">' +
      '<div class="so-h"><div class="so-t"><b>طلب #' + esc(String(n)) + '</b><span class="so-d">' + dt(o.t) + "</span>" + multi + "</div>" +
      '<div class="so-st"><span class="pill so-p mw-pill"><span class="mw-live"></span>جاري البحث</span>' + (o.rfq ? '<span class="pill">من عرض سعر</span>' : "") + "</div></div>" +
      '<div class="mw-body">' +
        '<div class="mw-radar" aria-hidden="true"><span class="mw-ring"></span><span class="mw-ring"></span><span class="mw-ring"></span><span class="mw-core">' + ICON + "</span></div>" +
        '<h3 class="mw-title" role="status">جاري البحث عن مورد<span class="mw-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></h3>' +
        '<p class="mw-sub">أرسلنا طلبك، وسننبّهك فور تأكيد المورد.</p>' +
        (sum ? '<p class="mw-sum">' + sum + "</p>" : "") +
        '<ol class="mw-steps">' + steps + "</ol>" +
        dueLine(x) +
      "</div>" +
      '<details class="mw-more"' + (BX_OPEN.has(key) ? " open" : "") + " ontoggle=\"bxT('" + key + "',this.open)\"><summary><span>عرض تفاصيل الطلب</span></summary>" +
        '<div class="mw-det">' +
          '<div class="mw-row"><span>المورد</span><b>' + nm + "</b></div>" +
          '<div class="mw-row mw-col"><span>المنتجات</span><ul class="so-its">' + its.map(itLi).join("") + "</ul></div>" +
          '<div class="mw-row"><span>قيمة المنتجات (قبل الفاتورة)</span><b>' + fmt(r2(tot)) + " ج.س</b></div>" +
          (acts ? '<div class="so-act mw-acts">' + acts + "</div>" : "") +
          '<div class="so-act mw-acts"><button type="button" class="btn o sm" onclick="go(\'order/' + o.n + '\')">التفاصيل والتتبع</button>' + parts.danger.join("") + "</div>" +
        "</div>" +
      "</details></article>";
  }

  bxCard = function (I) {
    try {
      if (I && I.x && I.ws === "awaiting_response" && I.c === "wsup") return waitCard(I);
    } catch (e) {
      try { console.warn("[MAWRID-WAIT]", e); } catch (_) {}
    }
    return orig(I);
  };
})();
