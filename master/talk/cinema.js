// 넓은 화면(노트북) 전용: 전체 화면 자비스 + 옆에 뜨는 답. 핸드폰에서는 아무것도 바꾸지 않는다.
const HOLD_MS = 10000;   // 대화가 끝난 뒤 마지막 답을 보여 주는 시간
const root = document.documentElement, mq = matchMedia("(min-width:1000px) and (min-height:540px) and (min-aspect-ratio:5/4)");
let folio = null, timer = 0, mine = false;
export const wide = () => mq.matches && !!folio;

function build() {
  folio = Object.assign(document.createElement("section"), { id: "folio", className: "folio" });
  folio.setAttribute("aria-live", "off");
  document.querySelector(".jv-stage").append(folio);
  const cv = Object.assign(document.createElement("canvas"), { id: "orb3" });
  cv.setAttribute("aria-hidden", "true");
  document.getElementById("cosmos").after(cv);
  const s = document.createElement("script");
  s.src = "orb3.js?v=t1"; s.onload = apply;   // 못 불러오면 원래 구체가 그대로 나온다
  document.head.append(s);
}
function apply() {
  if (mq.matches && !folio) build();
  root.classList.toggle("cinema", mq.matches);
  window.orbNew = mq.matches && !!window.orbAt;
  root.classList.toggle("orb-new", window.orbNew);
  if (!mq.matches) window.cinemaScene?.(false);
  window.cinemaRedraw?.();
}

export function showView(html) {
  if (!html || !wide()) return;
  clearTimeout(timer);
  folio.innerHTML = html;
  window.cinemaScene(true);
}
// now: 새 대화를 시작할 때 바로 치운다. 아니면 잠깐 두었다가 치우고 전체 화면도 끝낸다.
export function closeView(now) {
  clearTimeout(timer);
  if (!folio) return;
  if (now) return void window.cinemaScene(false);
  timer = setTimeout(() => { window.cinemaScene(false); fullScreen(false); }, HOLD_MS);
}
export function fullScreen(on) {
  if (on && wide() && !document.fullscreenElement) root.requestFullscreen?.().then(() => { mine = true; }, () => {});
  if (!on && mine) { mine = false; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
}
mq.addEventListener("change", apply);
apply();
