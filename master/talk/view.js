// 넓은 화면(노트북)에서 자비스 옆에 띄우는 답. 말로 하는 답(tools.js)과 같은 자료 · 같은 계산을 쓴다.
// 모두 HTML 글자를 돌려주는 순수 함수라 node 로 검사할 수 있다(tests/jarvis-view.cjs). 띄울 것이 없으면 "".
import { ACTIVE, BAD_PAY, CLOSED, WMO, addDays, addUp, byMaker, claimsOf, day, daysBetween, heardPlate, insurerName, isPaid, koreaToday, kstDay,
  md, nearCars, paintList, panelWork, place, salesRange, scan, staleLine } from "./tools.js?v=t16";

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
// 화면 금액은 만 원 단위로 반올림(말로 하는 금액과 같음)
export const man = v => {
  if (!Number.isFinite(v)) return "";
  if (v < 0) return "-" + man(-v);
  if (v < 100000) return Math.round(v).toLocaleString("ko-KR") + "원";
  const m = Math.round(v / 1e4), e = Math.floor(m / 1e4), r = m % 1e4;
  return [e && e.toLocaleString("ko-KR") + "억", r && r.toLocaleString("ko-KR") + "만"].filter(Boolean).join(" ") + " 원";
};
const big = s => esc(s).replace(/(\d)(억|만 원|만| 원|원|대)/g, "$1<small>$2</small>");
const head = (title, value) => `<div class="head"><h2>${esc(title)}</h2><p class="big">${big(value)}</p></div>`;
const asof = (...s) => { const t = s.filter(Boolean); return t.length ? `<p class="asof">${t.map(esc).join("<br>")}</p>` : ""; };
const fact = (k, v, cls = "") => v ? `<div><dt${cls ? ' class="key"' : ""}>${cls ? `<span class="${cls}">${esc(k)}</span>` : esc(k)}</dt><dd>${esc(v)}</dd></div>` : "";
function bars(rows) {   // [이름, 작은 글씨, 금액 글자, [[값, 종류]]]
  const top = Math.max(1, ...rows.map(r => r[3].reduce((t, p) => t + p[0], 0)));
  return `<div class="bars">${rows.map(([n, sub, v, parts]) => `<div class="n">${esc(n)}${sub ? `<span>${esc(sub)}</span>` : ""}</div><div class="track">${parts.filter(p => p[0] > 0)
    .map(([x, c]) => `<b class="${c || ""}" style="width:${(x / top * 100).toFixed(1)}%"></b>`).join("")}</div><div class="v">${esc(v)}</div>`).join("")}</div>`;
}
const table = rows => `<table>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
const plate = v => String(v || "").replace(/\s/g, "").replace(/(\d{4})$/, " $1").trim();
const lines = s => String(s || "").split("\n");

// ── 위에서 본 차: 앞이 위, 운전석(좌)이 왼쪽 ──
const SHAPE = {
  "앞범퍼": "M62 34Q110 6 158 34L162 50Q110 30 58 50Z", "본네트": "M72 52Q110 38 148 52L150 122Q110 110 70 122Z",
  "좌측 앞휀더": "M55 54L68 55L66 122L50 128L48 80Z", "우측 앞휀더": "M165 54L152 55L154 122L170 128L172 80Z",
  "좌측 앞도어": "M49 133L64 128L64 202L49 202Z", "우측 앞도어": "M171 133L156 128L156 202L171 202Z",
  "좌측 뒤도어": "M49 206L64 206L64 272L49 280Z", "우측 뒤도어": "M171 206L156 206L156 272L171 280Z",
  "좌측 사이드실": "M41 134L45 134L45 278L41 274Z", "우측 사이드실": "M179 134L175 134L175 278L179 274Z",
  "루프": "M76 164Q110 154 144 164L142 268Q110 276 78 268Z",
  "좌측 뒤휀더": "M49 285L65 277L70 340L52 352Z", "우측 뒤휀더": "M171 285L155 277L150 340L168 352Z",
  "트렁크": "M74 304Q110 312 146 304L148 344Q110 352 72 344Z", "뒤범퍼": "M54 356Q110 366 166 356L160 374Q110 390 60 374Z" };
const spot = n => n.replace(/쿼터|데크사이드/, "뒤휀더");
const plain = n => n.replace("좌측", "왼쪽").replace("우측", "오른쪽");
export function carSvg(work) {
  const w = new Map([...work].map(([k, v]) => [spot(k), v]));
  if (![...w.keys()].some(k => SHAPE[k])) return "";
  return `<svg class="carmap" viewBox="30 0 160 396" aria-hidden="true"><defs><pattern id="jvHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6"/></pattern></defs>`
    + Object.entries(SHAPE).filter(([k]) => w.has(k) || !/사이드실/.test(k)).map(([k, d]) => `<path class="${!w.has(k) ? "" : w.get(k) === "교환" ? "swap" : "fix"}" d="${d}"/>`).join("")
    + `<path class="glass" d="M72 128Q110 116 148 128L142 158Q110 148 78 158Z M78 274Q110 282 142 274L145 298Q110 306 75 298Z"/></svg>`;
}

// ── 차 한 대 ──
export function vehicleView(store, lookup, spoken, today = koreaToday(), docs = undefined, docsStale = false) {
  const id = heardPlate(spoken);
  if (!store?.recordsReady || !id) return "";
  let data; try { data = lookup(store, id); } catch { return ""; }
  if (data.candidates?.length > 1) {
    const models = {}; for (const r of Object.values(store.records || {})) if (r && !r._deletedAt) models[String(r.carNum || "").replace(/\s/g, "")] = r.carModel;
    return head(`끝번호 ${id}`, `${data.candidates.length}대 있습니다`) + `<div class="list"><h3>어느 차인지 말씀해 주세요</h3>${table(data.candidates.slice(0, 6).map(p => [models[p] || "", plate(p)]))}</div>`;
  }
  if (!data.records?.length && !data.rows?.length && !Object.keys(docs || {}).length) {
    const like = /비슷한 번호: (.+)\.$/m.exec(nearCars(store, id, today))?.[1];
    return head(plate(id), "없는 번호입니다") + (like ? `<div class="list"><h3>비슷한 번호</h3>${table(like.split(", ").map(x => { const m = /^(.*?) (\d{4})(?:\((.+)\))?$/.exec(x); return m ? [m[1], m[2], m[3] || ""] : [x]; }))}</div>` : "");
  }
  const r = data.records?.[0], rows = store.aosReady === false ? [] : data.rows || [];
  const list = Object.values(docs || {}).filter(d => d && Number.isSafeInteger(d.total)).sort((a, b) => String(b.date || b.mtime).localeCompare(String(a.date || a.mtime)));
  const clm = list.find(d => d.kind === "claim"), est = list.find(d => d.kind === "estimate");
  const out = !!r && CLOSED.includes(r.status), total = r?.status === "전손처리";
  const noClaim = docs !== undefined && !docsStale && !Object.values(docs || {}).some(d => d?.kind === "claim");
  const state = !r ? "입고 기록 없음" : total ? "전손, 공장에 있음" : !out || noClaim ? "아직 작업 중" : "출고했습니다";
  const work = panelWork(r?.repair || ""), of = k => [...work].filter(([, v]) => v === k).map(([n]) => plain(n)).join(", ");
  const svg = carSvg(work);
  const paid = c => c.paid > 0 && c.payDate && !BAD_PAY.test(c.status);
  const money = rows.slice(0, 3).map(c => fact([insurerName(c.insurer), c.cover].filter(Boolean).join(" ") || "보험", paid(c) ? `${man(c.paid)} 받음` : `${c.amount ? man(c.amount) + " " : ""}청구, 아직 못 받음`)).join("");
  const facts = `<dl class="facts">${fact("교환", of("교환"), "swap")}${fact("판금, 수리", of("판금"), "fix")}${fact("작업 부위", of(""))}`
    + `${r && ACTIVE.includes(r.status) ? fact("있는 곳", place(r.location).replace(/^위치 /, "")) : ""}${clm ? fact("청구서 금액", man(clm.total)) : est ? fact("견적 금액", man(est.total)) : ""}${money}</dl>`;
  const last = k => rows.map(c => c[k]).filter(Boolean).sort().at(-1);
  const allPaid = rows.length > 0 && rows.every(paid), doc = est || clm;
  const step = (n, ok, when) => `<li${ok ? ' class="ok"' : ""}>${n}<span>${esc(when || (ok ? "됨" : "아직"))}</span></li>`;
  const steps = r && !total ? `<ol class="steps">${step("입고", !!r.inDate, md(day(r.inDate)))}${step("견적", !!doc, doc ? md(day(doc.date)) : docs === undefined ? "확인 못 함" : "")}`
    + `${step("출고", out, out ? md(day(r.outDate)) : r.outDate ? md(day(r.outDate)) + " 예정" : "")}${step("보험 청구", rows.some(c => c.claimDate), md(last("claimDate")))}${step("보험금", allPaid, allPaid ? md(last("payDate")) : rows.some(paid) ? "일부 받음" : "")}</ol>` : "";
  return head([r && plate(r.plate) || rows[0] && plate(rows[0].plate) || plate(id), r?.model || rows[0]?.model].filter(Boolean).join(" "), state)
    + `<div class="car${svg ? "" : " nosvg"}">${svg}${facts}</div>${steps}` + asof(docsStale ? "사무실 PC 의 서류 정리가 멈춰 있어 최근 견적서와 청구서가 빠졌을 수 있습니다." : "");
}

// ── 매출(볼트 + AOS 지급) ──
const span = (a, b, today) => { const y = d => d.slice(0, 4) !== today.slice(0, 4) ? d.slice(0, 4) + "년 " : ""; return a === b ? (a === today ? "오늘 " : "") + y(a) + md(a) : `${y(a)}${md(a)}~${md(b)}`; };
export function salesView(bolt, when, today = koreaToday(), store = null) {
  const at = Date.parse(bolt?.meta?.at || ""), range = at && bolt?.d ? salesRange(when, today) : null;
  if (!range) return "";
  const [askA, askB] = range, upto = kstDay(bolt.meta.at), first = String(bolt.meta.first || "").replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");
  let [a, b] = range;
  if (first && b < first) return "";
  if (first && a < first) a = first;
  if (a > upto) a = b = upto; else if (b > upto) b = upto;
  const got = []; let miss = 0;
  for (let d = a; d <= b; d = addDays(d, 1)) { const r = bolt.d[d.replace(/-/g, "")]; r ? got.push(r) : miss++; }
  const x = addUp(got), { up, list } = claimsOf(store), has = !!up && list.length > 0 && askA <= up;
  const g = has ? byMaker(list.filter(c => isPaid(c) && c.payDate >= askA && c.payDate <= askB), "paid") : null;
  const rows = [["KGM 사고차", "부품과 공임", man(x.crash), [[x.crash]]], ["KGM 경정비", "부품과 공임", man(x.light), [[x.light]]]];
  if (g) rows.push(["외제차", "공임만", man(g.imp[1]), [[g.imp[1]]]], ["다른 국산차", "공임만", man(g.kor[1]), [[g.kor[1]]]]);
  rows.sort((p, q) => q[3][0][0] - p[3][0][0]);
  const t = new Date(at + 9 * 36e5);
  return head(`${span(a, b, today)} ${g ? "매출" : "KGM 차 매출"}`, man(x.all + (g ? g.imp[1] + g.kor[1] : 0))) + bars(rows)
    + `<div class="pair">${pair("들어온 KGM 경정비 차", x.inM + "대")}${pair("들어온 KGM 사고차", x.inB + "대")}</div>`
    + asof(`KGM 차는 ${md(upto)} ${t.getUTCHours()}시 ${t.getUTCMinutes()}분까지${up ? `, 보험금은 ${md(up)} 자료까지입니다.` : "입니다."} 부가세는 뺐습니다.`,
      g ? "" : "외제차와 다른 국산차는 아직 자료가 없어 빠져 있습니다.", miss ? `${miss}일 치 자료가 빠져 있어 실제보다 적을 수 있습니다.` : "");
}
const pair = (k, v) => `<div><h3>${esc(k)}</h3><p>${esc(v)}</p></div>`;

// ── 미수(보험사별) ──
export function moneyView(store, today = koreaToday()) {
  if (store?.aosReady === false) return "";
  const { up, list } = claimsOf(store);
  if (!up || !list.length) return "";
  const un = list.filter(c => c.amount > 0 && c.claimDate && !isPaid(c) && c.status !== "작성중").map(c => ({ ...c, late: daysBetween(c.claimDate, today) >= 30 }));
  const sum = (a, k = "amount") => a.reduce((t, c) => t + c[k], 0), by = new Map();
  for (const c of un) { const k = insurerName(c.insurer) || "미기재", v = by.get(k) || [0, 0]; v[c.late ? 1 : 0] += c.amount; by.set(k, v); }
  const all = [...by].sort((p, q) => q[1][0] + q[1][1] - p[1][0] - p[1][1]), rest = all.slice(all.length > 6 ? 5 : 6);
  const rows = all.slice(0, all.length > 6 ? 5 : 6); if (rest.length) rows.push([`그 밖 ${rest.length}곳`, rest.reduce((t, r) => [t[0] + r[1][0], t[1] + r[1][1]], [0, 0])]);
  const old = sum(un.filter(c => c.late)), m = today.slice(0, 7);
  return head("아직 못 받은 보험금", man(sum(un))) + (un.length ? `<p class="key"><span class="swap">30일 안쪽 ${esc(man(sum(un) - old))}</span><span class="late">30일 넘음 ${esc(man(old))}</span></p>`
    + bars(rows.map(([n, [p, q]]) => [n, "", man(p + q), [[p], [q, "late"]]])) : "")
    + `<div class="pair">${pair("이번 달 청구", man(sum(list.filter(c => c.amount > 0 && c.claimDate.startsWith(m)))))}${pair("이번 달 받은 돈", man(sum(list.filter(c => isPaid(c) && c.payDate.startsWith(m)), "paid")))}</div>`
    + asof(`${md(up)}에 올린 자료 기준입니다.`);
}

// ── 공장 현황 ──
const car = r => [String(r.carModel || "").trim() || "차종 미기재", plate(r.carNum)];
export function fleetView(store, today = koreaToday()) {
  if (!store?.recordsReady) return "";
  const s = scan(store, today), names = m => { const a = [...m.values()].map(r => car(r)[0]); return a.length ? a.slice(0, 4).join(", ") + (a.length > 4 ? ` 외 ${a.length - 4}대` : "") : "없음"; };
  const block = (title, a, f) => a.length ? `<div class="list"><h3>${esc(title)} ${a.length}대</h3>${table(a.slice(0, 5).map(f))}</div>` : "";
  const right = block("들어온 지 30일 넘은 차", s.longStay, r => [...car(r), daysBetween(day(r.inDate), today) + "일째"]) || block("출고 예정일이 지난 차", s.overdue, r => [...car(r), daysBetween(day(r.outDate), today) + "일 지남"]);
  return `<div class="shop"><div class="moves">${head("지금 공장에", s.now.size + "대")}${pair(`오늘 들어온 차 ${s.arrivals.size}대`, names(s.arrivals))}${pair(`오늘 나간 차 ${s.departures.size}대`, names(s.departures))}`
    + `${s.longStay.length && s.overdue.length ? pair("출고 예정일 지난 차", s.overdue.length + "대") : ""}</div>${right}</div>` + asof("지금 이 시각 입출고 기록입니다.");
}

// ── 차종 · 날짜로 찾은 차: 말로 하는 답(findReport)을 그대로 표로 ──
export function findView(text) {
  const m = /^UN 기준 (.+) 차량 (\d+)대\./.exec(text || "");
  if (!m) return "";
  const kinds = /^차종별: (.+?)( 외)?\.$/m.exec(text)?.[1], out = /^같은 기간 출고 (\d+)대/m.exec(text)?.[1];
  const rows = lines(text).map(l => /^(.+) (\S*\d{2,3}[가-힣]\d{4}): (.+?), 입고 ([^,]+?)(?:, (?:위치 (.+)|출고 (.+)))?\.$/.exec(l)).filter(Boolean);
  return head(m[1], m[2] + "대") + (kinds ? bars(kinds.split(", ").map(k => /^(.+) (\d+)대$/.exec(k)).filter(Boolean).map(k => [k[1], "", k[2] + "대", [[+k[2]]]])) : "")
    + (rows.length ? `<div class="list">${table(rows.map(r => [r[1], plate(r[2]), r[6] ? `${r[6]} 출고` : r[5] || r[3], `${r[4]} 입고`]))}</div>` : "")
    + (out ? `<div class="pair">${pair("같은 기간 나간 차", out + "대")}</div>` : "");
}

// ── 견적서 · 청구서 ──
export function docView(id, docs, meta = null) {
  const list = Object.values(docs || {}).filter(d => d && (d.kind === "claim" || d.kind === "estimate") && Number.isSafeInteger(d.total)).sort((a, b) => String(b.date || b.mtime).localeCompare(String(a.date || a.mtime)));
  const claims = list.filter(d => d.kind === "claim"), d = claims[0] || list[0];
  if (!d) return "";
  const name = d.kind === "claim" ? "청구서" : "견적서", paint = paintList(d), many = claims.length > 1;
  return head(`${plate(id)} ${name}${d.date ? ` (${md(day(d.date))})` : ""}`, man(d.total))
    + bars([["부품", d.parts], ["공임", d.labor], ["외주", d.outsource], ["부가세", d.vat]].filter(r => r[1] > 0).map(([n, v]) => [n, "", man(v), [[v]]]))
    + (paint.length ? `<dl class="facts">${fact(`도장 ${paint.length}판`, paint.join(", "))}</dl>` : "")
    + (many ? `<div class="list"><h3>청구서가 ${claims.length}장 있습니다</h3>${table(claims.slice(0, 4).map(c => [md(day(c.date)) || "날짜 미상", [insurerName(c.insurer), c.coverage].filter(Boolean).join(" "), man(c.total)]))}</div>` : "")
    + asof("서류에 적힌 금액이고, 보험사가 준 돈은 아닙니다.", staleLine(meta) ? "서류 정리가 멈춰 있어 최근 서류가 빠졌을 수 있습니다." : "");
}

// ── 날씨 ──
const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11 3.6 3.6 0 0 0 7 18Z"/>', UPCLOUD = '<path d="M7 14h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 7 3.6 3.6 0 0 0 7 14Z"/>';
const ICON = { sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', cloud: CLOUD, fog: UPCLOUD + '<path d="M6 17.5h12M8 20.5h8"/>',
  rain: UPCLOUD + '<path d="M8.5 17l-1 3M12.5 17l-1 3M16.5 17l-1 3"/>', snow: UPCLOUD + '<path d="M8 18h.01M12 20h.01M16 18h.01M12 17h.01" stroke-width="2.6"/>', storm: UPCLOUD + '<path d="M12.5 15.5l-2 3h3l-2 3"/>' };
const icon = c => c <= 1 ? "sun" : c <= 3 ? "cloud" : c <= 48 ? "fog" : c >= 95 ? "storm" : (c >= 71 && c <= 77) || c >= 85 ? "snow" : "rain";
export function weatherView(w, air) {
  if (!w?.current) return "";
  const c = w.current, d = w.daily || {}, D = ["일", "월", "화", "수", "목", "금", "토"];
  const week = (d.time || []).map((t, i) => ({ t, hi: d.temperature_2m_max?.[i], lo: d.temperature_2m_min?.[i], code: d.weather_code?.[i] })).filter(x => Number.isFinite(x.hi) && Number.isFinite(x.lo));
  const top = Math.max(...week.map(x => x.hi)), low = Math.min(...week.map(x => x.lo)), y = t => 14 + (top - t) / Math.max(1, top - low) * 70;
  const grade = (v, cut) => v == null ? "" : ["좋음", "보통", "나쁨", "매우 나쁨"][cut.filter(k => v > k).length];
  const dust = [["미세먼지", grade(air?.current?.pm10, [30, 80, 150])], ["초미세먼지", grade(air?.current?.pm2_5, [15, 35, 75])]].filter(x => x[1]);
  return head("지금 성수동", `${Math.round(c.temperature_2m)}도 ${WMO[c.weather_code] || ""}`.trim())
    + (week.length ? `<div class="week">${week.map((x, i) => `<div><p class="d">${i ? D[new Date(x.t + "T00:00:00Z").getUTCDay()] : "오늘"}<span>${Number(x.t.slice(8, 10))}일</span></p><svg viewBox="0 0 24 24" role="img" aria-label="${esc(WMO[x.code] || "")}">${ICON[icon(x.code)]}</svg>`
      + `<div class="range"><em style="bottom:${(101.5 - y(x.hi)).toFixed(1)}%">${Math.round(x.hi)}°</em><b style="top:${y(x.hi).toFixed(1)}%;height:${(y(x.lo) - y(x.hi)).toFixed(1)}%"></b><em style="top:${(y(x.lo) + 1.5).toFixed(1)}%">${Math.round(x.lo)}°</em></div></div>`).join("")}</div>` : "")
    + (dust.length ? `<div class="pair">${dust.map(x => pair(...x)).join("")}</div>` : "");
}
