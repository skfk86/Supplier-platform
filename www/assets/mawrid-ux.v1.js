/* [MAWRID-UX] إصلاحات مراجعة التصميم الشاملة (ديسمبر 2026).
   ملف إضافي فوق الحزم الجاهزة: لا يغيّر أي منطق بيانات، فقط العرض وسلوك الواجهة.
   كل قسم مستقل ومحمي بـ try، فلو فشل قسم ما بيأثر على الباقي.
   الأقسام:
   A1 توحيد الأرقام (أرقام إنجليزية في كل التطبيق، ما عدا خانات الكتابة)
   A2 زر المساعد الذكي (يختفي في شاشات الشراء والدردشة، ويتخبّى عند النزول)
   A3 شريط الشراء في صفحة المنتج (يخفي الشريط السفلي لما يظهر)
   A4 شاشة الدفع (إعادة محاولة تلقائية مرة واحدة لو الشبكة ضعيفة) */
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
})();
