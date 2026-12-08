// 차량 현황판: 입고 중인 차량을 위치별 색 구역에 카드로 보여 준다. 보기 전용(저장·수정 없음).
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=s=>window.esc?window.esc(s):String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // 위 → 아래 층 순서. 색은 design-refresh.css의 --loc-* 토큰을 data-loc로 연결한다.
 const LOCS=[
  {loc:'5층',floor:'5층'},
  {loc:'4층',floor:'4층'},
  {loc:'도장',floor:'3층'},
  {loc:'판금',floor:'2층',note:'조립중 포함'},
  {loc:'1층',floor:'',note:'정비 포함'},
  {loc:'지하',floor:'지하'},
  {loc:'',floor:'',label:'위치 없음',note:'도장대기중·조립대기중 포함'}
 ];
 // 실제 위치 → 현황판 구역. 조립중은 판금, 정비는 1층, 도장·조립 대기중은 위치 없음으로 묶어 본다(저장된 위치는 그대로).
 const GROUP_OF={'조립중':'판금','정비':'1층','도장대기중':'','조립대기중':''};
 const KNOWN=['5층','4층','도장','판금','1층','지하'];
 const STATUSES=['입고','수리대기','수리중','금일 출고예정','수리완료'];
 let locFilter='',statusFilter='';
 const locOf=r=>{const l=(r.location||'').trim();if(l in GROUP_OF)return GROUP_OF[l];return KNOWN.includes(l)?l:'';};
 function days(inDate){
  if(!inDate)return '';
  const t=window.KgmSafety&&window.KgmSafety.date?window.KgmSafety.date():'';
  const a=new Date(inDate+'T00:00:00'),b=new Date(t+'T00:00:00');
  if(isNaN(a)||isNaN(b))return '';
  return 'D+'+Math.max(0,Math.round((b-a)/864e5));
 }
 function md(d){if(!d)return '-';const x=new Date(d);return isNaN(x)?'-':(x.getMonth()+1)+'/'+x.getDate();}
 function card(r){
  const st=String(r.status||'').replace(/\s/g,'');
  const bl=window._getBlacklistEntry&&window._getBlacklistEntry(r.carNum)?'<span class="cb-black">블랙</span>':'';
  const ins=(r.insDaemul||r.insJacha)
   ?(r.insDaemul?'<span class="cb-ins"><i>대물</i>'+esc(r.insDaemul)+'</span>':'')+(r.insJacha?'<span class="cb-ins"><i>자차</i>'+esc(r.insJacha)+'</span>':'')
   :'<span class="cb-ins none">보험 정보 없음</span>';
  const pri=r.priority==='긴급'||r.priority==='우선'?r.priority:'';
  const priBtn='<span class="cb-pri" role="button" tabindex="0" data-id="'+esc(r.id)+'" data-cur="'+esc(pri)+'" title="누르면 우선순위 변경">'+(pri?'★ '+esc(pri):'순위')+' ▾</span>';
  const real=(r.location||'').trim(),sub='<span class="cb-real" role="button" tabindex="0" data-id="'+esc(r.id)+'" data-cur="'+esc(real)+'" title="누르면 위치 변경">'+esc(real||'위치 지정')+' ▾</span>'+priBtn;
  return '<div role="button" tabindex="0" class="cb-card" data-loc="'+esc(locOf(r))+'" data-st="'+esc(st)+'" data-pri="'+esc(pri)+'" onclick="if(!event.target.closest(\'.cb-real,.cb-pri\'))openDetailModal(\''+esc(r.id)+'\')">'
   +'<div class="cb-top"><b class="cb-num">'+esc(r.carNum||'-')+'</b>'+bl+'<span class="cb-status">'+esc(r.status||'')+'</span></div>'
   +'<div class="cb-model">'+esc(r.carModel||'-')+sub+'</div>'
   +'<div class="cb-repair">'+esc(r.repair||'수리내용 없음')+'</div>'
   +'<div class="cb-ins-row">'+ins+'</div>'
   +'<div class="cb-foot"><span>입고 '+md(r.inDate)+' <em>'+days(r.inDate)+'</em></span>'+(r.outDate?'<span>출고예정 '+md(r.outDate)+'</span>':'')+'</div>'
   +'</div>';
 }
 function render(){
  const box=$('carBoardBody');if(!box)return;
  const all=(window._carBoardList?window._carBoardList():[]).filter(r=>r.status!=='출고'&&r.status!=='미수리 출고'&&r.status!=='전손처리');
  const q=(($('carBoardSearch')||{}).value||'').toLowerCase().trim();
  const base=all.filter(r=>!q||[r.carNum,r.carModel,r.name,r.repair,r.rent].some(v=>String(v||'').toLowerCase().includes(q)));
  // 위치 칩 (위치별 대수, 누르면 그 위치만)
  const lc=$('carBoardLocs');
  if(lc){
   const byStatus=base.filter(r=>!statusFilter||r.status===statusFilter);
   lc.innerHTML='<button type="button" class="cb-lchip'+(locFilter===''&&!locFilter?' on':'')+'" data-l="__all"><b>'+byStatus.length+'</b>전체</button>'
    +LOCS.map(l=>{const n=byStatus.filter(r=>locOf(r)===l.loc).length;if(!n&&locFilter!==l.loc)return '';
     return '<button type="button" class="cb-lchip'+(locFilter===(l.loc||'__none')?' on':'')+'" data-loc="'+esc(l.loc)+'" data-l="'+esc(l.loc||'__none')+'"><i></i>'+esc(l.loc||l.label)+'<b>'+n+'</b></button>';}).join('');
   if(locFilter===''){lc.firstChild.classList.add('on');}
  }
  const sc=$('carBoardSummary');
  if(sc){
   const byLoc=base.filter(r=>!locFilter||(locFilter==='__none'?locOf(r)==='':locOf(r)===locFilter));
   sc.innerHTML='<button type="button" class="cb-chip'+(statusFilter?'':' on')+'" data-s=""><b>'+byLoc.length+'</b>전체 상태</button>'
    +STATUSES.map(s=>'<button type="button" class="cb-chip'+(statusFilter===s?' on':'')+'" data-st="'+esc(s.replace(/\s/g,''))+'" data-s="'+esc(s)+'"><b>'+byLoc.filter(r=>r.status===s).length+'</b>'+esc(s)+'</button>').join('');
  }
  const rows=base.filter(r=>(!statusFilter||r.status===statusFilter)&&(!locFilter||(locFilter==='__none'?locOf(r)==='':locOf(r)===locFilter)));
  const html=LOCS.map(l=>{
   const rank=r=>r.priority==='긴급'?0:r.priority==='우선'?1:2;
   const list=rows.filter(r=>locOf(r)===l.loc).sort((a,b)=>rank(a)-rank(b)||String(a.inDate||'').localeCompare(String(b.inDate||'')));
   if(!list.length)return '';
   return '<section class="cb-group" data-loc="'+esc(l.loc)+'"><header><i></i><h3>'+esc(l.loc||l.label)+'</h3>'+((l.floor&&l.floor!==l.loc)||l.note?'<span class="cb-floor">'+esc([l.floor&&l.floor!==l.loc?l.floor:'',l.note||''].filter(Boolean).join(' · '))+'</span>':'')+'<b>'+list.length+'대</b></header><div class="cb-grid">'+list.map(card).join('')+'</div></section>';
  }).join('');
  box.innerHTML=html||'<div class="cb-empty">'+(q||statusFilter||locFilter?'조건에 맞는 차량이 없습니다':'입고 중인 차량이 없습니다')+'</div>';
 }
 function openPri(id,cur){
  let m=$('carBoardPriModal');
  if(!m){
   m=document.createElement('div');m.id='carBoardPriModal';m.className='modal-overlay';
   m.innerHTML='<div class="modal" style="max-width:300px"><div class="modal-header"><div class="modal-title">우선순위</div><button class="modal-close cb-pri-close" type="button">×</button></div><div class="modal-body"><input type="hidden" id="carBoardPriId"><div class="cb-pri-opts"><button type="button" data-p="긴급" class="cb-po urgent">긴급</button><button type="button" data-p="우선" class="cb-po high">우선</button><button type="button" data-p="" class="cb-po">보통 (해제)</button></div></div></div>';
   document.body.appendChild(m);
  }
  $('carBoardPriId').value=id;
  m.querySelectorAll('[data-p]').forEach(b=>b.classList.toggle('active',b.dataset.p===(cur||'')));
  m.classList.add('open');
 }
 function closePri(){const m=$('carBoardPriModal');if(m)m.classList.remove('open');}
 window._renderCarBoard=function(){try{render();}catch(e){console.error('carboard:',e);}};
 document.addEventListener('click',e=>{
  const t=e.target.closest?e.target:null;if(!t)return;
  const pr=t.closest('#carBoardBody .cb-pri');
  if(pr){e.stopPropagation();openPri(pr.dataset.id,pr.dataset.cur);return;}
  const po=t.closest('#carBoardPriModal [data-p]');
  if(po){const id=$('carBoardPriId').value;closePri();if(window._saveCarPriority)window._saveCarPriority(id,po.dataset.p);return;}
  if(t.closest('#carBoardPriModal .cb-pri-close')||t.id==='carBoardPriModal'){closePri();return;}
  const rl=t.closest('#carBoardBody .cb-real');
  if(rl){e.stopPropagation();if(window.openLocPicker)window.openLocPicker(rl.dataset.id,rl.dataset.cur);return;}
  const l=t.closest('#carBoardLocs .cb-lchip');
  if(l){const v=l.dataset.l;locFilter=(v==='__all'||locFilter===v)?'':v;render();return;}
  const c=t.closest('#carBoardSummary .cb-chip');
  if(c){statusFilter=c.dataset.s||'';render();}
 });
 document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ')return;
  const t=e.target;if(!t||!t.matches||!t.matches('#carBoardBody .cb-real, #carBoardBody .cb-pri, #carBoardBody .cb-card'))return;
  e.preventDefault();t.click();
 });
 document.addEventListener('input',e=>{if(e.target&&e.target.id==='carBoardSearch')render();});
})();
