// KGM 자비스 대화 — 핸드폰 · 음성 전용 (ElevenLabs 실시간 대화 에이전트)
// 로그인은 /master 와 같은 Firebase 계정. 차량 조회는 이 기기 안에서만 하고,
// 에이전트에는 조회 결과 몇 줄만 넘긴다. DB 에는 쓰지 않는다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, signInWithPopup, signInWithRedirect, getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { lookupCEO } from "../ceo/launcher.js?v=v31-cinema-20261218";
import { vehicleReport, fleetReport, koreaToday } from "./tools.js?v=t1";

const SDK = "https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.44.0/+esm";
const SERVER = "https://trusty-crane-45.un910315-cyber.deno.net/";
const IDLE_END_MS = 45000;      // 아무 말 없이 45초 → 대화 종료
const HIDDEN_END_MS = 8000;     // 화면을 떠나고 8초 → 대화 종료(요금 보호)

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
    () => { store[key] = {}; store[flag] = false; }));
  bind("records", "records", "recordsReady");
  bind("aosClaims", "aos", "aosReady");
}
async function ready(ms = 6000) {
  const t = Date.now();
  while (!store.recordsReady && Date.now() - t < ms) await new Promise(r => setTimeout(r, 200));
}

// ── 화면 ──
function show(name) { for (const k of ["boot", "login", "talk"]) ui[k].hidden = k !== name; }
function setState(state, text) { ui.orb.dataset.state = state; ui.state.textContent = text; }
function caption(el, text) { el.textContent = text || ""; }

// ── 로그인 ──
getRedirectResult(auth).catch(e => { ui.err.textContent = "로그인 실패: " + (e?.code || ""); });
$("loginBtn").onclick = () => {
  ui.err.textContent = "";
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
  signInWithPopup(auth, p).catch(() => signInWithRedirect(auth, p).catch(e => { ui.err.textContent = "로그인 실패: " + (e?.code || ""); }));
};
$("logoutBtn").onclick = async () => { await stop(); signOut(auth); };
onAuthStateChanged(auth, user => {
  if (user) { startData(); show("talk"); setState("idle", "눌러서 말씀하세요"); }
  else { unsub.forEach(f => f()); unsub = []; store.records = {}; store.aos = {}; store.recordsReady = false; show("login"); }
});

// ── 대화 ──
let convo = null, starting = false, idleTimer = 0, hiddenTimer = 0, wake = null, meter = 0;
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

async function start() {
  if (convo || starting || !auth.currentUser) return;
  starting = true;
  setState("connecting", "연결 중…"); caption(ui.you, ""); caption(ui.jv, "");
  // iOS: 탭한 순간에 마이크 권한을 먼저 받는다(이후 await 뒤에서는 거절될 수 있음).
  let probe;
  try { probe = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { starting = false; setState("idle", PROBLEM.mic); return; }
  try {
    const [{ Conversation }, opts] = await Promise.all([import(SDK), session(), ready()]).then(([m, o]) => [m, o]);
    probe.getTracks().forEach(t => t.stop()); probe = null;
    convo = await Conversation.startSession({
      ...opts,
      dynamicVariables: { today: koreaToday() },
      clientTools: {
        lookup_vehicle: async ({ plate }) => { poke(); await ready(); return vehicleReport(store, lookupCEO, plate); },
        fleet_status: async () => { poke(); await ready(); return fleetReport(store); }
      },
      onConnect: () => { poke(); },
      onDisconnect: () => { cleanup(); },
      onError: () => {},
      onModeChange: ({ mode }) => {
        if (!convo) return;
        setState(mode === "speaking" ? "speaking" : "listening", mode === "speaking" ? "말하는 중" : "듣는 중…");
      },
      onMessage: ({ source, message }) => {
        poke();
        if (source === "user") caption(ui.you, message);
        else { caption(ui.jv, message); }
      }
    });
    ui.end.hidden = false; ui.mute.hidden = false; ui.note.hidden = true;
    ui.orb.setAttribute("aria-label", "말을 끊고 듣기");
    setState("listening", "듣는 중…");
    keepAwake(); pulse(); poke();
  } catch (e) {
    probe?.getTracks().forEach(t => t.stop());
    convo = null; cleanup();
    setState("idle", PROBLEM[typeof e === "string" && PROBLEM[e] ? e : "service"]);
  } finally { starting = false; }
}

async function stop(message) {
  const c = convo; convo = null;
  try { await c?.endSession(); } catch {}
  cleanup(message);
}

function cleanup(message) {
  convo = null;
  clearTimeout(idleTimer); clearTimeout(hiddenTimer); cancelAnimationFrame(meter);
  ui.orb.style.setProperty("--v", 0);
  try { wake?.release(); } catch {} wake = null;
  ui.end.hidden = true; ui.mute.hidden = true; ui.note.hidden = false;
  ui.mute.setAttribute("aria-pressed", "false");
  ui.orb.setAttribute("aria-label", "대화 시작");
  setState("idle", message || "눌러서 말씀하세요");
}

function pulse() {
  cancelAnimationFrame(meter);
  const tick = () => {
    if (!convo) return;
    let v = 0;
    try { v = ui.orb.dataset.state === "speaking" ? convo.getOutputVolume() : convo.getInputVolume(); } catch {}
    ui.orb.style.setProperty("--v", Math.min(1, v * 2.2).toFixed(3));
    meter = requestAnimationFrame(tick);
  };
  meter = requestAnimationFrame(tick);
}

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
window.addEventListener("pagehide", () => { convo?.endSession().catch(() => {}); });
