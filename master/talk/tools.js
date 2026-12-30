// Client tools for the ElevenLabs agent. They run on the phone, read the
// in-memory UN/AOS store, and return only a few short lines to the agent.
// No database writes. lookup is lookupCEO from ../ceo/launcher.js.

const ZONES = {"판금":"2층 판금","도장":"3층 도장","정비":"1층 정비","조립중":"2층 조립","5층":"5층 주차장"};
const KNOWN = [...Object.values(ZONES),"1층","2층","3층","4층","지하","도장대기중","조립대기중"];
export const ACTIVE = ["입고","수리대기","수리중","수리완료","금일 출고예정"];
export const CLOSED = ["출고","미수리 출고","전손처리"];
const DIGIT = {"영":"0","공":"0","일":"1","이":"2","삼":"3","사":"4","오":"5","육":"6","륙":"6","칠":"7","팔":"8","구":"9"};

export function koreaToday(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
export const place = v => Object.hasOwn(ZONES, v) ? ZONES[v] : KNOWN.includes(v) ? v : "위치 미확인";
// 금액은 귀로 듣기 쉽게 「123만 4,560원」처럼 만 · 억 단위로 (정확한 값은 그대로).
export function won(v) {
  if (!Number.isSafeInteger(v) || v < 0 || v > 99999999999) return "";
  if (v < 10000) return v.toLocaleString("ko-KR") + "원";
  const eok = Math.floor(v / 1e8), man = Math.floor(v % 1e8 / 1e4), rest = v % 1e4;
  return [eok && eok.toLocaleString("ko-KR") + "억", man && man.toLocaleString("ko-KR") + "만", rest && rest.toLocaleString("ko-KR")]
    .filter(Boolean).join(" ") + (rest ? "원" : " 원");
}
export const day = v => { const s = String(v || "").trim().replace(/[./]/g, "-").slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) ? s : ""; };
// AOS 엑셀 날짜(2026-12-18 · 2026.12.18 · 20261218 · 엑셀 일련번호)
function cal(v) {
  const s = String(v ?? "").trim();
  if (/^\d{5}(?:\.\d+)?$/.test(s)) { const n = Math.floor(Number(s)); return n > 25000 && n < 75000 ? new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10) : ""; }
  const m = /^(\d{4})[.\/-]?(\d\d)[.\/-]?(\d\d)/.exec(s);
  return m ? m.slice(1).join("-") : "";
}
export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
export const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const md = d => d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : "";
const carName = r => [String(r.carModel || "").trim(), squash(r.carNum)].filter(Boolean).join(" ");
const plateRe = /^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/;
const squash = v => String(v ?? "").normalize("NFC").replace(/[\s.,-]/g, "").toUpperCase();

// AOS 의 줄임 이름을 대표님이 듣고 바로 아는 이름으로(2026-12-23 「보험사는 어디였어?」에 "DB" 를 보험사로 못 알아봄).
const INSURER = { "DB": "DB손해보험", "KB": "KB손해보험", "삼성": "삼성화재", "현대": "현대해상", "한화": "한화손해보험", "한화(구 캐롯)": "한화손해보험(옛 캐롯)",
  "메리츠": "메리츠화재", "롯데": "롯데손해보험", "흥국": "흥국화재", "AXA": "악사손해보험", "하나": "하나손해보험", "캐롯": "캐롯손해보험", "예별(구 MG)": "예별손해보험(옛 MG)" };
export const insurerName = v => { const k = String(v || "").trim(); return INSURER[k] || k; };
// 말로 할 금액: 만 원 단위를 먼저, 정확한 값은 괄호로(자비스가 끝자리까지 읽지 않게).
export function wonSay(v) {
  const exact = won(v);
  if (!exact || v < 100000 || v % 10000 === 0) return exact;
  return `약 ${won(Math.round(v / 10000) * 10000)}(정확히 ${exact})`;
}

// "57고 8299", "오칠고 팔이구구", "8299", "팔이구구" → "57고8299" / "8299"
export function heardPlate(input) {
  let s = squash(input).replace(/(?:번|차량|차)$/, "");
  if (!s || s.length > 16) return "";
  if (/^[영공일이삼사오육륙칠팔구]{4}$/.test(s)) s = [...s].map(c => DIGIT[c]).join("");
  // Spoken digit-by-digit around one hangul syllable: 오칠고팔이구구
  const m = /^([영공일이삼사오육륙칠팔구\d]{2,3})([가-힣])([영공일이삼사오육륙칠팔구\d]{4})$/.exec(s);
  if (m) s = [...m[1]].map(c => DIGIT[c] ?? c).join("") + m[2] + [...m[3]].map(c => DIGIT[c] ?? c).join("");
  if (/^\d{4}$/.test(s) || plateRe.test(s)) return s;
  const tail = /(\d{2,3}[가-힣]\d{4})$/.exec(s);
  return tail ? tail[1] : "";
}

function mask(memo) {
  return String(memo || "")
    .replace(/\b0\d{1,2}[- .]?\d{3,4}[- .]?\d{4}\b/g, "[연락처]")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[메일]")
    .replace(/\s+/g, " ").trim().slice(0, 220);
}

// 말한 번호가 UN 에 없을 때: 「기록이 없습니다」로 끝내지 않고, 비슷한 번호와 공장 안 차를 알려 준다(12/23 「티볼리 8993」).
export function nearCars(store, id, today = koreaToday()) {
  const four = String(id).slice(-4), latest = new Map();
  for (const r of Object.values(store?.records || {})) {
    const n = squash(r?.carNum); if (!r || r._deletedAt || !plateRe.test(n)) continue;
    if (!latest.has(n) || day(r.inDate) > day(latest.get(n).inDate)) latest.set(n, r);
  }
  const all = [...latest].map(([n, r]) => ({ last: n.slice(-4), r, open: ACTIVE.includes(r.status) }))
    .sort((a, b) => day(b.r.inDate).localeCompare(day(a.r.inDate)));
  const name = c => `${String(c.r.carModel || "").trim() || "차종 미기재"} ${c.last}`;
  // 네 자리 중 세 자리가 같거나, 순서만 바뀐 번호
  const close = c => c.last === four ? 5 : [...c.last].sort().join("") === [...four].sort().join("") ? 4 : [...c.last].filter((x, i) => x === four[i]).length;
  const like = all.filter(c => close(c) >= 3 && (c.open || daysBetween(day(c.r.outDate) || day(c.r.inDate), today) <= 60))
    .sort((a, b) => close(b) - close(a) || b.open - a.open).slice(0, 3);
  const inside = all.filter(c => c.open);
  return [`번호 ${id} 차량은 UN 에 없음. 번호를 잘못 들었거나 잘못 말씀하신 것일 수 있음. "기록이 없습니다"로만 끝내지 말 것.`,
    like.length ? `비슷한 번호: ${like.map(c => name(c) + (c.open ? "(공장에 있음)" : day(c.r.outDate) ? `(${md(day(c.r.outDate))} 출고)` : "")).join(", ")}.` : "비슷한 번호는 없음.",
    inside.length ? `지금 공장에 있는 차: ${inside.slice(0, 40).map(name).join(", ")}.` : "",
    `대표님이 차종을 말씀하셨으면 위에서 같은 차종만 골라 "${four}은 없고, 공장에 있는 ○○는 ○○○○, ○○○○입니다. 어느 차인가요?"처럼 한 문장으로 물을 것. 차종을 안 말씀하셨으면 비슷한 번호만 말하고, 그것도 없으면 차종을 물을 것. 공장에 있는 차를 전부 읽지 말 것.`,
  ].filter(Boolean).join("\n");
}

// docs: 그 차의 ceoDocs(P드라이브 서류 요약). undefined 면 못 읽은 것(청구서 유무로 판단하지 않음).
// docsStale: P드라이브 정리가 멈춰 있음 → 금액은 말하되 청구서가 없다는 것으로 작업 중을 판단하지 않는다.
// 대표님은 막히는 답을 한 번 들으면 다시 안 쓰신다(사장님 2026-12-22): 어떤 질문이 와도 바로 답할 수 있게
// 작업 상태 · 들어온 돈 · 견적 금액 · 판수를 한 번에 돌려준다.
export function vehicleReport(store, lookup, spoken, today = koreaToday(), docs = undefined, docsStale = false) {
  let working = false;
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const id = heardPlate(spoken);
  if (!id) return "차량번호를 알아듣지 못했습니다. 끝 네 자리나 전체 번호를 다시 말해 달라고 하세요.";
  let data;
  try { data = lookup(store, id); } catch { return "차량번호 형식이 맞지 않습니다. 다시 말해 달라고 하세요."; }
  if (data.candidates?.length > 1) {
    const names = data.candidates.slice(0, 5).join(", ");
    return `끝번호 ${id} 차량이 ${data.candidates.length}대 있습니다: ${names}. 어느 차인지 앞자리를 물어보세요.`;
  }
  if (!data.records?.length && !data.rows?.length && !Object.keys(docs || {}).length) return nearCars(store, id, today);
  const lines = [`조회 번호 ${id}. 오늘(한국) ${today}. UN 기록 기준으로 단정해서 말할 것("확인이 안 된다"고 하지 말 것).`];
  const visits = data.records || [];
  if (!visits.length) lines.push("UN 입고 기록 없음.");
  visits.slice(0, 2).forEach((r, i) => {
    const open = ACTIVE.includes(r.status), out = CLOSED.includes(r.status);
    const head = visits.length > 1 ? (i === 0 ? "가장 최근 입고: " : "이전 입고: ") : "";
    const parts = [
      r.model && `차종 ${r.model}`, r.plate && `번호 ${r.plate}`,
      `상태 ${r.status || "미기재"}`,
      r.inDate && `입고일 ${r.inDate}`,
      open && `위치 ${place(r.location).replace(/^위치 /, "")}`,
      r.outDate && r.status !== "전손처리" && (open ? `출고 예정일 ${r.outDate}` : out ? `출고일 ${r.outDate}` : ""),
    ].filter(Boolean);
    lines.push(head + parts.join(", ") + ".");
    if (i === 0 && r.status === "전손처리") lines.push("작업 상태: 전손 처리된 차(수리 안 함). UN 에 출고 처리가 없어 아직 공장에 있음. \"전손 처리돼서 수리는 안 하고, 아직 공장에 있습니다\"라고 말할 것.");
    if (i === 0 && r.status !== "전손처리") {
      const claims = docs === undefined || docsStale ? null : Object.values(docs || {}).filter(d => d?.kind === "claim");
      const noClaim = claims && !claims.length;
      working = !out || !!noClaim;
      // 실제로 손을 댔는지는 자료에 없다(UN 표시는 직원이 바꾸는 값, 사장님 지적 12/24) → 시작했다 · 안 했다고 말하지 않는다.
      const stage = { "수리완료": "UN 에 수리완료로 표시돼 있고 출고만 남음", "금일 출고예정": "UN 에 오늘 출고 예정으로 표시돼 있음" }[r.status] || "작업을 시작했는지는 자료에 없음. 시작했다거나 아직 시작 전이라고 말하지 말고, 물으시면 \"시작했는지는 제가 알 수 없고, 아직 출고 전입니다\"라고 할 것";
      if (!out) lines.push(`작업 진행: ${stage}.`);
      if (!out) lines.push(`작업 상태: 아직 작업 중(UN 에 출고 처리가 없음${noClaim ? ", P드라이브에 청구서도 없음" : ""})${r.outDate && day(r.outDate) < today ? `. 출고 예정일 ${md(day(r.outDate))}이 지났음` : ""}. "아직 작업 중인 차량입니다"라고 말할 것.`);
      else if (noClaim) lines.push(`작업 상태: UN 에는 출고로 돼 있지만 P드라이브에 청구서가 없어 아직 작업 중인 차량(청구 마무리 전). "아직 작업 중인 차량입니다"라고 말할 것.`);
      else if (claims) lines.push("작업 상태: 끝남(UN 출고 처리, P드라이브 청구서 있음).");
    } else if (i > 0 && !out && r.status !== "전손처리") lines.push("이전 입고 건은 UN 에 출고 처리가 없음.");
    const memo = mask(r.repair);
    if (memo && i === 0) lines.push(`입고 당시 수리 메모: ${memo}`);
  });
  // ── 들어온 돈 ──
  const rows = store.aosReady === false ? [] : (data.rows || []);
  const up = aosDay(store);
  if (!rows.length) lines.push(working
    ? "들어온 돈: 없음. 아직 수리 중이라 보험사에 청구하기 전입니다(AOS 에 이 차 청구 기록 없음)."
    : `들어온 돈: 아직 없음. AOS 에 이 차 청구 기록이 없습니다${up ? `(AOS 자료는 ${md(up)} 올린 것이라 그 뒤 청구는 빠져 있을 수 있음)` : ""}.`);
  rows.forEach(r => {
    const clear = r.paid > 0 && won(r.paid) && r.payDate && !BAD_PAY.test(r.status);
    lines.push(`들어온 돈(${[r.insurer && `보험사 ${insurerName(r.insurer)}`, r.cover && `담보 ${r.cover}`].filter(Boolean).join(", ") || "보험"}): 청구 ${wonSay(r.amount) || "금액 미상"}${r.claimDate ? `(${md(r.claimDate)} 청구)` : ""}, `
      + (clear ? `보험사 지급 ${wonSay(r.paid)}(${md(r.payDate)}).` : `아직 지급 안 됐습니다${r.claimDate ? `(청구한 지 ${daysBetween(r.claimDate, today)}일)` : ""}.`));
    if (r.caseMatched && won(r.deductible)) lines.push(`UN 기재 면책금 ${won(r.deductible)}(받았는지는 UN 에 없음).`);
    if (r.caseMatched && won(r.vat)) lines.push(`UN 기재 부가세 ${won(r.vat)}(지급액에 더하지 말 것).`);
  });
  if (rows.length > 1) lines.push("보험 건이 여러 개라 금액을 합치지 말고 건마다 말할 것.");
  if (rows.length && up && daysBetween(up, today) > 3) lines.push(`AOS 자료는 ${md(up)} 올린 것이라 그 뒤 지급은 빠져 있을 수 있음.`);

  // ── 견적 · 청구 금액(P드라이브) ──
  const list = Object.values(docs || {}).filter(d => d && Number.isSafeInteger(d.total)).sort((a, b) => String(b.date || b.mtime).localeCompare(String(a.date || a.mtime)));
  const est = list.find(d => d.kind === "estimate"), clm = list.find(d => d.kind === "claim");
  if (clm) lines.push(`청구서 금액: 총액 ${wonSay(clm.total)}(부가세 포함, ${clm.date ? md(clm.date) + " 발행" : "날짜 미상"}${list.filter(d => d.kind === "claim").length > 1 ? `, 청구서 ${list.filter(d => d.kind === "claim").length}장 중 최근 것` : ""}).`);
  if (est) lines.push(`견적 금액: 총액 ${wonSay(est.total)}(부가세 포함, 부품 ${wonSay(est.parts) || "?"} · 공임 ${wonSay(est.labor) || "?"}, ${est.date ? md(est.date) + " 견적서" : "견적서"}).`);
  if (!clm && !est) lines.push(docs === undefined ? "견적 금액: 서류 자료를 지금 못 읽음." : "견적 금액: P드라이브에 이 차 견적서 · 청구서 PDF 가 아직 없음(견적 전).");

  // ── 판수(도장한 판 수) ──
  const paintDoc = [clm, est].find(d => d && paintList(d).length);
  const memoP = memoPanels(visits[0]?.repair || "");
  if (paintDoc) lines.push(`판수: ${paintDoc.kind === "claim" ? "청구서" : "견적서"} 기준 ${paintList(paintDoc).length}판(${paintList(paintDoc).join(", ")}).`);
  else if (memoP.length) lines.push(`판수: UN 수리 메모로 세면 ${memoP.length}판(${memoP.join(", ")}). "UN 수리 내용으로 보면 ${memoP.length}판입니다"라고 말할 것.`);
  else if (visits.length) lines.push("판수: UN 수리 메모에 판금 · 교환 부위가 적혀 있지 않음.");

  if (docsStale) lines.push("주의: 사무실 PC 의 P드라이브 서류 정리가 멈춰 있어 최근 서류는 빠져 있을 수 있음.");
  lines.push("묻는 것에 위 내용으로 바로 답할 것. 도장 부위 · 작업 내역을 자세히 물으면 document_report.");
  return lines.join("\n");
}

// 견적서 · 청구서의 도장 항목 → 판 이름
export function paintList(d) {
  return [...new Set((d?.work || []).filter(([n]) => /도장/.test(n)).map(([n]) => n.replace(/\((수성|유성)\)/, "").replace(/\s*(보수)?도장$/, "").trim()))];
}

// UN 수리 메모에서 바깥 판(범퍼 · 휀더 · 도어 · 본네트 …)을 센다. UN 에는 교환 · 판금 · 수리만 적으므로 적힌 바깥 판 = 도장할 판.
const PANEL_RE = /(LH|RH|좌측?|우측?|운전석|조수석)?\s*(앞\s*뒤|앞|뒤|프론트|리어|전면|후면)?\s*(쿼터\s*판넬|쿼터|트렁크\s*리드|트렁크\s*도어|트렁크|테일\s*게이트|백\s*도어|데크\s*사이드|사이드\s*실|실\s*판넬|범퍼|휀더|펜더|훤다|휀다|펜다|도어|본네트|보닛|후드|루프|스텝)(?:\s*[(\-]\s*(LH|RH|좌|우)\)?|\s+(좌|우)(?![가-힣]))?(?!\s*(?:빔|레일|브라켓|서포트|몰딩|가드|라이너|램프|센서|트림|미러|핸들|웨더|글라스|래치|모듈|커버|스트립|힌지|체커|탈부착|탈착))/g;
export const memoPanels = memo => [...panelWork(memo).keys()];
// 판 이름 → 「교환」 · 「판금」(수리 포함) · ""(적혀 있지 않음). 화면의 차 그림이 같이 쓴다.
export function panelWork(memo) {
  const side = s => !s ? "" : /LH|좌|운전석/.test(s) ? "좌측 " : "우측 ";
  const pos = (p, part) => /앞|프론트|전면/.test(p || "") ? "앞" : /뒤|리어|후면/.test(p || "") ? "뒤" : part === "휀더" ? "앞" : "";
  const name = p => { p = p.replace(/\s/g, "");
    return /쿼터/.test(p) ? "쿼터" : /트렁크|테일게이트|백도어/.test(p) ? "트렁크" : /데크사이드/.test(p) ? "데크사이드" : /사이드실|실판넬|스텝/.test(p) ? "사이드실" : /펜더|휀더|훤다|휀다|펜다/.test(p) ? "휀더" : /보닛|후드|본네트/.test(p) ? "본네트" : p; };
  const out = new Map(), text = String(memo || "").normalize("NFC");
  for (const m of text.matchAll(PANEL_RE)) {
    const act = /교환|판금|수리|복원/.exec(text.slice(m.index + m[0].length).split("\n")[0].slice(0, 40))?.[0] || "", job = act && act !== "교환" ? "판금" : act;
    const part = name(m[3]);
    const noSide = ["본네트", "트렁크", "루프", "범퍼"].includes(part);
    const noPos = ["본네트", "트렁크", "루프", "쿼터", "사이드실", "데크사이드"].includes(part);
    const both = /앞\s*뒤/.test(m[2] || "");   // 「조수석 앞뒤 도어」 = 앞도어 + 뒤도어
    for (const p of both ? ["앞", "뒤"] : [m[2]]) {
      const key = ((noSide ? "" : side(m[1] || m[4] || m[5])) + (noPos ? "" : pos(p, part)) + part).trim();
      if (out.get(key) !== "교환") out.set(key, job || out.get(key) || "");
    }
  }
  return out;
}

// UN 입출고 기록을 한 번 훑어 오늘 입고 · 출고와 공장 안 차량(번호당 하나)을 모은다.
export function scan(store, today) {
  const now = new Map(), arrivals = new Map(), departures = new Map();
  for (const r of Object.values(store.records || {})) {
    if (!r || r._deletedAt) continue;
    const n = squash(r.carNum);
    if (!plateRe.test(n)) continue;
    if (day(r.inDate) === today) arrivals.set(n, r);
    if (CLOSED.slice(0, 2).includes(r.status) && day(r.outDate) === today) departures.set(n, r);
    if (ACTIVE.includes(r.status)) now.set(n, now.has(n) ? null : r);
  }
  const inside = [...now.values()].filter(Boolean);
  const overdue = inside.filter(r => r.status !== "전손처리" && day(r.outDate) && day(r.outDate) < today)
    .sort((a, b) => day(a.outDate).localeCompare(day(b.outDate)));
  const longStay = inside.filter(r => r.status !== "전손처리" && day(r.inDate) && daysBetween(day(r.inDate), today) >= LONG_STAY_DAYS)
    .sort((a, b) => day(a.inDate).localeCompare(day(b.inDate)));
  return { now, inside, arrivals, departures, overdue, longStay, dup: [...now.values()].filter(v => !v).length };
}
const LONG_STAY_DAYS = 30;
const listNames = (m, max = 6) => { const a = [...m.values()].map(carName); return a.length ? `: ${a.slice(0, max).join(", ")}${a.length > max ? ` 외 ${a.length - max}대` : ""}` : ""; };
const lateLine = (s, today, max = 5) => s.overdue.length
  ? `출고 예정일이 지났는데 아직 안 나간 차 ${s.overdue.length}대: ${s.overdue.slice(0, max).map(r => `${carName(r)}(예정 ${md(day(r.outDate))}, ${daysBetween(day(r.outDate), today)}일 지남, ${r.status})`).join(", ")}${s.overdue.length > max ? ` 외 ${s.overdue.length - max}대` : ""}.`
  : "출고 예정일이 지난 차 없음.";
const longLine = (s, today, max = 3) => s.longStay.length
  ? `입고 ${LONG_STAY_DAYS}일이 넘은 차 ${s.longStay.length}대(오래된 순: ${s.longStay.slice(0, max).map(r => `${carName(r)} ${daysBetween(day(r.inDate), today)}일째`).join(", ")}${s.longStay.length > max ? ` 외 ${s.longStay.length - max}대` : ""}). UN 상태를 안 바꿔서 남은 기록일 수도 있음.`
  : "";

export function fleetReport(store, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const s = scan(store, today), byState = {}, byZone = {};
  const inc = (d, k) => d[k] = (d[k] || 0) + 1;
  for (const r of s.inside) { inc(byState, r.status); inc(byZone, place(String(r.location || "").trim())); }
  const tally = d => Object.entries(d).map(([k, v]) => `${k} ${v}대`).join(", ") || "0대";
  return [
    `UN 기록 기준 ${today}. UN 에 출고 처리가 없는 차는 아직 공장 안에 있는 것으로 말할 것.`,
    `오늘 입고 ${s.arrivals.size}대${listNames(s.arrivals)}.`,
    `오늘 출고 ${s.departures.size}대${listNames(s.departures)}.`,
    `현재 공장 안 차량 ${s.now.size}대(UN 첫 화면과 같은 기준: 출고 처리가 없는 차, 전손처리 차는 뺌). 상태별: ${tally(byState)}. 위치별: ${tally(byZone)}.`,
    s.inside.length ? `공장 안 차를 구분하면: ${kindLine(s.inside)}.` : "",
    s.arrivals.size ? `오늘 입고를 구분하면: ${kindLine([...s.arrivals.values()])}.` : "",
    s.dup ? `같은 번호 중복 기록 ${s.dup}대는 총수에만 포함.` : "",
    lateLine(s, today), longLine(s, today)
  ].filter(Boolean).join("\n");
}

// ── 돈 현황(AOS 청구 자료, 가장 최근 업로드 한 벌) ──
export function aosDay(store) {
  return Object.keys(store?.aos || {}).filter(d => /^\d{4}-\d\d-\d\d$/.test(d) && store.aos[d]?.claims).sort().at(-1) || "";
}
export const BAD_PAY = /반송|취소|환수|거절|반려|회수|부지급|정정|미지급|지급보류/;
export function claimsOf(store) {
  const up = aosDay(store);
  return { up, list: up ? Object.values(store.aos[up].claims || {}).filter(Boolean).map(c => ({
    plate: squash(c.carNum), model: String(c.carName || "").trim(), insurer: String(c.insurer || "").trim(), cover: String(c.cover || "").trim(),
    amount: Number.isSafeInteger(c.claimAmount) ? c.claimAmount : null, claimDate: cal(c.claimDate),
    paid: Number.isSafeInteger(c.payAmount) ? c.payAmount : null, payDate: cal(c.payDate), status: String(c.status || "").trim()
  })) : [] };
}
// KGM(옛 쌍용)은 UN 매출보고(un/app-module.js KGM_MODELS)와 같은 기준. 볼트에는 KGM 차만 있고, 외제차 · 국산 타사 차는 AOS 에만 있다.
const KGM_CAR = /렉스턴|무쏘|무소|로디우스|코란도|액티언|엑티언|이스타나|체어맨|카이런|티볼리|토레스|토래스/;
const KOR_CAR = /[가-힣]|^(G[789]0|GV\d0|EQ900|K\d|EV\d|SM\d|QM\d|XM3|i[34]0)/i;   // AOS 는 외제차 이름을 영문으로 적는다
export const maker = name => KGM_CAR.test(name) ? "kgm" : KOR_CAR.test(name) ? "kor" : "imp";
export function byMaker(list, key = "amount") {
  const g = { kgm: [0, 0], imp: [0, 0], kor: [0, 0] };
  for (const c of list) { const x = g[maker(c.model)]; x[0]++; x[1] += c[key] || 0; }
  return g;
}
const makerLine = list => { const g = byMaker(list); return [["KGM", g.kgm], ["외제차", g.imp], ["국산 타사 차", g.kor]].filter(x => x[1][0]).map(([n, [k, v]]) => `${n} ${k}건 ${manSay(v)}`).join(", "); };
export const isPaid = c => c.paid > 0 && !!c.payDate && !BAD_PAY.test(c.status);
const prevMonth = m => { const [y, n] = m.split("-").map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, "0")}`; };
function monthLine(list, m, label) {
  const cl = list.filter(c => c.amount > 0 && c.claimDate.startsWith(m)), pd = list.filter(c => isPaid(c) && c.payDate.startsWith(m));
  const sum = (a, k) => a.reduce((t, c) => t + c[k], 0);
  return `${label}(${Number(m.slice(5))}월): 청구 ${cl.length}건 ${won(sum(cl, "amount")) || "0원"}, 보험사 지급 ${pd.length}건 ${won(sum(pd, "paid")) || "0원"}.`;
}

const claimSplit = (list, m) => { const s = makerLine(list.filter(c => c.amount > 0 && c.claimDate.startsWith(m))); return s ? `  청구를 나누면: ${s}.` : ""; };

export function moneyReport(store, today = koreaToday()) {
  if (store?.aosReady === false) return "AOS 청구 자료를 읽지 못했습니다(관리자 계정만 볼 수 있음).";
  const { up, list } = claimsOf(store);
  if (!up || !list.length) return "AOS 청구 자료가 아직 올라오지 않았습니다.";
  const late = daysBetween(up, today);
  const month = today.slice(0, 7);
  const unpaid = list.filter(c => c.amount > 0 && c.claimDate && !isPaid(c) && c.status !== "작성중")
    .map(c => ({ ...c, age: daysBetween(c.claimDate, today) })).sort((a, b) => b.age - a.age);
  const old = unpaid.filter(c => c.age >= 30);
  const sum = a => a.reduce((t, c) => t + c.amount, 0);
  const drafts = list.filter(c => c.status === "작성중").length;
  return [
    `AOS 청구 자료 기준(${md(up)} 올림, 오늘 ${today}). 보험사가 지급한 금액이며 통장 입금은 별도 확인. 부가세 · 면책금은 들어 있지 않음.`,
    late > 3 ? `주의: AOS 자료를 ${late}일 전에 올려서 그 뒤 청구 · 지급은 빠져 있음. 미지급 숫자가 실제보다 클 수 있다고 꼭 말할 것.` : "",
    "이 숫자는 KGM 차와 외제차 · 국산 타사 차를 모두 합한 보험 청구임. 합계를 말할 때 「외제차까지 합해서」라고 밝히고, 나눈 금액도 함께 말할 것.",
    "KGM 청구 · 지급액은 부품 + 공임을 합친 금액이라 커 보임(부품값은 그대로 남는 돈이 아님). AOS 자료로는 부품과 공임을 나눌 수 없고, 그 차의 청구서를 봐야 앎. 외제차 · 국산 타사 차는 부품을 청구하지 않아 전부 공임임. KGM 의 나눈 금액을 물으시면 추측하지 말고 볼트에서 정산된 매출(shop_sales)로 답할 것.",
    monthLine(list, month, "이번 달"), claimSplit(list, month),
    monthLine(list, prevMonth(month), "지난달"), claimSplit(list, prevMonth(month)),
    unpaid.length ? `아직 지급 안 된 청구 ${unpaid.length}건, 청구액 합계 ${won(sum(unpaid))}(${makerLine(unpaid)}).` : "아직 지급 안 된 청구 없음.",
    old.length ? `그중 청구한 지 30일 넘은 건 ${old.length}건 ${won(sum(old))}. 오래된 순: ${old.slice(0, 3).map(c => `${[c.model, c.plate].filter(Boolean).join(" ")} ${c.insurer} ${c.cover} ${won(c.amount)}, ${c.age}일째`).join(" / ")}${old.length > 3 ? ` 외 ${old.length - 3}건` : ""}.` : "",
    old.some(c => c.age >= 180) ? `6개월 넘은 건 ${old.filter(c => c.age >= 180).length}건은 받기 어려운 건이거나 AOS 에 지급 기록만 빠진 것일 수 있어 사무실 확인 필요.` : "",
    drafts ? `AOS 에서 아직 작성 중(청구 전)인 건 ${drafts}건.` : "",
    "금액을 말할 때는 만 원 단위로 읽고, 대표님이 자세히 물으면 정확한 금액을 말할 것."
  ].filter(Boolean).join("\n").slice(0, 1800);
}

// ── 차종 · 날짜로 찾기(번호를 모를 때) ──
const COLORS = /(흰|하얀|화이트|흰색|검은|검정|블랙|회색|그레이|은색|실버|빨간|레드|파란|블루|남색|쥐색|진주|펄)색?/g;
function whenRange(w, today) {
  const s = squash(w);
  if (!s) return null;
  // 「12월 1일부터 오늘까지」
  const ft = /^(.+?)부터(.+?)(?:까지)?$/.exec(s);
  if (ft) { const a = whenRange(ft[1], today), b = whenRange(ft[2], today); return a && b && a[0] <= b[1] ? [a[0], b[1]] : null; }
  const monthOf = d => [d.slice(0, 8) + "01", d.slice(0, 7) === today.slice(0, 7) ? today : addDays(addDays(d.slice(0, 8) + "28", 4).slice(0, 8) + "01", -1)];
  if (/이번달|이달|금월|이번월/.test(s)) return monthOf(today);
  if (/지난달|저번달|전월/.test(s)) return monthOf(addDays(today.slice(0, 8) + "01", -1));
  if (/올해|금년/.test(s)) return [today.slice(0, 4) + "-01-01", today];
  if (/오늘|금일/.test(s)) return [today, today];
  if (/그제|그저께/.test(s)) return [addDays(today, -2), addDays(today, -2)];
  if (/어제/.test(s)) return [addDays(today, -1), addDays(today, -1)];
  if (/이번주|금주/.test(s)) { const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; return [addDays(today, -wd), today]; }
  if (/지난주/.test(s)) { const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; return [addDays(today, -wd - 7), addDays(today, -wd - 1)]; }
  const m = /(\d{1,2})월(\d{1,2})일/.exec(s) || /^\d{4}(\d\d)(\d\d)$/.exec(s.replace(/-/g, ""));
  if (m) { const d = `${today.slice(0, 4)}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; const y = d > today ? addDays(d, -365).slice(0, 4) + d.slice(4) : d; return [y, y]; }
  const n = /(\d+)일전/.exec(s); if (n) { const d = addDays(today, -Number(n[1])); return [d, d]; }
  const mo = /^(\d{1,2})월(?:달)?$/.exec(s);   // 「11월」 한 달
  if (mo && +mo[1] >= 1 && +mo[1] <= 12) { const d = `${today.slice(0, 4)}-${mo[1].padStart(2, "0")}-01`; return monthOf(d > today ? addDays(d, -365).slice(0, 4) + d.slice(4) : d); }
  return null;
}
// 차 구분은 UN 에 등록할 때 고른 값(carType)으로 센다: UN 첫 화면의 월별 통계와 같은 숫자(사장님 2026-12-30).
// 차종 이름으로 어림잡지 않는다(12/28 「KGM 몇 대」에 68대를 80대라고 답함).
const KINDS = [["KGM", "KGM"], ["외산차", "외제차"], ["국산차", "국산 타사 차"], ["현대해상", "현대해상 협력 차"]];
function kindOf(q) {
  const s = squash(q).toUpperCase().replace(/(?:차량|차)$/, "");
  if (/^(KGM|케이지엠|케이쥐엠|KG모빌리티|쌍용|쌍용자동)$/.test(s)) return KINDS[0];
  if (/^(외제|외산|수입)$/.test(s)) return KINDS[1];
  if (/^(국산|국산타사|타사국산)$/.test(s)) return KINDS[2];
  if (/^현대해상(협력)?$/.test(s)) return KINDS[3];
  return null;
}
export function kindLine(list) {
  const known = KINDS.map(([k, say]) => [say, list.filter(r => r.carType === k).length]);
  const rest = list.length - known.reduce((t, x) => t + x[1], 0);
  if (rest) known.push(["구분이 안 적힌 차", rest]);
  return known.filter((x, i) => i === 0 || x[1]).map(([say, c]) => `${say} ${c}대`).join(", ");
}
const modelKey = v => squash(v).replace(/지포/g, "G4").replace(/^뉴|^더뉴|^올뉴/, "");

export function findReport(store, model, when, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const color = String(model || "").match(COLORS);
  const kind = kindOf(String(model || "").replace(COLORS, ""));
  const q = kind ? "" : modelKey(String(model || "").replace(COLORS, "").replace(/차$|차량$/, ""));
  const range = whenRange(when, today);
  if (when && !range) return `「${when}」이 언제인지 알아듣지 못했습니다. 오늘 · 어제 · 이번 주 · 이번 달 · 몇 월 며칠처럼 다시 물어보세요.`;
  if (!q && !kind && !range) return "차종이나 들어온 날을 말해 달라고 하세요(예: 토레스, 어제 들어온 차).";
  const latest = new Map(), every = [];   // every: 같은 차가 두 번 들어오면 두 번(UN 첫 화면과 같게)
  for (const r of Object.values(store.records || {})) {
    if (!r || r._deletedAt) continue;
    const n = squash(r.carNum), k = modelKey(r.carModel), d = day(r.inDate);
    if (!plateRe.test(n)) continue;
    if (q && !(k && (k.includes(q) || (k.length >= 2 && q.includes(k))))) continue;
    if (range ? !(d && d >= range[0] && d <= range[1]) : !ACTIVE.includes(r.status)) continue;
    every.push(r);
    if (kind && r.carType !== kind[0]) continue;
    if (!latest.has(n) || d > day(latest.get(n).inDate)) latest.set(n, r);
  }
  const hits = [...latest.values()].sort((a, b) => day(b.inDate).localeCompare(day(a.inDate)));
  const what = [range ? (range[0] === range[1] ? md(range[0]) : `${md(range[0])}~${md(range[1])}`) + " 입고" : "지금 공장 안", kind ? kind[1] : q && `「${String(model).replace(COLORS, "").trim()}」`].filter(Boolean).join(" ");
  const pool = range ? every : [...latest.values()];
  const count = range ? (kind ? every.filter(r => r.carType === kind[0]).length : every.length) : hits.length;
  const out = [`UN 기준 ${what} 차량 ${count}대.`];
  if (kind && range) out.push(`같은 기간 전체는 ${every.length}대(${kindLine(every)}).`);
  else if (!q && !kind && pool.length) out.push(`구분하면: ${kindLine(pool)}. KGM · 외제차 대수를 물으시면 이 숫자로 답할 것(차종 이름으로 어림잡지 말 것).`);
  if (color) out.push("UN 에는 차 색상 기록이 없어 색으로는 못 고릅니다.");
  if (range && range[0] !== range[1]) {
    // 기간으로 물으면 대수를 답한다: 같은 기간 출고 대수, 차가 많으면 차종별 대수.
    let outs = 0;
    for (const r of Object.values(store.records || {})) {
      if (!r || r._deletedAt || !CLOSED.slice(0, 2).includes(r.status)) continue;
      if (kind && r.carType !== kind[0]) continue;
      const d = day(r.outDate), k = modelKey(r.carModel);
      if (d && d >= range[0] && d <= range[1] && (!q || (k && (k.includes(q) || (k.length >= 2 && q.includes(k)))))) outs++;
    }
    out.push(`같은 기간 출고 ${outs}대.`);
    if (hits.length > 8) {
      const by = {}; hits.forEach(r => { const k = String(r.carModel || "").replace(/\s/g, "") || "차종 미기재"; by[k] = (by[k] || 0) + 1; });
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]);
      out.push(`차종별: ${top.slice(0, 6).map(([k, v]) => `${k} ${v}대`).join(", ")}${top.length > 6 ? " 외" : ""}.`);
      out.push("대수만 먼저 답하고, 대표님이 더 물으면 차종별로 말할 것.");
      return out.join("\n");
    }
  }
  hits.slice(0, 8).forEach(r => out.push(`${carName(r)}: ${r.status || "상태 미기재"}, 입고 ${md(day(r.inDate)) || "?"}${ACTIVE.includes(r.status) ? `, 위치 ${place(String(r.location || "").trim())}` : day(r.outDate) ? `, 출고 ${md(day(r.outDate))}` : ""}.`));
  if (hits.length > 8) out.push(`외 ${hits.length - 8}대. 날짜나 차종을 좁혀 물어보세요.`);
  if (!hits.length) out.push(range ? "그날 들어온 기록이 없습니다." : kind ? `지금 공장 안에 ${kind[1]}로 등록된 차가 없습니다.` : "지금 공장 안에 그 차종이 없습니다. 이미 나갔으면 들어온 날을 같이 물어보세요.");
  if (hits.length === 1) out.push(`한 대뿐이니 번호를 되묻지 말고 바로 lookup_vehicle(${squash(hits[0].carNum)}) 로 조회해 답할 것.`);
  if (hits.length > 1) out.push("끝 네 자리와 상태를 짧게 불러 주고 어느 차인지 물은 뒤 lookup_vehicle 로.");
  return out.join("\n");
}

// ── 오늘 브리핑 ──
export function briefReport(store, docs, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const s = scan(store, today);
  const names = (m, max = 6) => { const a = [...m.values()].map(carName); return a.length ? `: ${a.slice(0, max).join(", ")}${a.length > max ? ` 외 ${a.length - max}대` : ""}` : ""; };
  const out = [`오늘(${today}) 브리핑. 30초 안쪽으로 짧게 말할 것.`,
    `오늘 입고 ${s.arrivals.size}대${names(s.arrivals)}.`,
    `오늘 출고 ${s.departures.size}대${names(s.departures)}.`,
    `지금 공장 안 ${s.now.size}대.`,
    s.overdue.length ? lateLine(s, today, 3) : ""];
  if (docs) {
    const kst = v => v ? new Date(Date.parse(v) + 9 * 36e5).toISOString().slice(0, 10) : "";
    const todays = Object.entries(docs).filter(([k]) => !k.startsWith("_")).flatMap(([, v]) => Object.values(v || {}))
      .filter(d => d && kst(d.mtime) === today && Number.isSafeInteger(d.total));
    const est = todays.filter(d => d.kind === "estimate"), clm = todays.filter(d => d.kind === "claim");
    if (todays.length) out.push(`오늘 만든 서류: 견적서 ${est.length}장, 청구서 ${clm.length}장${clm.length ? `(청구 합계 ${won(clm.reduce((t, d) => t + d.total, 0))}, ${[...new Set(clm.map(d => d.plate))].slice(0, 4).join(", ")})` : ""}.`);
    else out.push("오늘 새로 만든 견적서 · 청구서는 P드라이브 요약에 아직 없음.");
    const st = staleLine(docs._meta);
    if (st) out.push(st);
  }
  const b = docs?._bolt, t0 = b?.d?.[today.replace(/-/g, "")];
  if (t0 && kstDay(b.meta?.at) === today) { const x = addUp([t0]); out.push(`볼트 오늘: 경정비 ${x.inM}대 들어옴. KGM 경정비 매출 ${manSay(x.light)}, KGM 사고차 매출 ${manSay(x.crash)}(부가세 뺌, 외제차는 안 들어 있음).`); }
  const { up, list } = claimsOf(store);
  if (up && list.length) out.push(monthLine(list, today.slice(0, 7), "이번 달 AOS(외제차까지 합한 보험 청구)") + ` (AOS 자료는 ${md(up)} 올린 것)`);
  return out.filter(Boolean).join("\n").slice(0, 1800);
}

// ── 볼트 매출 · 경정비 대수(ceoDocs/_bolt, 사무실 PC 의 bolt-sync.mjs 가 하루치씩 올림) ──
// d/<YYYYMMDD>: part 부품 · labor 공임 · out 외주 · sum 계 · gen 일반 · ins 보험(여기까지 보증 빠짐) · wLabor/wPart 보증 · m… 정비과 · in… 들어온 차. 0 인 칸은 없음.
export const kstDay = v => { const n = Date.parse(v || ""); return n ? new Date(n + 9 * 36e5).toISOString().slice(0, 10) : ""; };
export function addUp(rows) {
  const k = ["part", "labor", "out", "sum", "gen", "ins", "wLabor", "wPart", "mLabor", "mPart", "mwLabor", "mwPart", "cash", "card", "online", "inM", "inMdone", "inB", "inAll"];
  const x = Object.fromEntries(k.map(n => [n, rows.reduce((t, r) => t + (Number(r?.[n]) || 0), 0)]));
  x.war = x.wLabor + x.wPart; x.all = x.sum + x.war; x.etc = Math.max(0, x.sum - x.part - x.labor - x.out);
  // 경정비 = 정비과 일반 + 보증 전부, 사고차 = 나머지(판금 · 도장, 외주). 둘을 더하면 x.all.
  x.crash = rows.reduce((t, r) => t + Math.max(0, (Number(r?.sum) || 0) - (Number(r?.mLabor) || 0) - (Number(r?.mPart) || 0)), 0);
  x.light = x.all - x.crash;
  return x;
}
const manSay = v => v < 0 ? "마이너스 " + manSay(-v) : v ? (v < 100000 ? won(v) : "약 " + won(Math.round(v / 10000) * 10000)) : "0원";
export function salesRange(when, today) {
  const s = squash(when);
  if (!s) return [today, today];
  const back = n => [addDays(today, -(n - 1)), today];
  if (/부터/.test(s)) return whenRange(when, today);
  if (/^(최근)?(일주일|한주|1주일|7일)(간|동안)?/.test(s)) return back(7);
  if (/^최근(한달|1달|30일)/.test(s)) return back(30);
  const nd = /^최근(\d+)일/.exec(s); if (nd) return back(Math.min(366, Math.max(1, Number(nd[1]))));
  if (/^(한달|월매출)/.test(s)) return whenRange("이번 달", today);
  const ly = /^작년(\d{1,2})월(달)?$/.exec(s), y = Number(today.slice(0, 4)) - 1;
  if (ly && +ly[1] >= 1 && +ly[1] <= 12) { const a = `${y}-${ly[1].padStart(2, "0")}-01`; return [a, addDays(addDays(a, 31).slice(0, 8) + "01", -1)]; }
  if (/^작년(한해|전체)?$/.test(s)) return [`${y}-01-01`, `${y}-12-31`];
  return whenRange(when, today);
}
// 볼트에 없는 차(외제차 · 국산 타사): AOS 에서 보험사가 지급한 돈을 지급일로 센다.
// 볼트의 보험 정산도 「지급받은 뒤」 하는 것이라 기준이 같다(2026년 볼트 13.1억 ≒ AOS KGM 지급 13.6억, 청구는 20.9억). KGM 지급은 볼트와 겹치므로 뺀다.
function otherCars(store, a, b, kgm) {
  const { up, list } = claimsOf(store);
  if (!up || !list.length) return ["외제차와 국산 타사 차는 볼트에 없고 AOS 자료도 아직 없어 이 숫자에 안 들어 있음. KGM 차만의 매출이라고 말할 것."];
  const owed = makerLine(list.filter(c => c.amount > 0 && c.claimDate && !isPaid(c) && c.status !== "작성중"));
  const due = owed ? `아직 못 받은 돈(미수, ${md(up)} 현재 청구액, 위 매출에 안 들어 있음): ${owed}.` : "";
  if (a > up) return [`외제차와 국산 타사 차는 볼트에 없음. AOS 자료가 ${md(up)}까지라 그 뒤 지급은 아침에 새 자료가 들어와야 나옴. KGM 차만의 매출이라고 말할 것.`, due];
  const g = byMaker(list.filter(c => isPaid(c) && c.payDate >= a && c.payDate <= b), "paid"), one = ([n, v]) => n ? `${n}건 ${manSay(v)}` : "받은 돈 없음", rest = g.imp[1] + g.kor[1];
  return [`볼트에 없는 차(AOS 에서 보험사가 지급한 돈${b > up ? `, ${md(up)} 자료까지` : ""}): 외제차 ${one(g.imp)}, 국산 타사 차(현대 · 기아 · 제네시스 등) ${one(g.kor)}.${rest ? " KGM 이 아닌 차는 모두 공임만이고, 부품은 우리가 청구하지 않아 안 들어 있음." : ""}`,
    rest ? `KGM 과 다른 회사 차를 모두 더하면 ${manSay(kgm + rest)}.` : "", due];
}
export function salesReport(bolt, when, today = koreaToday(), store = null) {
  const D = bolt?.d, at = Date.parse(bolt?.meta?.at || "");
  if (!D || !at) return "볼트 매출 자료가 아직 올라오지 않았습니다. 사무실에서 볼트 자료를 켜야 한다고 짧게 말할 것.";
  const range = salesRange(when, today);
  if (!range) return `「${when}」이 언제인지 알아듣지 못했습니다. 오늘 · 일주일 · 이번 달 · 지난달 · 11월처럼 다시 물어보세요.`;
  let [a, b] = range; const [askA, askB] = range; const upto = kstDay(bolt.meta.at), first = String(bolt.meta.first || "").replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
  const span = (x, y) => { const out = [], miss = []; for (let d = x; d <= y; d = addDays(d, 1)) { const r = D[d.replace(/-/g, "")]; r ? out.push([d, r]) : miss.push(d); } return { rows: out, miss }; };
  const label = (x, y) => { const yr = x.slice(0, 4) !== today.slice(0, 4) ? x.slice(0, 4) + "년 " : ""; return yr + (x === y ? md(x) : `${md(x)}~${md(y)}`); };
  const t = new Date(at + 9 * 36e5), hm = `${md(upto)} ${t.getUTCHours()}시 ${t.getUTCMinutes()}분`;
  const out = [`볼트 기준(${hm}까지). 금액은 부가세 뺀 것. 매출은 반드시 「KGM 은 부품과 공임을 합쳐 경정비 얼마, 사고차 얼마, 외제차와 국산 타사 차는 공임만 얼마」로 구분하고 부품 포함 여부도 말할 것(합계만 말하면 오해하심). 나머지는 더 물으실 때 말할 것.`];
  if (first && b < first) return `볼트 매출 자료는 ${label(first, first)}부터 있습니다. 그보다 앞은 없다고 말할 것.`;
  if (first && a < first) { a = first; out.push(`자료가 ${label(first, first)}부터라 그날부터 셈.`); }
  if (a > upto) { out.push(`${label(a, b)} 숫자는 아직 안 들어왔음. 대신 가장 최근인 ${md(upto)} 숫자를 날짜와 함께 말할 것.`); a = b = upto; }
  else if (b > upto) { b = upto; out.push(`${md(upto)}까지의 숫자라고 말할 것.`); }
  const { rows, miss } = span(a, b), x = addUp(rows.map(r => r[1])), W = manSay;
  if (miss.length) out.push(`주의: ${miss.slice(0, 3).map(md).join(", ")}${miss.length > 3 ? ` 외 ${miss.length - 3}일` : ""} 자료가 빠져 있어 실제보다 적을 수 있음.`);
  out.push(`[${a === today && b === today ? "오늘 " : ""}${label(a, b)}]`,
    `KGM 차(볼트, 부품 + 공임 포함): 경정비 매출 ${W(x.light)}, 사고차 매출 ${W(x.crash)}. KGM 합계 ${wonSay(x.all) || "0원"}.`,
    ...otherCars(store, askA, askB, x.all),
    `KGM 공임만 보면: 경정비 ${W(x.mLabor + x.wLabor)}, 사고차 ${W(Math.max(0, x.labor - x.mLabor))}. 부품값은 그대로 남는 돈이 아니므로 「얼마 남았어」, 「마진」을 물으시면 매출을 남은 돈이라고 하지 말고, 공임 금액을 말하고 부품 원가 자료가 없어 순이익은 모른다고 할 것.`,
    `들어온 KGM 차: 경정비 ${x.inM}대${a === b ? `(그중 끝난 차 ${x.inMdone}대)` : ""}, 사고차 ${x.inB}대.`,
    `KGM 경정비 매출 나누면: 공임 ${W(x.mLabor + x.wLabor)}, 부품 ${W(x.mPart + x.wPart)}. 이 안에 보증 ${W(x.war)}(공임 ${W(x.wLabor)}, 부품 ${W(x.wPart)}) 들어 있음.`,
    `KGM 사고차 매출 나누면: 공임 ${W(Math.max(0, x.labor - x.mLabor))}, 부품 ${W(Math.max(0, x.part - x.mPart))}${x.out ? `, 외주 ${W(x.out)}` : ""}${x.etc ? `, 기타 ${W(x.etc)}` : ""}. 사고차는 돈을 받아 볼트에서 정산한 날에 매출로 잡힘.`,
    `KGM 매출을 받는 곳으로 나누면: 보험 ${W(x.ins)}, 일반(손님) ${W(x.gen)}, 보증 ${W(x.war)}.`,
    `손님에게 받은 돈: 카드 ${W(x.card)}, 현금 ${W(x.cash)}, 온라인 입금 ${W(x.online)}.`);
  // 견주기: 하루는 전날, 달은 지난달 같은 날까지(아니면 앞달 전체), 그 밖에는 바로 앞 같은 길이.
  const len = daysBetween(a, b) + 1, month = a.endsWith("-01") && a.slice(0, 7) === b.slice(0, 7) && len > 1;
  let c, d, name;
  if (month) {
    const end = addDays(a, -1), whole = addDays(b, 1).endsWith("-01");
    c = end.slice(0, 8) + "01"; d = whole ? end : [end.slice(0, 8) + b.slice(8), end].sort()[0]; name = whole ? "그 앞달" : "지난달 같은 날까지";
  } else { d = addDays(a, -1); c = addDays(d, 1 - len); name = len === 1 ? "전날" : `그 앞 ${len}일`; }
  if ((!first || c >= first) && len <= 100) {
    const p = span(c, d);
    if (!p.miss.length) { const y = addUp(p.rows.map(r => r[1])), move = v => v ? `${W(Math.abs(v))} ${v > 0 ? "늘었음" : "줄었음"}` : "같음"; out.push(`견주기: ${name}(${label(c, d)})보다 KGM 경정비 매출은 ${move(x.light - y.light)}(그때 ${W(y.light)}, ${y.inM}대), KGM 사고차 매출은 ${move(x.crash - y.crash)}(그때 ${W(y.crash)}).`); }
  }
  if (len > 6) {
    const work = rows.map(([k, r]) => [k, addUp([r]).all]).filter(r => r[1] > 0).sort((p, q) => q[1] - p[1]);
    if (work.length) out.push(`KGM 매출이 가장 많은 날 ${md(work[0][0])} ${W(work[0][1])}. 매출 있는 ${work.length}일 하루 평균 경정비 ${W(Math.round(x.light / work.length))}, 사고차 ${W(Math.round(x.crash / work.length))}.`);
  }
  return out.filter(Boolean).join("\n").slice(0, 2200);
}

// ── P드라이브 서류 요약이 얼마나 새것인지 ──
export function staleLine(meta, now = Date.now()) {
  const at = Date.parse(meta?.checkedAt || meta?.at || "");
  if (!at) return "";
  const min = Math.round((now - at) / 6e4);
  if (min <= 60) return "";
  const t = new Date(at + 9 * 36e5), hm = `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${t.getUTCHours()}시 ${t.getUTCMinutes()}분`;
  return `주의: 사무실 PC 의 P드라이브 서류 정리가 ${hm} 이후 멈춰 있습니다(P드라이브 연결 확인 필요). 그 뒤 만든 견적서 · 청구서는 빠져 있다고 꼭 말할 것.`;
}

// ── 날씨 · 지금 시각(성수동, Open-Meteo) ──
export const WMO = { 0: "맑음", 1: "대체로 맑음", 2: "구름 조금", 3: "흐림", 45: "안개", 48: "서리 안개", 51: "약한 이슬비", 53: "이슬비", 55: "강한 이슬비",
  56: "어는 이슬비", 57: "강한 어는 이슬비", 61: "약한 비", 63: "비", 65: "강한 비", 66: "어는 비", 67: "강한 어는 비", 71: "약한 눈", 73: "눈", 75: "강한 눈",
  77: "싸락눈", 80: "소나기", 81: "소나기", 82: "강한 소나기", 85: "약한 눈소나기", 86: "강한 눈소나기", 95: "천둥번개", 96: "천둥번개와 우박", 99: "강한 천둥번개와 우박" };
export const WEATHER_URL = "https://api.open-meteo.com/v1/forecast?latitude=37.5446&longitude=127.0560&current=temperature_2m,apparent_temperature,weather_code"
  + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=7";
export const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=37.5446&longitude=127.0560&current=pm10,pm2_5&timezone=Asia%2FSeoul";
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
export function nowLine(now = Date.now()) {
  const t = new Date(now + 9 * 36e5), h = t.getUTCHours();
  return `지금 ${t.getUTCFullYear()}년 ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${DAYS[t.getUTCDay()]}요일 ${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시 ${t.getUTCMinutes()}분(한국).`;
}
export function weatherReport(w, air, now = Date.now()) {
  const r = n => Number.isFinite(n) ? Math.round(n) : "?";
  const out = [nowLine(now)];
  if (!w?.current) { out.push("날씨 정보를 지금 받아오지 못했습니다."); return out.join("\n"); }
  const c = w.current, d = w.daily || {};
  out.push(`성수동 지금 ${WMO[c.weather_code] || "날씨 미상"}, ${r(c.temperature_2m)}도(체감 ${r(c.apparent_temperature)}도).`);
  [["오늘", 0], ["내일", 1]].forEach(([label, i]) => {
    if (d.temperature_2m_max?.[i] == null) return;
    out.push(`${label} ${WMO[d.weather_code?.[i]] || ""}, 최고 ${r(d.temperature_2m_max[i])}도 최저 ${r(d.temperature_2m_min[i])}도, 비 · 눈 올 확률 ${d.precipitation_probability_max?.[i] ?? "?"}%.`);
  });
  // 일주일 흐름: 「언제부터 추워져」에 답할 수 있게 날짜별 최고 · 최저와 가장 추운 날.
  const week = (d.time || []).map((t, i) => ({ t, hi: d.temperature_2m_max?.[i], lo: d.temperature_2m_min?.[i], code: d.weather_code?.[i] })).filter(x => x.hi != null && x.lo != null).slice(2);
  if (week.length) {
    const name = t => `${Number(t.slice(8, 10))}일(${DAYS[new Date(t + "T00:00:00Z").getUTCDay()]})`;
    out.push("이후: " + week.map(x => `${name(x.t)} ${WMO[x.code] || ""} ${r(x.hi)}/${r(x.lo)}도`).join(", ") + ".");
    const all = (d.time || []).map((t, i) => ({ t, lo: d.temperature_2m_min?.[i] })).filter(x => x.lo != null);
    const cold = all.reduce((a, b) => b.lo < a.lo ? b : a);
    const drop = all.find((x, i) => i > 0 && x.lo <= all[0].lo - 4);
    out.push(`일주일 중 가장 추운 날은 ${name(cold.t)} 최저 ${r(cold.lo)}도.` + (drop ? ` 오늘보다 4도 넘게 추워지는 첫날은 ${name(drop.t)}.` : " 오늘보다 크게 추워지는 날은 없음."));
  }
  const pm10 = air?.current?.pm10, pm25 = air?.current?.pm2_5;
  const grade = (v, cut) => v == null ? "" : v <= cut[0] ? "좋음" : v <= cut[1] ? "보통" : v <= cut[2] ? "나쁨" : "매우 나쁨";
  if (pm10 != null || pm25 != null) out.push(`미세먼지 ${grade(pm10, [30, 80, 150])}(${r(pm10)}), 초미세먼지 ${grade(pm25, [15, 35, 75])}(${r(pm25)}).`);
  out.push("예보 값이라 실제와 다를 수 있음.");
  return out.join("\n");
}

// P드라이브 견적서 · 청구서 요약(ceoDocs/<차량번호>, 사무실 PC 자료 정리기가 올림).
// 금액은 서류에 적힌 그대로, 여러 장이면 합치지 않고 하나씩 말하게 한다.
export function docReport(plate, docs, today = koreaToday(), meta = null) {
  const list = Object.values(docs || {}).filter(d => d && (d.kind === "claim" || d.kind === "estimate") && Number.isSafeInteger(d.total));
  const stale = staleLine(meta);
  if (!list.length) return `${plate}: P드라이브 작업중 폴더에서 견적서·청구서를 찾지 못했습니다(아직 안 만들었거나 파일 이름에 차량번호가 없을 수 있음).` + (stale ? "\n" + stale : "");
  list.sort((a, b) => String(b.date || b.mtime).localeCompare(String(a.date || a.mtime)));
  const paint = d => (d.work || []).filter(([n]) => /도장/.test(n)).map(([n]) => n.replace(/\((수성|유성)\)/, "").replace(/\s*보수도장$/, "").trim());
  const job = d => [...new Set((d.work || []).filter(([n]) => !/도장/.test(n)).map(([n]) => n.replace(/\(추가\)?|\(반대\)?/g, "").trim()))];
  const one = d => {
    const isClaim = d.kind === "claim";
    const head = isClaim
      ? `수리비 청구서(${d.date || "날짜 미상"} 발행${d.no ? ", " + d.no : ""}) ${[d.insurer, d.coverage].filter(Boolean).join(" ")}`.trim()
      : `견적서(${d.date || "날짜 미상"}${d.no ? ", 일련번호 " + d.no : ""}${d.type ? ", " + d.type : ""})`;
    const money = [`부품 ${won(d.parts)}`, `공임 ${won(d.labor)}`, d.outsource ? `외주 ${won(d.outsource)}` : "",
      `합계 ${won(d.subtotal)}`, `부가세 ${won(d.vat)}`, `${isClaim ? "청구 총액" : "견적 총액"} ${won(d.total)}`].filter(Boolean).join(", ");
    const p = paint(d), w = job(d);
    return [head + ".", money + ".",
      isClaim && (d.inDate || d.doneDate) ? `입고 ${d.inDate || "?"}, 완료 ${d.doneDate || "?"}.` : "",
      p.length ? `도장 ${p.length}곳: ${p.join(", ")}.` : "도장 항목 없음.",
      w.length ? `주요 작업: ${w.slice(0, 12).join(", ")}${w.length > 12 ? ` 외 ${w.length - 12}건` : ""}.` : "",
      d.partList?.length ? `부품 ${d.partList.length}종(예: ${d.partList.slice(0, 5).map(x => x[0]).join(", ")}).` : ""
    ].filter(Boolean).join(" ");
  };
  const claims = list.filter(d => d.kind === "claim"), ests = list.filter(d => d.kind === "estimate");
  const out = [`${plate} P드라이브 서류. 오늘(한국) ${today}. 서류에 적힌 금액이며 보험사 지급액이 아님.`];
  if (stale) out.push(stale);
  if (claims.length > 1) out.push(`청구서가 ${claims.length}장 있습니다(사고별·부위별로 나뉜 것일 수 있음). 금액을 합치지 말고 하나씩 말하세요.`);
  claims.slice(0, 3).forEach(d => out.push(one(d)));
  if (ests.length) {
    out.push((claims.length ? "참고 견적서: " : "") + one(ests[0]));
    if (ests.length > 1) out.push(`이전 견적서 ${ests.length - 1}장 더 있음(${ests.slice(1, 3).map(d => d.date + " 총액 " + won(d.total)).join(", ")}).`);
  }
  if (!claims.length) out.push("청구서는 아직 없음(수리 진행 중이거나 청구 전).");
  return out.join("\n").slice(0, 1800);
}
