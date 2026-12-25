// KGM 자비스 대화 — 핸드폰 · 음성 전용 (ElevenLabs 실시간 대화 에이전트)
// 로그인은 /master 와 같은 Firebase 계정. 차량 조회는 이 기기 안에서만 하고,
// 에이전트에는 조회 결과 몇 줄만 넘긴다. DB 에는 쓰지 않는다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, get } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { listenForMessages, setupPush } from "./msg.js?v=t11";
import { lookupCEO } from "../ceo/launcher.js?v=v31-cinema-20261218";
import { vehicleReport, fleetReport, nearCars, docReport, heardPlate, koreaToday, moneyReport, findReport, briefReport, weatherReport, salesReport, nowLine, staleLine, WEATHER_URL, AIR_URL } from "./tools.js?v=t16";
import { vehicleView, salesView, moneyView, fleetView, findView, docView, weatherView } from "./view.js?v=t1";
import { wide, showView, closeView, fullScreen } from "./cinema.js?v=t1";
import { HELLO, shouldGreet, asked, answered, newsNote } from "./news.js?v=t19";

const SDK = "https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.44.0/+esm";
const SERVER = "https://trusty-crane-45.un910315-cyber.deno.net/";
const IDLE_END_MS = 45000;      // 아무 말 없이 45초 → 대화 종료
const HIDDEN_END_MS = 8000;     // 화면을 떠나고 8초 → 대화 종료(요금 보호)
// 노트북의 호출어 프로그램이 「자비스」를 듣고 연 창(?wake=1): 누르지 않아도 대화를 시작하고, 끝나면 창을 닫는다.
const WAKE = new URLSearchParams(location.search).get("wake") === "1";
const WAKE_CLOSE_S = 13;        // 끝난 뒤 마지막 답을 보여 주고(10초) 닫는다

const app = initializeApp({
  apiKey: "AIzaSyDkXYh2P-EJPf2A_jwq2Kk2gDs0ZFdMP2M",
  authDomain: "unmotors.firebaseapp.com",
  databaseURL: "https://unmotors-default-rtdb.firebaseio.com",
  projectId: "unmotors",
  storageBucket: "unmotors.firebasestorage.app",
  messagingSenderId: "1065890938470",
  appId: "1:1065890938470:web:d6d1c3503322fd1d9eb7a7"
});
const auth = getAuth(app), db = getDatabase(app);
const $ = id => document.getElementById(id);
const ui = { boot: $("boot"), login: $("login"), talk: $("talk"), orb: $("orb"), state: $("state"),
  you: $("you"), jv: $("jv"), end: $("endBtn"), mute: $("muteBtn"), note: $("note"), err: $("loginErr") };

// ── 자료 (records · aosClaims 읽기만) ──
const store = { records: {}, aos: {}, recordsReady: false, aosReady: false };
let unsub = [];
function startData() {
  unsub.forEach(f => f()); unsub = [];
  const bind = (path, key, flag) => unsub.push(onValue(ref(db, path),
    s => { store[key] = s.val() || {}; store[flag] = true; },
    () => { store[key] = {}; store[flag] = false; store.lost = true; }));
  bind("records", "records", "recordsReady");
  bind("aosClaims", "aos", "aosReady");
}
async function ready(ms = 6000, flag = "recordsReady") {
  if (store.lost && !store[flag]) { store.lost = false; startData(); }   // 자료 연결이 끊겼으면 다시 잇는다
  const t = Date.now();
  while (!store[flag] && Date.now() - t < ms) await new Promise(r => setTimeout(r, 200));
}

// P드라이브 견적서·청구서 요약: 물어본 차 한 대만 그때 읽는다(관리자만 읽기 가능).
// 들은 번호 → ceoDocs 에 쓰는 전체 번호(지역명 없이). 끝 네 자리면 UN 에서 한 대로 좁혀질 때만.
function resolvePlate(spoken) {
  const id = heardPlate(spoken);
  if (!id) return { error: "차량번호를 알아듣지 못했습니다. 끝 네 자리나 전체 번호를 다시 말해 달라고 하세요." };
  let plate = id.replace(/^[가-힣]{2}(?=\d)/, "");
  if (/^\d{4}$/.test(plate)) {
    let data; try { data = lookupCEO(store, plate); } catch { data = {}; }
    if (data.candidates?.length > 1) return { error: `끝번호 ${plate} 차량이 ${data.candidates.length}대 있습니다: ${data.candidates.slice(0, 5).join(", ")}. 어느 차인지 물어보세요.` };
    const full = String(data.records?.[0]?.plate || data.candidates?.[0] || "").replace(/\s/g, "");
    if (!/\d[가-힣]\d{4}$/.test(full)) return { error: nearCars(store, plate) };
    plate = full.replace(/^[가-힣]{2}(?=\d)/, "");
  }
  return { plate };
}

// 넓은 화면(노트북)이면 답을 화면에도 띄운다. 화면에서 오류가 나도 말로 하는 답은 그대로 나간다.
function onScreen(make) {
  if (!wide() || !(convo || starting)) return;
  try { showView(make()); } catch {}
}

// 차 한 대: UN · AOS 에 더해, 작업 중인지 판단하려고 그 차의 P드라이브 서류 요약도 읽는다(못 읽으면 빼고 답함).
async function vehicleTool(spoken) {
  await ready();
  const { plate } = resolvePlate(spoken);
  // P드라이브 정리가 멈춰 있으면 금액은 말하되, 청구서가 없다는 것으로 작업 중을 판단하지 않는다.
  const [docs, stale] = plate ? await withTimeout(Promise.all([get(ref(db, "ceoDocs/" + plate)), get(ref(db, "ceoDocs/_meta"))]), 4000)
    .then(([s, m]) => [s.val() || {}, !!staleLine(m.val())], () => [undefined, false]) : [undefined, false];
  onScreen(() => vehicleView(store, lookupCEO, spoken, koreaToday(), docs, stale));
  return vehicleReport(store, lookupCEO, spoken, koreaToday(), docs, stale);
}

async function docTool(spoken) {
  await ready();
  const { plate, error } = resolvePlate(spoken);
  if (error) return error;
  try {
    const [snap, meta] = await withTimeout(Promise.all([get(ref(db, "ceoDocs/" + plate)), get(ref(db, "ceoDocs/_meta"))]));
    onScreen(() => docView(plate, snap.val(), meta.val()));
    return docReport(plate, snap.val(), koreaToday(), meta.val());
  } catch (e) {
    return /permission/i.test(String(e)) ? "서류 요약은 관리자 계정에서만 볼 수 있습니다." : "서류 자료를 지금 불러오지 못했습니다. 잠시 뒤 다시 물어봐 달라고 하세요.";
  }
}
const withTimeout = (p, ms = 8000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error("timeout")), ms))]);

// 오늘 브리핑: UN · AOS 는 이미 받아 둔 것, P드라이브 서류 요약은 그때 한 번 읽는다(못 읽어도 나머지는 말한다).
async function briefTool() {
  await ready();
  const docs = await withTimeout(get(ref(db, "ceoDocs"))).then(s => s.val() || {}, () => null);
  onScreen(() => fleetView(store));
  return briefReport(store, docs);
}

// 볼트 매출 · 경정비 대수: 사무실 PC 가 올려 둔 요약을 읽는다. 이어서 묻는 일이 많아 3분은 받아 둔 것을 쓴다.
let boltBox = { at: 0, v: null };
async function salesTool(when) {
  if (Date.now() - boltBox.at > 180000) {
    const grab = () => withTimeout(get(ref(db, "ceoDocs/_bolt")), 4500).then(s => s.val());
    try { boltBox = { at: Date.now(), v: await grab().catch(grab) }; }   // 한 번 실패하면 다시 한 번
    catch (e) {
      if (/permission/i.test(String(e))) return "볼트 매출은 관리자 계정에서만 볼 수 있습니다.";
      if (!boltBox.v) return "매출 자료를 불러오는 데 시간이 걸립니다. 한 번만 다시 물어봐 달라고 하세요.";
    }
  }
  await ready(4000, "aosReady");   // 외제차는 볼트에 없어 AOS 청구로 센다
  onScreen(() => salesView(boltBox.v, when, koreaToday(), store));
  return salesReport(boltBox.v, when, koreaToday(), store);
}

// 날씨 · 지금 시각: 핸드폰에서 Open-Meteo(키 없음)를 바로 부른다. 위치는 성수동 고정이라 핸드폰 위치를 쓰지 않는다.
async function weatherTool() {
  const grab = u => fetch(u, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(7000) })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  const [w, air] = await Promise.all([grab(WEATHER_URL), grab(AIR_URL)]);
  onScreen(() => weatherView(w, air));
  return w ? weatherReport(w, air) : nowLine() + "\n날씨 정보를 지금 받아오지 못했습니다.";
}

// 도구에서 오류가 나면 한 번 더 해 보고, 그래도 안 되면 다시 말씀해 달라고 한다.
const safe = f => async args => {
  poke();
  if (wide()) window.jarvisState?.("thinking");
  for (let i = 0; i < 2; i++) {
    try { return await f(args || {}); }
    catch { if (!i) await new Promise(r => setTimeout(r, 300)); }
  }
  return "자료를 불러오지 못했습니다. \"잠시 연결이 안 됐습니다. 한 번만 다시 말씀해 주세요\"라고 말하세요.";
};

// ── 화면 ──
function show(name) { for (const k of ["boot", "login", "talk"]) ui[k].hidden = k !== name; }
function setState(state, text) {
  ui.orb.dataset.state = state; ui.state.textContent = text;
  window.jarvisState?.(state === "connecting" ? "thinking" : state);
}
function caption(el, text) { el.textContent = text || ""; }

// ── 로그인 ──
getRedirectResult(auth).catch(e => { ui.err.textContent = "로그인 실패: " + (e?.code || ""); });
$("loginBtn").onclick = () => {
  ui.err.textContent = "";
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  signInWithPopup(auth, p).catch(() => signInWithRedirect(auth, p).catch(e => { ui.err.textContent = "로그인 실패: " + (e?.code || ""); }));
};
$("logoutBtn").onclick = async () => { await stop(); signOut(auth); };
let inbox = null;
onAuthStateChanged(auth, user => {
  if (user) { startData(); show("talk"); setState("idle", "눌러서 말씀하세요");
    inbox?.off(); inbox = listenForMessages({ db, auth, busy: () => !!convo || starting,
      ui: { card: $("msg"), text: $("msgText"), play: $("msgPlay"), close: $("msgDone"), note: t => setState("idle", t) } });
    setupPush({ app, db, auth, button: $("pushBtn") }).catch(() => {});
    if (WAKE && !woke) { woke = true; start(); } }
  else { inbox?.off(); inbox = null; unsub.forEach(f => f()); unsub = []; store.records = {}; store.aos = {}; store.recordsReady = false; show("login"); }
});

// ── 대화 ──
let woke = false;
let convo = null, starting = false, idleTimer = 0, hiddenTimer = 0, wake = null;
const PROBLEM = {
  forbidden: "이 계정은 자비스 대화 권한이 없습니다.", unauthorized: "다시 로그인해 주세요.",
  missing: "음성 에이전트가 아직 준비되지 않았습니다.", credits: "ElevenLabs 크레딧을 확인해 주세요.",
  rate: "잠시 후 다시 시도해 주세요.", permission: "음성 서버 권한을 확인해 주세요.",
  mic: "마이크 사용을 허용해 주세요.", route: "음성 서버 업데이트가 필요합니다.", service: "연결하지 못했습니다. 다시 눌러 주세요."
};

async function session() {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(new URL("/v1/voice/agent", SERVER), {
    method: "POST", mode: "cors", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    headers: { Authorization: "Bearer " + token }
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw data?.error || (r.status === 404 ? "route" : "service");
  if (data.token) return { conversationToken: data.token, connectionType: "webrtc" };
  if (data.signedUrl) return { signedUrl: data.signedUrl, connectionType: "websocket" };
  throw "service";
}

function poke() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { if (convo) stop("한동안 말씀이 없어 대화를 마쳤어요"); }, IDLE_END_MS);
}

// 업데이트를 이미 소개했는지는 이 핸드폰에만 적어 둔다.
const NEWS_KEY = "jarvis-news";
const newsSaved = () => { try { return JSON.parse(localStorage.getItem(NEWS_KEY)); } catch { return null; } };
const saveNews = v => { try { localStorage.setItem(NEWS_KEY, JSON.stringify(v)); } catch {} };

async function start(plain = false) {
  if (convo || starting || !auth.currentUser) return;
  starting = true;
  closeView(true); fullScreen(true);
  setState("connecting", "연결 중…"); caption(ui.you, ""); caption(ui.jv, "");
  // iOS: 탭한 순간에 마이크 권한을 먼저 받는다(이후 await 뒤에서는 거절될 수 있음).
  let probe, retry = false, heard = false, ended = false, wait = false;
  const greet = !plain && shouldGreet(newsSaved(), koreaToday());
  try { probe = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { starting = false; setState("idle", PROBLEM.mic); return; }
  try {
    const [{ Conversation }, opts] = await Promise.all([import(SDK), session(), ready()]).then(([m, o]) => [m, o]);
    probe.getTracks().forEach(t => t.stop()); probe = null;
    convo = await Conversation.startSession({
      ...opts,
      dynamicVariables: { today: koreaToday() },
      ...(greet ? { overrides: { agent: { firstMessage: HELLO } } } : {}),
      clientTools: {
        lookup_vehicle: safe(({ plate }) => vehicleTool(plate)),
        fleet_status: safe(async () => { await ready(); onScreen(() => fleetView(store)); return fleetReport(store); }),
        document_report: safe(({ plate }) => docTool(plate)),
        money_status: safe(async () => { await ready(); await ready(6000, "aosReady"); onScreen(() => moneyView(store)); return moneyReport(store); }),
        find_vehicle: safe(async ({ model, when }) => { await ready(); const said = findReport(store, model, when); onScreen(() => findView(said)); return said; }),
        today_briefing: safe(() => briefTool()),
        weather: safe(() => weatherTool()),
        shop_sales: safe(({ when }) => salesTool(when))
      },
      onConnect: () => { poke(); },
      onDisconnect: () => {
        ended = true;
        const lost = convo && greet && !heard;   // 인사도 못 하고 끊김 → 평소 인사로 다시 연결
        cleanup();
        if (lost) start(true);
      },
      onError: () => {},
      onModeChange: ({ mode }) => {
        if (!convo) return;
        poke();   // 길게 말한 뒤에도 45초를 처음부터 센다
        setState(mode === "speaking" ? "speaking" : "listening", mode === "speaking" ? "말하는 중" : "듣는 중…");
      },
      onMessage: ({ source, message }) => {
        poke();
        if (source === "user") {
          caption(ui.you, message);
          if (wait) { wait = false; saveNews(answered(newsSaved(), message)); }
        } else {
          caption(ui.jv, message);
          if (greet && !heard) { wait = true; saveNews(asked(newsSaved())); }
          heard = true;
        }
      }
    });
    if (ended) throw "service";
    try { convo.sendContextualUpdate(newsNote(greet)); } catch {}
    ui.end.hidden = false; ui.mute.hidden = false; ui.note.hidden = true;
    ui.orb.setAttribute("aria-label", "말을 끊고 듣기");
    setState("listening", "듣는 중…");
    keepAwake(); poke();
  } catch (e) {
    probe?.getTracks().forEach(t => t.stop());
    convo = null; cleanup();
    retry = greet && !heard && (ended || typeof e !== "string");   // 권한 · 크레딧 문제면 다시 하지 않는다
    setState("idle", PROBLEM[typeof e === "string" && PROBLEM[e] ? e : "service"]);
  } finally { starting = false; }
  if (retry) return start(true);
}

async function stop(message) {
  const c = convo; convo = null;
  try { await c?.endSession(); } catch {}
  cleanup(message);
}

function cleanup(message) {
  convo = null;
  clearTimeout(idleTimer); clearTimeout(hiddenTimer);
  try { wake?.release(); } catch {} wake = null;
  ui.end.hidden = true; ui.mute.hidden = true; ui.note.hidden = false;
  ui.mute.setAttribute("aria-pressed", "false");
  ui.orb.setAttribute("aria-label", "대화 시작");
  setState("idle", message || "눌러서 말씀하세요");
  closeView();   // 마지막 답은 잠깐 더 보여 준다
  setTimeout(() => inbox?.resume(), 800);   // 대화 중에 온 메시지는 끝난 뒤 읽는다
}

// 자비스 구체가 실제 목소리 크기에 맞춰 움직이게 한다(넓은 화면).
window.jarvisLevel = () => { try { return convo && ui.orb.dataset.state === "speaking" ? convo.getOutputVolume() : undefined; } catch { return undefined; } };

async function keepAwake() {
  try { wake = await navigator.wakeLock?.request("screen"); } catch {}
}

ui.orb.onclick = () => {
  if (!convo) return start();
  // 말하는 중에 누르면 끊고 바로 듣기
  try { convo.sendUserActivity(); } catch {}
  poke();
};
ui.end.onclick = () => stop("대화를 마쳤어요");
ui.mute.onclick = () => {
  if (!convo) return;
  const on = ui.mute.getAttribute("aria-pressed") !== "true";
  try { convo.setMicMuted(on); } catch {}
  ui.mute.setAttribute("aria-pressed", String(on));
  ui.mute.setAttribute("aria-label", on ? "마이크 켜기" : "마이크 끄기");
  setState(on ? "idle" : "listening", on ? "마이크 꺼짐" : "듣는 중…");
};
document.addEventListener("visibilitychange", () => {
  clearTimeout(hiddenTimer);
  if (document.hidden && convo) hiddenTimer = setTimeout(() => stop("화면을 떠나 대화를 마쳤어요"), HIDDEN_END_MS);
  else if (convo && !wake) keepAwake();
});
// 창 제목으로 대화 중인지 알린다. 호출어 프로그램은 대화 중일 때 듣기를 멈춘다(자비스 목소리에 다시 켜지지 않게).
const TITLE = document.title;
let quiet = 0;
for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, () => { quiet = 0; });
setInterval(() => {
  const busy = !!convo || starting || !!inbox?.playing();
  const title = busy ? "자비스 대화 중" : TITLE;
  if (document.title !== title) document.title = title;
  quiet = busy || !auth.currentUser ? 0 : quiet + 1;
  if (WAKE && quiet >= WAKE_CLOSE_S) window.close();
}, 1000);
window.addEventListener("pagehide", () => { convo?.endSession().catch(() => {}); });
