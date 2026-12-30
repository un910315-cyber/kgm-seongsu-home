// 고객 요청사항 · 안내한 출고일. 볼 수 있는 계정은 서버(kgmRepairApi /requests)가 정하고, 허용될 때만 메뉴가 나타난다.
(function(){
 'use strict';
 const API=((window.KGM_REPAIR_CONFIG||{}).apiBase||'')+'/api/staff/requests';
 const $=id=>document.getElementById(id),esc=s=>window.esc(String(s==null?'':s));
 const KIND={repair:'입고 및 수리 안내',delay:'출고 지연 안내',release:'출고 안내',plaza:'프라자 입고 안내'};
 let data=null,tab='requests',busy=false,loadedAt=0,userKey='';
 const fmt=(ms,opt)=>new Intl.DateTimeFormat('ko-KR',Object.assign({timeZone:'Asia/Seoul'},opt)).format(new Date(ms));
 const when=ms=>fmt(ms,{month:'long',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'});
 const day=ms=>fmt(ms,{month:'long',day:'numeric',weekday:'short'});
 const dayOf=iso=>day(Date.parse(iso+'T12:00:00+09:00'));
 const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 const daysLeft=(due,base)=>Math.round((Date.parse(due)-Date.parse(base))/86400000);
 const phoneText=p=>String(p||'').replace(/^(02|\d{3})(\d{3,4})(\d{4})$/,'$1-$2-$3');
 const phoneLink=p=>p?'<a class="cr-phone" href="tel:'+esc(String(p).replace(/[^0-9+]/g,''))+'">'+esc(phoneText(p))+'</a>':'';
 const car=x=>'<div class="cr-car"><strong>'+esc(x.carNum)+'</strong><span>'+esc([x.carModel,x.name].filter(Boolean).join(' · '))+'</span>'+phoneLink(x.phone)+'</div>';
 async function call(path,body){
  const token=await window._getIdToken();
  const res=await fetch(API+(path||''),{method:body?'POST':'GET',headers:Object.assign({Authorization:'Bearer '+token},body?{'Content-Type':'application/json'}:{}),body:body?JSON.stringify(body):undefined,cache:'no-store'});
  const json=await res.json().catch(()=>({}));
  if(!res.ok)throw Object.assign(new Error(json.error||'불러오지 못했습니다.'),{status:res.status});
  return json;
 }
 function badge(){const el=$('crBadge');if(!el)return;const n=data?data.requests.filter(r=>!r.done).length:0;el.hidden=!n;el.textContent=n?String(n):'';el.setAttribute('aria-label','처리할 요청 '+n+'건');}
 function matches(x,q){if(!q)return true;const flat=s=>String(s||'').toLowerCase().replace(/[\s-]/g,'');return [x.carNum,x.carModel,x.name,x.phone].some(v=>flat(v).includes(q));}
 // 출고된 차는 약속 목록에서 뺀다. 현재 차량 자료가 아직 없으면 빼지 않는다.
 function gone(){const rows=window.KgmRepairBridge?window.KgmRepairBridge.getRecords():[];if(!rows.length)return null;return new Map(rows.map(r=>[r.id,['출고','미수리 출고'].includes(r.status)]));}
 function promiseRows(all){
  const map=gone();
  return data.promises.filter(p=>all||!map||map.get(p.admission)===false)
   .sort((a,b)=>{const x=a.current&&a.current.due||'9999',y=b.current&&b.current.due||'9999';return x<y?-1:x>y?1:((b.current||b.failed).created-(a.current||a.failed).created);});
 }
 function dueHtml(c){
  if(!c.due)return '<span class="cr-due">'+(c.kind==='release'?'':'날짜 미정')+'</span>';
  const n=daysLeft(c.due,today()),label=n<0?Math.abs(n)+'일 지남':n===0?'오늘':n+'일 남음';
  return '<span class="cr-due'+(n<0?' late':n<=3?' soon':'')+'"><b>'+esc(dayOf(c.due))+'까지</b> '+label+'</span>';
 }
 function requestHtml(r){
  const p=(data.promises.find(x=>x.admission===r.admission)||{}).current;
  return '<article class="cr-row'+(r.done?' done':'')+'">'+car(r)
   +'<div class="cr-main"><time>'+esc(when(r.created))+(r.mode==='test'?' · 테스트':'')+(r.notice==='failed'?' · <em>문자 알림 실패</em>':'')+'</time><p class="cr-text">'+esc(r.text)+'</p>'
   +(p?'<p class="cr-sub">안내한 출고: '+esc(p.text)+(p.due?' ('+esc(dayOf(p.due))+'까지)':'')+'</p>':'')+'</div>'
   +'<button type="button" class="btn btn-ghost btn-sm" data-cr-done="'+esc(r.id)+'" data-value="'+(r.done?'0':'1')+'">'+(r.done?'처리 취소':'처리 완료')+'</button></article>';
 }
 function promiseHtml(p){
  const c=p.current;
  return '<article class="cr-row">'+car(p)+'<div class="cr-main">'
   +(c?'<p class="cr-said">'+esc(c.text)+'</p><p class="cr-sub">'+esc(day(c.created))+'에 '+esc(KIND[c.kind]||'')+'로 보냄'+(c.uncertain?' · 전달 여부 확인 필요':'')+'</p>':'<p class="cr-said">전달된 안내 없음</p>')
   +(p.failed?'<p class="cr-sub"><em>'+esc(day(p.failed.created))+'에 보낸 “'+esc(p.failed.text)+'” 안내는 전달 실패</em></p>':'')
   +(p.previous.length?'<p class="cr-sub">이전 안내: '+p.previous.map(x=>esc(x.text)+' ('+esc(day(x.created))+')').join(', ')+'</p>':'')
   +'</div>'+(c?dueHtml(c):'')+'</article>';
 }
 function render(){
  if(!data||!$('crList'))return;
  const q=$('crSearch').value.toLowerCase().replace(/[\s-]/g,''),all=$('crAll').checked,isReq=tab==='requests';
  document.querySelectorAll('[data-cr-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.crTab===tab)));
  $('crAllText').textContent=isReq?'처리 완료도 보기':'출고된 차도 보기';
  const rows=(isReq?data.requests.filter(r=>all||!r.done):promiseRows(all)).filter(x=>matches(x,q));
  $('crNote').textContent=isReq?'고객이 입고 및 수리 안내 화면에 적은 내용입니다. 전화번호를 누르면 바로 전화할 수 있습니다.':'알림톡으로 고객에게 마지막으로 안내한 출고 시기입니다. 기간으로 안내한 차는 보낸 날부터 계산한 가장 늦은 날짜를 보여 줍니다.';
  $('crList').innerHTML=rows.length?rows.map(isReq?requestHtml:promiseHtml).join(''):'<p class="cr-empty">'+(q?'검색 결과가 없습니다.':isReq?'처리할 요청사항이 없습니다.':'출고일을 안내한 차가 없습니다.')+'</p>';
  badge();
 }
 async function load(){
  if(busy)return;busy=true;const key=window._userEmail,btn=$('crReload');if(btn)btn.disabled=true;
  try{
   const next=await call();if(key!==window._userEmail)return;
   data=next;loadedAt=Date.now();window._custRequestsAllowed=true;const t=$('tab-custrequests');if(t)t.style.display='';render();badge();
  }catch(e){
   if(e.status===403||e.status===401)reset();
   else if($('crList')&&document.querySelector('#page-custrequests.active'))$('crNote').textContent='새로 불러오지 못했습니다. 새로고침을 눌러주세요. ('+(e.message||'')+')';
  }finally{busy=false;if(btn)btn.disabled=false;}
 }
 function reset(){data=null;loadedAt=0;window._custRequestsAllowed=false;const t=$('tab-custrequests');if(t)t.style.display='none';if($('crList'))$('crList').innerHTML='';badge();}
 window._initCustRequests=function(){if(userKey!==window._userEmail){userKey=window._userEmail;reset();}if(window._userRole!=='admin')return;return load();};
 window._mountCustRequests=function(){render();return load();};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&window._custRequestsAllowed&&window._userRole==='admin'&&Date.now()-loadedAt>120000)load();});
 document.addEventListener('DOMContentLoaded',()=>{
  if(!$('crList'))return;
  $('crReload').onclick=load;$('crSearch').oninput=render;$('crAll').onchange=render;
  document.querySelectorAll('[data-cr-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.crTab;$('crAll').checked=false;render();});
  $('crList').addEventListener('click',async e=>{
   const b=e.target.closest('[data-cr-done]');if(!b||!data)return;b.disabled=true;
   try{const saved=await call('/'+b.dataset.crDone+'/done',{done:b.dataset.value==='1'});data.requests=data.requests.map(r=>r.id===saved.id?saved:r);render();}
   catch(err){b.disabled=false;if(window.showNotif)window.showNotif(err.message||'저장하지 못했습니다.',true);}
  });
 });
})();
