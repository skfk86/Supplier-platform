/* [MAWRID-UX] إصلاحات مراجعة التصميم الشاملة (ديسمبر 2026).
   ملف إضافي فوق الحزم الجاهزة: لا يغيّر أي منطق بيانات، فقط العرض وسلوك الواجهة.
   كل قسم مستقل ومحمي بـ try، فلو فشل قسم ما بيأثر على الباقي.
   الأقسام:
   A1 توحيد الأرقام (أرقام إنجليزية في كل التطبيق، ما عدا خانات الكتابة)
   A2 زر المساعد الذكي (يختفي في شاشات الشراء والدردشة، ويتخبّى عند النزول)
   A3 شريط الشراء في صفحة المنتج (يخفي الشريط السفلي لما يظهر)
   A4 شاشة الدفع (إعادة محاولة تلقائية مرة واحدة لو الشبكة ضعيفة)
   B1 باقات التوثيق (مزايا مشتركة مرة واحدة، سعر الشهر، نسبة التوفير، شارة "الأوفر")
   B2 صفحة المستحقات (شرح مطوي، زر لإدارة بيانات الاستلام، لون موحّد لـ "غير مضافة")
   B3 اختيار طريقة الاستلام بأزرار بدل القائمة المنسدلة
   B4 الحالات الفاضية (أيقونة وزر "تصفّح المنتجات" في المفضلة)
   B5 المساعد الذكي للمورد (عنوان واقتراحات تناسب المورد)
   (تبويبات لوحة عروض الأسعار شكلها في ملف CSS فقط)
   C1 زر الرجوع موحّد (سهم دائري بدل كلمة "رجوع")
   C2 صفحة خدمة العملاء (سطر شرح ورابط للمساعدة)
   C3 خانات التاريخ (نص "اختر التاريخ" بدل الخانة الفاضية)
   C4 صيغة العدد مع "منتج" (منتج واحد، منتجان، 3 منتجات، 11 منتجًا)
   (القائمة الجانبية، "قريبًا"، شريط البحث، والمنتجات المشابهة شكلها في ملف CSS فقط) */
(function(){"use strict";
  function log(w,e){try{sbLog("warn","[MAWRID-UX] "+w,e)}catch(_){}}
  function R(){return(location.hash.slice(1)||"home").split("/")[0]}
  function role(){try{return user?user.role:""}catch(e){return""}}
  var H=document.documentElement;

  /* ---------- A1: الأرقام ---------- */
  try{
    var AR=/[٠-٩۰-۹]/,ARG=/[٠-٩۰-۹]/g;
    var toW=function(s){return s.replace(ARG,function(c){var k=c.charCodeAt(0);return String(k>=0x6F0?k-0x6F0:k-0x660)})};
    var SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,INPUT:1,CODE:1,PRE:1,NOSCRIPT:1};
    var fixNode=function(n){
      if(n.nodeType===3){var p=n.parentNode;if(p&&!SKIP[p.nodeName]&&!(p.isContentEditable)&&AR.test(n.nodeValue))n.nodeValue=toW(n.nodeValue);return}
      if(n.nodeType!==1||SKIP[n.nodeName]||n.isContentEditable)return;
      var w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT,null),t,list=[];
      while((t=w.nextNode()))if(AR.test(t.nodeValue))list.push(t);
      list.forEach(fixNode);
      ["placeholder","aria-label","title"].forEach(function(a){
        if(n.querySelectorAll)n.querySelectorAll("["+a+"]").forEach(function(e){var v=e.getAttribute(a);if(v&&AR.test(v))e.setAttribute(a,toW(v))});
      });
    };
    window.mwDigits=toW;
    fixNode(document.body);
    new MutationObserver(function(ms){
      for(var i=0;i<ms.length;i++){
        var m=ms[i];
        if(m.type==="characterData")fixNode(m.target);
        else for(var j=0;j<m.addedNodes.length;j++)fixNode(m.addedNodes[j]);
      }
    }).observe(document.body,{childList:true,subtree:true,characterData:true});
  }catch(e){log("digits",e)}

  /* ---------- A2: زر المساعد الذكي ---------- */
  try{
    var AI_OFF={product:1,cart:1,checkout:1,rfq:1,chat:1,order:1,invoice:1,compare:1};
    var cfg=window.MADAD_AI&&MADAD_AI.config;
    if(cfg&&cfg.hiddenRoutes)for(var k in AI_OFF)cfg.hiddenRoutes[k]=1;
    var fabSync=function(){
      var r=document.getElementById("mdai");if(!r)return;
      var s=(location.hash.slice(1).split("/")[1]||"");
      /* صفحات الدفع والاشتراك داخل لوحة المورد */
      var off=AI_OFF[R()]||(R()==="dash"&&/^(subscription|verify|pay|plans)$/.test(s))||(R()==="v2"&&s==="pay");
      r.classList.toggle("mw-ai-off",!!off);
    };
    var lastY=window.pageYOffset||0,tk=false;
    addEventListener("scroll",function(){
      if(tk)return;tk=true;
      requestAnimationFrame(function(){
        tk=false;var y=window.pageYOffset||0,d=y-lastY;
        if(Math.abs(d)>6){H.classList.toggle("mw-fab-hide",d>0&&y>140);lastY=y}
      });
    },{passive:true});
    addEventListener("hashchange",function(){H.classList.remove("mw-fab-hide");lastY=0;setTimeout(fabSync,0)});
    fabSync();setTimeout(fabSync,800);
  }catch(e){log("ai fab",e)}

  /* ---------- A3: شريط الشراء في صفحة المنتج ---------- */
  try{
    var pdpT=0;
    var pdpSync=function(){
      var on=R()==="product"&&!!document.querySelector(".pdp-sbar.on");
      H.classList.toggle("mw-pdp-bar",on);
    };
    var pdpLater=function(){clearTimeout(pdpT);pdpT=setTimeout(pdpSync,60)};
    addEventListener("scroll",pdpLater,{passive:true});
    addEventListener("hashchange",function(){H.classList.remove("mw-pdp-bar");pdpLater()});
    addEventListener("resize",pdpLater,{passive:true});
    /* الشريط يتبدّل بكلاس on من IntersectionObserver؛ نراقب الكلاس مباشرة كمان */
    new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var t=ms[i].target;if(t.classList&&t.classList.contains("pdp-sbar")){pdpSync();return}}})
      .observe(document.body,{attributes:true,attributeFilter:["class"],subtree:true});
  }catch(e){log("pdp bar",e)}

  /* ---------- A4: شاشة الدفع ---------- */
  try{
    if(typeof payLoad==="function"){
      var origPL=payLoad;
      var NET=/Failed to fetch|NetworkError|network|timeout|Load failed|aborted/i;
      payLoad=async function(){
        try{return await origPL.apply(this,arguments)}
        catch(e){
          if(!NET.test(String(e&&e.message||"")))throw e;
          await new Promise(function(r){setTimeout(r,1200)});
          return await origPL.apply(this,arguments);
        }
      };
    }
  }catch(e){log("pay retry",e)}

  /* ---------- مشغّل التحسينات بعد كل رسم ---------- */
  var POST=[];
  function post(){for(var i=0;i<POST.length;i++){try{POST[i]()}catch(e){log("post "+i,e)}}}
  var pT=0;function later(){clearTimeout(pT);pT=setTimeout(post,40)}
  try{
    new MutationObserver(later).observe(document.body,{childList:true,subtree:true});
    addEventListener("hashchange",later);
  }catch(e){log("post observer",e)}
  function N(x){return Number(x||0).toLocaleString("en-US",{maximumFractionDigits:0})}
  function txt(e){return(e&&e.textContent||"").replace(/\s+/g," ").trim()}

  /* ---------- B1: باقات التوثيق ---------- */
  var MONTHS={m:1,q:3,h:6,y:12};
  POST.push(function(){
    var box=document.querySelector(".vf-pl:not([data-mw])");if(!box)return;
    var cards=box.querySelectorAll("article.vf-plan");if(!cards.length)return;
    box.setAttribute("data-mw","1");box.classList.add("mw-vf");
    var plans=[];try{plans=VF_PLANS||[]}catch(e){}
    var byK={};plans.forEach(function(p){byK[p.k]=p});
    var base=byK.m&&byK.m.p?byK.m.p:0,best=null,bestSave=0;
    /* المزايا مرة واحدة فوق الباقات */
    var ul=cards[0].querySelector("ul.vf-fl");
    if(ul){
      var f=document.createElement("div");f.className="mw-vf-feat";
      f.innerHTML='<b>كل الباقات تشمل نفس المزايا:</b>';
      f.appendChild(ul.cloneNode(true));
      box.parentNode.insertBefore(f,box);
    }
    cards.forEach(function(c){
      var l=c.querySelector("ul.vf-fl");if(l)l.hidden=true;
      var b=c.querySelector("button[onclick*='vfPick']");if(!b)return;
      var m=/vfPick\('([a-z]+)'/.exec(b.getAttribute("onclick")||"");if(!m)return;
      var k=m[1],p=byK[k],mo=MONTHS[k];if(!p||!mo||!p.p)return;
      var per=p.p/mo,save=base&&mo>1?Math.round((1-per/base)*100):0;
      var pr=c.querySelector(".vf-pr");
      if(pr){var x=document.createElement("div");x.className="mw-vf-pm";
        x.innerHTML='<span>≈ '+N(per)+' ج.س / شهر</span>'+(save>0?'<i class="mw-vf-save">وفّر '+save+'%</i>':"");
        pr.insertAdjacentElement("afterend",x)}
      c.setAttribute("data-k",k);
      if(save>bestSave){bestSave=save;best=c}
      var bd=c.querySelector(".vf-bdg");if(bd)bd.remove();
    });
    if(best){best.classList.add("mw-vf-best");best.insertAdjacentHTML("afterbegin",'<span class="vf-bdg mw-vf-bdg">الأوفر</span>')}
  });

  /* ---------- B2: صفحة المستحقات ---------- */
  POST.push(function(){
    if(R()!=="v2")return;
    var root=document.querySelector(".v2");if(!root||root.getAttribute("data-mw-st"))return;
    var ps=root.querySelectorAll("p.sm-t");if(!ps.length)return;
    var done=false;
    ps.forEach(function(p){
      var t=txt(p);
      if(/^بعد إدخالك رمز الاستلام/.test(t)){
        var d=document.createElement("details");d.className="mw-howto";
        d.innerHTML='<summary>كيف تُحسب مستحقاتك؟</summary>';
        var q=document.createElement("p");q.textContent=t.replace(/\s*هذه الصفحة للعرض فقط\.?\s*$/,"");d.appendChild(q);
        p.replaceWith(d);done=true;
      }else if(/^هذه الصفحة للعرض فقط؛/.test(t)){
        var a=document.createElement("button");a.type="button";a.className="btn o sm mw-payout-go";
        a.textContent="إضافة أو تعديل بيانات الاستلام";
        a.onclick=function(){try{go("dash/wallet")}catch(e){}};
        p.replaceWith(a);done=true;
      }
    });
    root.querySelectorAll(".pill.bad").forEach(function(x){if(/غير مضافة/.test(txt(x)))x.classList.add("mw-pill-warn")});
    if(done)root.setAttribute("data-mw-st","1");
  });

  /* ---------- B3: طريقة الاستلام بأزرار ---------- */
  POST.push(function(){
    document.querySelectorAll("select#vpp_m:not([data-mw]),select#afw-m:not([data-mw])").forEach(function(sel){
      sel.setAttribute("data-mw","1");
      var opts=[].slice.call(sel.options).filter(function(o){return o.value});
      if(!opts.length||opts.length>6)return;
      var g=document.createElement("div");g.className="mw-chips";g.setAttribute("role","radiogroup");
      var lb=sel.id&&document.querySelector('label[for="'+sel.id+'"]');if(lb)g.setAttribute("aria-label",txt(lb));
      function paint(){g.querySelectorAll("button").forEach(function(b){var on=b.getAttribute("data-v")===sel.value;b.classList.toggle("on",on);b.setAttribute("aria-checked",String(on))})}
      opts.forEach(function(o){
        var b=document.createElement("button");b.type="button";b.setAttribute("role","radio");b.setAttribute("data-v",o.value);b.textContent=o.textContent;
        b.onclick=function(){sel.value=o.value;sel.dispatchEvent(new Event("input",{bubbles:true}));sel.dispatchEvent(new Event("change",{bubbles:true}));paint()};
        g.appendChild(b);
      });
      sel.classList.add("mw-sel-hidden");sel.setAttribute("tabindex","-1");sel.setAttribute("aria-hidden","true");
      sel.insertAdjacentElement("afterend",g);
      sel.addEventListener("change",paint);paint();
    });
  });

  /* ---------- B4: الحالات الفاضية ---------- */
  POST.push(function(){
    document.querySelectorAll(".panel.empty:not([data-mw])").forEach(function(e){
      e.setAttribute("data-mw","1");e.classList.add("mw-empty");
      var t=txt(e);
      if(/لم تحفظ منتجات بعد/.test(t))e.classList.add("mw-empty-fav");
      else if(/طلبات أسعار|عروض|عرض سعر/.test(t))e.classList.add("mw-empty-rfq");
      else if(/ملف نشاطك|المصنع/.test(t))e.classList.add("mw-empty-biz");
      if(/لم تحفظ منتجات بعد/.test(t)&&!e.querySelector("button")){
        var b=document.createElement("button");b.type="button";b.className="btn";b.style.marginTop="14px";b.textContent="تصفّح المنتجات";
        b.onclick=function(){try{go("search")}catch(x){}};
        e.appendChild(b);
      }
    });
  });

  /* ---------- B5: المساعد الذكي للمورد ---------- */
  try{
    var SUP=[
      {intent:"mw_fill",label:"كيف أسعّر منتجي؟",icon:"calc",text:"ساعدني أسعّر منتج: "},
      {intent:"mw_fill",label:"اكتب لي وصف منتج",icon:"search",text:"اكتب لي وصف احترافي لمنتج: "},
      {intent:"mw_fill",label:"رد على طلب عرض سعر",icon:"compare",text:"ساعدني أرد على طلب عرض سعر عن: "},
      {intent:"mw_fill",label:"كيف أزيد طلباتي؟",icon:"star",text:"كيف أزيد طلباتي في مَوْرِد؟"}
    ];
    var cfg2=window.MADAD_AI&&MADAD_AI.config,BUY=cfg2&&cfg2.suggestions?cfg2.suggestions.slice():null;
    var B_T=cfg2&&cfg2.title,B_N=cfg2&&cfg2.banner;
    var aiSync=function(){
      if(!cfg2)return;
      var sup=role()==="supplier";
      cfg2.suggestions=sup?SUP:(BUY||cfg2.suggestions);
      var r=document.getElementById("mdai");if(!r)return;
      var tt=r.querySelector("#mdaiTtl"),nt=r.querySelector(".mdai-note");
      var setT=function(el,v){if(el&&v!=null&&el.textContent!==v)el.textContent=v};
      setT(tt,sup?"مساعد المورد":B_T);
      setT(nt,sup?"مساعد يساعدك في تسعير منتجاتك وكتابة أوصافها والرد على طلبات عروض الأسعار.":B_N);
      var bd=r.querySelector(".mdai-body");if(bd)bd.setAttribute("aria-label",sup?"محادثة مساعد المورد":"محادثة مساعد التاجر");
      /* الاقتراحات لو اتبنت قبل ما نعرف إنه مورد */
      var chips=r.querySelectorAll(".mdai-chip");
      if(sup&&chips.length&&!r.querySelector(".mdai-chip[data-mw]")){
        chips.forEach(function(c,i){var s=SUP[i];if(!s){c.remove();return}c.setAttribute("data-mw",String(i));c.dataset.intent=s.intent;var sp=c.querySelector("span:last-child");if(sp)sp.textContent=s.label});
      }
      r.querySelectorAll(".mdai-chip[data-intent=mw_fill]:not([data-mw])").forEach(function(c){var i=-1;SUP.forEach(function(s,j){if(txt(c)===s.label)i=j});if(i>=0)c.setAttribute("data-mw",String(i))});
    };
    document.addEventListener("click",function(e){
      var c=e.target&&e.target.closest&&e.target.closest("#mdai .mdai-chip[data-mw]");if(!c||role()!=="supplier")return;
      var s=SUP[+c.getAttribute("data-mw")];if(!s)return;
      e.preventDefault();e.stopImmediatePropagation();
      var inp=document.querySelector("#mdai .mdai-in");if(!inp)return;
      inp.value=s.text;inp.dispatchEvent(new Event("input",{bubbles:true}));
      try{inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length)}catch(x){}
    },true);
    POST.push(aiSync);aiSync();
  }catch(e){log("ai supplier",e)}


  /* ---------- C1: زر الرجوع ---------- */
  var BACK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  POST.push(function(){
    document.querySelectorAll('.up-page .lg-top button[onclick*="upBack"]:not([data-mw]),.v2 .v2h [data-v2=go]:not([data-mw])').forEach(function(b){
      if(txt(b)!=="رجوع")return;
      b.setAttribute("data-mw","1");b.classList.add("mw-back");b.setAttribute("aria-label","رجوع");b.setAttribute("title","رجوع");b.innerHTML=BACK;
      var top=b.parentNode;if(top&&top.firstElementChild!==b)top.insertBefore(b,top.firstElementChild);
    });
  });

  /* ---------- C2: خدمة العملاء ---------- */
  POST.push(function(){
    var c=document.querySelector(".cs-page .cs-card:not([data-mw])");if(!c)return;
    c.setAttribute("data-mw","1");
    var h=c.querySelector("#cs-t");
    if(h){var p=document.createElement("p");p.className="mw-cs-sub";p.textContent="عندك سؤال عن طلب أو دفع أو حسابك؟ راسلنا على واتساب وفريق مَوْرِد حيرد عليك.";h.insertAdjacentElement("afterend",p)}
    var a=document.createElement("button");a.type="button";a.className="mw-cs-help";a.textContent="الأسئلة الشائعة والمساعدة";
    a.onclick=function(){try{go("help")}catch(e){}};
    c.appendChild(a);
  });

  /* ---------- C3: خانات التاريخ ---------- */
  function dateField(i){
    if(i.getAttribute("data-mw"))return;
    i.setAttribute("data-mw","1");
    var toText=function(){if(!i.value){i.type="text";i.classList.add("mw-date-empty")}};
    var toDate=function(){if(i.type!=="date"){i.type="date";i.classList.remove("mw-date-empty");try{i.showPicker&&i.showPicker()}catch(e){}}};
    if(!i.placeholder)i.placeholder="اختر التاريخ";
    i.setAttribute("inputmode","none");
    i.addEventListener("focus",toDate);i.addEventListener("click",toDate);
    i.addEventListener("blur",function(){setTimeout(toText,150)});
    toText();
  }
  POST.push(function(){
    document.querySelectorAll('input#rd[type=date],input#ck_d[type=date],input[name=exp][type=date]').forEach(dateField);
  });

  /* ---------- C4: صيغة العدد مع "منتج" ---------- */
  function plural(n){n=+n;if(n===0)return"لا منتجات";if(n===1)return"منتج واحد";if(n===2)return"منتجان";if(n>=3&&n<=10)return n+" منتجات";return n+" منتجًا"}
  POST.push(function(){
    document.querySelectorAll("#app .sm-t").forEach(function(e){
      if(e.textContent.indexOf("منتجًا")<0)return;
      var w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT,null),t;
      while((t=w.nextNode())){
        if(t.nodeValue.indexOf("منتجًا")<0)continue;
        var v=t.nodeValue.replace(/(\d[\d,]*)\s*منتجًا/g,function(m,d){return plural(d.replace(/,/g,""))});
        if(v!==t.nodeValue)t.nodeValue=v;
      }
    });
  });

  later();
})();
