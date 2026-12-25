// 자비스 메시지: 사장님이 PC 에서 쓴 글을 대표님 핸드폰에서 「KGM 자비스」 복제 목소리로 읽어 준다.
// 누가 보내고 듣는지는 Firebase 규칙(ceoMsgAccess)이 정한다. 목소리는 들을 때 음성 서버에서 만든다(저장 안 함).
import { ref, query, orderByChild, limitToLast, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

export const VOICE = "https://trusty-crane-45.un910315-cyber.deno.net/v1/voice";
export const MAX_TEXT = 400;            // 음성 서버 한도
const WHY = { privacy: "전화번호·계좌 같은 개인정보가 들어 있어 목소리로 만들지 않았습니다.", review: "글 형식을 확인해 주세요(400자 이하).",
  credits: "ElevenLabs 크레딧이 부족합니다.", rate: "잠시 뒤 다시 시도해 주세요.", unauthorized: "로그인을 다시 해 주세요." };

export async function voiceBlob(auth, text) {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch(VOICE, { method: "POST", mode: "cors", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(30000) });
  if (!r.ok) { const code = await r.json().then(x => x?.error).catch(() => ""); throw Error(WHY[code] || "목소리를 만들지 못했습니다(" + (code || r.status) + ")."); }
  return r.blob();
}

// 대표님 앱: 안 들은 메시지(3일 이내)를 받아 카드로 보여 주고, 대화 중이 아니면 바로 읽어 준다.
export function listenForMessages({ db, auth, busy, ui }) {
  const cache = new Map(); let queue = [], playing = null, stop = null;
  const card = ui.card, text = ui.text, play = ui.play;
  const render = () => {
    const m = queue[0];
    card.hidden = !m;
    if (!m) return;
    text.textContent = m.text;
    play.textContent = playing === m.id ? "읽는 중…" : "▶ 다시 듣기";
    play.disabled = playing === m.id;
  };
  async function speak(m, auto) {
    if (!m || playing || (auto && busy())) return;
    playing = m.id; render();
    try {
      if (!cache.has(m.id)) cache.set(m.id, URL.createObjectURL(await voiceBlob(auth, m.text)));
      const a = new Audio(cache.get(m.id));
      await a.play();
      await new Promise(res => { a.onended = a.onerror = res; stop = () => { a.pause(); res(); }; });
      await set(ref(db, `ceoMessages/${m.id}/heardAt`), Date.now()).catch(() => {});
    } catch (e) {
      // 자동 재생이 막히면(화면을 한 번도 안 눌렀을 때) 「듣기」 버튼으로 듣는다.
      play.textContent = e?.name === "NotAllowedError" ? "▶ 듣기" : "다시 시도";
      if (e?.name !== "NotAllowedError") ui.note?.(String(e.message || e));
    } finally { playing = null; stop = null; render(); }
  }
  play.onclick = () => speak(queue[0], false);
  ui.close.onclick = async () => {
    const m = queue[0]; if (!m) return;
    stop?.();
    await set(ref(db, `ceoMessages/${m.id}/heardAt`), Date.now()).catch(() => {});
  };
  const off = onValue(query(ref(db, "ceoMessages"), orderByChild("at"), limitToLast(10)), snap => {
    const me = (auth.currentUser?.email || "").toLowerCase(), since = Date.now() - 3 * 86400000;
    const list = [];
    snap.forEach(c => { const v = c.val() || {};
      if (!v.heardAt && v.at > since && String(v.from || "").toLowerCase() !== me && typeof v.text === "string") list.push({ id: c.key, ...v }); });
    queue = list.sort((a, b) => a.at - b.at);
    render();
    speak(queue[0], true);
  }, () => { queue = []; render(); });   // 권한 없는 계정은 아무것도 안 보임
  return {
    off: () => { off(); stop?.(); cache.forEach(u => URL.revokeObjectURL(u)); cache.clear(); queue = []; render(); },
    playing: () => !!playing,
    resume: () => speak(queue[0], true)   // 대화가 끝나면 밀린 메시지를 읽는다
  };
}

// 듣는 분 핸드폰: 알림 허용 → 이 기기의 알림 주소를 ceoPushTokens 에 넣는다.
// 보내는 분 계정(ceoPushTokens 를 읽을 수 있음)과 권한 없는 계정에는 버튼을 보이지 않는다.
export const VAPID = "BA0uQ00PJZm58IWbAsEUqsoJJ3grSutiWNuyyPudi6Eg3DVN7-AmR84f7s5_0QyN_uuRRtbQbwlJjjSa-APrSjY";   // Firebase 콘솔 「웹 푸시 인증서」 공개 키
export async function setupPush({ app, db, auth, button }) {
  button.hidden = true;
  // 듣는 분 기기의 알림 등록 상태만 남긴다(메시지 내용·기기 정보 없음). 듣는 분 계정만 쓸 수 있다.
  const diag = (step, e) => set(ref(db, "ceoPushTokens/_diag"), { token: "", at: Date.now(), step,
    perm: typeof Notification === "undefined" ? "none" : Notification.permission,
    app: matchMedia("(display-mode: standalone)").matches ? "app" : "browser",
    err: e ? String(e?.code || e?.message || e).slice(0, 80) : "" }).catch(() => {});
  if (!VAPID || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { diag("unsupported"); return; }
  const { get, limitToLast: last } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js");
  const can = p => get(p).then(() => true, () => false);
  diag("check");
  if (await can(ref(db, "ceoPushTokens"))) return;                                   // 보내는 분
  // 정렬 없이(키 순) 읽는다: orderByChild("at") 한 번 읽기는 규칙에 색인이 없어 항상 실패해, 대표님 화면에 알림 버튼이 뜨지 않았다(2026-12-22).
  if (!(await can(query(ref(db, "ceoMessages"), last(1))))) return; // 권한 없는 계정
  diag("start");
  async function register() {
    const reg = await navigator.serviceWorker.register("fcm-sw.js", { scope: "./fcm/" });
    // 처음 등록하면 서비스워커가 켜질 때까지 기다려야 알림 주소를 받을 수 있다.
    const sw = reg.installing || reg.waiting;
    if (!reg.active && sw) await new Promise((ok, no) => {
      const t = setTimeout(() => no(Error("sw-timeout")), 15000);
      sw.addEventListener("statechange", () => { if (sw.state === "activated") { clearTimeout(t); ok(); } if (sw.state === "redundant") { clearTimeout(t); no(Error("sw-redundant")); } });
    });
    const { getMessaging, getToken } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js");
    const token = await getToken(getMessaging(app), { vapidKey: VAPID, serviceWorkerRegistration: reg });
    if (!token) { diag("no-token"); return false; }
    const key = token.replace(/[^\w-]/g, "").slice(-40);
    await set(ref(db, "ceoPushTokens/" + key), { token, at: Date.now() });
    diag("ok");
    return true;
  }
  const fail = e => { diag("fail", e); button.hidden = false; button.disabled = false; button.textContent = "알림 켜기 실패 — 다시 누르기 (" + String(e?.code || e?.message || e).slice(0, 40) + ")"; };
  if (Notification.permission === "granted") { register().then(ok => { if (!ok) fail("no-token"); }, fail); }
  if (Notification.permission === "denied") { button.hidden = false; button.disabled = true; button.textContent = "알림이 막혀 있어요 — 크롬 설정에서 이 사이트 알림 허용"; return; }
  if (Notification.permission === "granted") { button.onclick = () => { button.disabled = true; register().then(ok => { button.textContent = ok ? "알림이 켜졌어요" : "알림 주소를 못 받았어요"; }, fail); }; return; }
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (await Notification.requestPermission() === "granted" && await register()) { button.textContent = "알림이 켜졌어요"; setTimeout(() => { button.hidden = true; }, 2500); }
      else { diag("refused"); button.textContent = "알림이 꺼져 있어요"; }
    } catch (e) { fail(e); }
  };
}
