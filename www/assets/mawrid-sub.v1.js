/* MAWRID: شاشة باقات التوثيق (الاشتراكات) وشريط أقسام لوحة المورد (15 ديسمبر 2026)
   S1 الباقات: المزايا تظهر مرة واحدة فوق الباقات (كانت تتكرر داخل كل بطاقة وتطلع برا حدودها)،
      والبطاقات بقت عمود واحد في الجوال بتصميم أفقي مرتب، مع حركة دخول.
   S2 شريط الأقسام العلوي (المحفظة، الملف الشخصي، توثيق المورد...): خلفيته تغطي العرض كله
      فما تبان البطاقات من تحته، والقسم المفتوح يتحرك تلقائيًا لنص الشريط.
   لا يغيّر أي بيانات. */
(function(){
  "use strict";
  function log(w,e){try{console.warn("[mawrid-sub] "+w,e)}catch(_){}}
  function plans(){
    var box=document.querySelector(".vf-pl.mw-vf:not([data-mw-sub])");if(!box)return;
    var feat=box.previousElementSibling;
    if(!feat||!feat.classList||!feat.classList.contains("mw-vf-feat"))return;
    box.setAttribute("data-mw-sub","1");
    box.querySelectorAll("article.vf-plan").forEach(function(c,i){
      c.style.setProperty("--i",i);
      c.querySelectorAll("ul.vf-fl").forEach(function(u){u.remove()});
    });
    var b=feat.querySelector(":scope>b");
    if(b&&!feat.querySelector(".mw-vf-fi")){
      b.insertAdjacentHTML("afterbegin",'<span class="mw-vf-fi" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6z"/><path d="M8.5 12l2.4 2.4L15.5 10"/></svg></span>');
    }
  }
  function strip(){
    document.querySelectorAll(".stb:not([data-mw-sc])").forEach(function(s){
      var on=s.querySelector(".stt.on");if(!on)return;
      s.setAttribute("data-mw-sc","1");
      try{
        var a=s.getBoundingClientRect(),o=on.getBoundingClientRect();
        var d=(o.left+o.width/2)-(a.left+a.width/2);
        if(Math.abs(d)>4){if(s.scrollBy)s.scrollBy({left:d,behavior:"auto"});else s.scrollLeft+=d}
      }catch(e){log("strip",e)}
    });
  }
  var t=0;
  function run(){clearTimeout(t);t=setTimeout(function(){try{plans()}catch(e){log("plans",e)}try{strip()}catch(e){log("strip",e)}},80)}
  try{new MutationObserver(run).observe(document.body,{childList:true,subtree:true});addEventListener("hashchange",run)}catch(e){log("observer",e)}
  run();
})();
