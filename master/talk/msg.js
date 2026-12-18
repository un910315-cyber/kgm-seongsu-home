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
    resume: () => speak(queue[0], true)   // 대화가 끝나면 밀린 메시지를 읽는다
  };
}
