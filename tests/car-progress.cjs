'use strict';
// 작업 진행 체크: 묶음·단계 칩·출고 제외·칩 토글·window.unProgress·휴대폰 줄 넘침 (가짜 데이터, Firebase 없음)
const fs=require('fs'),assert=require('assert/strict');
const {chromium}=require('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const shotDir=process.env.CP_SHOT_DIR||'';
(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true}),p=await b.newPage();
await p.route('**/*',route=>route.abort());
const html=fs.readFileSync('un/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');
await p.setContent(html);
await p.evaluate(css=>{const s=document.createElement('style');s.textContent=css;document.head.appendChild(s);},['styles.css','design-refresh.css','car-progress.css'].map(f=>fs.readFileSync('un/'+f,'utf8')).join('\n'));
await p.evaluate(()=>{
 for(const id of ['loadingScreen','loginScreen']){const el=document.getElementById(id);if(el)el.remove();}
 document.querySelectorAll('.page').forEach(e=>e.classList.remove('active'));document.getElementById('page-carprogress').classList.add('active');
 const recs=[
  {id:'a',carNum:'12가 3456',carModel:'토레스 EVX',carType:'KGM',status:'수리중',inDate:'2026-12-01'},
  {id:'b',carNum:'34나5678',carModel:'쏘렌토',carType:'국산차',status:'입고',inDate:'2026-12-02'},
  {id:'c',carNum:'56다7890',carModel:'BMW 520d',carType:'외산차',status:'수리대기',inDate:'2026-11-30'},
  {id:'d',carNum:'78라1234',carModel:'벤츠 E300',carType:'현대해상',status:'수리완료',inDate:'2026-11-29'},
  {id:'e',carNum:'90마5678',carModel:'렉스턴 스포츠 칸 쿨멘',carType:'',status:'입고',inDate:'2026-11-28'},
  {id:'f',carNum:'11바2222',carModel:'코란도',carType:'KGM',status:'출고',inDate:'2026-11-20'},
  {id:'g',carNum:'22사3333',carModel:'티볼리',carType:'KGM',status:'전손처리',inDate:'2026-11-21'},
  {id:'h',carNum:'12가3456',carModel:'토레스(예전 입고)',carType:'KGM',status:'출고',inDate:'2026-12-02'},
  {id:'i',carNum:'12가3456',carModel:'토레스(더 예전)',carType:'KGM',status:'수리중',inDate:'2026-10-01'}
 ];
 const prog={a:{boltRecep:{done:true,at:'2026-12-03T01:00:00Z',by:'admin@test'},ro:{done:true,at:'2026-12-03T01:05:00Z',by:'admin@test'}}};
 window.__saved=[];
 window._userRole='admin';window._userEmail='admin@test';
 window._carBoardList=()=>recs.map(r=>({...r}));
 window._getCarProgress=()=>prog;
 window._saveCarProgress=async(id,key,done)=>{const v={done:!!done,at:new Date().toISOString(),by:window._userEmail};prog[id]={...(prog[id]||{}),[key]:v};window.__saved.push([id,key,done]);return v;};
 window.openDetailModal=()=>{};
});
await p.addScriptTag({content:fs.readFileSync('un/app-car-progress.js','utf8')});
await p.evaluate(()=>window._renderCarProgress());
const info=await p.evaluate(()=>[...document.querySelectorAll('.cp-group')].map(g=>({g:g.dataset.g,rows:[...g.querySelectorAll('.cp-row')].map(r=>({car:r.querySelector('.car-num').textContent,chips:[...r.querySelectorAll('.cp-chip')].map(c=>(c.classList.contains('on')?'Y':'N')+c.dataset.k),count:r.querySelector('.cp-count').textContent}))})));
assert.deepEqual(info.map(g=>g.g),['dom','for','none']);
assert.deepEqual(info[0].rows.map(r=>r.car),['34나5678','12가 3456','12가3456'],'KGM+국산차, newest first, 출고·전손 제외');
assert.deepEqual(info[0].rows[1].chips,['Yun','YboltRecep','Yro','Nesti','Naos','Nclaim','Nfax']);assert.equal(info[0].rows[1].count,'3/7');
assert.deepEqual(info[1].rows.map(r=>r.car),['56다7890','78라1234']);
assert.deepEqual(info[1].rows[0].chips,['Yun','Naos','Nclaim','Nfax'],'외산차·현대해상은 BOLT 단계 없음');
assert.deepEqual(info[2].rows.map(r=>r.car),['90마5678']);
const tip=await p.getAttribute('.cp-chip[data-id="a"][data-k="ro"]','title');assert(tip.includes('admin@test')&&tip.includes('완료'),tip);
// 칩 누르면 저장하고 ✓로 바뀜, UN접수는 못 누름
await p.click('.cp-chip[data-id="a"][data-k="esti"]');await p.waitForFunction(()=>document.querySelector('.cp-chip[data-id="a"][data-k="esti"]').classList.contains('on'));
assert(await p.isDisabled('.cp-chip[data-id="a"][data-k="un"]'));
await p.click('.cp-chip[data-id="a"][data-k="ro"]');await p.waitForFunction(()=>!document.querySelector('.cp-chip[data-id="a"][data-k="ro"]').classList.contains('on'));
// 팩스: 모든 차에 있고 눌러서 켜고 끔 (외산차 포함)
await p.click('.cp-chip[data-id="c"][data-k="fax"]');await p.waitForFunction(()=>document.querySelector('.cp-chip[data-id="c"][data-k="fax"]').classList.contains('on'));
assert.equal(await p.locator('.cp-chip[data-k="fax"]').count(),await p.locator('.cp-row').count());
// window.unProgress
const api=await p.evaluate(async()=>{
 const u=window.unProgress;
 return {steps:u.steps,
  set1:await u.set('12가3456','aos',true), // 공백 무시, 출고 기록 h 제외, 최근 입고 a 선택
  setFor:await u.set('56다 7890','boltRecep',true),
  setUn:await u.set('12가3456','un',false),
  setBad:await u.set('12가3456','xyz',true),
  setNone:await u.set('11바2222','aos',true),
  setType:await u.set('12가3456','aos','yes'),
  get:u.get(' 56다7890 '),getNone:u.get('없는차'),saved:window.__saved};
});
assert.deepEqual(api.steps,['un','boltRecep','ro','esti','aos','claim','fax']);
assert.equal(api.set1.ok,true);assert.equal(api.set1.id,'a');assert.equal(api.set1.steps.aos.done,true);assert.equal(api.set1.steps.esti.done,true);assert.equal(api.set1.steps.ro.done,false);
for(const k of ['setFor','setUn','setBad','setNone','setType'])assert.equal(api[k].ok,false,k),assert(api[k].reason,k);
assert.equal(api.get.ok,true);assert.deepEqual(Object.keys(api.get.steps),['un','aos','claim','fax']);assert.equal(api.getNone.ok,false);
assert.deepEqual(api.saved,[['a','esti',true],['a','ro',false],['c','fax',true],['a','aos',true]]);
// 관리자가 아니면 막음
assert.equal((await p.evaluate(async()=>{window._userRole='staff';const r=await window.unProgress.set('12가3456','aos',false);window._userRole='admin';return r;})).ok,false);
for(const width of [360,390,844,1366]){
 await p.setViewportSize({width,height:900});await p.evaluate(()=>window._renderCarProgress());
 const r=await p.evaluate(()=>{const bad=[...document.querySelectorAll('#page-carprogress .cp-chip, #page-carprogress .cp-row')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length;return {bad,sw:document.documentElement.scrollWidth,w:innerWidth};});
 assert.equal(r.bad,0,JSON.stringify({width,...r}));assert(r.sw<=r.w+1,JSON.stringify({width,...r}));
 if(shotDir)await p.screenshot({path:shotDir+'/car-progress-'+width+'.png',fullPage:true});
}
console.log('PASS car progress: KGM+국산/외산+현대해상 groups, 현황목록 대상(출고·전손 제외), chip toggle+tooltip, UN auto, unProgress set/get (공백 무시·최근 입고·오류 사유·관리자만), no overflow 360~1366');
await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
