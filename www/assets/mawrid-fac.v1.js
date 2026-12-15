/* MAWRID: القائمة الجانبية بدون تكرار، وإبراز اعتماد المصنع (15 ديسمبر 2026)
   F1 القائمة الجانبية (المورد): بطاقة "اعتماد المصنع" بارزة تحت بطاقة الحساب، فيها حالة الطلب.
   F2 حذف المكرر والمشتت من القائمة:
      - المورد: "المحادثات" (موجودة في الشريط السفلي باسم الرسائل)، و"المحفظة" و"اعتماد المصنع"
        من صفحة "حسابي" (المحفظة في الشريط السفلي، واعتماد المصنع صار بطاقة بارزة).
      - الكل: بطاقة "قريبًا" في آخر القائمة.
   F3 صفحة اعتماد المصنع: رأس كبير فيه المزايا ومراحل الطلب الأربع، والمرحلة الحالية مميزة.
   F4 صفحة "المزيد" في لوحة المورد: اعتماد المصنع أول عنصر وبشكل مميز.
   لا يغيّر أي بيانات. */
(function(){
  "use strict";
  function log(w,e){try{console.warn("[mawrid-fac] "+w,e)}catch(_){}}
  function R(){return location.hash.slice(1)||"home"}
  function U(){try{return user}catch(e){return null}}
  function sup(){var u=U();return!!(u&&u.role==="supplier")}
  var FIC='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 21V10l5 3V10l5 3V7l8 4v10z"/><path d="M7 17h2M12 17h2M17 17h1"/><path d="M17 7V3h3v5.5"/></svg>';
  var CHK='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
  var CHEV='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6"/></svg>';

  /* حالة الطلب من البيانات المحمّلة أصلًا في التطبيق (بدون أي طلب جديد للخادم) */
  function state(){
    try{if(VP&&VP.row&&VP.row.business_type==="factory")return"approved"}catch(e){}
    try{
      var d=FA&&FA.data;if(!d)return"";
      if(!d.exists)return"none";
      return String(d.status||"");
    }catch(e){return""}
  }
  var TXT={
    approved:["مصنع معتمد","نشاطك معتمد كمصنع في مَوْرِد.","ok"],
    under_review:["قيد المراجعة","أُرسل طلبك وتراجعه الإدارة الآن.","wait"],
    needs_completion:["يحتاج استكمالًا","راجع ملاحظة الإدارة وأكمل طلبك.","warn"],
    rejected:["مرفوض","عدّل المستندات وأعد إرسال الطلب.","bad"],
    draft:["لم يُرسل بعد","أكمل رفع المستندات وأرسل الطلب.","warn"],
    none:["","اعتمد نشاطك كمصنع واكسب ثقة التجار.",""],
    "":["","اعتمد نشاطك كمصنع واكسب ثقة التجار.",""]
  };

  /* ---------- F2: حذف المكرر من أقسام القائمة ---------- */
  if(typeof moreSections==="function"){
    var oSec=moreSections;
    moreSections=function(){
      var out=oSec.apply(this,arguments);
      try{
        var s=sup();
        out=out.filter(function(x){
          if(x&&x.card==="upcoming")return false;
          if(s&&x&&x.r&&x.r.length&&x.r.every(function(r){return r.h==="chat"}))return false;
          return true;
        });
      }catch(e){log("sections",e)}
      return out;
    };
  }

  /* ---------- F1 + F2: القائمة الجانبية ---------- */
  function hero(){
    var st=state(),t=TXT[st]||TXT[""];
    return'<button type="button" class="mw-fh mw-fh-'+(t[2]||"go")+'" onclick="moreClose(true);go(\'dash/factory\')">'
      +'<span class="mw-fh-ic">'+FIC+'</span>'
      +'<span class="mw-fh-tx"><b>اعتماد المصنع</b><small>'+t[1]+'</small></span>'
      +(t[0]?'<span class="mw-fh-st">'+(st==="approved"?CHK:"")+t[0]+'</span>':'<span class="mw-fh-go">ابدأ'+CHEV+'</span>')
      +'</button>';
  }
  function drawer(h){
    if(!sup())return h;
    var box=document.createElement("div");box.innerHTML=h;
    var acct=box.querySelector(".mw-acct-b");
    if(acct){
      ["dash/wallet","dash/factory"].forEach(function(k){
        var a=acct.querySelector('a.mb-row[href="#'+k+'"]');if(a)a.remove();
      });
      return box.innerHTML;
    }
    var body=box.querySelector(".mb-body");if(!body||body.querySelector(".mw-fh"))return h;
    var pf=body.querySelector(".mw-pf");
    var w=document.createElement("div");w.innerHTML=hero();var el=w.firstChild;
    if(pf)pf.insertAdjacentElement("afterend",el);else body.insertAdjacentElement("afterbegin",el);
    var i=0;Array.prototype.forEach.call(body.children,function(c){c.style.setProperty("--i",i++)});
    return box.innerHTML;
  }
  if(typeof moreHtml==="function"){
    var oHtml=moreHtml;
    moreHtml=function(){var h=oHtml.apply(this,arguments);try{return drawer(h)}catch(e){log("drawer",e);return h}};
  }

  /* ---------- F3: رأس صفحة اعتماد المصنع ---------- */
  var STEPS=[["start","بدء الطلب"],["docs","رفع المستندات"],["review","مراجعة الإدارة"],["ok","الاعتماد"]];
  function stepOf(st){return st==="approved"?3:st==="under_review"?2:(st==="draft"||st==="needs_completion"||st==="rejected")?1:0}
  function facPage(){
    if(!/^dash\/factory/.test(R()))return;
    var dc=document.getElementById("dc");if(!dc)return;
    var h2=dc.firstElementChild;
    if(!h2||h2.tagName!=="H2"||!/اعتماد المصنع/.test(h2.textContent||""))return;
    var st=state(),cur=stepOf(st),t=TXT[st]||TXT[""];
    var steps=STEPS.map(function(s,i){
      return'<li class="'+(i<cur||st==="approved"?"done":i===cur?"cur":"")+'"><i>'+(i<cur||st==="approved"?CHK:(i+1))+'</i><span>'+s[1]+'</span></li>';
    }).join("");
    var el=document.createElement("section");
    el.className="mw-fx mw-fx-"+(t[2]||"go");el.setAttribute("aria-labelledby","mw-fx-h");
    el.style.setProperty("--p",String(Math.min(cur,3)/3));
    el.innerHTML='<div class="mw-fx-top"><span class="mw-fx-ic">'+FIC+'</span><div><h2 id="mw-fx-h">اعتماد المصنع</h2><p>'
      +(st==="approved"?"نشاطك مصنع معتمد. الشارة ظاهرة للتجار في صفحتك.":"اعتمد نشاطك كمصنع ليشتري منك التجار بثقة أكبر.")+'</p></div></div>'
      +'<ul class="mw-fx-bn">'
      +'<li>'+CHK+'<span>شارة «مصنع معتمد من MAWRID» في صفحتك</span></li>'
      +'<li>'+CHK+'<span>ظهور نشاطك في دليل المصانع</span></li>'
      +'<li>'+CHK+'<span>يرى التجار نتيجة التحقق من مستنداتك، والملفات نفسها تبقى خاصة</span></li>'
      +'</ul>'
      +'<ol class="mw-fx-st" aria-label="مراحل الطلب">'+steps+'</ol>';
    h2.replaceWith(el);
  }

  /* ---------- F4: اعتماد المصنع أولًا في صفحة "المزيد" ---------- */
  function hub(){
    if(R()!=="dash/more")return;
    var b=document.querySelector('#nhub .sdh-lk[onclick*="dash/factory"]:not(.mw-fac-hl)');if(!b)return;
    b.classList.add("mw-fac-hl");
    var lt=b.querySelector(".sdh-lt");
    if(lt&&!lt.querySelector("small"))lt.insertAdjacentHTML("beforeend",'<small>'+(TXT[state()]||TXT[""])[1]+'</small>');
    if(b.parentNode)b.parentNode.insertBefore(b,b.parentNode.firstChild);
  }

  var tm=0;
  function run(){clearTimeout(tm);tm=setTimeout(function(){try{facPage()}catch(e){log("page",e)}try{hub()}catch(e){log("hub",e)}},30)}
  try{new MutationObserver(run).observe(document.body,{childList:true,subtree:true});addEventListener("hashchange",run)}catch(e){log("observer",e)}
  run();
})();
