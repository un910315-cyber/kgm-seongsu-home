// 자비스 대화 도구(master/talk/tools.js): 대표님이 실제로 물었던 질문에 막히는 답이 나오지 않는지 본다.
// 자료는 모두 지어낸 것(고객 정보 없음). 실행: node tests/jarvis-talk.cjs
const path = require("path"), { pathToFileURL } = require("url");
const assert = require("assert");
(async () => {
  const T = await import(pathToFileURL(path.join(__dirname, "../master/talk/tools.js")));
  const today = "2026-12-22";
  const rec = (carNum, carModel, status, inDate, outDate, repair = "", location = "판금") => ({ carNum, carModel, status, inDate, outDate, repair, location });
  const store = { recordsReady: true, aosReady: true, aos: { "2026-12-21": { claims: {} } }, records: {
    a: rec("11가1111", "토레스", "수리중", "2026-12-10", "", "앞범퍼 교환 LH 앞휀더 판금 RH 앞도어 판금 뒤범퍼 탈부착"),
    b: rec("22나2222", "렉스턴 스포츠", "입고", "2026-12-22", ""),
    c: rec("33다3333", "티볼리", "출고", "2026-12-01", "2026-12-22", "뒤범퍼 교환"),
    d: rec("44라4444", "코란도", "전손처리", "2026-11-20", ""),
    e: rec("55마5555", "티볼리", "출고", "2026-11-03", "2026-11-10"),
  } };
  const lookup = (st, id) => { const rs = Object.values(st.records).filter(r => r.carNum.endsWith(id) || r.carNum === id);
    return { records: rs.map(r => ({ ...r, plate: r.carNum, model: r.carModel })), rows: [], candidates: rs.map(r => r.carNum) }; };
  const DEAD = /확인이 안 됩니다|확인이 어렵|조회가 안 됩니다/;
  let n = 0; const ok = (name, cond, got) => { assert.ok(cond, name + "\n" + got); n++; };

  // 12/22 「도색한 판수는 몇 판이야」 — 견적서가 없어도 UN 수리 메모로 센다(탈부착은 뺌)
  let v = T.vehicleReport(store, lookup, "1111", today, {}, false);
  ok("수리 중 차: 작업 중으로 단정", /아직 작업 중/.test(v) && !DEAD.test(v), v);
  ok("판수: UN 메모로 3판", /판수: UN 수리 메모로 세면 3판/.test(v), v);
  ok("들어온 돈: 청구 전이라 없음", /들어온 돈: 없음/.test(v), v);
  ok("견적서가 있으면 금액과 판수", /견적 금액: 총액 110만 원/.test(T.vehicleReport(store, lookup, "1111", today,
    { x: { kind: "estimate", total: 1100000, parts: 400000, labor: 600000, date: "2026-12-12", work: [["프론트 범퍼 도장", 1], ["휀더-LH 보수도장", 1]] } }, false)), "");
  // 12/23 「작업 시작도 안 했어?」「보험사는 어디였어?」
  ok("입고 상태 = 작업 시작 전", /작업 진행: 아직 작업 시작 전/.test(T.vehicleReport(store, lookup, "2222", today, {}, false)), "");
  ok("수리중 = 작업 시작함", /작업 진행: 작업을 시작해 수리하는 중/.test(v), v);
  const paidLookup = (st, id) => ({ ...lookup(st, id), rows: [{ insurer: "DB", cover: "자차", amount: 2457220, claimDate: "2026-12-07", paid: 1998000, payDate: "2026-12-08", status: "청구" }] });
  let p = T.vehicleReport(store, paidLookup, "3333", today, {}, false);
  ok("보험사 이름을 풀어서", /보험사 DB손해보험, 담보 자차/.test(p), p);
  ok("금액은 만 원 단위 먼저", /청구 약 246만 원\(정확히 245만 7,220원\)/.test(p) && /보험사 지급 약 200만 원\(정확히 199만 8,000원\)/.test(p), p);
  // 12/23 「언제부터 추워져?」 — 일주일치
  const wx = T.weatherReport({ current: { temperature_2m: 4, apparent_temperature: 0, weather_code: 3 }, daily: { time: ["2026-12-24","2026-12-25","2026-12-26","2026-12-27"],
    weather_code: [3,2,0,71], temperature_2m_max: [5,2,-7,1], temperature_2m_min: [-2,-10,-13,-11], precipitation_probability_max: [33,0,0,60] } }, null, Date.parse("2026-12-24T10:00:00Z"));
  ok("날씨: 가장 추운 날과 추워지는 첫날", /가장 추운 날은 26일\(토\) 최저 -13도/.test(wx) && /추워지는 첫날은 25일\(금\)/.test(wx), wx);
  // 전손 차
  v = T.vehicleReport(store, lookup, "4444", today, {}, false);
  ok("전손 차: 아직 공장에 있음", /전손 처리된 차/.test(v), v);
  // 12/21 「오늘 몇 대 들어왔어」「금방 나간 차」 — 이름까지, 공장 안 대수는 전손 제외(UN 첫 화면 v245 와 같게)
  v = T.fleetReport(store, today);
  ok("오늘 입고 차 이름", /오늘 입고 1대: 렉스턴 스포츠 22나2222/.test(v), v);
  ok("오늘 출고 차 이름", /오늘 출고 1대: 티볼리 33다3333/.test(v), v);
  ok("공장 안 2대(전손 제외)", /현재 공장 안 차량 2대/.test(v), v);
  // 12/21 「12월 1일부터 오늘까지 몇 대 들어왔어」
  for (const w of ["12월 1일부터 오늘까지", "이번 달"]) { v = T.findReport(store, "", w, today);
    ok(w + ": 입고 3대 · 출고 1대", /12월 1일~12월 22일 입고 차량 3대/.test(v) && /같은 기간 출고 1대/.test(v), v); }
  v = T.findReport(store, "", "지난달", today);
  ok("지난달: 입고 2대 · 출고 1대", /11월 1일~11월 30일 입고 차량 2대/.test(v) && /출고 1대/.test(v), v);
  ok("11월 = 지난달", T.findReport(store, "", "11월", today) === v, "");
  // 12/22 「렉스턴 차 하나 결제됐는지」 — 번호를 되묻지 않는다
  v = T.findReport(store, "렉스턴", "", today);
  ok("차종 한 대면 바로 조회", /한 대뿐이니 번호를 되묻지 말고 바로 lookup_vehicle\(22나2222\)/.test(v), v);
  // 판 세기
  assert.deepStrictEqual(T.memoPanels("조수석 앞뒤 도어"), ["우측 앞도어", "우측 뒤도어"]); n++;
  assert.deepStrictEqual(T.memoPanels("앞범퍼 교홧 앞훤다 우 판금 뒤 임펙트빔 교환"), ["앞범퍼", "우측 앞휀더"]); n++;
  assert.strictEqual(T.won(12345678), "1,234만 5,678원"); n++;
  console.log("jarvis-talk: " + n + " checks passed");
})().catch(e => { console.error(e.message || e); process.exit(1); });
