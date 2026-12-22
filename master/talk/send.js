// 자비스 메시지 보내기(사장님 전용). 보낼 수 있는 계정은 Firebase 규칙(ceoMsgAccess = sender)이 정한다.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, push, get, query, orderByChild, limitToLast, onValue, remove } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { voiceBlob, MAX_TEXT, VOICE } from "./msg.js?v=t10";

const app = initializeApp({
  apiKey: "AIzaSyDkXYh2P-EJPf2A_jwq2Kk2gDs0ZFdMP2M", authDomain: "unmotors.firebaseapp.com",
  databaseURL: "https://unmotors-default-rtdb.firebaseio.com", projectId: "unmotors",
  storageBucket: "unmotors.firebasestorage.app", messagingSenderId: "1065890938470",
  appId: "1:1065890938470:web:d6d1c3503322fd1d9eb7a7"
});
const auth = getAuth(app), db = getDatabase(app);
const $ = id => document.getElementById(id);
const say = (t, bad) => { $("status").textContent = t; $("status").classList.toggle("err", !!bad); };
const clean = () => $("text").value.replace(/\s+\n/g, "\n").trim().normalize("NFC");
let off = null, preview = null;

$("loginBtn").onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).catch(e => say("로그인 실패: " + (e?.code || ""), true));
$("text").oninput = () => { $("count").textContent = `${$("text").value.length} / ${MAX_TEXT}`; };

$("previewBtn").onclick = async () => {
  const text = clean(); if (!text) return say("보낼 글을 먼저 써 주세요.", true);
  $("previewBtn").disabled = true; say("목소리 만드는 중…");
  try {
    if (preview) URL.revokeObjectURL(preview);
    preview = URL.createObjectURL(await voiceBlob(auth, text));
    await new Audio(preview).play(); say("미리 듣기 중입니다. 괜찮으면 「보내기」를 누르세요.");
  } catch (e) { say(String(e.message || e), true); }
  finally { $("previewBtn").disabled = false; }
};

$("sendBtn").onclick = async () => {
  const text = clean(); if (!text) return say("보낼 글을 먼저 써 주세요.", true);
  if (text.length > MAX_TEXT) return say(`${MAX_TEXT}자까지 보낼 수 있습니다.`, true);
  $("sendBtn").disabled = true;
  try {
    await push(ref(db, "ceoMessages"), { text, at: Date.now(), from: auth.currentUser.email });
    $("text").value = ""; $("text").oninput(); say("보냈습니다. 알림 보내는 중…");
    say(await notify());
  } catch (e) { say(/permission/i.test(String(e)) ? "이 계정은 보낼 수 없습니다." : "보내지 못했습니다. 다시 눌러 주세요.", true); }
  finally { $("sendBtn").disabled = false; }
};

// 대표님 핸드폰에 알림(고정 문구, 내용은 안 보냄). 알림을 켠 기기가 없으면 앱을 열 때 듣게 된다.
async function notify() {
  try {
    const snap = await get(ref(db, "ceoPushTokens"));
    const tokens = Object.values(snap.val() || {}).filter(x => x && typeof x.token === "string" && x.token.length >= 20).sort((a, b) => b.at - a.at).slice(0, 5).map(x => x.token);
    if (!tokens.length) return "보냈습니다. 대표님 핸드폰에 알림이 아직 켜져 있지 않아, 자비스 앱을 여시면 들으십니다.";
    const r = await fetch(VOICE.replace(/\/v1\/voice$/, "/v1/voice/notify"), { method: "POST", mode: "cors", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
      headers: { Authorization: "Bearer " + await auth.currentUser.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify({ tokens }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.sent > 0) return "보냈습니다. 대표님 핸드폰에 알림도 보냈습니다.";
    return "보냈습니다. 다만 알림은 못 보냈습니다(" + (d.error || (d.gone?.length ? "핸드폰 알림 주소가 바뀜" : r.status)) + "). 자비스 앱을 여시면 들으십니다.";
  } catch { return "보냈습니다. 알림은 못 보냈습니다. 자비스 앱을 여시면 들으십니다."; }
}

function when(ms) {
  const d = new Date(ms), p = n => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

onAuthStateChanged(auth, user => {
  off?.(); off = null;
  $("login").hidden = !!user; $("form").hidden = true; $("deny").hidden = true;
  if (!user) return;
  // 읽기가 되면 보낼 수 있는 계정(규칙이 sender·reader 만 읽게 함). 대표님 계정은 읽기만 되고 보내기는 규칙이 막는다.
  off = onValue(query(ref(db, "ceoMessages"), orderByChild("at"), limitToLast(20)), snap => {
    $("form").hidden = false;
    const ul = $("sent"); ul.textContent = "";
    const rows = []; snap.forEach(c => { rows.push({ id: c.key, ...c.val() }); });
    rows.reverse().forEach(m => {
      const li = document.createElement("li");
      const t = document.createElement("span"); t.className = "t"; t.textContent = m.text;
      const s = document.createElement("span"); s.className = "s";
      s.innerHTML = "";
      s.append(when(m.at), document.createElement("br"));
      const st = document.createElement("b"); st.className = m.heardAt ? "heard" : "";
      st.textContent = m.heardAt ? "들으심 " + when(m.heardAt) : "아직 안 들으심";
      s.append(st);
      const del = document.createElement("button"); del.className = "soft"; del.textContent = "삭제";
      del.style.cssText = "padding:6px 12px;font-size:12px;margin-left:8px";
      del.onclick = () => confirm("이 메시지를 지울까요?") && remove(ref(db, "ceoMessages/" + m.id));
      li.append(t, s, del); ul.append(li);
    });
    if (!rows.length) ul.innerHTML = "<li><span class='t' style='color:#7fa7b8'>아직 보낸 메시지가 없습니다.</span></li>";
  }, () => { $("deny").hidden = false; });
});
