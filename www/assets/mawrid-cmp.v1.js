/* MAWRID: مقارنة المنتجات (14-15 ديسمبر 2026)
   M1 طريقة الاختيار: "قارن" في صفحة المنتج يضيف المنتج ويرجعك لقائمة المنتجات تختار التالي.
      الحد الأقصى 3 منتجات، و"قارن الآن" يشتغل من منتجين. عند المنتج الثالث تفتح المقارنة مباشرة.
   M2 شريط المقارنة: صور المنتجات المختارة في 3 خانات، وزر حذف لكل منتج، و"قارن الآن".
   M3 شاشة المقارنة: أعمدة بصور المنتجات، ملخص سريع (الأرخص، الأعلى تقييمًا)، شارة "الأفضل"
      في كل صف، وخيار "إظهار الاختلافات فقط".
   لا يغيّر أي بيانات. القائمة محفوظة في الجهاز (localStorage) حتى لو اتقفل التطبيق. */
(function(){
  "use strict";
  var MAX=3,KEY="mw_cmp_v1";
  function log(w,e){try{console.warn("[mawrid-cmp] "+w,e)}catch(_){}}
  function R(){return(location.hash.slice(1)||"home").split("/")[0]}
  function E(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
  function N(x){try{if(typeof fmt==="function")return fmt(x)}catch(e){}return Number(x||0).toLocaleString("en-US",{maximumFractionDigits:0})}
  function L(){try{return CMP}catch(e){return[]}}
  function P(id){try{return prodPub(id)}catch(e){return null}}
  function S_(id){try{return sup(id)||{}}catch(e){return{}}}
  function U(p){try{return hasUnit(p)?p.u:""}catch(e){return p&&p.u||""}}
  function price(p){try{return unit(p,p.moq)}catch(e){return 0}}
  function low(p){try{return p.t[p.t.length-1][2]}catch(e){return 0}}
  function rv(p){try{return rvP(p.id)}catch(e){return{n:0,a:0}}}
  function stars(a){try{return starsH(a)}catch(e){return""}}
  function vb(){try{return vbdg()}catch(e){return""}}
  function img(p){var u="";try{u=safeImg(p.img)}catch(e){u=p.img||""}
    return u?'<img src="'+E(u)+'" alt="" loading="lazy" decoding="async">':'<span class="mw-cmp-noimg" aria-hidden="true">'+svg("box")+'</span>'}
  function cat(p){try{return p.cat?catName(p.cat):""}catch(e){return""}}
  function T(m){try{toast(m)}catch(e){}}
  var IC={
    box:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>',
    swap:'<path d="M7 4L3 8l4 4"/><path d="M3 8h13"/><path d="M17 20l4-4-4-4"/><path d="M21 16H8"/>',
    x:'<path d="M6 6l12 12M18 6L6 18"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    trash:'<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
    tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
    star:'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z"/>',
    pack:'<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/>'
  };
  function svg(k){return'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+(IC[k]||"")+'</svg>'}

  /* ---------- حفظ القائمة في الجهاز ---------- */
  function save(){try{localStorage.setItem(KEY,JSON.stringify(L().slice(0,MAX)))}catch(e){}}
  try{
    var st=JSON.parse(localStorage.getItem(KEY)||"[]");
    if(Array.isArray(st)&&!L().length)st.slice(0,MAX).forEach(function(id){if(typeof id==="number"&&L().indexOf(id)<0)L().push(id)});
  }catch(e){log("restore",e)}

  /* ---------- تتبّع الصفحة السابقة ---------- */
  var HIST=[location.hash.slice(1)||"home"];
  addEventListener("hashchange",function(){HIST.push(location.hash.slice(1)||"home");if(HIST.length>30)HIST.shift()});
  var LIST=/^(search|supplier|factory|factories|suppliers|home|favorites|account\/saved|cats)/;
  function backToList(p){
    var prev=HIST.length>1?HIST[HIST.length-2]:"";
    if(prev&&LIST.test(prev)&&R()==="product"){history.back();return}
    try{if(p&&p.cat&&typeof S==="object"&&S)S.cat=p.cat}catch(e){}
    try{go("search")}catch(e){location.hash="search"}
  }

  /* ---------- M1: الإضافة والحذف ---------- */
  var origToggle=window.toggleCmp;
  if(typeof origToggle==="function"){
    window.toggleCmp=function(id){
      var c=L(),had=c.indexOf(id)>=0;
      if(!had&&c.length>=MAX){T("الحد الأقصى "+MAX+" منتجات للمقارنة. احذف منتجًا من الشريط أولًا.");return}
      origToggle(id);
      save();
      if(had||R()!=="product")return;
      var n=L().length,p=P(id);
      if(n>=MAX){T("تمت إضافة المنتج. هذه مقارنة المنتجات الثلاثة.");try{go("compare")}catch(e){}return}
      T(n===1?"تمت إضافة المنتج للمقارنة. اختر المنتج الثاني من القائمة.":"تمت إضافة المنتج. اضغط «قارن الآن» أو اختر منتجًا ثالثًا.");
      setTimeout(function(){backToList(p)},260);
    };
  }

  /* ---------- M2: شريط المقارنة ---------- */
  function tray(){
    var bar=document.getElementById("cmpbar");if(!bar)return;
    var c=L();
    document.querySelectorAll(".cmpb").forEach(function(b){
      var on=c.indexOf(+b.getAttribute("data-c"))>=0,s=b.querySelector("span");
      if(s)s.textContent=on?"في المقارنة":"قارن";
    });
    if(!c.length||R()==="compare"||R()==="checkout"){bar.innerHTML="";return}
    var slots="";
    for(var i=0;i<MAX;i++){
      var id=c[i],p=id!=null?P(id):null;
      slots+=id!=null
        ?'<span class="mw-ct-s on"><span class="mw-ct-i">'+(p?img(p):svg("box"))+'</span><button type="button" class="mw-ct-x" aria-label="إزالة '+E(p?p.n:"المنتج")+' من المقارنة" onclick="toggleCmp('+Number(id)+')">'+svg("x")+'</button></span>'
        :'<span class="mw-ct-s" aria-hidden="true">'+svg("plus")+'</span>';
    }
    var ready=c.length>=2;
    bar.innerHTML='<div class="cmpbar mw-ct" role="region" aria-label="شريط المقارنة">'
      +'<div class="mw-ct-sl">'+slots+'</div>'
      +'<div class="mw-ct-tx"><b>'+c.length+' من '+MAX+'</b><span>'+(ready?"جاهز للمقارنة":"اختر منتجًا آخر")+'</span></div>'
      +'<button type="button" class="btn sm mw-ct-go"'+(ready?"":" disabled")+' onclick="go(\'compare\')">قارن الآن</button>'
      +'<button type="button" class="mw-ct-clr" aria-label="مسح كل المنتجات من المقارنة" onclick="mwCmpClear()">'+svg("trash")+'</button>'
      +'</div>';
  }
  window.mwCmpClear=function(){try{L().length=0}catch(e){}save();try{refCmp()}catch(e){tray()}if(R()==="compare")window.comparePage()};
  var origRef=window.refCmp;
  if(typeof origRef==="function"){
    window.refCmp=function(){try{origRef()}catch(e){log("refCmp",e)}tray()};
  }
  addEventListener("hashchange",function(){setTimeout(tray,0)});

  /* ---------- M3: شاشة المقارنة ---------- */
  var DIFF=false;
  function bestOf(l,f,dir){
    var v=l.map(f),ok=v.filter(function(x){return x!=null&&!isNaN(x)});
    if(ok.length<2)return{};
    var b=dir<0?Math.min.apply(null,ok):Math.max.apply(null,ok);
    if(ok.every(function(x){return x===b}))return{};
    var m={};l.forEach(function(p,i){if(v[i]===b)m[p.id]=1});return m;
  }
  function row(label,ic,l,cell,key,best,badge){
    var vals=l.map(function(p){return key?String(key(p)):cell(p)});
    var same=vals.every(function(v){return v===vals[0]});
    return'<div class="mw-cr'+(same&&l.length>1?' mw-same':'')+'" style="--i:'+(row.i++)+'">'
      +'<div class="mw-cr-l">'+svg(ic)+'<span>'+label+'</span></div>'
      +'<div class="mw-cr-v">'+l.map(function(p){
        var b=best&&best[p.id];
        return'<div class="mw-cv'+(b?' best':'')+'">'+cell(p)+(b?'<span class="mw-best">'+badge+'</span>':"")+'</div>'
      }).join("")+(l.length<MAX?'<div class="mw-cv mw-cv-e"></div>':"")+'</div></div>';
  }
  window.comparePage=function(){
    var app=document.getElementById("app");if(!app)return;
    var l=L().map(P).filter(Boolean);
    if(!l.length){
      app.innerHTML='<div class="wrap mw-cmp-empty"><div class="mw-ce-ic">'+svg("swap")+'</div><h2>قارن بين المنتجات</h2>'
        +'<p>افتح أي منتج واضغط «قارن»، ثم اختر منتجًا ثانيًا أو ثالثًا من القائمة.</p>'
        +'<button class="btn" onclick="go(\'search\')">تصفح المنتجات</button></div>';
      tray();return;
    }
    row.i=0;
    var pr=bestOf(l,price,-1),lo=bestOf(l,low,-1),mq=bestOf(l,function(p){return p.moq},-1),
        av=bestOf(l,function(p){return p.avail||null},1),
        rt=bestOf(l,function(p){var r=rv(p);return r.n?r.a:null},1);
    var cheap=Object.keys(pr).length?l.filter(function(p){return pr[p.id]})[0]:null;
    var rated=Object.keys(rt).length?l.filter(function(p){return rt[p.id]})[0]:null;
    var head=l.map(function(p,i){var s=S_(p.s);
      return'<div class="mw-ch" style="--i:'+i+'">'
        +'<button type="button" class="mw-ch-x" aria-label="إزالة '+E(p.n)+' من المقارنة" onclick="toggleCmp('+Number(p.id)+');comparePage()">'+svg("x")+'</button>'
        +'<a class="mw-ch-im" href="#product/'+Number(p.id)+'">'+img(p)+'</a>'
        +'<a class="mw-ch-n" href="#product/'+Number(p.id)+'">'+E(p.n)+'</a>'
        +'<span class="mw-ch-s">'+E(s.n||"")+(s.v?vb():"")+'</span></div>'}).join("")
      +(l.length<MAX?'<button type="button" class="mw-ch mw-ch-add" style="--i:'+l.length+'" onclick="mwCmpMore()"><span>'+svg("plus")+'</span><b>أضف منتجًا</b><small>حتى '+MAX+' منتجات</small></button>':"");
    var sum="";
    if(l.length>1){
      sum='<div class="mw-cs">'
        +(cheap?'<div class="mw-cs-i">'+svg("tag")+'<span>الأرخص عند الحد الأدنى</span><b>'+E(cheap.n)+'</b></div>':"")
        +(rated?'<div class="mw-cs-i">'+svg("star")+'<span>الأعلى تقييمًا</span><b>'+E(rated.n)+'</b></div>':"")
        +'</div>';
    }
    var tiers=function(p){try{return p.t.slice(0,3).map(function(t){return'<span class="mw-tier">'+N(t[0])+'+ : <b>'+N(t[2])+'</b></span>'}).join("")}catch(e){return"—"}};
    var rows=
       row("السعر عند الحد الأدنى","tag",l,function(p){return'<b class="mw-num">'+N(price(p))+'</b> <small>ج.س'+(U(p)?" / "+E(U(p)):"")+'</small>'},function(p){return price(p)},pr,"الأرخص")
      +row("أقل سعر بالكميات الكبيرة","tag",l,function(p){return'<b class="mw-num">'+N(low(p))+'</b> <small>ج.س</small>'},function(p){return low(p)},lo,"الأرخص")
      +row("شرائح السعر","tag",l,function(p){return'<div class="mw-tiers">'+tiers(p)+'</div>'},function(p){return JSON.stringify(p.t||[])})
      +row("الحد الأدنى للطلب","pack",l,function(p){return'<b class="mw-num">'+N(p.moq)+'</b> <small>'+E(U(p))+'</small>'},function(p){return p.moq},mq,"الأقل")
      +row("الكمية المتاحة","box",l,function(p){return p.avail?'<b class="mw-num">'+N(p.avail)+'</b> <small>'+E(U(p))+'</small>':'<span class="mw-na">غير محددة</span>'},function(p){return p.avail||0},av,"الأكثر")
      +row("التقييم","star",l,function(p){var r=rv(p);return r.n?stars(r.a)+' <small>'+r.a.toFixed(1)+' ('+r.n+')</small>':'<span class="mw-na">لا تقييمات بعد</span>'},function(p){var r=rv(p);return r.n+":"+r.a},rt,"الأعلى")
      +row("المورد","box",l,function(p){var s=S_(p.s);return E(s.n||"—")+(s.v?" "+vb():"")},function(p){return p.s})
      +row("الموقع","pack",l,function(p){return E(S_(p.s).loc||"—")},function(p){return S_(p.s).loc||""})
      +row("القسم","box",l,function(p){return E(cat(p)||"—")},function(p){return cat(p)});
    app.innerHTML='<div class="wrap mw-cmp'+(DIFF?' mw-diff':'')+'" style="--n:'+(l.length<MAX?l.length+1:l.length)+'">'
      +'<div class="mw-cmp-hd"><div><h2>مقارنة المنتجات</h2><p class="sm-t">'+l.length+' من '+MAX+' منتجات</p></div>'
      +(l.length>1?'<label class="mw-sw"><input type="checkbox" id="mw-diff"'+(DIFF?" checked":"")+' onchange="mwCmpDiff(this.checked)"><span class="mw-sw-t" aria-hidden="true"></span><span>الاختلافات فقط</span></label>':"")+'</div>'
      +sum
      +'<div class="mw-cg"><div class="mw-chs">'+head+'</div>'
      +(l.length<2?'<p class="mw-c1">اختر منتجًا ثانيًا عشان تشوف الفرق بينهم.</p>':"")
      +rows
      +'<div class="mw-cr mw-cr-act"><div class="mw-cr-v">'+l.map(function(p){return'<div class="mw-cv"><button class="btn sm" onclick="go(\'product/'+Number(p.id)+'\')">عرض المنتج</button></div>'}).join("")+(l.length<MAX?'<div class="mw-cv mw-cv-e"></div>':"")+'</div></div>'
      +'</div>'
      +'<div class="mw-cmp-ft"><button type="button" class="btn o sm" onclick="mwCmpClear()">'+svg("trash")+' مسح المقارنة</button></div>'
      +'</div>';
    tray();
  };
  window.mwCmpDiff=function(on){DIFF=!!on;var w=document.querySelector(".mw-cmp");if(w)w.classList.toggle("mw-diff",DIFF)};
  window.mwCmpMore=function(){var l=L(),p=l.length?P(l[l.length-1]):null;try{if(p&&p.cat&&typeof S==="object"&&S)S.cat=p.cat}catch(e){}try{go("search")}catch(e){location.hash="search"}};

  try{tray()}catch(e){log("init",e)}
  if(R()==="compare"){try{window.comparePage()}catch(e){log("compare init",e)}}
})();
