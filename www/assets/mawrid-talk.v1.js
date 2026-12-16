/* MAWRID chat phase 2 v1 (المرحلة 2: الدردشة)
 * 1) "راسل المورد": a button on the supplier page and the product page that opens a
 *    chat with the supplier before any order (logged-in buyers only).
 * 2) Attachments: send images (PNG, JPEG, WEBP) and PDF files in chat, up to 5 files
 *    of 5 MB each. Files go to the private storage bucket "chat-attachments" and are
 *    shown through short-lived signed links (1 hour).
 * Needs docs/sql/phase2-chat.sql on the server. Before that SQL runs, the button stays
 * hidden and attachments keep the old "not available" behaviour.
 * Remove: delete this file, mawrid-talk.v1.css and their lines in index.html.
 */
(function () {
  "use strict";
  if (window.__mwTalk1) return;
  window.__mwTalk1 = 1;

  var BUCKET = "chat-attachments";
  var MARK = "mw-storage:" + BUCKET + "/";
  var TTL = 3600;                       /* signed link life, seconds */
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var OKM = /^(image\/(png|jpeg|webp)|application\/pdf)$/;
  var MAXF = 5 * 1024 * 1024;
  var OFF = { talk: false, att: false }; /* set when the server functions are missing */
  var SIGNED = {};                      /* path -> {u: url, t: expiry ms} */

  function db() { return (typeof MadadDB !== "undefined" && MadadDB && MadadDB.ready) ? MadadDB : null; }
  function store() { try { return (typeof supa !== "undefined" && supa && supa.storage) ? supa.storage.from(BUCKET) : null; } catch (e) { return null; } }
  function me() { try { return (typeof user !== "undefined" && user) || null; } catch (e) { return null; } }
  function missing(e) {
    var c = e && (e.code || ""), m = String(e && (e.message || "") || "");
    return c === "PGRST202" || c === "42883" || /could not find the function|does not exist/i.test(m);
  }
  function say(msg, kind) { try { if (typeof toast === "function") toast(msg, kind || ""); } catch (e) {} }
  function err(msg, code, cause) { return Object.assign(new Error(msg), { code: code || "CHAT_ERROR", chat: true, cause: cause }); }

  /* ---------- server message errors in plain Arabic ---------- */
  var HINT = "اسأل عن السعر أو الكمية أو التوصيل قبل الطلب. يصل للمورد إشعار برسالتك.";
  var TXT = {
    invalid_mime: "نوع الملف غير مسموح. المسموح: صور PNG أو JPG أو WEBP، أو ملف PDF.",
    invalid_size: "حجم الملف أكبر من 5 ميغابايت.",
    attachment_rate_limit: "أرسلت ملفات كثيرة في وقت قصير. حاول بعد قليل.",
    message_rate_limit: "أرسلت رسائل كثيرة في وقت قصير. حاول بعد دقيقة.",
    attachment_not_ready: "الملف لم يكتمل رفعه. احذفه وأرفقه مرة أخرى.",
    conversation_read_only: "هذه المحادثة مغلقة ولا يمكن الإرسال فيها.",
    inquiry_rate_limit: "بدأت محادثات كثيرة اليوم. حاول غدًا.",
    supplier_not_available: "هذا المورد غير متاح للمراسلة الآن.",
    buyer_required: "المراسلة من حساب مشتري فقط."
  };
  function plain(e) {
    var m = String(e && (e.message || "") || "");
    for (var k in TXT) if (m.indexOf(k) !== -1) return TXT[k];
    return "";
  }

  /* ---------- signed links for files ---------- */
  function pathOf(u) { u = String(u || ""); return u.indexOf(MARK) === 0 ? u.slice(MARK.length) : ""; }
  function signAll(paths) {
    var now = Date.now(), need = [];
    paths.forEach(function (p) { var s = SIGNED[p]; if ((!s || s.t < now + 60000) && need.indexOf(p) === -1) need.push(p); });
    var st = store();
    if (!need.length || !st || typeof st.createSignedUrls !== "function") return Promise.resolve();
    return Promise.resolve(st.createSignedUrls(need, TTL)).then(function (r) {
      var rows = (r && r.data) || [];
      rows.forEach(function (x) {
        var u = x && (x.signedUrl || x.signedURL);
        if (x && x.path && u && !x.error) SIGNED[x.path] = { u: u, t: Date.now() + TTL * 1000 };
      });
    }).catch(function () {});
  }
  function fixMessages(list) {
    var ps = [];
    (list || []).forEach(function (m) {
      (m && m.attachments || []).forEach(function (a) { var p = pathOf(a && a.url); if (p) ps.push(p); });
    });
    if (!ps.length) return Promise.resolve(list);
    return signAll(ps).then(function () {
      list.forEach(function (m) {
        (m && m.attachments || []).forEach(function (a) {
          var p = pathOf(a.url);
          if (!p) return;
          var s = SIGNED[p];
          a.url = s ? s.u : "";
          if (!a.thumbUrl || pathOf(a.thumbUrl)) a.thumbUrl = s ? s.u : "";
        });
      });
      return list;
    });
  }

  /* ---------- adapter: attachments ---------- */
  function patch(A) {
    if (!A || A.__mwTalk) return false;
    A.__mwTalk = 1;
    var oList = A.listConversations, oOne = A.getConversation;
    if (typeof oList === "function") {
      A.listConversations = function () {
        return Promise.resolve(oList.apply(A, arguments)).then(function (r) { note(r && r.items); return r; });
      };
    }
    if (typeof oOne === "function") {
      A.getConversation = function () {
        return Promise.resolve(oOne.apply(A, arguments)).then(function (c) { note(c ? [c] : []); return c; });
      };
    }
    var oSend = A.sendMessage, oGet = A.getMessages, oAfter = A.getMessagesAfter, oUp = A.uploadAttachment;
    var cls = typeof A._cls === "function" ? A._cls : function (e) { return e; };
    var sha = typeof A._sha256 === "function" ? A._sha256 : null;

    A.getMessages = function () {
      return oGet.apply(A, arguments).then(function (r) { return r && r.items ? fixMessages(r.items).then(function () { return r; }) : r; });
    };
    if (typeof oAfter === "function") {
      A.getMessagesAfter = function () {
        return oAfter.apply(A, arguments).then(function (r) { return r && r.items ? fixMessages(r.items).then(function () { return r; }) : r; });
      };
    }

    A.uploadAttachment = function (cid, file, opt) {
      var D = db(), st = store();
      if (OFF.att || !D || !st || !file) return oUp.apply(A, arguments);
      var mime = String(file.type || "").toLowerCase();
      if (!OKM.test(mime)) return Promise.reject(err(TXT.invalid_mime, "CHAT_UNSUPPORTED"));
      if (!(file.size > 0) || file.size > MAXF) return Promise.reject(err(TXT.invalid_size, "CHAT_UNSUPPORTED"));
      var prog = opt && typeof opt.onProgress === "function" ? opt.onProgress : function () {};
      prog(0.1);
      return Promise.resolve(D.rpc("chat_attachment_begin", {
        p_conversation_id: cid, p_mime: mime, p_size: file.size, p_name: String(file.name || "").slice(0, 120) || null
      })).catch(function (e) {
        if (missing(e)) { OFF.att = true; return oUp.call(A, cid, file, opt).then(function () { return null; }); }
        throw err(plain(e) || "تعذّر بدء رفع الملف.", cls(e, "chat_attachment_begin").code, e);
      }).then(function (b) {
        if (!b || !b.id || !b.object_path) throw err("تعذّر بدء رفع الملف.", "CHAT_BAD_RESPONSE");
        prog(0.3);
        return Promise.resolve(st.upload(b.object_path, file, { contentType: mime, upsert: false, cacheControl: "3600" })).then(function (r) {
          if (r && r.error) throw err("تعذّر رفع الملف. تأكد من الاتصال وحاول مرة أخرى.", "CHAT_NETWORK", r.error);
          prog(1);
          return { id: String(b.id), name: file.name || "", mime: mime, size: file.size };
        });
      });
    };

    A.sendMessage = function (cid, o) {
      o = o || {};
      var ids = (o.attachmentIds || []).filter(function (x) { return UUID.test(String(x)); });
      if (!ids.length || OFF.att || !db()) return oSend.apply(A, arguments);
      var body = String(o.text == null ? "" : o.text).trim();
      var key = "chat-att-v1\n" + cid + "\n" + body + "\n" + ids.join(",");
      var hash = sha ? sha(key) : key.length + ":" + ids.join("").slice(0, 100);
      return Promise.resolve(db().rpc("chat_send_attachment_message", {
        p_conversation_id: cid, p_client_id: o.clientId, p_attachment_ids: ids, p_body: body || null, p_payload_hash: hash
      })).catch(function (e) {
        throw err(plain(e) || "تعذّر إرسال الملف.", cls(e, "chat_send_attachment_message").code, e);
      }).then(function (r) {
        var x = r && r.message ? r.message : r;
        if (!x || !x.id) throw err("تعذّر إرسال الملف.", "CHAT_BAD_RESPONSE");
        var m = {
          id: String(x.id), seq: x.seq == null ? null : +x.seq, senderId: x.sender_id || null,
          clientId: x.client_id || o.clientId, kind: "attachment", mine: true, text: x.body || "",
          createdAt: x.created_at, readAt: null,
          attachments: (x.attachments || []).map(function (a) {
            return { id: a.id, name: a.name, mime: a.mime_type, size: a.size_bytes, url: a.url, thumbUrl: a.url };
          })
        };
        if (m.seq == null) delete m.seq;
        return fixMessages([m]).then(function () { return m; });
      });
    };
    return true;
  }

  function tryPatch() { return patch(window.MadadChatSBA); }

  /* ---------- inquiry conversations: right wording and look ---------- */
  var INQ = {};
  function note(items) {
    if (!items || !items.length) return;
    var hit = false;
    for (var i = 0; i < items.length; i++) {
      var c = items[i];
      if (c && c.id != null && (c.kind === "inquiry" || (c.orderId == null && c.order_id == null))) {
        if (!INQ[String(c.id)]) { INQ[String(c.id)] = 1; hit = true; }
      }
    }
    if (hit) sched();
  }
  function openId() {
    var m = /^#\/?chat\/([^/?#]+)/.exec(String(location.hash || ""));
    return m ? decodeURIComponent(m[1]) : "";
  }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function dressThread() {
    var id = openId();
    if (!id || !INQ[id]) return;
    var t = document.getElementById("mcThread") || document;
    var ctx = t.querySelector(".mc-ctx");
    if (ctx && !ctx.querySelector(".mw-inq-pill")) {
      ctx.classList.add("mw-inq-ctx");
      while (ctx.firstChild) ctx.removeChild(ctx.firstChild);
      ctx.appendChild(el("span", "mw-inq-pill", "استفسار قبل الطلب"));
      ctx.appendChild(el("span", "mw-inq-sub", "لا يوجد طلب بعد. اتفقا هنا ثم اطلب من التطبيق."));
    }
    var st = t.querySelector(".mc-msgs .mc-st");
    if (st && !st.querySelector(".mw-inq-chips")) {
      st.classList.add("mw-inq-empty");
      var p = st.querySelector("p");
      var b = st.querySelector("b");
      if (b) b.textContent = "ابدأ استفسارك";
      if (p) p.textContent = isBuyer() ? "اسأل المورد عن أي تفصيل قبل أن تطلب. يمكنك إرفاق صور أو ملف PDF." : "هذا المشتري يستفسر قبل الطلب. رقم هاتفه وعنوانه لا يظهران في الاستفسار.";
      if (isBuyer()) {
        var box = el("div", "mw-inq-chips");
        box.setAttribute("role", "group");
        box.setAttribute("aria-label", "أسئلة مقترحة");
        for (var i = 0; i < CHIPS.length; i++) box.appendChild(chip(CHIPS[i], i));
        st.appendChild(box);
      }
    }
  }
  var CHIPS = ["هل المنتج متوفر الآن؟", "كم السعر للكميات الكبيرة؟", "ما أقل كمية للطلب؟", "متى يمكن التوصيل، وكم تكلفته؟"];
  function chip(t, i) {
    var c = el("button", "mw-inq-chip", t);
    c.type = "button";
    c.style.animationDelay = (60 + i * 50) + "ms";
    c.addEventListener("click", function () {
      var ta = document.getElementById("mcTa");
      if (!ta) return;
      ta.value = t;
      try { ta.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
      ta.focus();
      try { ta.setSelectionRange(t.length, t.length); } catch (e) {}
    });
    return c;
  }
  function dressList() {
    var rows = document.querySelectorAll('a.mc-it[href^="#chat/"]');
    for (var i = 0; i < rows.length; i++) {
      var a = rows[i], id = decodeURIComponent(a.getAttribute("href").slice(6));
      if (!INQ[id] || a.querySelector(".mw-inq-tag")) continue;
      var r2 = a.querySelector(".mc-r2");
      if (r2) r2.appendChild(el("span", "mw-inq-tag", "استفسار"));
    }
    var st = document.querySelector(".mc-list .mc-st, .mc-pane-l .mc-st");
    if (st && isBuyer() && !OFF.talk && !st.classList.contains("mw-inq-empty")) {
      var p = st.querySelector("p"), b = st.querySelector("b");
      if (b && b.textContent === "لا توجد محادثات بعد" && p) {
        st.classList.add("mw-inq-empty");
        p.textContent = "اضغط «راسل المورد» في صفحة أي مورد أو منتج لتسأله قبل الطلب، أو راسله من داخل صفقة. ستظهر محادثاتك هنا.";
      }
    }
  }

  /* ---------- "راسل المورد" ---------- */
  var BUSY = false;
  function isBuyer() { var u = me(); return !!(u && u.role === "buyer"); }
  function supOf(id) {
    try {
      var s = typeof supPub === "function" ? supPub(id) : null;
      if (!s && typeof sup === "function") s = sup(id);
      return s && UUID.test(String(s.owner || "")) ? s : null;
    } catch (e) { return null; }
  }
  function startChat(btn, s) {
    if (BUSY) return;
    var D = db();
    if (!D) { say("الاتصال غير جاهز. حاول بعد لحظة.", "err"); return; }
    BUSY = true;
    btn.disabled = true;
    btn.classList.add("is-busy");
    btn.setAttribute("aria-busy", "true");
    label(btn, "جارٍ فتح المحادثة…");
    Promise.resolve(D.rpc("chat_start_inquiry", { p_supplier_id: s.owner })).then(function (r) {
      var id = r && (r.conversation_id || r.id);
      if (!UUID.test(String(id || ""))) throw new Error("bad response");
      location.hash = "chat/" + id;
    }).catch(function (e) {
      if (missing(e)) { OFF.talk = true; sweep(); say("المراسلة غير مفعّلة بعد.", "err"); return; }
      say(plain(e) || "تعذّر فتح المحادثة. حاول مرة أخرى.", "err");
    }).then(function () {
      BUSY = false;
      if (btn.isConnected) {
        btn.disabled = false;
        btn.classList.remove("is-busy");
        btn.removeAttribute("aria-busy");
        label(btn, "راسل المورد");
      }
    });
  }
  function label(b, t) {
    var el = b.querySelector(".mw-talk-t");
    if (el) el.textContent = t; else b.textContent = t;
  }
  function makeBtn(s, cls) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "btn o mw-talk " + cls;
    b.setAttribute("data-mw-talk", String(s.id));
    var ic = document.createElement("span");
    ic.className = "mw-talk-ic";
    ic.setAttribute("aria-hidden", "true");
    var tx = document.createElement("span");
    tx.className = "mw-talk-t";
    tx.textContent = "راسل المورد";
    b.appendChild(ic);
    b.appendChild(tx);
    b.setAttribute("aria-label", "راسل المورد " + (s.n || ""));
    b.addEventListener("click", function () { startChat(b, s); });
    return b;
  }
  function sweep() {
    var old = document.querySelectorAll("[data-mw-talk],[data-mw-talk-hint]");
    for (var i = 0; i < old.length; i++) old[i].remove();
  }
  function routeSup() {
    var h = String(location.hash || "").replace(/^#\/?/, "");
    var m = /^supplier\/([^/?#]+)/.exec(h);
    if (m) return { s: supOf(decodeURIComponent(m[1])), where: "sup" };
    m = /^product\/([^/?#]+)/.exec(h);
    if (m) {
      try {
        var p = typeof prodPub === "function" ? prodPub(decodeURIComponent(m[1])) : null;
        if (!p && typeof prod === "function") p = prod(decodeURIComponent(m[1]));
        return { s: p ? supOf(p.s) : null, where: "prod" };
      } catch (e) { return { s: null, where: "prod" }; }
    }
    return { s: null, where: "" };
  }
  function addButtons() {
    if (OFF.talk || !isBuyer()) { sweep(); return; }
    var r = routeSup(), s = r.s, u = me();
    if (!s || (u && String(u.id) === String(s.owner))) { sweep(); return; }
    var anchor = r.where === "sup" ? document.querySelector(".spf-cta") : r.where === "prod" ? document.querySelector(".pdp-sup-b") : null;
    if (!anchor || !anchor.parentNode) return;
    var have = anchor.parentNode.querySelector("[data-mw-talk]");
    if (have && have.getAttribute("data-mw-talk") === String(s.id)) return;
    sweep();
    var b = makeBtn(s, r.where === "sup" ? "mw-talk-sup" : "mw-talk-pdp");
    anchor.parentNode.insertBefore(b, anchor.nextSibling);
    if (r.where === "sup") {
      var h = document.createElement("p");
      h.className = "mw-talk-hint";
      h.setAttribute("data-mw-talk-hint", "");
      h.textContent = HINT;
      b.parentNode.insertBefore(h, b.nextSibling);
    }
  }

  /* ---------- phone-number warning in inquiry chats ---------- */
  // لو زول كتب رقم تلفون في استفسار قبل الطلب، بنوريه تنبيه لطيف فوق خانة الكتابة إنو الطلب جوه التطبيق
  // أضمن. التنبيه بس: الرسالة ما بتتغير وما بتتمنع، وما بنرسل أي حاجة للخادم.
  var PH_DIG = /[\u0660-\u0669\u06F0-\u06F9]/g;
  var PH_RUN = /\+?\d[\d\s\-.()\u00A0\u200F\u200E]{6,}\d/g;
  var PH_WORD = /(رقمي|رقم\s*(ال)?(تلفون|تليفون|هاتف|جوال|موبايل|الواتس|واتس|واتساب)|تلفوني|تليفوني|جوالي|موبايلي|واتس|واتساب|whats\s*app|wa\.me|اتصل|اتصلي|كلمني|كلّمني|اضرب\s*لي|ضرب\s*لي|call\s*me)/i;
  function looksPhone(text) {
    var t = String(text || "").replace(PH_DIG, function (d) {
      var c = d.charCodeAt(0);
      return String(c >= 0x06F0 ? c - 0x06F0 : c - 0x0660);
    });
    if (/wa\.me\/\d|api\.whatsapp\.com|t\.me\//i.test(t)) return true;
    var word = PH_WORD.test(t);
    var m, runs = t.match(PH_RUN) || [];
    for (var i = 0; i < runs.length; i++) {
      m = runs[i];
      var d = m.replace(/\D/g, ""), plus = m.charAt(0) === "+";
      if (/^(00)?249[19]\d{8}$/.test(d)) return true;       // +249 9x / +249 1x
      if (/^0[19]\d{8}$/.test(d)) return true;               // 09xxxxxxxx / 01xxxxxxxx
      if ((plus || /^00/.test(d)) && d.replace(/^00/, "").length >= 9) return true; // أي رقم دولي
      if (word && d.length >= 8) return true;                 // «رقمي 912 345 678»
    }
    return false;
  }
  var PH_TITLE = "شكلك كتبت رقم تلفون";
  var PH_TEXT = "الاتفاق والطلب جوه مَوْرِد أضمن ليك: لو حصلت أي مشكلة بنقدر نساعدك، وكل التفاصيل بتكون محفوظة هنا. تقدر ترسل الرسالة عادي.";
  var phHidden = {};
  function phoneBox(cp) {
    var box = cp.querySelector(".mw-ph");
    if (box) return box;
    box = el("div", "mw-ph");
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.hidden = true;
    box.innerHTML = '<svg class="mw-ph-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v5c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6z"/><path d="M12 8v4M12 15.5v.5"/></svg><div class="mw-ph-t"><b></b><span></span></div><button type="button" class="mw-ph-x" aria-label="إخفاء التنبيه"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    box.querySelector("b").textContent = PH_TITLE;
    box.querySelector("span").textContent = PH_TEXT;
    box.querySelector(".mw-ph-x").addEventListener("click", function () {
      phHidden[openId()] = 1;
      box.hidden = true;
      box.classList.remove("is-on");
    });
    cp.insertBefore(box, cp.firstChild);
    return box;
  }
  function checkPhone() {
    var id = openId();
    var t = document.getElementById("mcThread") || document;
    var cp = t.querySelector(".mc-cp");
    var ta = document.getElementById("mcTa");
    if (!cp || !ta) return;
    var on = !!(id && INQ[id] && looksPhone(ta.value));
    if (!ta.value.trim()) delete phHidden[id];
    if (on && phHidden[id]) on = false;
    var box = cp.querySelector(".mw-ph");
    if (!on) { if (box && !box.hidden) { box.hidden = true; box.classList.remove("is-on"); } return; }
    box = phoneBox(cp);
    if (box.hidden) { box.hidden = false; void box.offsetWidth; box.classList.add("is-on"); }
  }
  var phT = 0;
  document.addEventListener("input", function (e) {
    if (!e.target || e.target.id !== "mcTa") return;
    clearTimeout(phT);
    phT = setTimeout(function () { try { checkPhone(); } catch (x) {} }, 180);
  }, true);

  function run() {
    tryPatch();
    try { addButtons(); } catch (e) {}
    try { dressThread(); dressList(); } catch (e) {}
    try { checkPhone(); } catch (e) {}
  }
  var q = false;
  function sched() { if (q) return; q = true; (window.requestAnimationFrame || setTimeout)(function () { q = false; run(); }); }
  function start() {
    run();
    window.addEventListener("hashchange", sched);
    try { new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  window.__mwTalk = { looksPhone: looksPhone, checkPhone: checkPhone, inq: INQ, patch: patch, fixMessages: fixMessages, signed: SIGNED, off: OFF, addButtons: addButtons };
})();
