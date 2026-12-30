// 작업 진행 체크 (관리자 전용): 현황목록 차량마다 UN·BOLT·AOS 작업을 어디까지 했는지 칩으로 표시.
// 저장은 carProgress/<records id>/<단계키> = { done, at, by } (차량 기록과 따로 저장해 덮어쓰기 없음).
// 회사 PC 자동화용: window.unProgress.set(차량번호, 단계키, true/false) / get(차량번호) / steps
(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=s=>window.esc?window.esc(s):String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // 단계 목록 — 늘릴 때는 여기에 한 줄 추가하고 아래 GROUPS의 steps에 키를 넣는다.
 const STEPS=[
  {key:'un',label:'UN접수',auto:true},
  {key:'boltRecep',label:'BOLT접수'},
  {key:'ro',label:'RO발행'},
  {key:'esti',label:'견적'},
  {key:'aos',label:'AOS'},
  {key:'claim',label:'청구'},
  {key:'fax',label:'팩스'} // 보험사로 팩스 보냄
 ];
 const ALL=STEPS.map(s=>s.key);
 const GROUPS=[
  {id:'dom',label:'KGM · 국산차',types:['KGM','국산차'],steps:ALL},
  {id:'for',label:'외산차 · 현대해상',types:['외산차','현대해상'],steps:['un','aos','claim','fax']},
  {id:'none',label:'구분 없음',note:'등록 정보에서 차량 구분을 고르면 위 묶음으로 옮겨집니다',types:null,steps:ALL}
 ];
 const groupOf=r=>GROUPS.find(g=>g.types&&g.types.includes(r.carType))||GROUPS[GROUPS.length-1];
 const stepOf=k=>STEPS.find(s=>s.key===k);
 const plateKey=s=>String(s||'').replace(/\s+/g,'').toUpperCase();
 const progressOf=id=>((window._getCarProgress&&window._getCarProgress())||{})[id]||{};
 const records=()=>(window._carBoardList?window._carBoardList():[]);
 function newestFirst(a,b){
  const d=String(b.inDate||'').localeCompare(String(a.inDate||''));if(d)return d;
  const c=String(b.createdAt||'').localeCompare(String(a.createdAt||''));if(c)return c;
  return String(b.id||'').localeCompare(String(a.id||''));
 }
 // 단계 상태: UN접수는 차량 기록이 있으면 자동 완료
 function stateOf(r,key){
  if(key==='un')return {done:true,auto:true,at:r.createdAt||'',by:''};
  const v=progressOf(r.id)[key];
  return v&&typeof v==='object'?{done:!!v.done,at:v.at||'',by:v.by||''}:{done:false,at:'',by:''};
 }
 function stepsOf(r){const o={};groupOf(r).steps.forEach(k=>{o[k]=stateOf(r,k);});return o;}
 function when(iso){
  if(!iso)return '';const d=new Date(iso);if(isNaN(d))return '';
  const p=n=>String(n).padStart(2,'0');
  return (d.getMonth()+1)+'/'+d.getDate()+' '+p(d.getHours())+':'+p(d.getMinutes());
 }
 function tip(st,s){
  if(st.auto)return s.label+': 차량 기록이 있어 자동 완료';
  if(!st.at)return s.label+': 아직 안 함 · 누르면 완료로 표시';
  return s.label+': '+(st.done?'완료':'완료 취소')+' '+when(st.at)+(st.by?' · '+st.by:'')+' · 누르면 바꿈';
 }
 function chips(r){
  return groupOf(r).steps.map(k=>{
   const s=stepOf(k),st=stateOf(r,k);
   return '<button type="button" class="cp-chip'+(st.done?' on':'')+(st.auto?' auto':'')+'" data-id="'+esc(r.id)+'" data-k="'+esc(k)+'"'+(st.auto?' disabled':'')+' title="'+esc(tip(st,s))+'"><i>'+(st.done?'✓':'✗')+'</i>'+esc(s.label)+'</button>';
  }).join('');
 }
 // 현황목록과 같은 대상: 출고·미수리 출고·전손처리 제외
 const listed=()=>records().filter(r=>r.status!=='출고'&&r.status!=='미수리 출고'&&r.status!=='전손처리');
 function render(){
  const box=$('carProgressBody');if(!box)return;
  if(window._userRole!=='admin'){box.innerHTML='';return;}
  const q=plateKey(($('carProgressSearch')||{}).value||'').toLowerCase();
  const rows=listed().filter(r=>!q||plateKey(r.carNum).toLowerCase().includes(q)||String(r.carModel||'').toLowerCase().replace(/\s+/g,'').includes(q)).sort(newestFirst);
  const html=GROUPS.map(g=>{
   const list=rows.filter(r=>groupOf(r)===g);
   if(!list.length)return '';
   return '<section class="cp-group" data-g="'+g.id+'"><header><h3>'+esc(g.label)+'</h3>'+(g.note?'<span class="cp-note">'+esc(g.note)+'</span>':'')+'<b>'+list.length+'대</b></header>'
    +list.map(r=>{
     const st=stepsOf(r),keys=Object.keys(st),n=keys.filter(k=>st[k].done).length;
     return '<div class="cp-row'+(n===keys.length?' all':'')+'"><div class="cp-car"><span class="car-num" role="button" tabindex="0" onclick="openDetailModal(\''+esc(r.id)+'\')" title="클릭하여 상세보기">'+esc(r.carNum||'-')+'</span><span class="cp-model">'+esc(r.carModel||'-')+'</span></div>'
      +'<div class="cp-steps">'+chips(r)+'</div><span class="cp-count">'+n+'/'+keys.length+'</span></div>';
    }).join('')+'</section>';
  }).join('');
  box.innerHTML=html||'<div class="cp-empty">'+(q?'조건에 맞는 차량이 없습니다':'입고 중인 차량이 없습니다')+'</div>';
 }
 // 차량번호로 입고 중 기록 찾기 (출고완료 제외, 공백 무시, 여럿이면 가장 최근 입고)
 function findRecord(plate){
  const k=plateKey(plate);if(!k)return null;
  return records().filter(r=>r.status!=='출고'&&r.status!=='미수리 출고'&&plateKey(r.carNum)===k).sort(newestFirst)[0]||null;
 }
 function result(r){return {ok:true,id:r.id,plate:r.carNum,carType:r.carType||'',group:groupOf(r).label,steps:stepsOf(r)};}
 function get(plate){
  if(window._userRole!=='admin')return {ok:false,reason:'관리자 로그인이 필요합니다'};
  const r=findRecord(plate);
  return r?result(r):{ok:false,reason:'입고 중인 차량을 찾지 못했습니다: '+String(plate||'')};
 }
 async function setStep(plate,key,done){
  try{
   if(window._userRole!=='admin'||!window._saveCarProgress)return {ok:false,reason:'관리자 로그인이 필요합니다'};
   if(!stepOf(key))return {ok:false,reason:'없는 단계입니다: '+String(key)+' (가능: '+ALL.join(', ')+')'};
   if(typeof done!=='boolean')return {ok:false,reason:'세 번째 값은 true 또는 false 입니다'};
   const r=findRecord(plate);
   if(!r)return {ok:false,reason:'입고 중인 차량을 찾지 못했습니다: '+String(plate||'')};
   if(key==='un')return {ok:false,reason:'UN접수는 차량 기록이 있으면 자동 완료라 바꿀 수 없습니다',id:r.id,plate:r.carNum,steps:stepsOf(r)};
   if(!groupOf(r).steps.includes(key))return {ok:false,reason:groupOf(r).label+' 차량에는 '+stepOf(key).label+' 단계가 없습니다',id:r.id,plate:r.carNum,steps:stepsOf(r)};
   await window._saveCarProgress(r.id,key,done);
   try{render();}catch(e){}
   return result(r);
  }catch(e){return {ok:false,reason:'저장 실패: '+(e&&e.message||e)};}
 }
 window.unProgress={steps:ALL.slice(),get:get,set:setStep};
 window._renderCarProgress=function(){try{render();}catch(e){console.error('car progress:',e);}};
 document.addEventListener('click',async e=>{
  const c=e.target&&e.target.closest?e.target.closest('#carProgressBody .cp-chip'):null;
  if(!c||c.disabled)return;
  const r=records().find(x=>x.id===c.dataset.id);if(!r)return;
  const next=!stateOf(r,c.dataset.k).done;
  c.disabled=true;
  try{await window._saveCarProgress(r.id,c.dataset.k,next);}
  catch(err){if(window.showNotif)window.showNotif('저장 실패: '+(err&&err.message||err),true);}
  render();
 });
 document.addEventListener('input',e=>{if(e.target&&e.target.id==='carProgressSearch')render();});
})();
