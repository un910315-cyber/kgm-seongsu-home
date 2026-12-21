// Client tools for the ElevenLabs agent. They run on the phone, read the
// in-memory UN/AOS store, and return only a few short lines to the agent.
// No database writes. lookup is lookupCEO from ../ceo/launcher.js.

const ZONES = {"판금":"2층 판금","도장":"3층 도장","정비":"1층 정비","조립중":"2층 조립","5층":"5층 주차장"};
const KNOWN = [...Object.values(ZONES),"1층","2층","3층","4층","지하","도장대기중","조립대기중"];
const ACTIVE = ["입고","수리대기","수리중","수리완료","금일 출고예정"];
const CLOSED = ["출고","미수리 출고","전손처리"];
const DIGIT = {"영":"0","공":"0","일":"1","이":"2","삼":"3","사":"4","오":"5","육":"6","륙":"6","칠":"7","팔":"8","구":"9"};

export function koreaToday(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
const place = v => Object.hasOwn(ZONES, v) ? ZONES[v] : KNOWN.includes(v) ? v : "위치 미확인";
// 금액은 귀로 듣기 쉽게 「123만 4,560원」처럼 만 · 억 단위로 (정확한 값은 그대로).
export function won(v) {
  if (!Number.isSafeInteger(v) || v < 0 || v > 99999999999) return "";
  if (v < 10000) return v.toLocaleString("ko-KR") + "원";
  const eok = Math.floor(v / 1e8), man = Math.floor(v % 1e8 / 1e4), rest = v % 1e4;
  return [eok && eok.toLocaleString("ko-KR") + "억", man && man.toLocaleString("ko-KR") + "만", rest && rest.toLocaleString("ko-KR")]
    .filter(Boolean).join(" ") + (rest ? "원" : " 원");
}
const day = v => { const s = String(v || "").trim().replace(/[./]/g, "-").slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) ? s : ""; };
// AOS 엑셀 날짜(2026-12-18 · 2026.12.18 · 20261218 · 엑셀 일련번호)
function cal(v) {
  const s = String(v ?? "").trim();
  if (/^\d{5}(?:\.\d+)?$/.test(s)) { const n = Math.floor(Number(s)); return n > 25000 && n < 75000 ? new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10) : ""; }
  const m = /^(\d{4})[.\/-]?(\d\d)[.\/-]?(\d\d)/.exec(s);
  return m ? m.slice(1).join("-") : "";
}
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const md = d => d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : "";
const carName = r => [String(r.carModel || "").trim(), squash(r.carNum)].filter(Boolean).join(" ");
const plateRe = /^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/;
const squash = v => String(v ?? "").normalize("NFC").replace(/[\s.,-]/g, "").toUpperCase();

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

// docs: 그 차의 ceoDocs(P드라이브 서류 요약). undefined 면 못 읽은 것(청구서 유무로 판단하지 않음).
export function vehicleReport(store, lookup, spoken, today = koreaToday(), docs = undefined) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const id = heardPlate(spoken);
  if (!id) return "차량번호를 알아듣지 못했습니다. 끝 네 자리나 전체 번호를 다시 말해 달라고 하세요.";
  let data;
  try { data = lookup(store, id); } catch { return "차량번호 형식이 맞지 않습니다. 다시 말해 달라고 하세요."; }
  if (data.candidates?.length > 1) {
    const names = data.candidates.slice(0, 5).join(", ");
    return `끝번호 ${id} 차량이 ${data.candidates.length}대 있습니다: ${names}. 어느 차인지 앞자리를 물어보세요.`;
  }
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
    if (i === 0 && r.status !== "전손처리") {
      const claims = docs === undefined ? null : Object.values(docs || {}).filter(d => d?.kind === "claim");
      const noClaim = claims && !claims.length;
      if (!out) lines.push(`작업 상태: 아직 작업 중(UN 에 출고 처리가 없음${noClaim ? ", P드라이브에 청구서도 없음" : ""})${r.outDate && day(r.outDate) < today ? `. 출고 예정일 ${md(day(r.outDate))}이 지났음` : ""}. "아직 작업 중인 차량입니다"라고 말할 것.`);
      else if (noClaim) lines.push(`작업 상태: UN 에는 출고로 돼 있지만 P드라이브에 청구서가 없어 아직 작업 중인 차량(청구 마무리 전). "아직 작업 중인 차량입니다"라고 말할 것.`);
      else if (claims) lines.push("작업 상태: 끝남(UN 출고 처리, P드라이브 청구서 있음).");
    } else if (i > 0 && !out && r.status !== "전손처리") lines.push("이전 입고 건은 UN 에 출고 처리가 없음.");
    const memo = mask(r.repair);
    if (memo && i === 0) lines.push(`입고 당시 수리 메모: ${memo}`);
  });
  const rows = data.rows || [];
  const up = aosDay(store);
  if (up && rows.length) lines.push(`AOS 자료는 ${md(up)} 올린 것${daysBetween(up, today) > 3 ? "이라 그 뒤 지급은 빠져 있을 수 있음" : ""}.`);
  if (store.aosReady === false || !rows.length) lines.push("AOS 에 이 차 청구 기록 없음(아직 보험 청구 전일 수 있음).");
  else if (rows.length > 1) lines.push(`AOS 청구 ${rows.length}건(${rows.map(r => r.cover || "담보 미상").join(", ")}). 금액을 합치지 말고 어느 건인지 물어보세요.`);
  else {
    const r = rows[0], claim = won(r.amount), paid = won(r.paid);
    const clear = r.paid > 0 && paid && r.payDate && !/반송|취소|환수|거절|반려|회수|부지급|정정|미지급|지급보류/.test(r.status);
    lines.push(["AOS", r.insurer, r.cover && `담보 ${r.cover}`, claim && `청구액 ${claim}`, r.claimDate && `청구일 ${r.claimDate}`].filter(Boolean).join(" ") + ".");
    lines.push(clear ? `보험사 지급액 ${paid}, 지급일 ${r.payDate}. 통장 입금은 별도 확인.` : `AOS 기준 아직 지급 안 됨${r.claimDate ? `(청구한 지 ${daysBetween(r.claimDate, today)}일)` : ""}. "아직 지급 안 됐습니다"라고 말할 것.`);
    if (r.caseMatched && won(r.deductible)) lines.push(`UN 기재 면책금 ${won(r.deductible)}(수납 여부 미확인).`);
    if (r.caseMatched && won(r.vat)) lines.push(`UN 기재 부가세 ${won(r.vat)}(지급액에 합산 금지).`);
  }
  lines.push("견적서·청구서 금액, 도장 부위, 작업내역은 document_report 도구로 확인.");
  return lines.join("\n");
}

// UN 입출고 기록을 한 번 훑어 오늘 입고 · 출고와 공장 안 차량(번호당 하나)을 모은다.
function scan(store, today) {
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
  const overdue = inside.filter(r => day(r.outDate) && day(r.outDate) < today)
    .sort((a, b) => day(a.outDate).localeCompare(day(b.outDate)));
  const longStay = inside.filter(r => day(r.inDate) && daysBetween(day(r.inDate), today) >= LONG_STAY_DAYS)
    .sort((a, b) => day(a.inDate).localeCompare(day(b.inDate)));
  return { now, inside, arrivals, departures, overdue, longStay, dup: [...now.values()].filter(v => !v).length };
}
const LONG_STAY_DAYS = 30;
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
    `오늘 입고 ${s.arrivals.size}대, 오늘 출고 ${s.departures.size}대.`,
    `현재 공장 안 차량 ${s.now.size}대. 상태별: ${tally(byState)}. 위치별: ${tally(byZone)}.`,
    s.dup ? `같은 번호 중복 기록 ${s.dup}대는 총수에만 포함.` : "",
    lateLine(s, today), longLine(s, today)
  ].filter(Boolean).join("\n");
}

// ── 돈 현황(AOS 청구 자료, 가장 최근 업로드 한 벌) ──
export function aosDay(store) {
  return Object.keys(store?.aos || {}).filter(d => /^\d{4}-\d\d-\d\d$/.test(d) && store.aos[d]?.claims).sort().at(-1) || "";
}
const BAD_PAY = /반송|취소|환수|거절|반려|회수|부지급|정정|미지급|지급보류/;
function claimsOf(store) {
  const up = aosDay(store);
  return { up, list: up ? Object.values(store.aos[up].claims || {}).filter(Boolean).map(c => ({
    plate: squash(c.carNum), model: String(c.carName || "").trim(), insurer: String(c.insurer || "").trim(), cover: String(c.cover || "").trim(),
    amount: Number.isSafeInteger(c.claimAmount) ? c.claimAmount : null, claimDate: cal(c.claimDate),
    paid: Number.isSafeInteger(c.payAmount) ? c.payAmount : null, payDate: cal(c.payDate), status: String(c.status || "").trim()
  })) : [] };
}
const isPaid = c => c.paid > 0 && !!c.payDate && !BAD_PAY.test(c.status);
const prevMonth = m => { const [y, n] = m.split("-").map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, "0")}`; };
function monthLine(list, m, label) {
  const cl = list.filter(c => c.amount > 0 && c.claimDate.startsWith(m)), pd = list.filter(c => isPaid(c) && c.payDate.startsWith(m));
  const sum = (a, k) => a.reduce((t, c) => t + c[k], 0);
  return `${label}(${Number(m.slice(5))}월): 청구 ${cl.length}건 ${won(sum(cl, "amount")) || "0원"}, 보험사 지급 ${pd.length}건 ${won(sum(pd, "paid")) || "0원"}.`;
}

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
    monthLine(list, month, "이번 달"),
    monthLine(list, prevMonth(month), "지난달"),
    unpaid.length ? `아직 지급 안 된 청구 ${unpaid.length}건, 청구액 합계 ${won(sum(unpaid))}.` : "아직 지급 안 된 청구 없음.",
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
  if (/오늘|금일/.test(s)) return [today, today];
  if (/그제|그저께/.test(s)) return [addDays(today, -2), addDays(today, -2)];
  if (/어제/.test(s)) return [addDays(today, -1), addDays(today, -1)];
  if (/이번주|금주/.test(s)) { const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; return [addDays(today, -wd), today]; }
  if (/지난주/.test(s)) { const wd = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7; return [addDays(today, -wd - 7), addDays(today, -wd - 1)]; }
  const m = /(\d{1,2})월(\d{1,2})일/.exec(s) || /^\d{4}(\d\d)(\d\d)$/.exec(s.replace(/-/g, ""));
  if (m) { const d = `${today.slice(0, 4)}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; const y = d > today ? addDays(d, -365).slice(0, 4) + d.slice(4) : d; return [y, y]; }
  const n = /(\d+)일전/.exec(s); if (n) { const d = addDays(today, -Number(n[1])); return [d, d]; }
  return null;
}
const modelKey = v => squash(v).replace(/지포/g, "G4").replace(/^뉴|^더뉴|^올뉴/, "");

export function findReport(store, model, when, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const color = String(model || "").match(COLORS);
  const q = modelKey(String(model || "").replace(COLORS, "").replace(/차$|차량$/, ""));
  const range = whenRange(when, today);
  if (when && !range) return `「${when}」이 언제인지 알아듣지 못했습니다. 오늘 · 어제 · 이번 주 · 몇 월 며칠처럼 다시 물어보세요.`;
  if (!q && !range) return "차종이나 들어온 날을 말해 달라고 하세요(예: 토레스, 어제 들어온 차).";
  const latest = new Map();
  for (const r of Object.values(store.records || {})) {
    if (!r || r._deletedAt) continue;
    const n = squash(r.carNum), k = modelKey(r.carModel), d = day(r.inDate);
    if (!plateRe.test(n)) continue;
    if (q && !(k && (k.includes(q) || (k.length >= 2 && q.includes(k))))) continue;
    if (range ? !(d && d >= range[0] && d <= range[1]) : !ACTIVE.includes(r.status)) continue;
    if (!latest.has(n) || d > day(latest.get(n).inDate)) latest.set(n, r);
  }
  const hits = [...latest.values()].sort((a, b) => day(b.inDate).localeCompare(day(a.inDate)));
  const what = [range ? (range[0] === range[1] ? md(range[0]) : `${md(range[0])}~${md(range[1])}`) + " 입고" : "지금 공장 안", q && `「${String(model).replace(COLORS, "").trim()}」`].filter(Boolean).join(" ");
  const out = [`UN 기준 ${what} 차량 ${hits.length}대.`];
  if (color) out.push("UN 에는 차 색상 기록이 없어 색으로는 못 고릅니다.");
  hits.slice(0, 8).forEach(r => out.push(`${carName(r)}: ${r.status || "상태 미기재"}, 입고 ${md(day(r.inDate)) || "?"}${ACTIVE.includes(r.status) ? `, 위치 ${place(String(r.location || "").trim())}` : day(r.outDate) ? `, 출고 ${md(day(r.outDate))}` : ""}.`));
  if (hits.length > 8) out.push(`외 ${hits.length - 8}대. 날짜나 차종을 좁혀 물어보세요.`);
  if (!hits.length) out.push(range ? "그날 들어온 기록이 없습니다." : "지금 공장 안에 그 차종이 없습니다. 이미 나갔으면 들어온 날을 같이 물어보세요.");
  if (hits.length > 1) out.push("자세한 내용은 어느 차인지 확인한 뒤 lookup_vehicle 로.");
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
    const todays = Object.entries(docs).filter(([k]) => k !== "_meta").flatMap(([, v]) => Object.values(v || {}))
      .filter(d => d && kst(d.mtime) === today && Number.isSafeInteger(d.total));
    const est = todays.filter(d => d.kind === "estimate"), clm = todays.filter(d => d.kind === "claim");
    if (todays.length) out.push(`오늘 만든 서류: 견적서 ${est.length}장, 청구서 ${clm.length}장${clm.length ? `(청구 합계 ${won(clm.reduce((t, d) => t + d.total, 0))}, ${[...new Set(clm.map(d => d.plate))].slice(0, 4).join(", ")})` : ""}.`);
    else out.push("오늘 새로 만든 견적서 · 청구서는 P드라이브 요약에 아직 없음.");
    const st = staleLine(docs._meta);
    if (st) out.push(st);
  }
  const { up, list } = claimsOf(store);
  if (up && list.length) out.push(monthLine(list, today.slice(0, 7), "이번 달 AOS") + ` (AOS 자료는 ${md(up)} 올린 것)`);
  return out.filter(Boolean).join("\n").slice(0, 1800);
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
const WMO = { 0: "맑음", 1: "대체로 맑음", 2: "구름 조금", 3: "흐림", 45: "안개", 48: "서리 안개", 51: "약한 이슬비", 53: "이슬비", 55: "강한 이슬비",
  56: "어는 이슬비", 57: "강한 어는 이슬비", 61: "약한 비", 63: "비", 65: "강한 비", 66: "어는 비", 67: "강한 어는 비", 71: "약한 눈", 73: "눈", 75: "강한 눈",
  77: "싸락눈", 80: "소나기", 81: "소나기", 82: "강한 소나기", 85: "약한 눈소나기", 86: "강한 눈소나기", 95: "천둥번개", 96: "천둥번개와 우박", 99: "강한 천둥번개와 우박" };
export const WEATHER_URL = "https://api.open-meteo.com/v1/forecast?latitude=37.5446&longitude=127.0560&current=temperature_2m,apparent_temperature,weather_code"
  + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=2";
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
