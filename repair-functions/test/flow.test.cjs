'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),{Writable}=require('node:stream'),d=require('../domain.cjs');
const documents=new Map(),objects=new Map(),clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));let lock=Promise.resolve();
const get=key=>({exists:documents.has(key),data:()=>clone(documents.get(key))});
const db={collection(name){return {doc(id){const key=name+'/'+id;return {key,collection:sub=>db.collection(key+'/'+sub),get:async()=>get(key),set:async value=>documents.set(key,clone(value))};},async get(){return {docs:[...documents].filter(([k])=>k.startsWith(name+'/')).map(([k,v])=>({id:k.split('/')[1],data:()=>clone(v)}))};},orderBy(){return {limit(){return {get:async()=>({docs:[...documents].filter(([k])=>k.startsWith(name+'/')).map(([,v])=>({data:()=>clone(v)}))})};}};}};},runTransaction(fn){const task=lock.then(async()=>{const writes=[];const result=await fn({get:async ref=>get(ref.key),create:(ref,v)=>writes.push(()=>{assert(!documents.has(ref.key));documents.set(ref.key,clone(v));}),set:(ref,v)=>writes.push(()=>documents.set(ref.key,clone(v))),update:(ref,v)=>writes.push(()=>documents.set(ref.key,{...documents.get(ref.key),...clone(v)}))});writes.forEach(f=>f());return result;});lock=task.catch(()=>{});return task;}};
const admission={carNum:'12가3456',carModel:'토레스',name:'가상 고객',phone:'01000000000',inDate:'2026-10-16',insJacha:'가상 화재'};
const mocks={
 'firebase-functions/v2/https':{onRequest:(options,fn)=>{assert.equal(options.maxInstances,2);return fn;}},
 'firebase-functions/params':{defineSecret:()=>({value:()=> 'unit-test-secret-not-a-real-secret'})},
 './owner.cjs':{isOwner:email=>email==='admin@example.test'},
 'firebase-admin/app':{initializeApp:()=>{}},
 'firebase-admin/auth':{getAuth:()=>({verifyIdToken:async token=>{if(!['admin','staff','viewer','other-admin'].includes(token))throw Error();return {uid:token,email:token==='other-admin'?'admin@second.test':token+'@example.test',email_verified:true,name:'가상 직원'};}})},
 'firebase-admin/database':{getDatabase:()=>({ref:p=>({get:async()=>({val:()=>p.startsWith('allowedEmails/')?p.split('/')[1].split('@')[0]:p==='records/admission-a'||p==='records/admission-b'?clone(admission):null})})})},
 'firebase-admin/firestore':{getFirestore:name=>{assert.equal(name,'kgm-repair');return db;}},
 'firebase-admin/storage':{getStorage:()=>({bucket:()=>({file:path=>({save:async data=>{objects.set(path,Buffer.from(data));},createReadStream:()=>require('node:stream').Readable.from(objects.get(path))})})})}
};
global.fetch=async url=>{const p=new URL(url).pathname.slice(1,-5);return {ok:true,json:async()=>p.startsWith('allowedEmails/')?p.split('/')[1].split('@')[0]:p==='records/admission-a'||p==='records/admission-b'?clone(admission):null};};
const original=Module._load;Module._load=function(name,...args){return mocks[name]||original.call(this,name,...args);};const backend=require('../index.cjs'),handler=backend.kgmRepairApi;Module._load=original;
async function call(path,{method='GET',body,token='admin',query={},origin}={}){let value,code=200;const chunks=[];const res=new Writable({write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}});res.headersSent=false;res.set=()=>res;res.status=n=>{code=n;return res;};res.json=v=>{value=v;res.headersSent=true;};await handler({path,method,body,headers:{authorization:'Bearer '+token,...(origin?{origin}:{})},query},res);return {code,value,bytes:Buffer.concat(chunks)};}
const payload=(key,extra={})=>({admissionId:'admission-a',phone:'010-0000-0000',notice:'테스트 안내',expectedDeliveryDate:'2026-10-22',requestKey:key,scenario:'delivered',files:[{name:'견적서.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4\nvirtual fixture').toString('base64')}],...extra});
const token=row=>new URLSearchParams(new URL(row.link).hash.slice(1)).get('token');
test('isolated full flow: authorization, retry, immutable versions, links, confirm, resend and cancellation',async()=>{
 assert.equal((await call('/api/staff/config',{token:'wrong'})).code,401);
 assert.equal((await call('/api/staff/config',{token:'viewer'})).code,403);
 assert.equal((await call('/api/staff/config',{token:'staff'})).code,403);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:payload('staff-blocked-0001',{mode:'live'})})).code,403);
 assert.equal((await call('/api/staff/config',{origin:'https://evil.test'})).code,403);
 assert.equal((await call('/api/staff/config')).value.liveEnabled,true);
 assert.equal(documents.size,0,'read-only configuration creates no records');
 const input=payload('request-key-00000001');
 const [a,b]=await Promise.all([call('/api/staff/sends',{method:'POST',body:input}),call('/api/staff/sends',{method:'POST',body:input})]);
 assert.equal(a.code,200);assert.equal(a.value.id,b.value.id);assert.equal(documents.size,3);const first=a.value;
 assert.equal(first.message.text,require('../message.cjs').text(first.snapshot));assert.equal(first.snapshot.estimateVersion,1);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,notice:'changed'}})).code,409);
 const route='/api/customer/sends/'+first.id,t=token(first);
 assert.equal((await call(route,{token:'A'.repeat(43)})).code,404);
 assert.equal((await call(route,{token:t})).value.response,'pending');
 assert.equal((await call(route+'/file',{token:t,query:{id:'other-file'}})).code,404);
 const pdf=await call(route+'/file',{token:t,query:{id:first.snapshot.files[0].id}});assert.equal(pdf.bytes.toString(),'%PDF-1.4\nvirtual fixture');
 const c1=await call(route+'/confirm',{method:'POST',token:t}),c2=await call(route+'/confirm',{method:'POST',token:t});assert.deepEqual(c1.value,c2.value);assert.equal(c1.value.kind,'acknowledgment');
 admission.name='변경된 이름';
 const second=(await call('/api/staff/sends',{method:'POST',body:payload('request-key-00000002',{admissionId:'admission-b',scenario:'fallback-delivered'})})).value;
 assert.equal(second.snapshot.estimateVersion,1);assert.equal(second.channel,'lms');assert.equal(second.attempts.length,2);
 assert.equal((await call('/api/customer/sends/'+second.id,{token:t})).code,404);
 const resend=(await call('/api/staff/sends',{method:'POST',body:{admissionId:'admission-a',resendOf:first.id,requestKey:'request-key-00000003',scenario:'failed'}})).value;
 assert.equal(resend.snapshot.vehicle.name,'가상 고객');assert.equal(resend.version,1);assert.equal(resend.response,'pending');assert.equal(resend.delivery,'failed');assert.notEqual(resend.link,first.link);
 const updated=(await call('/api/staff/sends',{method:'POST',body:payload('request-key-00000004',{files:[{name:'new.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4\nnew estimate').toString('base64')}],scenario:'unknown'})})).value;
 assert.equal(updated.version,2);assert.equal(updated.delivery,'unknown');
 const unchanged=(await call('/api/staff/sends/'+first.id)).value;assert.deepEqual(unchanged.snapshot,first.snapshot);assert.deepEqual(unchanged.confirmation,c1.value);
 await call('/api/staff/sends/'+first.id+'/cancel',{method:'POST'});assert.equal((await call(route,{token:t})).code,410);assert.equal((await call(route+'/file',{token:t,query:{id:first.snapshot.files[0].id}})).code,410);
 assert.equal((await call('/api/customer/sends/'+resend.id,{token:token(resend)})).code,200);
 assert.equal((await call('/api/staff/manuals',{method:'PUT',token:'staff',body:{}})).code,403);
 assert.equal((await call('/api/staff/manuals',{method:'PUT',body:{id:'basic',title:'수정 안내',body:'변경 안내'}})).code,200);
 assert.equal((await call('/api/staff/sends/'+first.id)).value.snapshot.notice,'테스트 안내');
 assert.equal((await call('/api/staff/sends')).value.length,4);
});
test('file signature, size, expiry and simulated fallback failures',()=>{
 assert.throws(()=>d.prepareFiles([{name:'evil.pdf',type:'application/pdf',data:Buffer.from('<html>').toString('base64')}]));
 assert.throws(()=>d.checkToken({tokenHash:d.hash('A'.repeat(43)),expires:1},'A'.repeat(43)),e=>e.status===410);
 assert.equal(d.simulated('fallback-failed',1).delivery,'failed');assert.equal(d.simulated('fallback-failed',1).attempts.length,2);
 assert.throws(()=>d.validate(payload('request-key-00000005',{expectedDeliveryDate:'2026-02-30'})));
});
test('connected staff and mobile customer UI complete a test send and confirmation',async()=>{
 const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
 const {chromium}=require('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
 const root=path.resolve(__dirname,'../..');let base,liveUi=false;
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://local');
  if(url.pathname.startsWith('/api/')){let body='';for await(const chunk of req)body+=chunk;const result=await call(url.pathname,{method:req.method,body:body?JSON.parse(body):undefined,token:(req.headers.authorization||'').replace('Bearer ',''),query:Object.fromEntries(url.searchParams)});if(url.pathname==='/api/staff/config'&&!liveUi){result.value={...result.value,mode:'test',liveEnabled:false};}res.statusCode=result.code;res.setHeader('Content-Type',result.bytes.length?'application/pdf':'application/json');res.end(result.bytes.length?result.bytes:JSON.stringify(result.value));return;}
  if(url.pathname==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<script>window.KgmRepairBridge={role:'admin',config:{previewOnly:false,apiBase:location.origin},getToken:async()=>'admin',getRecords:()=>[${JSON.stringify({id:'admission-a',...admission})}]};</script><iframe id="staff" src="/un/repair-guide/" style="width:100%;height:1600px;border:0"></iframe>`);return;}
  if(url.pathname==='/repair-guide/server-config.js'){res.setHeader('Content-Type','text/javascript');res.end('window.KGM_REPAIR_CUSTOMER_API='+JSON.stringify(base));return;}
  let file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.statusCode=404;res.end();return;}
  res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({channel:'msedge',headless:true});try{
  const page=await browser.newPage({viewport:{width:1366,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/fixture');const frame=page.frameLocator('#staff');await frame.locator('#rg-search').fill('3456');await frame.locator('[data-admission]').click();
  await frame.locator('#rg-upload').setInputFiles({name:'견적서.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nUI test')});
  const count=documents.size;await frame.locator('#rg-preview').click();await frame.locator('#rg-preview-body [data-confirm]').click();assert.equal(documents.size,count);
  assert(await frame.locator('#rg-eta-ranges').isHidden());assert(await frame.locator('#rg-eta-date-wrap').isHidden());assert.equal(await frame.locator('#rg-date').inputValue(),'','no default expected date');
  await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/예상 출고/);assert.equal(documents.size,count,'repair needs an expected delivery choice');
  await frame.locator('[data-eta-mode="date"]').click();assert(await frame.locator('#rg-date').isVisible());await frame.locator('[data-eta-mode="range"]').click();await frame.locator('[data-range="1~2주"]').click();
  await frame.locator('#rg-send').click();await frame.locator('#rg-sent-open').waitFor();const newest=[...documents].filter(([k])=>k.startsWith('sends/')).map(([,v])=>v).sort((a,b)=>b.created-a.created)[0];
  assert.equal(newest.mode,'test');assert.equal(newest.snapshot.expectedDeliveryRange,'1~2주');assert.equal(newest.snapshot.expectedDeliveryDate,'');await frame.locator('#rg-send').click();await frame.locator('#rg-send').isEnabled();
  const customer=await browser.newPage({viewport:{width:390,height:844}});customer.on('pageerror',e=>errors.push(e.message));await customer.addInitScript(()=>{window.closeCalls=0;window.close=()=>{window.closeCalls++;};});await customer.goto(base+'/repair-guide/?id='+newest.id+'#token='+d.tokenFor(newest.id,'unit-test-secret-not-a-real-secret'));await customer.locator('[data-request]').click();assert.match(await customer.locator('.rg-request-status').innerText(),/적어주세요/);await customer.locator('#rg-request-text').fill('전화 부탁드립니다');await customer.locator('[data-request]').click();await customer.getByText(/요청사항이 접수되었습니다/).waitFor();assert.equal(await customer.locator('#rg-request-text').inputValue(),'');assert.equal([...documents].filter(([k])=>k.startsWith('customerRequests/')).length,1);await customer.locator('#rg-request-text').fill('확인만 누른 글');await customer.route('**/request',route=>route.abort());await customer.locator('[data-confirm]').click();await customer.getByText(/요청사항을 보내지 못했습니다/).waitFor();assert.equal(documents.get('sends/'+newest.id).confirmation,null);assert.equal(await customer.locator('#rg-request-text').inputValue(),'확인만 누른 글');await customer.unroute('**/request');await customer.locator('[data-confirm]').click();await customer.getByText(/확인 일시:/).waitFor();assert.equal([...documents].filter(([k,v])=>k.startsWith('customerRequests/')&&v.text==='확인만 누른 글').length,1);[...documents.keys()].filter(k=>k.startsWith('customerRequest')).forEach(k=>documents.delete(k));await customer.waitForFunction(()=>window.closeCalls===1);assert.equal(await customer.locator('[data-confirm]').innerText(),'닫기');const confirmedAt=documents.get('sends/'+newest.id).confirmation.created;await customer.locator('[data-confirm]').click();await customer.waitForFunction(()=>window.closeCalls===2);assert.equal(documents.get('sends/'+newest.id).confirmation.created,confirmedAt);assert.equal(new URL(customer.url()).hash,'');await customer.reload();await customer.getByText(/확인 일시:/).waitFor();assert.match(await customer.locator('.rg-date').innerText(),/예상 출고\s+약 1~2주 \(\d+월 \d+일 안내 기준\)/);assert(await customer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await frame.locator('[data-tab="history"]').click();await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.locator('#rg-detail').waitFor();assert.match(await frame.locator('#rg-detail').innerText(),/고객 확인 기록/);assert.deepEqual(errors,[]);
  await frame.locator('[data-tab="send"]').click();await frame.locator('.staff-kind [data-kind="deductible"]').click();
  assert(await frame.locator('#rg-repair-fields').isHidden());assert(await frame.locator('#rg-message-button').isHidden());
  await page.evaluate(()=>window.addEventListener('message',e=>{const f=document.getElementById('staff');if(e.origin===location.origin&&e.source===f.contentWindow&&e.data?.type==='kgm-repair-focus')f.scrollIntoView({block:'start'});}));
  const beforeDeductible=documents.size;await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/자기부담금/);assert.equal(documents.size,beforeDeductible);
  await frame.locator('#rg-amount').fill('200000');assert.match(await frame.locator('#rg-message').innerText(),/200,000원/);
  await frame.locator('#rg-preview').click();assert.match(await frame.locator('#rg-preview-body').innerText(),/200,000원/);assert.equal(documents.size,beforeDeductible);await frame.locator('#rg-preview-dialog > .rg-close').click();
  await frame.locator('#rg-send').click();await frame.getByText('테스트 발송 기록을 저장했습니다.',{exact:true}).waitFor();assert.equal(await frame.locator('#rg-sent-open').count(),0);
  const deductible=[...documents.values()].find(r=>r.kind==='deductible');assert.equal(deductible.snapshot.amount,200000);assert.equal(deductible.message.text,await frame.locator('#rg-message').innerText());
  const output=path.resolve(root,'../../outputs');fs.mkdirSync(output,{recursive:true});
  await frame.locator('body').screenshot({path:path.join(output,'deductible-guide-desktop.png')});
  for(const width of [390,844]){await page.setViewportSize({width,height:1000});assert(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'deductible overflow '+width);}await page.setViewportSize({width:1366,height:1000});
  await frame.locator('[data-tab="history"]').click();await frame.locator('#rg-history-kind').selectOption('deductible');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/자기부담금 안내/}).waitFor();
  assert.match(await frame.locator('#rg-detail').innerText(),/200,000원/);assert.equal(await frame.locator('#rg-open-link,#rg-cancel').count(),0);assert.match(await frame.locator('#rg-history-rows').innerText(),/확인 대상 아님/);
  await frame.locator('#rg-resend').click();await frame.getByText(deductible.id,{exact:true}).waitFor();assert.equal([...documents.values()].filter(r=>r.kind==='deductible').length,2);
  await frame.locator('[data-tab="send"]').click();await frame.locator('.staff-kind [data-kind="accident"]').click();
  assert(await frame.locator('#rg-repair-fields').isHidden());assert(await frame.locator('#rg-deductible-fields').isHidden());assert(await frame.locator('#rg-message-button').isHidden());
  assert.match(await frame.locator('#rg-message').innerText(),new RegExp(admission.carNum+' 차량의 사고 접수가 완료되었습니다'));assert.match(await frame.locator('#rg-message-extra').innerText(),/운영시간/);
  const beforeAccident=documents.size;await frame.locator('#rg-preview').click();assert.match(await frame.locator('#rg-preview-body').innerText(),/사고 접수 안내 미리보기/);assert.equal(documents.size,beforeAccident);await frame.locator('#rg-preview-dialog > .rg-close').click();
  await frame.locator('#rg-send').click();await frame.getByText('테스트 발송 기록을 저장했습니다.',{exact:true}).waitFor();assert.equal(await frame.locator('#rg-sent-open').count(),0);
  const accident=[...documents.values()].find(r=>r.kind==='accident');assert.equal(accident.message.templateId,'KA01TP261118050621649Ctkgu0sOpEX');assert.equal(accident.message.text,await frame.locator('#rg-message').innerText());
  await frame.locator('body').screenshot({path:path.join(output,'accident-guide-desktop.png')});
  for(const width of [390,844]){await page.setViewportSize({width,height:1000});assert(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'accident overflow '+width);}await page.setViewportSize({width:1366,height:1000});
  await frame.locator('[data-tab="history"]').click();await frame.locator('#rg-history-kind').selectOption('accident');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/사고 접수 안내/}).waitFor();
  assert.doesNotMatch(await frame.locator('#rg-detail').innerText(),/자기부담금/);assert.equal(await frame.locator('#rg-open-link,#rg-cancel').count(),0);assert.match(await frame.locator('#rg-history-rows').innerText(),/사고 접수 안내/);
  await frame.locator('#rg-resend').click();await frame.getByText(accident.id,{exact:true}).waitFor();assert.equal([...documents.values()].filter(r=>r.kind==='accident').length,2);assert.deepEqual(errors,[]);
  await frame.locator('[data-tab="send"]').click();await frame.locator('.staff-kind [data-kind="vat"]').click();
  assert(await frame.locator('#rg-repair-fields').isHidden());assert(await frame.locator('#rg-vat-row').isVisible());assert(await frame.locator('#rg-message-button').isHidden());
  const beforeVat=documents.size;await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/공급가액/);assert.equal(documents.size,beforeVat);
  await frame.locator('#rg-amount').fill('1000000');assert.equal(await frame.locator('#rg-vat').inputValue(),'100,000');
  assert.match(await frame.locator('#rg-message').innerText(),/수리비\(공급가액\): 1,000,000원/);assert.match(await frame.locator('#rg-message').innerText(),/부가세: 100,000원/);
  await frame.locator('#rg-vat').fill('90909');assert.match(await frame.locator('#rg-message').innerText(),/부가세: 90,909원/);
  await frame.locator('#rg-preview').click();assert.match(await frame.locator('#rg-preview-body').innerText(),/부가세 안내 미리보기/);assert.equal(documents.size,beforeVat);await frame.locator('#rg-preview-dialog > .rg-close').click();
  await frame.locator('#rg-send').click();await frame.getByText('테스트 발송 기록을 저장했습니다.',{exact:true}).waitFor();assert.equal(await frame.locator('#rg-sent-open').count(),0);
  const vatRow=[...documents.values()].find(r=>r.kind==='vat');assert.equal(vatRow.snapshot.amount,1000000);assert.equal(vatRow.snapshot.vat,90909);assert.equal(vatRow.message.text,await frame.locator('#rg-message').innerText());
  for(const width of [390,844]){await page.setViewportSize({width,height:1000});assert(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'vat overflow '+width);}await page.setViewportSize({width:1366,height:1000});
  await frame.locator('[data-tab="history"]').click();await frame.locator('#rg-history-kind').selectOption('vat');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/부가세 안내/}).waitFor();
  assert.match(await frame.locator('#rg-detail').innerText(),/90,909원/);assert.equal(await frame.locator('#rg-open-link,#rg-cancel').count(),0);
  await frame.locator('[data-tab="send"]').click();await frame.locator('#rg-reset').click();assert.equal(await frame.locator('#rg-amount').inputValue(),'');await frame.locator('.staff-kind [data-kind="repair"]').click();assert(await frame.locator('#rg-upload').isVisible());assert(await frame.locator('#rg-amount').isHidden());
  await frame.locator('#rg-search').fill('3456');await frame.locator('[data-admission]').click();await frame.locator('.staff-kind [data-kind="delay"]').click();
  assert(await frame.locator('#rg-eta-fields').isVisible());assert(await frame.locator('#rg-repair-fields').isHidden());assert(await frame.locator('#rg-deductible-fields').isHidden());assert(await frame.locator('#rg-message-button').isHidden());assert.match(await frame.locator('#rg-message-extra').innerText(),/운영시간/);
  const beforeDelay=documents.size;await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/예상 출고/);assert.equal(documents.size,beforeDelay);
  await frame.locator('[data-eta-mode="range"]').click();await frame.locator('[data-range="2~3주"]').click();assert.match(await frame.locator('#rg-message').innerText(),/■ 변경된 예상 출고: 약 2~3주/);
  await frame.locator('#rg-preview').click();assert.match(await frame.locator('#rg-preview-body').innerText(),/출고 지연 안내 미리보기/);assert.equal(documents.size,beforeDelay);await frame.locator('#rg-preview-dialog > .rg-close').click();
  await frame.locator('#rg-send').click();await frame.getByText(/고객 안내 화면의 예상 출고도 약 2~3주/).waitFor();assert.equal(await frame.locator('#rg-sent-open').count(),0);
  const delayRow=[...documents.values()].find(r=>r.kind==='delay');assert.equal(delayRow.snapshot.expectedDeliveryRange,'2~3주');assert.equal(delayRow.message.text,await frame.locator('#rg-message').innerText());assert.equal(delayRow.message.templateId,'KA01TP261203040927641ErIvGOGwOvv');
  await customer.reload();assert.match(await customer.locator('.rg-date').innerText(),/약 2~3주/);assert.match(await customer.locator('.rg-date').innerText(),/출고 일정이 변경되어/);
  await frame.locator('.staff-kind [data-kind="release"]').click();assert(await frame.locator('#rg-release-fields').isVisible());assert(await frame.locator('#rg-eta-fields').isHidden());assert(await frame.locator('#rg-jacha-shortcut').isVisible());assert.match(await frame.locator('#rg-jacha-shortcut').innerText(),/가상 화재/);
  const beforeRelease=documents.size;await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/출고일/);assert.equal(documents.size,beforeRelease);
  await frame.locator('#rg-release-date').fill('2026-12-05');assert.equal(await frame.locator('#rg-release-text').inputValue(),'12월 5일(토)');assert.match(await frame.locator('#rg-message').innerText(),/■ 출고 예정일: 12월 5일\(토\)/);
  await frame.locator('#rg-release-text').fill('12월 5일(토) 오후');assert.match(await frame.locator('#rg-message').innerText(),/■ 출고 예정일: 12월 5일\(토\) 오후/);
  for(const width of [390,844]){await page.setViewportSize({width,height:1000});assert(await frame.locator('body').evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'release overflow '+width);}await page.setViewportSize({width:1366,height:1000});
  await frame.locator('#rg-send').click();await frame.getByText('테스트 발송 기록을 저장했습니다.',{exact:true}).waitFor();
  const releaseRow=[...documents.values()].find(r=>r.kind==='release');assert.equal(releaseRow.snapshot.releaseText,'12월 5일(토) 오후');assert.equal(releaseRow.message.text,await frame.locator('#rg-message').innerText());assert.equal(releaseRow.message.sms,null);
  await frame.locator('body').screenshot({path:path.join(output,'release-guide-desktop.png')});
  await frame.locator('[data-tab="history"]').click();await frame.locator('#rg-history-kind').selectOption('release');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/출고 안내/}).waitFor();assert.match(await frame.locator('#rg-detail').innerText(),/12월 5일\(토\) 오후/);assert.doesNotMatch(await frame.locator('#rg-detail').innerText(),/자기부담금/);
  await frame.locator('#rg-history-kind').selectOption('delay');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/출고 지연 안내/}).waitFor();assert.match(await frame.locator('#rg-detail').innerText(),/약 2~3주/);
  await frame.locator('[data-tab="send"]').click();await frame.locator('#rg-to-deductible').click();assert.equal(await frame.locator('.staff-kind [data-kind="deductible"]').getAttribute('aria-checked'),'true');assert(await frame.locator('#rg-amount').isVisible());assert.match(await frame.locator('#rg-message').innerText(),new RegExp(admission.carNum));assert.deepEqual(errors,[]);
  // 7번 프라자 입고 안내: 고객 번호 자동입력 없음, 견적금액·프라자명·견적서·출고예정 입력, 고객 확인 버튼 없음
  await frame.locator('.staff-kind [data-kind="plaza"]').click();assert.equal(await frame.locator('.staff-kind [data-kind="plaza"]').getAttribute('aria-checked'),'true');
  assert(await frame.locator('#rg-plaza-fields').isVisible());assert(await frame.locator('#rg-notice-block').isHidden());assert(await frame.locator('#rg-eta-fields').isVisible());assert(await frame.locator('#rg-deductible-fields').isHidden());
  assert.equal(await frame.locator('#rg-phone').inputValue(),'','plaza must not default to the customer phone');
  assert.match(await frame.locator('#rg-template-status').innerText(),/승인된 알림톡 템플릿/);assert.equal((await frame.locator('#rg-message-button').innerText()).trim(),'견적서 확인');
  const beforePlaza=documents.size;await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/프라자명/);assert.equal(documents.size,beforePlaza);
  await frame.locator('#rg-plaza-name').fill('성북프라자');await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/견적금액/);
  await frame.locator('#rg-plaza-amount').fill('1320000');await frame.locator('#rg-phone').fill('010-1111-2222');await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/견적서/);
  await frame.locator('#rg-upload').setInputFiles([{name:'견적서1.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nplaza one')},{name:'견적서2.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nplaza two')}]);
  await frame.locator('#rg-send').click();assert.match(await frame.locator('#staff-error').innerText(),/예상 출고/);assert.equal(documents.size,beforePlaza);
  await frame.locator('[data-eta-mode="range"]').click();await frame.locator('[data-range="1~2주"]').click();
  const plazaText=await frame.locator('#rg-message').innerText();assert.match(plazaText,/차량이 입고되어 안내드립니다/);assert.match(plazaText,/출고예정일: 약 1~2주/);
  await frame.locator('#rg-preview').click();assert.match(await frame.locator('#rg-preview-body').innerText(),/프라자 입고 안내/);assert.equal(await frame.locator('#rg-preview-body [data-confirm]').count(),0);assert.equal(documents.size,beforePlaza);await frame.locator('#rg-preview-dialog > .rg-close').click();
  await frame.locator('#rg-send').click();await frame.getByText('테스트 발송 기록을 저장했습니다.',{exact:true}).waitFor();await frame.locator('#rg-sent-open').waitFor();
  const plazaRow=[...documents].filter(([k])=>k.startsWith('sends/')).map(([,v])=>v).filter(r=>r.kind==='plaza').sort((a,b)=>b.created-a.created)[0];assert.equal(plazaRow.snapshot.files.length,2);assert.equal(plazaRow.snapshot.vehicle.phone,'01011112222');assert.equal(plazaRow.snapshot.amount,1320000);
  const plazaPage=await browser.newPage({viewport:{width:390,height:844}});plazaPage.on('pageerror',e=>errors.push(e.message));await plazaPage.goto(base+'/repair-guide/?id='+plazaRow.id+'#token='+d.tokenFor(plazaRow.id,'unit-test-secret-not-a-real-secret'));await plazaPage.locator('.rg-file').first().waitFor();
  assert.equal(await plazaPage.locator('.rg-file').count(),2);assert.equal(await plazaPage.locator('[data-confirm]').count(),0);const plazaBody=await plazaPage.locator('body').innerText();assert.match(plazaBody,/프라자 입고 안내/);assert.match(plazaBody,/1,320,000원/);assert.match(plazaBody,/성북프라자 담당자님/);assert(!plazaBody.includes(admission.name),'customer name must not appear on plaza page');assert(await plazaPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await frame.locator('[data-tab="history"]').click();await frame.locator('#rg-history-kind').selectOption('plaza');await frame.getByRole('button',{name:'보기',exact:true}).first().click();await frame.getByRole('heading',{name:/프라자 입고 안내/}).first().waitFor();assert.match(await frame.locator('#rg-detail').innerText(),/성북프라자/);assert.match(await frame.locator('#rg-detail').innerText(),/1,320,000원/);assert.equal(await frame.locator('#rg-detail-files button').count(),2);assert.deepEqual(errors,[]);
  await frame.locator('[data-tab="send"]').click();
  liveUi=true;await page.reload();await frame.getByRole('button',{name:'알림톡 발송',exact:true}).waitFor();assert(await frame.locator('#rg-scenario').isHidden());assert.match(await frame.locator('#rg-mode-badge').innerText(),/실제 알림톡 발송/);assert.deepEqual(errors,[]);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});

test('deployed webhook handler authenticates and deduplicates reports without touching customer confirmation',async()=>{
 const sendId='f'.repeat(64),row={id:sendId,mode:'live',snapshot:{vehicle:{phone:'01000000000'}},provider:{groupId:'G1',fallbackEnabled:true},attempts:[],events:[],response:'confirmed',confirmation:{created:1}};documents.set('sends/'+sendId,row);
 const event={messageId:'M1',groupId:'G1',customFields:{kgmSendId:sendId},to:'01000000000',type:'ATA',statusCode:'4000',dateReported:'2026-10-16T00:00:00Z'};
 async function hook(secret,body=[event]){let code=200,value;const res={set(){},status(n){code=n;return this;},json(x){value=x;}};await backend.kgmSolapiWebhook({method:'POST',headers:{'x-solapi-secret':secret,'x-solapi-event-name':'SINGLE-REPORT'},body},res);return {code,value};}
 assert.equal((await hook('wrong')).code,401);const secret=require('crypto').createHash('sha1').update('unit-test-secret-not-a-real-secret').digest('hex');assert.equal((await hook(secret)).code,200);assert.equal((await hook(secret)).code,200);const updated=documents.get('sends/'+sendId);assert.equal(updated.delivery,'delivered');assert.equal(updated.attempts.length,1);assert.equal(updated.events.length,1);assert.deepEqual(updated.confirmation,{created:1});
});

test('live staff dispatch uses one durable claim and waits for delivery reports',async()=>{
 const previousFetch=global.fetch;let dispatches=0;
 global.fetch=async(url,options)=>{if(String(url).includes('/messages/v4/send-many/detail')){dispatches++;const request=JSON.parse(options.body);assert.equal(request.messages.length,1);assert.equal(request.messages[0].kakaoOptions.templateId,require('../message.cjs').approvedTemplate.id);return {ok:true,json:async()=>({messageList:[{messageId:'LIVE_MESSAGE'}],failedMessageList:[],groupInfo:{groupId:'LIVE_GROUP'}})};}return previousFetch(url,options);};
 try{const input=payload('request-live-00000001',{mode:'live'});const [a,b]=await Promise.all([call('/api/staff/sends',{method:'POST',body:input}),call('/api/staff/sends',{method:'POST',body:input})]);assert.equal(a.code,200);assert.equal(b.code,200);assert.equal(a.value.id,b.value.id);assert.equal(dispatches,1);assert.equal(a.value.delivery,'requested');assert.equal(a.value.mode,'live');assert(!a.value.events.some(e=>e.kind==='delivery_result'));await call('/api/staff/sends',{method:'POST',body:input});assert.equal(dispatches,1);assert.equal(a.value.confirmation,null);}finally{global.fetch=previousFetch;}
});

test('deductible uses its approved template, immutable amount, no estimate/link/confirmation, and preserves repair records',async()=>{
 const versionsBefore=clone([...documents].filter(([k])=>k.startsWith('versions/')||k.startsWith('admissions/'))),objectsBefore=objects.size;
 const repairsBefore=clone([...documents].filter(([k,v])=>k.startsWith('sends/')&&v.kind!=='deductible'));
 const input={kind:'deductible',mode:'test',admissionId:'admission-a',phone:'01000000000',amount:200000,requestKey:'deductible-request-0001',scenario:'fallback-delivered',files:[]};
 const [a,b]=await Promise.all([call('/api/staff/sends',{method:'POST',body:input}),call('/api/staff/sends',{method:'POST',body:input})]);
 assert.equal(a.code,200);assert.equal(a.value.id,b.value.id);const row=a.value;
 assert.equal(row.kind,'deductible');assert.equal(row.snapshot.amount,200000);assert.equal(row.message.templateId,'KA01TP261019092629941aRA99IN7rgE');
 assert.deepEqual(row.message.variables,{'#{차량번호}':admission.carNum,'#{차종}':admission.carModel,'#{금액}':'200,000'});
 assert(row.message.text.includes('200,000원'));assert(row.message.text.includes('02-465-558200'));
 assert.equal(row.link,null);assert.equal(row.version,null);assert.equal(row.confirmation,null);assert.equal(row.response,'not_required');assert.equal(row.snapshot.files.length,0);assert.equal(row.channel,'lms');
 assert(!row.message.sms.includes('/repair-guide/'));assert.equal(objects.size,objectsBefore);
 assert.deepEqual([...documents].filter(([k])=>k.startsWith('versions/')||k.startsWith('admissions/')),versionsBefore);
 const route='/api/customer/sends/'+row.id,t=d.tokenFor(row.id,'unit-test-secret-not-a-real-secret');
 for(const suffix of ['','/confirm','/file'])assert.equal((await call(route+suffix,{method:suffix==='/confirm'?'POST':'GET',token:t})).code,404);
 assert.equal((await call('/api/staff/sends/'+row.id+'/cancel',{method:'POST'})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,amount:300000}})).code,409);
 for(const amount of [0,-1,1.5,1000000000,'1e5','200,000','abc'])assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,requestKey:'deductible-invalid-0001',amount}})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,kind:'unregistered'}})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:input})).code,403);
 const resend=(await call('/api/staff/sends',{method:'POST',body:{admissionId:input.admissionId,resendOf:row.id,requestKey:'deductible-resend-0001',scenario:'failed',amount:999999}})).value;
 assert.notEqual(resend.id,row.id);assert.equal(resend.kind,'deductible');assert.equal(resend.snapshot.amount,200000);assert.deepEqual(resend.message,row.message);
 assert.deepEqual([...documents].filter(([k,v])=>k.startsWith('sends/')&&v.kind!=='deductible'),repairsBefore);
 const originalFetch=global.fetch;let dispatches=0;
 global.fetch=async(url,options)=>{if(String(url).includes('/messages/v4/send-many/detail')){dispatches++;const request=JSON.parse(options.body),m=request.messages[0];assert.equal(m.kakaoOptions.templateId,row.message.templateId);assert.deepEqual(m.kakaoOptions.variables,row.message.variables);assert.equal(m.text,row.message.text);assert(m.replacements[0].text.includes('200,000원'));return {ok:true,json:async()=>({messageList:[{messageId:'DEDUCTIBLE_LIVE'}],failedMessageList:[],groupInfo:{groupId:'DEDUCTIBLE_GROUP'}})};}return originalFetch(url,options);};
 try{const live={...input,mode:'live',requestKey:'deductible-live-00001'};const results=await Promise.all([call('/api/staff/sends',{method:'POST',body:live}),call('/api/staff/sends',{method:'POST',body:live})]);assert(results.every(r=>r.code===200));assert.equal(dispatches,1);assert.equal(results[0].value.delivery,'requested');}finally{global.fetch=originalFetch;}
});
test('accident notice uses its approved template, car number only, no files/link/confirmation, and leaves other records',async()=>{
 const versionsBefore=clone([...documents].filter(([k])=>k.startsWith('versions/')||k.startsWith('admissions/'))),objectsBefore=objects.size;
 const othersBefore=clone([...documents].filter(([k,v])=>k.startsWith('sends/')&&v.kind!=='accident'));
 const input={kind:'accident',mode:'test',admissionId:'admission-a',phone:'01000000000',requestKey:'accident-request-00001',scenario:'delivered',files:[]};
 const [a,b]=await Promise.all([call('/api/staff/sends',{method:'POST',body:input}),call('/api/staff/sends',{method:'POST',body:input})]);
 assert.equal(a.code,200);assert.equal(a.value.id,b.value.id);const row=a.value;
 assert.equal(row.kind,'accident');assert.equal(row.message.templateId,'KA01TP261118050621649Ctkgu0sOpEX');
 assert.deepEqual(row.message.variables,{'#{차량번호}':admission.carNum});
 assert(row.message.text.includes(admission.carNum+' 차량의 사고 접수가 완료되었습니다.'));assert(!row.message.text.includes('#{'));
 assert.equal(row.link,null);assert.equal(row.version,null);assert.equal(row.confirmation,null);assert.equal(row.response,'not_required');assert.equal(row.expires,null);assert.equal(row.snapshot.files.length,0);assert.equal(row.snapshot.amount,undefined);
 assert(!row.message.sms.includes('/repair-guide/'));assert(row.message.sms.includes('운영시간'));assert.equal(objects.size,objectsBefore);
 assert.deepEqual([...documents].filter(([k])=>k.startsWith('versions/')||k.startsWith('admissions/')),versionsBefore);
 const route='/api/customer/sends/'+row.id,t=d.tokenFor(row.id,'unit-test-secret-not-a-real-secret');
 for(const suffix of ['','/confirm','/file'])assert.equal((await call(route+suffix,{method:suffix==='/confirm'?'POST':'GET',token:t})).code,404);
 assert.equal((await call('/api/staff/sends/'+row.id+'/cancel',{method:'POST'})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,requestKey:'accident-files-000001',files:[{name:'a.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4').toString('base64')}]}})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,requestKey:'accident-phone-000001',phone:'123'}})).code,400);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:input})).code,403);
 const resend=(await call('/api/staff/sends',{method:'POST',body:{admissionId:input.admissionId,resendOf:row.id,requestKey:'accident-resend-00001',scenario:'failed'}})).value;
 assert.notEqual(resend.id,row.id);assert.equal(resend.kind,'accident');assert.deepEqual(resend.message,row.message);
 assert.equal((await call('/api/staff/sends',{method:'POST',body:{admissionId:input.admissionId,resendOf:row.id,requestKey:'accident-resend-00002',kind:'deductible'}})).code,400);
 assert.deepEqual([...documents].filter(([k,v])=>k.startsWith('sends/')&&v.kind!=='accident'),othersBefore);
 const originalFetch=global.fetch;let dispatches=0;
 global.fetch=async(url,options)=>{if(String(url).includes('/messages/v4/send-many/detail')){dispatches++;const request=JSON.parse(options.body),m=request.messages[0];assert.equal(m.kakaoOptions.templateId,'KA01TP261118050621649Ctkgu0sOpEX');assert.deepEqual(m.kakaoOptions.variables,{'#{차량번호}':admission.carNum});assert.equal(m.text,row.message.text);return {ok:true,json:async()=>({messageList:[{messageId:'ACCIDENT_LIVE'}],failedMessageList:[],groupInfo:{groupId:'ACCIDENT_GROUP'}})};}return originalFetch(url,options);};
 try{const live={...input,mode:'live',requestKey:'accident-live-0000001'};const results=await Promise.all([call('/api/staff/sends',{method:'POST',body:live}),call('/api/staff/sends',{method:'POST',body:live})]);assert(results.every(r=>r.code===200));assert.equal(dispatches,1);assert.equal(results[0].value.delivery,'requested');}finally{global.fetch=originalFetch;}
});
test('vat notice stores supply amount and VAT, no files/link/confirmation, and rejects bad input',async()=>{
 const input={kind:'vat',mode:'test',admissionId:'admission-a',phone:'01000000000',amount:1000000,vat:100000,requestKey:'vat-request-0000001',scenario:'delivered',files:[]};
 const r1=await call('/api/staff/sends',{method:'POST',body:input});assert.equal(r1.code,200);const row=r1.value;
 assert.equal(row.kind,'vat');assert.equal(row.message.templateId,'KA01TP261124002618715TuwL0I9iwZo');assert.equal(row.snapshot.amount,1000000);assert.equal(row.snapshot.vat,100000);
 assert.equal(row.message.variables['#{공급가액}'],'1,000,000');assert.equal(row.message.variables['#{부가세}'],'100,000');assert(!row.message.text.includes('#{'));
 assert.equal(row.link,null);assert.equal(row.version,null);assert.equal(row.confirmation,null);assert.equal(row.response,'not_required');assert.equal(row.expires,null);assert.equal(row.snapshot.files.length,0);
 assert.equal((await call('/api/staff/sends/'+row.id+'/cancel',{method:'POST'})).code,400);
 for(const [key,patch] of [['a',{vat:undefined}],['b',{vat:0}],['c',{vat:'1.5'}],['d',{amount:0}],['e',{amount:undefined}],['f',{files:[{name:'a.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4').toString('base64')}]}]])assert.equal((await call('/api/staff/sends',{method:'POST',body:{...input,requestKey:'vat-bad-000000'+key,...patch}})).code,400,'vat bad '+key);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:{...input,requestKey:'vat-staff-0000001'}})).code,403);
 const resend=(await call('/api/staff/sends',{method:'POST',body:{admissionId:input.admissionId,resendOf:row.id,requestKey:'vat-resend-0000001',scenario:'failed'}})).value;
 assert.notEqual(resend.id,row.id);assert.equal(resend.kind,'vat');assert.deepEqual(resend.message,row.message);assert.equal(resend.snapshot.vat,100000);
});
test('release and delay notices: approved templates, no link/fallback, validation, delivery update for customer page, provider error shown',async()=>{
 const m=require('../message.cjs'),base={mode:'test',admissionId:'admission-a',phone:'01000000000',scenario:'delivered',files:[]};
 const send=body=>call('/api/staff/sends',{method:'POST',body});
 // 입고 및 수리 안내: 기간 저장, 날짜·기간 동시·없는 기간은 거부, 예전처럼 날짜만도 그대로
 assert.equal((await send(payload('repair-both-0000001',{expectedDeliveryRange:'1~2주'}))).code,400);
 assert.equal((await send(payload('repair-badrange-001',{expectedDeliveryDate:'',expectedDeliveryRange:'5주'}))).code,400);
 const repair=(await send(payload('repair-range-000001',{expectedDeliveryDate:'',expectedDeliveryRange:'부품 입고 후 안내'}))).value;
 assert.equal(repair.snapshot.expectedDeliveryRange,'부품 입고 후 안내');assert.equal(repair.message.text,m.text(repair.snapshot));
 const dated=(await send(payload('repair-date-0000001'))).value;assert.equal(dated.snapshot.expectedDeliveryDate,'2026-10-22');assert.equal(dated.snapshot.expectedDeliveryRange,'');
 const view=async row=>(await call('/api/customer/sends/'+row.id,{token:token(row)})).value.snapshot;
 let v=await view(repair);assert.equal(v.deliveryBasis,repair.created);assert.equal(v.deliveryChanged,undefined);assert.equal(v.expectedDeliveryRange,'부품 입고 후 안내');
 // 출고 안내
 const release=(await send({...base,kind:'release',releaseText:'12월 5일(토)',requestKey:'release-request-00001'})).value;
 assert.equal(release.kind,'release');assert.equal(release.message.templateId,'KA01TP261203040800509QuIY2QeOcVZ');assert.equal(release.message.templateVersion,'KA01TP261203040800509QuIY2QeOcVZ-20261203');
 assert.deepEqual(release.message.variables,{'#{차량번호}':admission.carNum,'#{차종}':admission.carModel,'#{출고일}':'12월 5일(토)'});
 assert(release.message.text.includes('■ 출고 예정일: 12월 5일(토)'));assert(!release.message.text.includes('#{'));assert.equal(release.message.sms,null);
 assert.equal(release.message.title,'KGM성수서비스센터 입니다.');assert.equal(release.message.subtitle,'안녕하세요');assert.equal(release.message.extra,'운영시간\n평일 ( 오전 8:30 ~ 오후 6:00 )\n주말 . 공휴일 ( 휴 무 )');
 assert.equal(release.link,null);assert.equal(release.version,null);assert.equal(release.response,'not_required');assert.equal(release.expires,null);assert.equal(release.snapshot.files.length,0);
 for(const [k,patch] of [['a',{releaseText:''}],['b',{releaseText:'x'.repeat(41)}],['c',{releaseText:'#{출고일}'}],['d',{releaseText:undefined}],['e',{files:[{name:'a.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4').toString('base64')}]}]])assert.equal((await send({...base,kind:'release',releaseText:'12월 5일(토)',requestKey:'release-bad-000000'+k,...patch})).code,400,'release bad '+k);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:{...base,kind:'release',releaseText:'12월 5일',requestKey:'release-staff-000001'}})).code,403);
 const resend=(await send({admissionId:'admission-a',resendOf:release.id,requestKey:'release-resend-00001',scenario:'delivered'})).value;assert.equal(resend.kind,'release');assert.deepEqual(resend.message,release.message);
 // 출고 지연 안내: 기간 또는 날짜 하나 필수
 for(const [k,patch] of [['a',{}],['b',{expectedDeliveryRange:'1~2주',expectedDeliveryDate:'2026-12-10'}],['c',{expectedDeliveryRange:'곧'}],['d',{expectedDeliveryDate:'2026-02-30'}]])assert.equal((await send({...base,kind:'delay',requestKey:'delay-bad-00000000'+k,...patch})).code,400,'delay bad '+k);
 await new Promise(r=>setTimeout(r,5));
 const delay=(await send({...base,kind:'delay',expectedDeliveryRange:'3~4주',requestKey:'delay-request-0000001'})).value;
 assert.equal(delay.message.templateId,'KA01TP261203040927641ErIvGOGwOvv');assert.deepEqual(delay.message.variables,{'#{차량번호}':admission.carNum,'#{차종}':admission.carModel,'#{예상출고}':'약 3~4주'});assert(delay.message.text.includes('■ 변경된 예상 출고: 약 3~4주'));assert.equal(delay.message.sms,null);assert.equal(delay.link,null);
 v=await view(repair);assert.equal(v.expectedDeliveryRange,'3~4주');assert.equal(v.expectedDeliveryDate,'');assert.equal(v.deliveryChanged,true);assert.equal(v.deliveryBasis>repair.created,true);
 v=await view(dated);assert.equal(v.expectedDeliveryRange,'3~4주','older repair notices of the same car show the new expectation');
 // 발송 실패한 지연 안내는 고객 화면을 바꾸지 않는다
 await send({...base,kind:'delay',expectedDeliveryDate:'2026-12-24',requestKey:'delay-failed-00000001',scenario:'failed'});v=await view(repair);assert.equal(v.expectedDeliveryRange,'3~4주');
 // 날짜로 바꾸면 날짜 표시
 await new Promise(r=>setTimeout(r,5));const byDate=(await send({...base,kind:'delay',expectedDeliveryDate:'2026-12-24',requestKey:'delay-date-000000001'})).value;assert(byDate.message.text.includes('■ 변경된 예상 출고: 12월 24일(목)'));
 v=await view(repair);assert.equal(v.expectedDeliveryDate,'2026-12-24');assert.equal(v.expectedDeliveryRange,'');
 // 지연 안내 뒤에 새로 보낸 수리 안내는 자기 값을 보여 준다
 await new Promise(r=>setTimeout(r,5));const fresh=(await send(payload('repair-after-delay-1',{expectedDeliveryDate:'',expectedDeliveryRange:'1주 이내'}))).value;v=await view(fresh);assert.equal(v.expectedDeliveryRange,'1주 이내');assert.equal(v.deliveryChanged,undefined);
 // 실제 발송: 대체 문자 없이 보내고, 솔라피 오류(예: 승인 전)는 메시지를 그대로 기록, 고객 화면은 안 바뀜
 const originalFetch=global.fetch;const seen=[];
 global.fetch=async(url,options)=>{if(String(url).includes('/messages/v4/send-many/detail')){const request=JSON.parse(options.body),msg=request.messages[0];seen.push(msg);assert.equal(msg.replacements,undefined);assert.equal(msg.kakaoOptions.disableSms,true);
  if(msg.kakaoOptions.templateId===m.delayTemplate.id)return {ok:false,status:400,json:async()=>({errorCode:'NotApprovedTemplate',errorMessage:'검수 중인 템플릿입니다'})};
  return {ok:true,json:async()=>({messageList:[{messageId:'RELEASE_LIVE'}],failedMessageList:[],groupInfo:{groupId:'RELEASE_GROUP'}})};}return originalFetch(url,options);};
 try{
  const live=(await send({...base,mode:'live',kind:'release',releaseText:'12월 5일(토)',requestKey:'release-live-0000001'})).value;assert.equal(live.delivery,'requested');assert.equal(live.provider.fallbackEnabled,false);assert.equal(seen[0].kakaoOptions.templateId,m.releaseTemplate.id);assert.deepEqual(seen[0].kakaoOptions.variables,release.message.variables);
  const rejected=(await send({...base,mode:'live',kind:'delay',expectedDeliveryRange:'1~2주',requestKey:'delay-live-000000001'})).value;assert.equal(rejected.delivery,'unknown');assert.deepEqual(rejected.providerError,{code:'NotApprovedTemplate',message:'검수 중인 템플릿입니다'});
  assert.equal((documents.get('deliveryUpdates/'+d.hash('admission-a'))||{}).live,undefined,'rejected live delay does not change the customer page');
 }finally{global.fetch=originalFetch;}
});
test('plaza notice: own template draft, estimate link with files, no customer confirm, validation, live dispatch locked until template id is registered',async()=>{
 const m=require('../message.cjs'),solapi=require('../solapi.cjs'),send=body=>call('/api/staff/sends',{method:'POST',body});
 assert.equal((await call('/api/staff/plaza-contacts',{method:'PUT',token:'staff',body:{name:'성북프라자',phone:'010-1234-5678'}})).code,403);
 assert.equal((await call('/api/staff/plaza-contacts',{method:'PUT',body:{name:'다른곳',phone:'010-1234-5678'}})).code,400);
 assert.equal((await call('/api/staff/plaza-contacts',{method:'PUT',body:{name:'성북프라자',phone:'123'}})).code,400);
 const saved=await call('/api/staff/plaza-contacts',{method:'PUT',body:{name:'성북프라자',phone:'010-1234-5678'}});assert.equal(saved.code,200);assert.equal(saved.value['성북프라자'],'01012345678');assert.equal(saved.value['중랑프라자'],'');
 assert.equal((await call('/api/staff/plaza-contacts')).value['성북프라자'],'01012345678');
 const base=(key,extra={})=>payload(key,{kind:'plaza',plazaName:'성북프라자',amount:'1320000',phone:'010-9999-8888',expectedDeliveryDate:'',expectedDeliveryRange:'1~2주',...extra});
 const row=(await send(base('plaza-request-0000001'))).value;
 assert.equal(row.kind,'plaza');assert.equal(row.snapshot.plazaName,'성북프라자');assert.equal(row.snapshot.amount,1320000);assert.equal(row.snapshot.expectedDeliveryRange,'1~2주');assert.equal(row.snapshot.vehicle.phone,'01099998888');assert.equal(row.snapshot.notice,'');
 assert.equal(row.message.templateId,'KA01TP261207061550579xl5C51ws6O5');assert.equal(row.message.approved,true);assert.equal(row.message.sms,null);assert.equal(row.response,'not_required');
 assert.equal(row.message.text,m.text(row.snapshot));assert(row.message.text.startsWith('차량이 입고되어 안내드립니다.'));assert(row.message.text.includes('■ 출고예정일: 약 1~2주'));assert(row.message.text.includes('견적서와 출고 예정일을 확인해주세요.'));assert(!row.message.text.includes('견적금액'));assert.equal(row.message.title,'KGM성수서비스센터 입니다.');assert(row.message.extra.includes('운영시간'));assert(!row.message.text.includes('#{'));
 assert.equal(row.message.button.name,'견적서 확인');assert.equal(row.message.button.url,row.link);assert(row.link.startsWith('https://kgm-seongsu.co.kr/repair-guide/?id='+row.id+'#token='));
 assert.equal(row.message.variables['#{견적서링크}'],row.link.replace('https://kgm-seongsu.co.kr/',''));assert(!row.message.variables['#{견적서링크}'].startsWith('http'));
 assert.deepEqual(Object.keys(row.message.variables),['#{차량번호}','#{차종}','#{입고일}','#{출고예정}','#{견적서링크}']);
 // 고객(프라자) 화면: 견적서 파일 모두 보이고 고객 이름은 내려가지 않는다
 const two=(await send(base('plaza-request-0000002',{files:[0,1].map(i=>({name:'견적서'+i+'.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4\nplaza '+i).toString('base64')}))}))).value;
 const view=(await call('/api/customer/sends/'+two.id,{token:token(two)})).value;assert.equal(view.snapshot.kind,'plaza');assert.equal(view.snapshot.files.length,2);assert.equal(view.snapshot.plazaName,'성북프라자');
 assert.equal((await call('/api/customer/sends/'+two.id+'/file',{token:token(two),query:{id:two.snapshot.files[1].id}})).code,200);
 assert.equal((await call('/api/customer/sends/'+two.id,{token:'x'.repeat(43)})).code,404);
 // 검증
 for(const [k,patch] of [['a',{plazaName:''}],['b',{plazaName:'a#{b}'}],['c',{amount:'0'}],['d',{amount:'12.5'}],['e',{expectedDeliveryRange:'',expectedDeliveryDate:''}],['f',{files:[]}],['g',{phone:'123'}]])assert.equal((await send(base('plaza-bad-0000000'+k,patch))).code,400,'plaza bad '+k);
 assert.equal((await call('/api/staff/sends',{method:'POST',token:'staff',body:base('plaza-staff-000000001')})).code,403);
 // 승인된 템플릿 id로 솔라피 요청이 만들어진다(요청 본문만 확인, 실제 발송 없음)
 const live=solapi.payload({...row,mode:'live'},'0212345678').messages[0];assert.equal(live.kakaoOptions.templateId,'KA01TP261207061550579xl5C51ws6O5');assert.equal(live.kakaoOptions.disableSms,true);assert.equal(live.replacements,undefined);assert.equal(live.text,row.message.text);assert.equal(live.kakaoOptions.variables['#{견적서링크}'],row.link.replace('https://kgm-seongsu.co.kr/',''));
 assert.throws(()=>solapi.payload({...row,mode:'live',message:{...row.message,templateId:'other'}},'0212345678'),/Unregistered template/);
 // 테스트 재발송은 같은 문구
 const again=(await send({admissionId:'admission-a',resendOf:row.id,requestKey:'plaza-resend-000000001',scenario:'delivered',kind:'plaza'})).value;assert.equal(again.kind,'plaza');assert.equal(again.message.text,row.message.text);assert.notEqual(again.id,row.id);
});

test('customer requests: owner only, one notice per request, saved even when the notice fails, promised delivery per car',async()=>{
 const post=(row,body,t=token(row))=>call('/api/customer/sends/'+row.id+'/request',{method:'POST',token:t,body}),list=async()=>(await call('/api/staff/requests')).value;
 const originalFetch=global.fetch,texts=[];let failNotice=false;
 global.fetch=async(url,options)=>{if(String(url).includes('/messages/v4/send-many/detail')){const m=JSON.parse(options.body).messages[0];if(m.type==='SMS'){texts.push(m);if(failNotice)return {ok:false,status:500,json:async()=>({errorCode:'X'})};}return {ok:true,json:async()=>({messageList:[{messageId:'R'+texts.length}],failedMessageList:[],groupInfo:{groupId:'RG'+Date.now()}})};}return originalFetch(url,options);};
 try{
  const live=(await call('/api/staff/sends',{method:'POST',body:payload('req-live-repair-0001',{mode:'live',expectedDeliveryDate:'',expectedDeliveryRange:'1~2주'})})).value;
  const body={text:'  전화 부탁드립니다.\n오후 2시 이후  ',requestKey:'customer-request-0001'};
  const [a,b]=await Promise.all([post(live,body),post(live,body)]);assert.equal(a.code,200);assert.deepEqual(a.value,b.value);assert.deepEqual(Object.keys(a.value),['created']);
  assert.equal(texts.length,1);assert.equal(texts[0].to,'01033883466');assert(texts[0].text.includes('12가3456'));assert(!texts[0].text.includes('전화 부탁'),'notice carries no customer text');
  const bytes=[...texts[0].text].reduce((n,c)=>n+(c.charCodeAt(0)>127?2:1),0);assert(bytes<=90,'SMS bytes '+bytes);
  assert([...require('../requests.cjs').smsText('가'.repeat(40))].reduce((n,c)=>n+(c.charCodeAt(0)>127?2:1),0)<=90,'long plate fits one SMS');
  let rows=(await list()).requests;assert.equal(rows.length,1);const item=rows[0];assert.equal(item.text,'전화 부탁드립니다.\n오후 2시 이후');assert.equal(item.carNum,'12가3456');assert.equal(item.phone,'01000000000');assert.equal(item.notice,'sent');assert.equal(item.done,null);
  // 다른 관리자·직원은 내용도 접수 사실도 볼 수 없다
  for(const t of ['other-admin','staff','viewer','wrong'])assert([401,403].includes((await call('/api/staff/requests',{token:t})).code),t);
  assert.equal((await call('/api/staff/requests/'+item.id+'/done',{method:'POST',token:'other-admin',body:{done:true}})).code,403);
  assert.equal((await call('/api/staff/sends',{token:'other-admin'})).code,200);assert(!JSON.stringify((await call('/api/staff/sends',{token:'other-admin'})).value).includes('전화 부탁'));
  assert(!JSON.stringify((await call('/api/customer/sends/'+live.id,{token:token(live)})).value).includes('전화 부탁'),'link does not reveal earlier requests');
  assert.equal((await call('/api/staff/sends/'+live.id)).value.events.some(e=>/request/.test(e.kind)&&e.kind!=='send_requested'),false);
  assert((await call('/api/staff/requests/'+item.id+'/done',{method:'POST',body:{done:true}})).value.done>0);assert.equal((await call('/api/staff/requests/'+item.id+'/done',{method:'POST',body:{done:false}})).value.done,null);
  assert.equal((await call('/api/staff/requests/'+item.id+'/done',{method:'POST',body:{done:'x'}})).code,400);assert.equal((await call('/api/staff/requests/none/done',{method:'POST',body:{done:true}})).code,404);
  // 입력 검증과 문자 실패
  for(const bad of [{text:'  ',requestKey:'customer-request-bad1'},{text:'가'.repeat(501),requestKey:'customer-request-bad2'},{text:'x',requestKey:'short'},{requestKey:'customer-request-bad3'},undefined])assert.equal((await post(live,bad)).code,400);
  assert.equal((await post(live,body,'A'.repeat(43))).code,404);
  failNotice=true;assert.equal((await post(live,{text:'두 번째',requestKey:'customer-request-0002'})).code,200);failNotice=false;assert.equal((await list()).requests.find(r=>r.text==='두 번째').notice,'failed');
  for(let i=3;i<=10;i++)assert.equal((await post(live,{text:'n'+i,requestKey:'customer-request-00'+(10+i)})).code,200);
  assert.equal((await post(live,{text:'열한 번째',requestKey:'customer-request-9999'})).code,429);
  // 테스트 발송은 문자 없음, 취소된 링크와 다른 종류는 거부
  const n=texts.length,trial=(await call('/api/staff/sends',{method:'POST',body:payload('req-test-repair-0001')})).value;assert.equal((await post(trial,{text:'테스트',requestKey:'customer-request-test'})).code,200);assert.equal(texts.length,n);
  await call('/api/staff/sends/'+trial.id+'/cancel',{method:'POST'});assert.equal((await post(trial,{text:'취소 뒤',requestKey:'customer-request-late'})).code,410);
  const plaza=(await call('/api/staff/sends',{method:'POST',body:payload('req-test-plaza-00001',{kind:'plaza',plazaName:'성북프라자',amount:1000})})).value;assert.equal((await post(plaza,{text:'프라자',requestKey:'customer-request-plz1'})).code,404);
  const mine=async()=>(await list()).promises.find(p=>p.admission==='admission-a'),change=(body,t='admin')=>call('/api/staff/requests/promises/admission-a',{method:'POST',token:t,body});
  let car=await mine();assert.equal(car.current.text,'약 1~2주');assert.equal(car.basis,car.current.created);assert.equal(car.edited,null);
  const sentBefore=clone(documents.get('sends/'+live.id)),basis=car.basis;
  assert.equal((await change({action:'edit',basis,due:'2027-01-15'},'other-admin')).code,403);
  for(const bad of [{action:'edit',basis},{action:'edit',basis,due:'2027-02-30'},{action:'edit',basis,due:'x'},{action:'edit',basis,text:'가'.repeat(101)},{action:'drop',basis},{action:'hide'},undefined])assert.equal((await change(bad)).code,400);
  assert.equal((await change({action:'edit',basis,due:'2027-01-15',text:''})).code,200);car=await mine();assert.equal(car.edited.due,'2027-01-15');assert.match(car.edited.text,/1월 15일/);assert.equal(car.current.text,'약 1~2주');
  await change({action:'hide',basis});car=await mine();assert.equal(car.hidden,true);assert.equal(car.edited,null);
  await change({action:'reset',basis});car=await mine();assert.equal(car.hidden,false);assert.equal(car.edited,null);
  await change({action:'hide',basis});assert.deepEqual(documents.get('sends/'+live.id),sentBefore,'sent record is untouched');
  await new Promise(r=>setTimeout(r,5));await call('/api/staff/sends',{method:'POST',body:{kind:'delay',mode:'live',admissionId:'admission-a',phone:'01000000000',expectedDeliveryRange:'3~4주',requestKey:'req-live-delay-00001',files:[]}});car=await mine();assert.equal(car.hidden,false,'a newer notice shows again');assert.equal(car.current.text,'약 3~4주');
 }finally{global.fetch=originalFetch;}
});
test('promised delivery uses the latest delivered notice and its latest day',()=>{
 const {promises}=require('../requests.cjs'),at=iso=>Date.parse(iso),row=(created,snapshot,extra={})=>({admission:'a',mode:'live',kind:'repair',delivery:'delivered',created:at(created),snapshot:{vehicle:{carNum:'1',phone:'010'},...snapshot},...extra});
 const rows=[row('2026-12-01T10:00:00+09:00',{expectedDeliveryRange:'1~2주'}),row('2026-12-10T23:30:00+09:00',{expectedDeliveryRange:'2~3주'},{kind:'delay'}),row('2026-12-12T10:00:00+09:00',{releaseText:'12월 20일(일)'},{kind:'release',delivery:'failed'}),row('2026-12-13T10:00:00+09:00',{expectedDeliveryDate:'2026-12-30'},{mode:'test'}),row('2026-12-14T10:00:00+09:00',{amount:1},{kind:'deductible'})];
 const [car]=promises(rows);assert.equal(car.current.text,'약 2~3주');assert.equal(car.current.due,'2026-12-31');assert.equal(car.previous.length,1);assert.equal(car.previous[0].text,'약 1~2주');assert.equal(car.failed.text,'12월 20일(일)');
 assert.equal(promises([row('2026-12-01T10:00:00+09:00',{expectedDeliveryRange:'부품 입고 후 안내'})])[0].current.due,'');
 assert.equal(promises([row('2026-12-01T10:00:00+09:00',{expectedDeliveryDate:'2026-12-24'},{kind:undefined})])[0].current.due,'2026-12-24');
});
test('only the configured account hash is the owner',()=>{const o=require('../owner.cjs');assert.equal(o.isOwner('admin@example.test'),false);assert.equal(o.isOwner(''),false);assert.equal(o.isOwner(undefined),false);});
