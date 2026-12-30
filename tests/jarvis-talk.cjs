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
  // 12/24 사장님: 작업을 시작했는지는 자비스가 모른다 → 단정하지 않는다
  for (const x of [T.vehicleReport(store, lookup, "2222", today, {}, false), v]) ok("작업 시작 여부를 단정하지 않음", /작업을 시작했는지는 자료에 없음/.test(x) && !/작업을 시작해|작업 시작 전\(/.test(x), x);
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
  // 12/28 「이번 달 KGM 차량은 몇 대」 — UN 에 고른 구분(carType)으로, 두 번 들어온 차는 두 번 센다(UN 첫 화면과 같게)
  const kr = (n, m, t, st, i, o = "") => ({ ...rec(n, m, st, i, o), carType: t });
  const ks = { recordsReady: true, records: {
    a: kr("11가1111", "토레스", "KGM", "수리중", "2026-12-10"), b: kr("11가1111", "토레스", "KGM", "출고", "2026-12-02", "2026-12-04"),
    c: kr("22나2222", "벤츠 E250", "외산차", "입고", "2026-12-22"), d: kr("33다3333", "그랜져", "국산차", "출고", "2026-12-05", "2026-12-09"),
    e: kr("44라4444", "투싼", "현대해상", "입고", "2026-12-22"), f: kr("55마5555", "티볼리", "KGM", "출고", "2026-11-05", "2026-11-09"), g: { ...kr("66바6666", "티볼리", "KGM", "입고", "2026-12-06"), _deletedAt: 1 } } };
  v = T.findReport(ks, "", "이번 달", today);
  ok("이번 달 대수를 구분", /차량 5대/.test(v) && /구분하면: KGM 2대, 외제차 1대, 국산 타사 차 1대, 현대해상 협력 차 1대/.test(v), v);
  for (const w of ["KGM", "kgm 차량", "케이지엠", "쌍용차"]) { v = T.findReport(ks, w, "이번 달", today);
    ok(w + ": 이번 달 2대, 전체 5대", /입고 KGM 차량 2대/.test(v) && /전체는 5대/.test(v) && /같은 기간 출고 1대/.test(v), v); }
  for (const w of ["외제차", "수입차", "외산차"]) ok(w + ": 1대", /외제차 차량 1대/.test(T.findReport(ks, w, "이번 달", today)), w);
  ok("지금 공장의 KGM 1대", /지금 공장 안 KGM 차량 1대/.test(T.findReport(ks, "KGM", "", today)), "");
  ok("공장 현황도 구분", /공장 안 차를 구분하면: KGM 1대, 외제차 1대, 현대해상/.test(T.fleetReport(ks, today)), T.fleetReport(ks, today));
  // 12/22 「렉스턴 차 하나 결제됐는지」 — 번호를 되묻지 않는다
  v = T.findReport(store, "렉스턴", "", today);
  ok("차종 한 대면 바로 조회", /한 대뿐이니 번호를 되묻지 말고 바로 lookup_vehicle\(22나2222\)/.test(v), v);
  // 판 세기
  assert.deepStrictEqual(T.memoPanels("조수석 앞뒤 도어"), ["우측 앞도어", "우측 뒤도어"]); n++;
  assert.deepStrictEqual(T.memoPanels("앞범퍼 교홧 앞훤다 우 판금 뒤 임펙트빔 교환"), ["앞범퍼", "우측 앞휀더"]); n++;
  assert.strictEqual(T.won(12345678), "1,234만 5,678원"); n++;
  // 12/24 사장님이 정한 볼트 질문: 오늘 경정비 · 오늘 / 일주일 / 한 달 매출 · 공임 / 부품 / 보험 / 보증
  const one = (o = {}) => ({ part: 1000000, labor: 2000000, sum: 3000000, gen: 1000000, ins: 2000000, wLabor: 100000, wPart: 200000, mLabor: 500000, mPart: 400000, mwLabor: 100000, mwPart: 200000, card: 1500000, inM: 5, inMdone: 3, inB: 2, inAll: 7, ...o });
  const D = {}; for (let i = 0; i < 90; i++) D[new Date(Date.parse("2026-12-22T00:00:00Z") - i * 864e5).toISOString().slice(0, 10).replace(/-/g, "")] = one();
  D["20261221"] = { z: 1 };
  const bolt = { d: D, meta: { at: "2026-12-22T06:30:00Z", ok: true, first: "20260924" } }, S = (w, b = bolt, day = today) => T.salesReport(b, w, day);
  v = S("오늘");
  ok("볼트: 오늘 경정비 대수", /경정비 5대\(그중 끝난 차 3대\), 사고차 2대/.test(v) && /12월 22일 15시 30분까지/.test(v), v);
  // 12/24 사장님: 「오늘 매출 얼마야」에 합계만 말하면 오해하신다 → 경정비와 사고차를 항상 나눠서
  ok("볼트: 매출을 경정비 · 사고차로 나눔", /KGM 차\(볼트, 부품 \+ 공임 포함\): 경정비 매출 약 120만 원, 사고차 매출 약 210만 원. KGM 합계 330만 원/.test(v), v);
  ok("볼트: 일반 · 보험 · 보증", /보험 약 200만 원, 일반\(손님\) 약 100만 원, 보증 약 30만 원/.test(v), v);
  ok("볼트: 공임 · 부품", /KGM 경정비 매출 나누면: 공임 약 60만 원, 부품 약 60만 원/.test(v) && /KGM 사고차 매출 나누면: 공임 약 150만 원, 부품 약 60만 원/.test(v), v);
  for (const w of ["일주일", "일주일 매출", "최근 7일", "한 주"]) ok("볼트 " + w + " = 7일", /12월 16일~12월 22일/.test(S(w)) && /경정비 30대/.test(S(w)), S(w));
  for (const w of ["한 달", "한달 매출", "이번 달", "이달"]) ok("볼트 " + w + " = 이번 달", /12월 1일~12월 22일/.test(S(w)) && /지난달 같은 날까지\(11월 1일~11월 22일\)/.test(S(w)), S(w));
  ok("볼트 지난달", /11월 1일~11월 30일/.test(S("지난달")) && /그 앞달\(10월 1일~10월 31일\)/.test(S("지난달")), S("지난달"));
  ok("볼트: 쉬는 날은 0원", /경정비 매출 0원, 사고차 매출 0원/.test(S("어제")), S("어제"));
  // 12/24 사장님: 볼트의 KGM 매출인지 외제차까지 합한 것인지 구분해서
  const cl = (carName, claimAmount, claimDate, o = {}) => ({ carNum: "00가0000", carName, insurer: "DB", cover: "대물", claimAmount, claimDate, payAmount: 0, payDate: "", status: "청구", ...o });
  const st2 = { aosReady: true, aos: { "2026-12-22": { claims: { a: cl("E CLASS(16)", 5500000, "2026-12-01", { payAmount: 5000000, payDate: "2026-12-22" }), b: cl("G80(20)", 1000000, "2026-12-02", { payAmount: 1000000, payDate: "2026-12-22" }), c: cl("토레스(22)", 9000000, "2026-12-22", { payAmount: 9000000, payDate: "2026-12-22" }), d: cl("5SERIES", 2000000, "2026-12-10"), f: cl("X5", 2100000, "2026-11-20", { payAmount: 2000000, payDate: "2026-12-05" }), e: cl("코란도투리스모", 700000, "2026-11-10") } } } };
  v = T.salesReport(bolt, "오늘", today, st2);
  ok("외제차 · 국산 타사는 AOS 지급액으로 따로", /외제차 1건 약 500만 원, 국산 타사 차\(현대 · 기아 · 제네시스 등\) 1건 약 100만 원\. KGM 이 아닌 차는 모두 공임만/.test(v), v);
  ok("KGM 보험 건은 두 번 더하지 않음(330+600)", /모두 더하면 약 930만 원/.test(v), v);
  ok("이번 달 외제차 2건", /외제차 2건 약 700만 원/.test(T.salesReport(bolt, "한 달", today, st2)), "");
  ok("지급 없는 날", /외제차 받은 돈 없음, 국산 타사 차\(현대 · 기아 · 제네시스 등\) 받은 돈 없음/.test(T.salesReport(bolt, "12월 15일", today, st2)), "");
  ok("AOS 자료가 어제까지면 KGM 만이라고 말함", /12월 22일까지라/.test(T.salesReport(bolt, "오늘", "2026-12-23", st2)) && /KGM 차만의 매출/.test(S("오늘")), "");
  assert.deepStrictEqual(["렉스턴스포츠칸(18)", "코란도투리스모", "i3", "i30", "K5", "EV3", "MODEL Y", "GV80", "아이오닉6", "M2 COUPE", "ES", "BOLT"].map(T.maker), ["kgm", "kgm", "imp", "kor", "kor", "kor", "imp", "kor", "kor", "imp", "imp", "imp"]); n++;
  v = T.moneyReport(st2, today);
  ok("AOS KGM 금액은 부품 + 공임이라고 밝힘", /KGM 청구 · 지급액은 부품 \+ 공임을 합친 금액/.test(v) && /외제차 · 국산 타사 차는 부품을 청구하지 않아 전부 공임/.test(v), v);
  ok("매출에 KGM 공임만 따로", /KGM 공임만 보면: 경정비 약 60만 원, 사고차 약 150만 원/.test(T.salesReport(bolt, "오늘", today, st2)), "");
  ok("AOS 돈 이야기도 회사별로", /외제차 · 국산 타사 차를 모두 합한/.test(v) && /청구를 나누면: KGM 1건 약 900만 원, 외제차 2건 약 750만 원, 국산 타사 차 1건 약 100만 원/.test(v), v);
  ok("미수는 매출에 안 넣고 따로", /아직 못 받은 돈\(미수, 12월 22일 현재 청구액, 위 매출에 안 들어 있음\): KGM 1건 약 70만 원, 외제차 1건 약 200만 원/.test(T.salesReport(bolt, "오늘", today, st2)), "");
  ok("할인으로 마이너스인 날은 사고차 0원", /경정비 매출 90만 원|경정비 매출 약 90만 원, 사고차 매출 0원/.test(S("오늘", { d: { ...D, "20261222": { part: 400000, labor: 500000, sum: 900000, gen: 900000, mLabor: 550000, mPart: 400000 } }, meta: bolt.meta })), "");
  // 볼트 로그인이 풀려도 막히지 않는다: 마지막 숫자를 날짜와 함께
  v = S("오늘", bolt, "2026-12-23");
  ok("볼트가 멈춘 날: 어제 숫자로 답", /12월 23일 숫자는 아직 안 들어왔음/.test(v) && /\[12월 22일\]/.test(v) && /330만 원/.test(v), v);
  v = S("일주일", bolt, "2026-12-23");
  ok("볼트가 멈춘 날: 기간은 어제까지", /12월 22일까지의 숫자/.test(v) && /12월 17일~12월 22일/.test(v), v);
  const hole = { d: { ...D }, meta: bolt.meta }; delete hole.d["20261220"];
  ok("볼트: 빠진 날은 알림", /12월 20일 자료가 빠져/.test(S("일주일", hole)), S("일주일", hole));
  ok("볼트: 자료 없는 옛날", /9월 24일부터 있습니다/.test(S("작년 3월")), S("작년 3월"));
  for (const w of ["", "오늘", "어제", "일주일", "이번 주", "지난주", "한 달", "지난달", "10월", "올해", "12월 15일", "최근 30일"]) ok("볼트 막힘 없음: " + w, !DEAD.test(S(w)) && !/NaN|undefined|null/.test(S(w)) && S(w).length < 1500, S(w));
  // 브리핑에 볼트 줄이 붙고, 밑줄로 시작하는 칸을 서류로 세지 않는다
  v = T.briefReport(store, { _meta: {}, _bolt: bolt }, today);
  ok("브리핑: 볼트 줄", /볼트 오늘: 경정비 5대 들어옴. KGM 경정비 매출 약 120만 원, KGM 사고차 매출 약 210만 원/.test(v) && /아직 없음/.test(v), v);
  // 12/23 「티볼리, 8993」 → 「기록이 없습니다」로 끝나지 않게
  v = T.vehicleReport(store, lookup, "1112", today, {}, false);
  ok("없는 번호: 비슷한 번호를 알려 줌", /번호 1112 차량은 UN 에 없음/.test(v) && /비슷한 번호: 토레스 1111\(공장에 있음\)/.test(v) && !DEAD.test(v), v);
  ok("없는 번호: 공장 안 차만, 나간 차는 빼고", /지금 공장에 있는 차: 렉스턴 스포츠 2222, 토레스 1111\./.test(v), v);
  ok("없는 번호: 출고 두 달 안이면 비슷한 번호로", /티볼리 5555\(11월 10일 출고\)/.test(T.nearCars(store, "5556", today)) && /비슷한 번호는 없음/.test(T.nearCars(store, "5556", "2027-03-01")), "");
  ok("없는 번호: 앞자리만 틀린 전체 번호", /비슷한 번호: 토레스 1111/.test(T.nearCars(store, "99가1111", today)), "");
  // 업데이트 소개: 새 업데이트마다 한 번만
  const N = await import(pathToFileURL(path.join(__dirname, "../master/talk/news.js"))), D0 = N.NEWS.date;
  ok("소개: 처음 켜면 여쭘", N.shouldGreet(null, D0) && N.shouldGreet({ id: "옛것", done: true }, D0), "");
  const s1 = N.asked(null);
  ok("소개: 답하시면 끝", ["응 그래", "됐어", "오늘 매출 얼마야"].every(w => !N.shouldGreet(N.answered(s1, w), D0)), "");
  ok("소개: 나중에라고 하시면 다음에 다시", N.shouldGreet(N.answered(s1, "나중에 해"), D0), "");
  ok("소개: 답이 없으면 세 번까지", N.shouldGreet(N.asked(s1), D0) && !N.shouldGreet(N.asked(N.asked(s1)), D0), "");
  ok("소개: 한 달 지나면 안 꺼냄", !N.shouldGreet(null, new Date(Date.parse(D0) + 31 * 864e5).toISOString().slice(0, 10)), "");
  ok("소개: 길이 200자 안팎", N.NEWS.text.length < 230 && N.HELLO.length < 70, N.NEWS.text.length);
  console.log("jarvis-talk: " + n + " checks passed");
})().catch(e => { console.error(e.message || e); process.exit(1); });
