// 자비스 화면 검사용 자료. 모두 지어낸 것이다(실제 차 · 고객 · 금액 아님).
const today = "2026-12-22";
const rec = (carNum, carModel, status, inDate, outDate = "", repair = "", location = "판금") => ({ carNum, carModel, status, inDate, outDate, repair, location });
const records = {
  a: rec("11가1111", "토레스", "수리중", "2026-12-10", "", "앞범퍼 교환 LH 앞휀더 교환 본네트 판금 LH 앞도어 수리 뒤범퍼 탈부착 홍길동 010-0000-0000", "5층"),
  b: rec("22나2222", "렉스턴 스포츠", "입고", "2026-12-22"), c: rec("33다3333", "티볼리", "출고", "2026-12-01", "2026-12-22", "뒤범퍼 교환"),
  d: rec("44라4444", "코란도", "전손처리", "2026-11-20"), e: rec("55마5555", "티볼리", "출고", "2026-11-03", "2026-11-10"),
  f: rec("66바7777", "벤츠 E클래스", "수리중", "2026-11-05", "2026-12-15", "RH 쿼터 교환"), g: rec("77사7777", "액티언", "입고", "2026-12-20"),
  h: rec("88아8888", "티볼리", "수리대기", "2026-11-12", "2026-12-18"), i: rec("99자9999", "토레스", "입고", "2026-12-22") };
const claim = (carNum, carName, insurer, cover, claimAmount, claimDate, payAmount = 0, payDate = "", status = "청구") => ({ carNum, carName, insurer, cover, claimAmount, claimDate, payAmount, payDate, status });
const aos = { "2026-12-22": { claims: {
  a: claim("33다3333", "티볼리", "DB", "자차", 2457220, "2026-12-07", 1998000, "2026-12-08"), b: claim("10가0001", "토레스", "KB", "대물", 31000000, "2026-12-15"),
  c: claim("10가0002", "BENZ E300", "삼성", "대물", 42000000, "2026-12-11"), d: claim("10가0003", "BMW 520", "삼성", "자차", 15000000, "2026-11-02"),
  e: claim("10가0004", "그랜저", "DB", "대물", 18000000, "2026-10-20"), f: claim("10가0005", "AUDI A6", "KB", "자차", 27000000, "2026-11-20", 27000000, "2026-12-12"),
  g: claim("10가0006", "쏘나타", "현대", "대물", 9000000, "2026-11-28", 9000000, "2026-12-16"), h: claim("10가0007", "렉스턴", "현대", "대물", 22000000, "2026-12-18"),
  i: claim("10가0008", "코란도", "한화", "자차", 12000000, "2026-12-17"), j: claim("10가0009", "티볼리", "AXA", "자차", 7000000, "2026-12-19"),
  k: claim("10가0010", "티볼리", "메리츠", "자차", 4000000, "2026-12-19"), l: claim("10가0011", "티볼리", "롯데", "자차", 3000000, "2026-12-19", 0, "", "작성중"), m: claim("10가0012", "티볼리", "하나", "자차", 2500000, "2026-12-20") } } };
const d = {}; for (let t = Date.parse("2026-09-24T00:00:00Z"), k = 0; t <= Date.parse("2026-12-22T00:00:00Z"); t += 864e5, k++) {
  const off = new Date(t).getUTCDay() === 0, part = off ? 0 : 1500000 + k % 5 * 400000, labor = off ? 0 : 1200000 + k % 7 * 300000;
  d[new Date(t).toISOString().slice(0, 10).replace(/-/g, "")] = off ? {} : { part, labor, sum: part + labor, gen: 900000, ins: part + labor - 900000, wLabor: 200000, wPart: 100000, mLabor: 500000, mPart: 400000, card: 700000, cash: 100000, inM: 4 + k % 3, inMdone: 3, inB: 1, inAll: 6 }; }
module.exports = { today, store: { recordsReady: true, aosReady: true, records, aos }, bolt: { d, meta: { at: "2026-12-22T02:03:00Z", first: "20260924" } },
  docs: { "11가1111": { x: { kind: "estimate", total: 7701430, parts: 3900000, labor: 3101300, vat: 700130, date: "2026-12-12", work: [["프론트 범퍼 도장", 1], ["휀더-LH 보수도장", 1]] } },
    "33다3333": { x: { kind: "claim", total: 2457220, parts: 1000000, labor: 1233837, vat: 223383, date: "2026-12-07", insurer: "DB", coverage: "자차", work: [["리어 범퍼 도장", 1]] }, y: { kind: "claim", total: 880000, parts: 300000, labor: 500000, vat: 80000, date: "2026-12-05", insurer: "KB", coverage: "대물", work: [] } } },
  weather: { current: { temperature_2m: 2.4, apparent_temperature: -1, weather_code: 3 }, daily: { time: ["22", "23", "24", "25", "26", "27", "28"].map(x => "2026-12-" + x), weather_code: [3, 0, 71, 61, 2, 45, 0], temperature_2m_max: [5, 2, 1, 3, -2, -4, 0], temperature_2m_min: [-2, -6, -5, -1, -9, -13, -8], precipitation_probability_max: [0, 0, 60, 70, 0, 0, 0] } },
  air: { current: { pm10: 42, pm2_5: 12 } } };
