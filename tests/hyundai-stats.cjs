const fs=require('fs'),assert=require('assert/strict');
const root=require('path').resolve(__dirname,'..')+'/';
const {chromium}=require('C:/Users/pc/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true}),p=await b.newPage();
const html=fs.readFileSync(root+'un/index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'');await p.setContent(html);
await p.evaluate(css=>{const e=document.createElement('style');e.textContent=css;document.head.appendChild(e);},fs.readFileSync(root+'un/styles.css','utf8')+fs.readFileSync(root+'un/design-refresh.css','utf8'));
const source=fs.readFileSync(root+'un/app-module.js','utf8');const logic=source.slice(source.indexOf('  function renderStats()'),source.indexOf('  window.renderStats = renderStats;'));
await p.evaluate(logic=>{window.LOCAL_DASHBOARD_PREVIEW=false;window.renderMonthlyInsightBar=()=>{};window.data=['KGM','국산차','외산차','현대해상',''].map(carType=>({carType,inDate:'2026-10-02'}));data.push({carType:'현대해상',inDate:'2026-09-01'},{carType:'현대해상',inDate:'2025-10-01'});window.getList=()=>data;document.getElementById('statsYear').innerHTML='<option>2026</option>';document.getElementById('statsMonth').value='all';(0,eval)(logic);renderStats();},logic);
let rows=[];for(let i=0;i<4;i++)rows.push(await p.locator('#stats-tbody tr').nth(i).locator('td').allTextContents());assert.equal(rows[0].length,14);assert.deepEqual(rows.map(r=>r[13]),['1','1','1','2']);
assert.deepEqual(rows.map(r=>r[10]),['1','1','1','1']);assert.equal(rows[3][9],'1');
assert.match(await p.locator('#stats-bar').innerText(),/현대해상 2대/);
await p.selectOption('#statsMonth','10');await p.evaluate(()=>renderStats());assert.match(await p.locator('#stats-bar').innerText(),/현대해상 1대/);
// 월별 입고 추이 아래 막대도 고른 월·연간을 따라간다 (예전에는 항상 이번 달이었다)
const ratio=()=>p.locator('#thisMonthRatioBar').textContent(),pick=async v=>{await p.selectOption('#statsMonth',v);await p.evaluate(()=>renderStats());return ratio();};
assert.match(await pick('10'),/2026년 10월 차량 구분 · 총 5대[\s\S]*KGM/);const sep=await pick('09');assert.match(sep,/2026년 9월 차량 구분 · 총 1대[\s\S]*현대해상/);assert.doesNotMatch(sep,/KGM/);assert.match(await pick('08'),/2026년 8월 입고 데이터 없음/);assert.match(await pick('all'),/2026년 전체 차량 구분 · 총 6대/);await pick('10');
for(const width of [390,1366]){await p.setViewportSize({width,height:1000});assert.equal(await p.locator('#stats-tbody tr').count(),4);const box=await p.locator('#stats-tbody').evaluate(e=>{const w=e.closest('.table-wrap');return {left:w.getBoundingClientRect().left,right:w.getBoundingClientRect().right};});assert(box.left>=-1&&box.right<=width+2);}
await p.evaluate(()=>{data=[];renderStats();});assert.match(await p.locator('#stats-bar').innerText(),/데이터가 없습니다/);assert.equal((await p.locator('#stats-tbody tr').nth(3).locator('td').allTextContents())[13],'0');
await b.close();console.log('PASS exclusive category/month/year totals, Hyundai ratios, empty state and responsive table');
})().catch(e=>{console.error(e);process.exit(1)});
