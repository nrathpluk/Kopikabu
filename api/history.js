// ราคาปิดรายวันย้อนหลังและการแตกหุ้น (Yahoo Finance)
//   หุ้น US: 1 ปี + รายการแตกหุ้นย้อนหลัง 10 ปี
//   THB=X (เรต ฿/$) และ SPY.TR (กองทุน SPY รวมปันผล ใช้แทน S&P 500): 10 ปี
// GET /api/history?symbols=NVDA,THB=X → { series: { NVDA: [["2026-01-02", 188.9], …] }, splits: { NVDA: [["2024-06-10", 10]] }, errors }

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const FX = "THB=X", BX = "SPY.TR";

async function chart(sym, query) {
  const r = await fetch(`${YAHOO}${encodeURIComponent(sym)}?${query}`, {
    signal: AbortSignal.timeout(7000),
    headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
  });
  if (!r.ok) throw new Error("yahoo_" + r.status);
  const j = await r.json();
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res) throw new Error("no_data");
  return res;
}
// วันที่ตามเขตเวลาของตลาดนั้นจริงๆ (gmtoffset เป็นค่าของวันนี้ ใช้กับแท่งช่วงเวลาออมแสงแล้ววันเลื่อน)
const dayIn = (tz) => { const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }); return (t) => f.format(new Date(t * 1000)); };

async function series(sym) {
  const y = sym === FX ? FX : sym === BX ? "SPY" : sym.replace(/\./g, "-");
  const long = sym === FX || sym === BX;
  const res = await chart(y, `interval=1d&range=${long ? "10y" : "1y"}`);
  if (!res.timestamp) throw new Error("no_data");
  if (sym !== FX && res.meta.currency !== "USD") throw new Error("not_us");
  const day = dayIn(res.meta.exchangeTimezoneName), m = new Map();
  const c = sym === BX ? res.indicators.adjclose[0].adjclose : res.indicators.quote[0].close;
  res.timestamp.forEach((t, i) => { if (c[i] > 0) m.set(day(t), +c[i].toFixed(4)); });
  return [...m.entries()];
}

async function splits(sym) {
  const res = await chart(sym.replace(/\./g, "-"), "interval=3mo&range=10y&events=split");
  const day = dayIn(res.meta.exchangeTimezoneName);
  return Object.values((res.events && res.events.splits) || {})
    .filter((x) => x.numerator > 0 && x.denominator > 0)
    .map((x) => [day(x.date), x.numerator / x.denominator])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

module.exports = async (req, res) => {
  const symbols = [...new Set(String((req.query && req.query.symbols) || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s === FX || /^[A-Z0-9.\-]{1,12}$/.test(s)))]
    .slice(0, 40);
  if (!symbols.length) {
    res.status(400).json({ error: "ต้องส่งพารามิเตอร์ symbols เช่น ?symbols=NVDA" });
    return;
  }
  const out = {}, sp = {}, errors = {};
  await Promise.all(symbols.map(async (s) => {
    try {
      const [a, b] = await Promise.all([series(s), s === FX || s === BX ? null : splits(s).catch(() => null)]);
      out[s] = a;
      if (b) sp[s] = b;
    } catch (e) { errors[s] = String((e && e.message) || e); }
  }));
  res.setHeader("cache-control", Object.keys(errors).length
    ? "public, s-maxage=60" : "public, s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).json({ series: out, splits: sp, errors });
};
