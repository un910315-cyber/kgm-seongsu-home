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
const won = v => Number.isSafeInteger(v) && v >= 0 && v <= 999999999 ? v.toLocaleString("ko-KR") + "원" : "";
const day = v => { const s = String(v || "").trim().replace(/[./]/g, "-").slice(0, 10); return /^\d{4}-\d\d-\d\d$/.test(s) ? s : ""; };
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

export function vehicleReport(store, lookup, spoken, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const id = heardPlate(spoken);
  if (!id) return "차량번호를 알아듣지 못했습니다. 끝 네 자리나 전체 번호를 다시 말해 달라고 하세요.";
  let data;
  try { data = lookup(store, id); } catch { return "차량번호 형식이 맞지 않습니다. 다시 말해 달라고 하세요."; }
  if (data.candidates?.length > 1) {
    const names = data.candidates.slice(0, 5).join(", ");
    return `끝번호 ${id} 차량이 ${data.candidates.length}대 있습니다: ${names}. 어느 차인지 앞자리를 물어보세요.`;
  }
  const lines = [`조회 번호 ${id}. 오늘(한국) ${today}. UN 등록 정보이며 현장 실시간 확인은 아님.`];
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
    const memo = mask(r.repair);
    if (memo && i === 0) lines.push(`입고 당시 수리 메모: ${memo}`);
  });
  const rows = data.rows || [];
  if (store.aosReady === false || !rows.length) lines.push("AOS 보험 청구·지급 자료 없음(미지급으로 단정 금지).");
  else if (rows.length > 1) lines.push(`AOS 청구 ${rows.length}건(${rows.map(r => r.cover || "담보 미상").join(", ")}). 금액을 합치지 말고 어느 건인지 물어보세요.`);
  else {
    const r = rows[0], claim = won(r.amount), paid = won(r.paid);
    const clear = r.paid > 0 && paid && r.payDate && !/반송|취소|환수|거절|반려|회수|부지급|정정|미지급|지급보류/.test(r.status);
    lines.push(["AOS", r.insurer, r.cover && `담보 ${r.cover}`, claim && `청구액 ${claim}`, r.claimDate && `청구일 ${r.claimDate}`].filter(Boolean).join(" ") + ".");
    lines.push(clear ? `보험사 지급액 ${paid}, 지급일 ${r.payDate}. 통장 입금은 별도 확인.` : "지급 여부는 확인 필요.");
    if (r.caseMatched && won(r.deductible)) lines.push(`UN 기재 면책금 ${won(r.deductible)}(수납 여부 미확인).`);
    if (r.caseMatched && won(r.vat)) lines.push(`UN 기재 부가세 ${won(r.vat)}(지급액에 합산 금지).`);
  }
  lines.push("견적서·청구서 금액, 도장 부위, 작업내역은 document_report 도구로 확인.");
  return lines.join("\n");
}

export function fleetReport(store, today = koreaToday()) {
  if (!store?.recordsReady) return "UN 자료를 아직 받지 못했습니다. 잠시 뒤 다시 물어봐 달라고 말하세요.";
  const now = new Map(), arrivals = new Set(), departures = new Set(), byState = {}, byZone = {};
  const inc = (d, k) => d[k] = (d[k] || 0) + 1;
  for (const r of Object.values(store.records || {})) {
    if (!r || r._deletedAt) continue;
    const n = squash(r.carNum);
    if (!plateRe.test(n)) continue;
    if (day(r.inDate) === today) arrivals.add(n);
    if (CLOSED.slice(0, 2).includes(r.status) && day(r.outDate) === today) departures.add(n);
    if (ACTIVE.includes(r.status)) now.set(n, now.has(n) ? null : r);
  }
  let dup = 0;
  for (const r of now.values()) {
    if (!r) { dup++; continue; }
    inc(byState, r.status); inc(byZone, place(String(r.location || "").trim()));
  }
  const tally = d => Object.entries(d).map(([k, v]) => `${k} ${v}대`).join(", ") || "0대";
  return [
    `UN 기준 ${today}. 등록 정보이며 실시간 현장 확인은 아님.`,
    `오늘 입고 ${arrivals.size}대, 오늘 출고 ${departures.size}대.`,
    `현재 공장 안 차량 ${now.size}대. 상태별: ${tally(byState)}. 위치별: ${tally(byZone)}.`,
    dup ? `같은 번호 중복 기록 ${dup}대는 총수에만 포함.` : ""
  ].filter(Boolean).join("\n");
}

// P드라이브 견적서 · 청구서 요약(ceoDocs/<차량번호>, 사무실 PC 자료 정리기가 올림).
// 금액은 서류에 적힌 그대로, 여러 장이면 합치지 않고 하나씩 말하게 한다.
export function docReport(plate, docs, today = koreaToday()) {
  const list = Object.values(docs || {}).filter(d => d && (d.kind === "claim" || d.kind === "estimate") && Number.isSafeInteger(d.total));
  if (!list.length) return `${plate}: P드라이브 작업중 폴더에서 견적서·청구서를 찾지 못했습니다(아직 안 만들었거나 파일 이름에 차량번호가 없을 수 있음).`;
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
  if (claims.length > 1) out.push(`청구서가 ${claims.length}장 있습니다(사고별·부위별로 나뉜 것일 수 있음). 금액을 합치지 말고 하나씩 말하세요.`);
  claims.slice(0, 3).forEach(d => out.push(one(d)));
  if (ests.length) {
    out.push((claims.length ? "참고 견적서: " : "") + one(ests[0]));
    if (ests.length > 1) out.push(`이전 견적서 ${ests.length - 1}장 더 있음(${ests.slice(1, 3).map(d => d.date + " 총액 " + won(d.total)).join(", ")}).`);
  }
  if (!claims.length) out.push("청구서는 아직 없음(수리 진행 중이거나 청구 전).");
  return out.join("\n").slice(0, 1800);
}
