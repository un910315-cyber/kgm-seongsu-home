'use strict';
// 고객 요청·출고일 화면: 서버가 허용한 계정에만 메뉴가 나타나고, 두 탭·검색·처리 완료가 동작하는지 가짜 자료로 본다.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..'),output=path.resolve(root,'../cust-requests-qa');fs.mkdirSync(output,{recursive:true});
const mod=fs.readFileSync(path.join(root,'un/app-module.js'),'utf8').replace(/\r/g,''),pages=fs.readFileSync(path.join(root,'un/app-pages.js'),'utf8').replace(/\r/g,'');
const roles=mod.slice(mod.indexOf('  const ROLE_MENUS ='),mod.indexOf("  // 'blacklist' 페이지")),switcher=pages.slice(pages.indexOf('  function switchPage('),pages.indexOf('  function toggleOpsNav'));
const D=86400000,now=Date.now(),iso=n=>new Date(now+9*3600000+n*D).toISOString().slice(0,10);
const car=(i,carNum,carModel,name)=>({admission:'a'+i,carNum,carModel,name,phone:'0100000000'+i});
const data={requests:[
 {...car(1,'12가3456','토레스','가상 고객'),id:'r1',mode:'live',text:'전화 부탁드립니다. 오후 2시 이후가 편합니다.\n<b>뒷범퍼</b>도 같이 봐주세요.',created:now-3600000,done:null,notice:'sent'},
 {...car(2,'34나5678','렉스턴 스포츠','예시 고객'),id:'r2',mode:'live',text:'출고 전에 미리 연락 부탁드려요',created:now-D,done:null,notice:'failed'},
 {...car(3,'56다7890','티볼리','샘플 고객'),id:'r3',mode:'live',text:'처리된 요청',created:now-2*D,done:now,notice:'sent'}],
promises:[
 {...car(1,'12가3456','토레스','가상 고객'),current:{kind:'delay',text:'약 2~3주',due:iso(9),created:now-5*D},previous:[{kind:'repair',text:'약 1~2주',due:iso(-2),created:now-16*D}],failed:null},
 {...car(2,'34나5678','렉스턴 스포츠','예시 고객'),current:{kind:'repair',text:'약 1주 이내',due:iso(-1),created:now-8*D},previous:[],failed:null},
 {...car(3,'56다7890','티볼리','샘플 고객'),current:{kind:'repair',text:'부품 입고 후 안내',due:'',created:now-3*D},previous:[],failed:null},
 {...car(4,'78라1234','코란도','출고 고객'),current:{kind:'repair',text:'약 1주 이내',due:iso(-9),created:now-16*D},previous:[],failed:null}]};
const fixture=`window._userRole='admin';window._userEmail='fixture@local.test';window.showNotif=function(){};window.esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');window._getIdToken=async()=>'t';window.KGM_REPAIR_CONFIG={apiBase:location.origin};window.KgmRepairBridge={getRecords:()=>[1,2,3].map(i=>({id:'a'+i,status:'수리중'})).concat({id:'a4',status:'출고'})};${roles}${switcher}window.switchPage=switchPage;for(const id of ['loadingScreen','loginScreen'])document.getElementById(id)?.remove();document.body.style.overflow='';if(new URLSearchParams(location.search).get('dark'))document.body.classList.add('ui-dark');document.querySelectorAll('.nav-tab').forEach(t=>{const p=t.getAttribute('onclick')?.match(/switchPage\\('(.+?)'\\)/)?.[1];if(p)t.style.display=ROLE_MENUS.admin.includes(p)?'':'none';});`;
let allowed=true;
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://l');const json=(c,v)=>{res.statusCode=c;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
 if(url.pathname==='/api/staff/requests')return allowed?json(200,data):json(403,{error:'접근 권한이 없습니다.'});
 const m=url.pathname.match(/^\/api\/staff\/requests\/(\w+)\/done$/);if(m){let b='';req.on('data',c=>b+=c).on('end',()=>{const r=data.requests.find(x=>x.id===m[1]);r.done=JSON.parse(b).done?Date.now():null;json(200,r);});return;}
 if(url.pathname==='/fixture.js'){res.setHeader('Content-Type','text/javascript; charset=utf-8');return res.end(fixture);}
 if(url.pathname==='/un/'){let html=fs.readFileSync(path.join(root,'un/index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*href="https:[^>]*>/gi,'').replace(/<body([^>]*)>/,'<body$1><script>document.body.classList.add("ui-next")</script>').replace('</body>','<script defer src="/fixture.js"></script><script defer src="app-cust-requests.js"></script></body>');res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
 const file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 allowed=false;await page.goto(base+'/un/');await page.evaluate(()=>window._initCustRequests());assert(await page.locator('#tab-custrequests').isHidden(),'다른 관리자에게는 메뉴가 없다');await page.evaluate(()=>switchPage('custrequests'));assert.equal(await page.locator('#page-custrequests.active').count(),0);
 allowed=true;await page.evaluate(()=>window._initCustRequests());assert.equal(await page.locator('#crBadge').textContent(),'2');await page.locator('#tab-custrequests').click();
 assert.equal(await page.locator('.cr-row').count(),2);assert.match(await page.locator('.cr-row').first().innerText(),/12가3456[\s\S]*010-0000-0001[\s\S]*전화 부탁드립니다/);assert.equal(await page.locator('.cr-text b').count(),0,'고객 글은 글자 그대로');assert.match(await page.locator('#crList').innerText(),/문자 알림 실패/);
 await page.screenshot({path:path.join(output,'requests-1366.png')});
 await page.locator('[data-cr-tab=promises]').click();assert.equal(await page.locator('.cr-row').count(),3,'출고된 차 제외');const text=await page.locator('#crList').innerText();assert(text.indexOf('34나5678')<text.indexOf('12가3456'));assert.match(text,/1일 지남/);assert.match(text,/9일 남음/);assert.match(text,/날짜 미정/);assert.match(text,/이전 안내: 약 1~2주/);
 await page.screenshot({path:path.join(output,'promises-1366.png')});
 await page.locator('#crAll').check();assert.equal(await page.locator('.cr-row').count(),4);await page.locator('#crSearch').fill('토레스');assert.equal(await page.locator('.cr-row').count(),1);await page.locator('#crSearch').fill('');
 for(const width of [390,844])for(const t of ['requests','promises']){await page.setViewportSize({width,height:844});await page.locator('[data-cr-tab='+t+']').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'넘침 '+width+t);await page.screenshot({path:path.join(output,t+'-'+width+'.png')});}
 await page.setViewportSize({width:1366,height:900});await page.locator('[data-cr-tab=requests]').click();await page.locator('[data-cr-done=r1]').click();await page.locator('[data-cr-done=r1]').waitFor({state:'detached'});assert.equal(await page.locator('#crBadge').textContent(),'1');await page.locator('#crAll').check();assert.equal(await page.locator('.cr-row').count(),3);
 await page.goto(base+'/un/?dark=1');await page.evaluate(()=>window._initCustRequests());await page.locator('#tab-custrequests').click();await page.locator('[data-cr-tab=promises]').click();await page.screenshot({path:path.join(output,'promises-dark.png')});
 await page.goto(base+'/repair-guide/index.html?demo=1');await page.setViewportSize({width:390,height:844});await page.locator('.rg-request').scrollIntoViewIfNeeded();await page.locator('.rg-request').screenshot({path:path.join(output,'customer-390.png')});
 assert.deepEqual(errors,[]);console.log('PASS cust-requests');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
