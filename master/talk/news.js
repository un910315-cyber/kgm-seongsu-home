// 업데이트 소개 — 새 기능이 생긴 뒤 대표님이 처음 켰을 때 한 번만 먼저 여쭙는다.
// 다음 업데이트 때는 NEWS 의 id · date · text 만 바꾼다(id 가 바뀌면 한 번 다시 소개한다).
// text 는 소리 내 읽을 말로, 25초 안쪽(200자 안팎). 실제로 되는 것만 적는다.
export const NEWS = {
  id: "2026-12-24",
  date: "2026-12-24",
  text: "첫째, 이제 매출과 경정비 대수를 물어보실 수 있습니다. 오늘, 일주일, 한 달 매출을 경정비와 사고차, 외제차로 나눠서 말씀드립니다. "
    + "둘째, 차를 물으시면 보험사가 어디인지, 작업을 시작했는지도 말씀드립니다. "
    + "셋째, 일주일 날씨도 알려 드립니다. 「오늘 매출 얼마야」 하고 한번 물어보세요."
};
export const HELLO = "대표님, 안녕하세요. 말씀드리기 전에, 업데이트 내용에 대해 간단히 설명드려도 될까요?";
const DAYS = 30, TRIES = 3;   // 한 달이 지났거나 세 번 여쭤도 답이 없으면 더 꺼내지 않는다

export function shouldGreet(saved, today, news = NEWS) {
  if ((Date.parse(today) - Date.parse(news.date)) / 864e5 > DAYS) return false;
  return saved?.id !== news.id || (!saved.done && (saved.tries || 0) < TRIES);
}
export const asked = (saved, news = NEWS) => ({ id: news.id, tries: (saved?.id === news.id ? saved.tries || 0 : 0) + 1, done: false });
// 대답을 들으면 끝난 것으로 본다. 「나중에」라고 하시면 다음에 켰을 때 다시 여쭙는다.
export const answered = (saved, said) => ({ ...saved, done: !/나중|이따|있다가|다음에|바빠|바쁘/.test(said) });

export function newsNote(greet, news = NEWS) {
  const body = `소개할 내용: ${news.text}`;
  return greet
    ? `[업데이트 소개] 방금 첫인사로 업데이트를 설명해도 되는지 여쭈었음. 좋다고 하시면(응, 그래, 해 봐, 뭔데 등) 아래 내용을 그대로 한 번만 말하고 멈출 것. 이때는 두 문장보다 길어도 됨. 됐다거나 나중에라고 하시면 "네, 말씀하세요."라고만 할 것. 대답 대신 다른 것을 물으시면 업데이트 이야기는 하지 말고 그 질문에 바로 답할 것.\n${body}`
    : `[업데이트 소개] 이미 여쭌 내용이니 먼저 꺼내지 말 것. 대표님이 업데이트나 새로 된 것을 물으실 때만 말할 것.\n${body}`;
}
