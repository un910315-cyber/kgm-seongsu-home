// 자비스 넓은 화면을 실제 크롬으로 돌려 본다. 로그인 · 자료 · 음성 서버만 가짜로 바꾸고 나머지는 운영 코드 그대로다.
// 실행: node tests/jarvis-cinema-browser.mjs [가로] [세로] [사진 저장 폴더]   (사진 폴더를 주면 화면마다 저장)
import { spawn } from "node:child_process"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
const [W = 1366, H = 768] = process.argv.slice(2, 4).map(Number), OUT = process.argv[4], ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const F = createRequire(import.meta.url)("./fixtures/jarvis-sample.cjs"), WIDE = W >= 1000 && H >= 540, sleep = ms => new Promise(r => setTimeout(r, ms));
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/opt/pw-browsers/chromium"].find(p => p && fs.existsSync(p));
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };
const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return s.writeHead(404).end(); s.writeHead(200, { "content-type": TYPE[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); fs.createReadStream(f).pipe(s); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const BASE = `http://127.0.0.1:${srv.address().port}`;
// 가짜 모듈
const val = { records: F.store.records, aosClaims: F.store.aos, "ceoDocs/_bolt": F.bolt, "ceoDocs/_meta": { checkedAt: "NOW" }, ceoDocs: { ...F.docs, _bolt: F.bolt }, ...Object.fromEntries(Object.entries(F.docs).map(([k, v]) => ["ceoDocs/" + k, v])) };
const DB = `const V=${JSON.stringify(val)};V["ceoDocs/_meta"].checkedAt=new Date().toISOString();const snap=v=>({val:()=>v??null,exists:()=>v!=null,forEach(){},key:null});
export const getDatabase=()=>({}),ref=(d,p)=>({p}),query=r=>r,orderByChild=()=>0,orderByKey=()=>0,limitToLast=()=>0,startAt=()=>0,startAfter=()=>0,equalTo=()=>0,serverTimestamp=()=>0;
export const onValue=(r,cb)=>{setTimeout(()=>cb(snap(V[r.p])),30);return()=>{}},get=async r=>snap(V[r.p]),set=async(r)=>{(window.__writes??=[]).push(r.p)},update=set,push=set,remove=set;`;
const AUTH = `const u={email:"test@example.com",uid:"t",getIdToken:async()=>"x"};const a={currentUser:u};export const getAuth=()=>a,signInWithPopup=async()=>{},signInWithRedirect=async()=>{},getRedirectResult=async()=>null,onAuthStateChanged=(x,cb)=>{setTimeout(()=>cb(u),20);return()=>{}},onIdTokenChanged=onAuthStateChanged,signOut=async()=>{};export class GoogleAuthProvider{setCustomParameters(){}}`;
const SDK = `export const Conversation={async startSession(o){window.__o=o;window.__c={ended:0,sendContextualUpdate(){},sendUserActivity(){},setMicMuted(){},getOutputVolume:()=>.4,async endSession(){this.ended++;o.onDisconnect?.()}};setTimeout(()=>{o.onConnect?.();o.onModeChange?.({mode:"listening"})},10);return window.__c}};`;
const stub = u => /firebase-app\.js/.test(u) ? "export const initializeApp=()=>({}),getApp=initializeApp,getApps=()=>[]" : /firebase-database/.test(u) ? DB : /firebase-auth/.test(u) ? AUTH : /firebase-messaging/.test(u) ? "export const getMessaging=()=>({}),getToken=async()=>'',onMessage=()=>()=>{},isSupported=async()=>false,deleteToken=async()=>true"
  : /elevenlabs/.test(u) ? SDK : /deno\.net/.test(u) ? '{"signedUrl":"wss://x"}' : /air-quality/.test(u) ? JSON.stringify(F.air) : /open-meteo/.test(u) ? JSON.stringify(F.weather) : null;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "jv-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + prof, "--no-first-run", "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let bad = 0, n = 0; const errors = []; const ok = (name, c, got = "") => { n++; if (!c) { bad++; console.log("실패:", name, got); } };
try {
  let t, port; for (let i = 0; i < 60 && !t; i++) { try { port ||= fs.readFileSync(path.join(prof, "DevToolsActivePort"), "utf8").split("\n")[0].trim(); t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === "page"); } catch {} if (!t) await sleep(200); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const wait = {};
  const s = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) return wait[m.id]?.(m.result || m);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Fetch.requestPaused") { const u = m.params.request.url, b = stub(u), H0 = [{ name: "access-control-allow-origin", value: "*" }, { name: "access-control-allow-headers", value: "*" }];
      if (u.startsWith(BASE)) s("Fetch.continueRequest", { requestId: m.params.requestId });
      else if (b === null) { errors.push("밖으로 나간 요청: " + u); s("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "Failed" }); }
      else s("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [...H0, { name: "content-type", value: /^[{\[]/.test(b) ? "application/json" : "text/javascript" }], body: Buffer.from(b).toString("base64") }); } };
  const js = async x => { const r = await s("Runtime.evaluate", { expression: `(async()=>{${x}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const pic = async name => { if (!OUT) return; const r = await s("Page.captureScreenshot", { format: "jpeg", quality: 82 }); fs.writeFileSync(path.join(OUT, `${W}_${name}.jpg`), Buffer.from(r.data, "base64")); };
  await s("Runtime.enable"); await s("Page.enable"); await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await s("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  // 오늘을 검사용 날짜로 맞춘다
  await s("Page.addScriptToEvaluateOnNewDocument", { source: `{const D=Date,off=D.parse("${F.today}T02:10:00Z")-D.now();globalThis.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}};}` });
  await s("Page.navigate", { url: BASE + "/master/talk/index.html" }); await sleep(1800);
  ok("대화 화면이 뜸", await js(`return !document.getElementById("talk").hidden`));
  ok("넓은 화면에서만 새 모습", await js(`return document.documentElement.classList.contains("cinema")`) === WIDE);
  ok("입체 구체", await js(`return !!window.orbNew&&document.getElementById("orb3").width>200`)); ok("핸드폰은 답 화면이 없음", WIDE || await js(`return !document.querySelector("#folio")`)); ok("옆으로 안 밀림", await js(`return document.documentElement.scrollWidth<=innerWidth&&(scrollTo(50,0),scrollX===0)`));
  await pic("0_대기");
  await js(`document.getElementById("orb").click()`); await sleep(900);
  ok("대화 시작", await js(`return document.getElementById("state").textContent`) === "듣는 중…", await js(`return document.getElementById("state").textContent`));
  await js(`__o.onMessage({source:"ai",message:"네, 대표님. 말씀하세요."})`); await sleep(700); await pic("1_부름");
  const ASK = [["차", "lookup_vehicle", { plate: "1111" }, "1111 어떻게 됐어?", "토레스 1111번은 아직 작업 중이고 5층 주차장에 있습니다."], ["받은차", "lookup_vehicle", { plate: "3333" }, "티볼리 3333은?", "출고했고, 보험금은 약 200만 원 들어왔습니다."], ["매출", "shop_sales", { when: "이번 달" }, "이번 달 매출 얼마야?", "KGM 은 부품과 공임을 합쳐 경정비와 사고차로 나누고, 외제차와 다른 국산차는 공임만 말씀드리겠습니다."],
    ["미수", "money_status", {}, "미수 얼마야?", "아직 못 받은 보험금을 화면에 띄웠습니다."], ["공장", "fleet_status", {}, "공장에 차 몇 대 있어?", "지금 공장에 다섯 대 있습니다."], ["찾기", "find_vehicle", { model: "티볼리", when: "이번 달" }, "이번 달 들어온 티볼리는?", "한 대입니다."],
    ["서류", "document_report", { plate: "3333" }, "3333 청구서 자세히", "청구서가 두 장입니다."], ["날씨", "weather", {}, "이번 주 날씨 어때?", "토요일이 가장 춥습니다."], ["없는번호", "lookup_vehicle", { plate: "1112" }, "1112는?", "1112는 없고, 공장에 있는 토레스는 1111입니다. 이 차인가요?"], ["브리핑", "today_briefing", {}, "오늘 어땠어?", "오늘 두 대 들어왔습니다."]];
  for (const [name, tool, args, q, a] of ASK) {
    const said = await js(`__o.onMessage({source:"user",message:${JSON.stringify(q)}});const r=await __o.clientTools[${JSON.stringify(tool)}](${JSON.stringify(args)});__o.onModeChange({mode:"speaking"});__o.onMessage({source:"ai",message:${JSON.stringify(a)}});return r`);
    ok(name + ": 말로 할 답", typeof said === "string" && said.length > 10 && !/불러오지 못했습니다/.test(said), said);
    await sleep(OUT ? 2300 : 1500);
    const m = await js(`const f=document.getElementById("folio");if(!f)return null;const b=e=>e.getBoundingClientRect(),kids=[...f.children].map(b),cap=b(document.querySelector(".captions .jv"));return{scene:document.getElementById("jv-sky").dataset.scene,text:f.innerText.length,over:f.scrollHeight-f.clientHeight,wide:f.scrollWidth-f.clientWidth,top:Math.min(...kids.map(k=>k.top)),bottom:Math.max(...kids.map(k=>k.bottom)),cap:cap.bottom,capRight:cap.right,left:b(f).left,h:innerHeight}`);
    if (WIDE) { ok(name + ": 화면에 뜸", m.scene === "result" && m.text > 5, JSON.stringify(m)); ok(name + ": 안 잘림", m.over <= 1 && m.wide <= 1 && m.top >= 40 && m.bottom <= m.h && m.cap <= m.h && m.capRight <= m.left + 4, JSON.stringify(m)); }
    else ok(name + ": 핸드폰은 답 화면 없음", m === null);
    await pic(name);
  }
  await js(`document.getElementById("endBtn").click()`); await sleep(500);
  ok("대화 끝", await js(`return __c.ended===1&&document.getElementById("endBtn").hidden`)); if (WIDE) { ok("끝난 뒤 마지막 답을 잠깐 둠", await js(`return document.getElementById("jv-sky").dataset.scene`) === "result"); await sleep(10600); ok("그 뒤 저절로 닫힘", await js(`return document.getElementById("jv-sky").dataset.scene`) === "idle"); }
  if (WIDE) {   // 호출어로 연 창: 누르지 않아도 시작하고, 끝나면 스스로 닫힌다
    ok("평소에는 제목으로 대화 중이라 하지 않음", await js(`return document.title`) === "자비스 대화", await js(`return document.title`));
    await s("Page.navigate", { url: BASE + "/master/talk/index.html?wake=1" }); await sleep(3200);
    ok("호출어: 저절로 대화 시작", await js(`return document.getElementById("state").textContent==="듣는 중…"&&document.title==="자비스 대화 중"`), await js(`return document.title`));
    await js(`__c.endSession()`); await sleep(9000); ok("호출어: 마지막 답을 보는 동안은 안 닫힘", await js(`return document.title`) === "자비스 대화");
    await js(`window.__closed=0;window.close=()=>{window.__closed++}`); await sleep(6500); ok("호출어: 끝나면 창을 닫음", await js(`return window.__closed>0`));
  }
  ok("알림 등록 말고는 쓰지 않음", await js(`return !(window.__writes||[]).some(p=>!p.startsWith("ceoPushTokens/"))`), await js(`return JSON.stringify(window.__writes)`)); ok("오류 없음", !errors.length, errors.join("\n"));
  s("Browser.close");
} catch (e) { bad++; console.log("중단:", e.message, errors.join("\n")); }
await sleep(700); chrome.kill(); srv.close(); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
console.log(`jarvis-cinema-browser ${W}x${H}: ${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
