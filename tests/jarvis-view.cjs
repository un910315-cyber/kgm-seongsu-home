// 자비스 넓은 화면(master/talk/view.js): 화면 숫자가 말로 하는 답과 같은지, 이상한 글자가 안 나오는지 본다.
// 자료는 모두 지어낸 것(고객 정보 없음). 실행: node tests/jarvis-view.cjs
const fs = require("fs"), path = require("path"), assert = require("assert"), { pathToFileURL } = require("url");
const DIR = path.join(__dirname, "../master/talk"), url = (f, v) => pathToFileURL(path.join(DIR, f)).href + v;
(async () => {
  const V = await import(url("view.js", "")), T = await import(url("tools.js", "?v=t16"));
  const { lookupCEO } = await import(url("../ceo/launcher.js", ""));
  const F = require("./fixtures/jarvis-sample.cjs"), { store, bolt, docs, weather, air, today } = F;
  let n = 0; const ok = (name, cond, got = "") => { assert.ok(cond, name + "\n" + got); n++; };
  const strip = h => h.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const tight = s => s.replace(/\s/g, "");
  const clean = (name, h) => ok(name + ": 이상한 글자 없음", h && !/undefined|null|NaN|Infinity|\[object/.test(h), h);
  const car = (id, d, stale) => V.vehicleView(store, lookupCEO, id, today, d, stale);

  // 차 한 대: 상태 판단이 말로 하는 답과 같다
  for (const [id, d] of [["1111", docs["11가1111"]], ["2222", {}], ["3333", docs["33다3333"]], ["3333", {}], ["3333", undefined], ["4444", {}], ["5555", {}]]) {
    const h = car(id, d), said = T.vehicleReport(store, lookupCEO, id, today, d, false); clean("차 " + id, h);
    ok(id + ": 작업 중 여부가 말과 같음", /아직 작업 중/.test(strip(h)) === /작업 상태: (아직 작업 중|UN 에는 출고로)/.test(said), strip(h) + "\n" + said);
  }
  let h = car("1111", docs["11가1111"]);
  ok("차: 교환 · 판금 부위", /교환 앞범퍼, 왼쪽 앞휀더 판금, 수리 본네트, 왼쪽 앞도어/.test(strip(h)), strip(h));
  ok("차: 그림에 네 곳 표시", (h.match(/class="swap" d=/g) || []).length === 2 && (h.match(/class="fix" d=/g) || []).length === 2, h);
  ok("차: 견적 금액", /견적 금액 770만 원/.test(strip(h)), strip(h));
  ok("차: 수리 메모 원문 · 연락처는 안 띄움", !/010|홍길동/.test(h), h);
  ok("차: 받은 보험금", /DB손해보험 자차 200만 원 받음/.test(strip(car("3333", docs["33다3333"]))), strip(car("3333", docs["33다3333"])));
  ok("차: 못 읽은 서류를 없다고 하지 않음", /견적 확인 못 함/.test(strip(car("2222", undefined))), "");
  ok("같은 끝번호", /2대 있습니다/.test(strip(car("7777", {})).replace(/2 대/, "2대")), strip(car("7777", {})));
  ok("없는 번호: 비슷한 번호", /없는 번호입니다.*토레스 1111/.test(strip(car("1112", {}))), strip(car("1112", {})));
  ok("알아듣지 못한 번호는 화면을 안 바꿈", V.vehicleView(store, lookupCEO, "글쎄", today) === "");
  ok("특수 글자를 그대로 넣지 않음", !/<img/.test(V.fleetView({ recordsReady: true, records: { a: { carNum: "11가1111", carModel: "<img src=x>", status: "입고", inDate: today } } }, today)));
  ok("memoPanels 와 panelWork 이 같은 판", JSON.stringify(T.memoPanels("앞범퍼 교환 RH 뒤도어 수리")) === JSON.stringify([...T.panelWork("앞범퍼 교환 RH 뒤도어 수리").keys()]) && T.panelWork("앞범퍼, 본네트 교환").get("앞범퍼") === "교환");

  // 매출: 화면 금액이 말로 하는 금액에 모두 들어 있다
  for (const w of ["", "오늘", "어제", "일주일", "이번 달", "지난달", "12월 15일"]) {
    h = V.salesView(bolt, w, today, store); clean("매출 " + w, h);
    const said = tight(T.salesReport(bolt, w, today, store).replace(/약 /g, ""));
    for (const m of h.matchAll(/<div class="v">([^<]+)/g)) ok(`매출 ${w}: ${m[1]} 이 말에도 있음`, m[1] === "0원" || said.includes(tight(m[1])), said);
  }
  ok("매출: 자료 없는 옛날은 안 띄움", V.salesView(bolt, "작년 3월", today, store) === "" && V.salesView(null, "", today, store) === "");
  ok("매출: AOS 가 없으면 KGM 만이라고 밝힘", /KGM 차 매출.*외제차와 다른 국산차는 아직 자료가 없어/.test(strip(V.salesView(bolt, "이번 달", today, { aos: {} }))), "");

  // 미수
  h = V.moneyView(store, today); clean("미수", h);
  const un = T.claimsOf(store).list.filter(c => c.amount > 0 && !T.isPaid(c) && c.status !== "작성중").reduce((t, c) => t + c.amount, 0);
  ok("미수 합계", tight(strip(h)).includes(tight(V.man(un))), strip(h));
  ok("미수: 권한 없으면 안 띄움", V.moneyView({ aosReady: false }, today) === "");

  // 공장 · 찾기 · 서류 · 날씨
  h = V.fleetView(store, today); clean("공장", h);
  ok("공장 대수가 말과 같음", tight(strip(h)).includes(/공장 안 차량 (\d+)대/.exec(T.fleetReport(store, today))[1] + "대"), strip(h));
  for (const [m, w] of [["티볼리", ""], ["", "이번 달"], ["", "오늘"], ["토레스", "이번 달"], ["벤츠", ""]]) { const said = T.findReport(store, m, w, today); h = V.findView(said); clean("찾기 " + m + w, h);
    const rows = (said.match(/, 입고 /g) || []).length; ok(`찾기 ${m}${w}: 줄 수가 같음`, (h.match(/<tr>/g) || []).length === rows, said + "\n" + h); }
  ok("찾기: 못 알아들으면 안 띄움", V.findView(T.findReport(store, "", "언젠가", today)) === "");
  h = V.docView("33다3333", docs["33다3333"]); clean("서류", h); ok("서류 없음은 안 띄움", V.docView("22나2222", {}) === "");
  h = V.weatherView(weather, air); clean("날씨", h); ok("날씨 7일", (h.match(/class="range"/g) || []).length === 7); ok("날씨 못 받으면 안 띄움", V.weatherView(null) === "");
  ok("금액 반올림", V.man(99996000) === "1억 원" && V.man(152000000) === "1억 5,200만 원" && V.man(0) === "0원" && V.man(12340) === "12,340원");

  // 버전 문자열: 같은 파일을 서로 다른 주소로 부르면 옛 파일이 섞인다
  const src = f => fs.readFileSync(path.join(DIR, f), "utf8"), ver = f => [...new Set([...["index.html", "talk.js", "view.js", "cinema.js"].map(src).join("\n").matchAll(new RegExp(f.replace(".", "\\.") + "\\?v=(\\w+)", "g"))].map(m => m[1]))];
  for (const f of ["tools.js", "view.js", "cinema.js", "orb3.js", "cosmos.js"]) ok(f + " 버전이 하나", ver(f).length === 1, ver(f).join());
  ok("화면 규칙이 노트북 · 핸드폰으로 나뉨", src("cinema.css").split("\n").every(l => !/^[^/@{}\s][^{]*\{/.test(l) || /^(html\.(cinema|phone)|\.folio)/.test(l)), "");
  console.log("jarvis-view: " + n + " checks passed");
})().catch(e => { console.error(e.message || e); process.exit(1); });
