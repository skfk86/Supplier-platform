/* [MAWRID-CO] شاشة إتمام الطلب، تأكيد إرسال الطلب، القائمة الجانبية، وإخفاء سطر الحقوق (14 ديسمبر 2026).
   ملف إضافي فوق الحزم الجاهزة: لا يغيّر أي منطق بيانات ولا طريقة إنشاء الطلب، فقط العرض.
   الأقسام:
   K1 إتمام الطلب: ملخص السلة أعلى الخطوات، شريط تقدّم متحرك، انتقال ناعم بين الخطوات،
      سطر طمأنة تحت الخطوات، وإخفاء الشريط السفلي أثناء إتمام الطلب
   K2 زر "إرسال الطلب": حالة تحميل واضحة أثناء الإرسال
   K3 شاشة تأكيد بعد نجاح الطلب: علامة صح متحركة، "قيد المراجعة"، ومراحل الطلب الجاية
   K4 القائمة الجانبية: بطاقة حساب بدل الاسم المكرر، بطاقة ترحيب للزائر، ظهور متتابع للأقسام
   (سطر "© MAWRID — جميع الحقوق محفوظة" مخفي من ملف CSS)
   للإزالة: احذف الملفين وسطريهما في index.html. */
(function(){"use strict";
  var H=document.documentElement;
  function log(w,e){try{sbLog("warn","[MAWRID-CO] "+w,e)}catch(_){}}
  function en(){try{return!!(window.MADAD_I18N&&MADAD_I18N.lang==="en")}catch(e){return false}}
  function L(a,b){return en()?b:a}
  function R(){return(location.hash.slice(1)||"home").split("/")[0]}
  function N(x){return Number(x||0).toLocaleString("en-US",{maximumFractionDigits:0})}
  function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return"&#"+c.charCodeAt(0)+";"})}
  function U(){try{return user||null}catch(e){return null}}
  function svg(d,c){return'<svg class="'+(c||"")+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+d+"</svg>"}
  var IC={
    bag:'<path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    shield:'<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    chev:'<path d="M15 6l-6 6 6 6"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
  };

  /* عدد المنتجات بصيغة عربية سليمة */
  function items(n){
    if(en())return n+(n===1?" item":" items");
    if(n===1)return"منتج واحد";if(n===2)return"منتجان";
    if(n>=3&&n<=10)return n+" منتجات";return n+" منتجًا";
  }

  /* ---------- K1: إتمام الطلب ---------- */
  var lastStep=0;
  function ckSync(){
    var on=R()==="checkout";
    H.classList.toggle("mw-ck-on",on);
    if(!on){lastStep=0;return}
    var w=document.querySelector("#app > .wrap");
    if(!w||!w.querySelector(".stp"))return;
    w.classList.add("mw-ck");
    var sp=w.querySelectorAll(".stp .sp1"),step=1;
    for(var i=0;i<sp.length;i++)if(sp[i].classList.contains("cur"))step=i+1;
    if(w.getAttribute("data-step")!==String(step)){
      var p=(step-1)/Math.max(1,sp.length-1),p0=lastStep?(lastStep-1)/Math.max(1,sp.length-1):p;
      w.setAttribute("data-step",String(step));
      w.setAttribute("data-dir",lastStep&&step<lastStep?"b":"f");
      w.style.setProperty("--mw-p",String(p));
      w.style.setProperty("--mw-p0",String(p0));
      lastStep=step;
    }
    var stp=w.querySelector(".stp");
    stp.classList.add("mw-stp");
    if(!w.querySelector(".mw-ck-sum")){
      var n=0,t=0;
      try{n=cart.length}catch(e){}
      try{t=cartTotal()}catch(e){}
      if(n>0){
        var s=document.createElement("div");
        s.className="mw-ck-sum";
        s.innerHTML='<span class="mw-ck-sum-i">'+svg(IC.bag)+"<span>"+E(items(n))+'</span></span><span class="mw-ck-sum-t"><small>'+L("الإجمالي","Total")+"</small><b>"+N(t)+" "+L("ج.س","SDG")+"</b></span>";
        stp.parentNode.insertBefore(s,stp.nextSibling);
      }
    }
    if(step<3&&!w.querySelector(".mw-ck-trust")){
      var tr=document.createElement("p");
      tr.className="mw-ck-trust";
      tr.innerHTML=svg(IC.shield)+"<span>"+L("لن تدفع شيئًا الآن. تعليمات الدفع تظهر بعد أن يؤكد المورد طلبك.","You pay nothing now. Payment instructions appear after the supplier confirms your order.")+"</span>";
      w.appendChild(tr);
    }
  }
  try{
    var app=document.getElementById("app");
    if(app)new MutationObserver(function(){try{ckSync()}catch(e){log("ck",e)}}).observe(app,{childList:true});
    addEventListener("hashchange",function(){setTimeout(function(){try{ckSync()}catch(e){log("ck",e)}},0)});
    ckSync();
  }catch(e){log("ck init",e)}

  /* ---------- K3: شاشة التأكيد بعد إرسال الطلب ---------- */
  var prevFocus=null;
  function closeDone(then){
    var d=document.getElementById("mw-done");if(!d)return;
    d.classList.add("out");
    H.classList.remove("mw-done-on");
    removeEventListener("keydown",onKey);
    setTimeout(function(){if(d.parentNode)d.parentNode.removeChild(d);if(then)then();else if(prevFocus&&prevFocus.focus)try{prevFocus.focus({preventScroll:true})}catch(e){}},230);
  }
  function onKey(e){if(e.key==="Escape")closeDone()}
  function showDone(no){
    var old=document.getElementById("mw-done");if(old&&old.parentNode)old.parentNode.removeChild(old);
    prevFocus=document.activeElement;
    var burst="";for(var a=0;a<14;a++)burst+='<i style="--a:'+(a*360/14)+'deg;--d:'+(a%3)+'"></i>';
    var num=no!=null&&no!==""?'<b dir="ltr">#'+E(no)+"</b>":"";
    var steps=[
      ["done",L("إرسال الطلب","Order sent"),L("تم الآن","Just now")],
      ["now",L("مراجعة المورد","Supplier review"),L("جارٍ الآن","In progress")],
      ["",L("تعليمات الدفع","Payment instructions"),L("بعد تأكيد المورد","After the supplier confirms")],
      ["",L("التجهيز والتسليم","Preparation and delivery"),L("بعد الدفع","After payment")]
    ];
    var d=document.createElement("div");
    d.id="mw-done";d.className="mw-done";
    d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","mwd-h");
    d.innerHTML='<div class="mwd-card">'+
      '<div class="mwd-ck" aria-hidden="true"><div class="mwd-burst">'+burst+'</div><svg viewBox="0 0 64 64"><circle class="c" cx="32" cy="32" r="28"/><path class="k" d="M20 33l8 8 16-17"/></svg></div>'+
      '<h2 id="mwd-h" tabindex="-1">'+L("تم إرسال طلبك بنجاح","Your order was sent")+"</h2>"+
      '<span class="mwd-pill" role="status"><i></i>'+L("قيد المراجعة","Under review")+"</span>"+
      '<p class="mwd-tx">'+(en()
        ?"Your order "+num+" reached the supplier, who is now checking product availability and order details. We'll notify you as soon as it's confirmed."
        :"وصل طلبك "+(num?"رقم "+num+" ":"")+"إلى المورد، وهو يراجع الآن توفر المنتجات وتفاصيل الطلب. سنرسل لك إشعارًا فور تأكيده.")+"</p>"+
      '<ol class="mwd-tl">'+steps.map(function(s,i){return'<li class="'+s[0]+'" style="--i:'+i+'"><span class="mwd-d" aria-hidden="true"></span><span class="mwd-t"><b>'+s[1]+"</b><small>"+s[2]+"</small></span></li>"}).join("")+"</ol>"+
      '<div class="mwd-act"><button type="button" class="btn mwd-go">'+L("متابعة الطلب","Track order")+'</button><button type="button" class="btn o mwd-shop">'+L("مواصلة التسوق","Keep shopping")+"</button></div>"+
    "</div>";
    document.body.appendChild(d);
    H.classList.add("mw-done-on");
    d.querySelector(".mwd-go").onclick=function(){closeDone()};
    d.querySelector(".mwd-shop").onclick=function(){closeDone(function(){try{go("home")}catch(e){location.hash="home"}})};
    d.addEventListener("click",function(e){if(e.target===d)closeDone()});
    addEventListener("keydown",onKey);
    var h=d.querySelector("#mwd-h");if(h)try{h.focus({preventScroll:true})}catch(e){}
    try{if(navigator.vibrate)navigator.vibrate([18,70,28])}catch(e){}
  }
  window.mwOrderDone=showDone;

  /* ---------- K2: زر الإرسال + ربط شاشة التأكيد ---------- */
  try{
    if(typeof ckSubmit==="function"){
      var oSub=ckSubmit;
      ckSubmit=async function(){
        var h0=location.hash,b=document.querySelector('button[onclick="ckSubmit()"]'),lbl=b?b.innerHTML:null,busy=false;
        try{busy=!!CK_BUSY}catch(e){}
        if(b&&!busy){b.classList.add("mw-busy");b.setAttribute("aria-busy","true");b.innerHTML='<span class="mw-spin" aria-hidden="true"></span>'+L("جارٍ إرسال طلبك…","Sending your order…")}
        var r;
        try{r=await oSub.apply(this,arguments)}
        finally{
          var b2=document.querySelector('button[onclick="ckSubmit()"]');
          if(b2&&b2.classList.contains("mw-busy")){b2.classList.remove("mw-busy");b2.removeAttribute("aria-busy");if(lbl!=null)b2.innerHTML=lbl}
        }
        try{
          if(/^#checkout/.test(h0)){
            var m=/^#order\/([^\/?]+)/.exec(location.hash),empty=false;
            try{empty=!cart.length}catch(e){}
            if(m)showDone(decodeURIComponent(m[1]));
            else if(/^#account\/orders/.test(location.hash)&&empty)showDone(null);
          }
        }catch(e){log("done",e)}
        return r;
      };
    }
  }catch(e){log("submit",e)}

  /* ---------- K4: القائمة الجانبية ---------- */
  function initials(n){
    var p=String(n||"").trim().split(/\s+/).filter(Boolean);
    if(!p.length)return"";
    return(p[0].charAt(0)+(p.length>1?p[1].charAt(0):"")).toUpperCase();
  }
  function drawer(h){
    var t=document.createElement("div");t.innerHTML=h;
    var body=t.querySelector(".mb-body");if(!body)return h;
    if(t.querySelector(".mw-acct-h")){t.querySelector(".mb-body").classList.add("mw-dr-b");return t.innerHTML}
    var sub=t.querySelector(".mb-head .mb-sub");if(sub&&sub.parentNode)sub.parentNode.removeChild(sub);
    var u=U();
    if(u){
      var rl="";try{rl=ROLE[u.role]||""}catch(e){}
      var av="";try{var c=String(u.avatar||"").trim();if(/^(https:\/\/|data:image\/)/i.test(c))av='<img src="'+E(c)+'" alt="">'}catch(e){}
      if(!av)av=initials(u.name)?"<span>"+E(initials(u.name))+"</span>":svg(IC.user);
      var can=u.role!=="admin"&&typeof window.mwAcctOpen==="function";
      var card=document.createElement(can?"button":"div");
      if(can){card.type="button";card.setAttribute("onclick","mwAcctOpen()");card.setAttribute("aria-label",L("حسابي: ","My account: ")+(u.name||""))}
      card.className="mw-pf";
      card.innerHTML='<span class="mw-pf-av">'+av+'</span><span class="mw-pf-id"><b>'+E(u.name||"")+"</b>"+(rl?'<small>'+E(rl)+"</small>":"")+"</span>"+(can?'<span class="mw-pf-go">'+L("حسابي","Account")+svg(IC.chev)+"</span>":"");
      var old=t.querySelector(".mb-user");
      if(old&&old.parentNode)old.parentNode.replaceChild(card,old);else body.insertBefore(card,body.firstChild);
      if(can){
        var row=t.querySelector(".mw-acct-row");
        if(row){var sec=row.closest(".mb-sec");row.parentNode.removeChild(row);if(sec&&!sec.querySelector(".mb-row")&&sec.parentNode)sec.parentNode.removeChild(sec)}
      }
    }else{
      var secs=t.querySelectorAll(".mb-sec");
      for(var i=0;i<secs.length;i++){
        if(secs[i].querySelector("[onclick*=\"showLogin('in')\"]")){
          var g=document.createElement("div");g.className="mw-gst";
          g.innerHTML='<span class="mw-gst-ic" aria-hidden="true">'+svg(IC.user)+"</span><b>"+L("أهلًا بك في مَوْرِد","Welcome to MAWRID")+"</b><p>"+L("سجّل دخولك لتتابع طلباتك وعروض الأسعار وتطلب من الموردين مباشرة.","Sign in to track your orders and quotes and buy straight from suppliers.")+'</p><div class="mw-gst-b"><button type="button" class="btn" onclick="moreClose(true);showLogin(\'in\')">'+L("تسجيل الدخول","Sign in")+'</button><button type="button" class="btn o" onclick="moreClose(true);showLogin(\'up\')">'+L("إنشاء حساب","Create account")+"</button></div>";
          secs[i].parentNode.replaceChild(g,secs[i]);break;
        }
      }
    }
    body.classList.add("mw-dr-b");
    var k=0;for(var j=0;j<body.children.length;j++)body.children[j].style.setProperty("--i",String(k++));
    return t.innerHTML;
  }
  try{
    if(typeof moreHtml==="function"){
      var oHtml=moreHtml;
      moreHtml=function(){var h=oHtml.apply(this,arguments);try{return drawer(h)}catch(e){log("drawer",e);return h}};
    }
  }catch(e){log("drawer init",e)}
})();
