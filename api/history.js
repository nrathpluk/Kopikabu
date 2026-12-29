// ราคาปิดรายวันย้อนหลัง 1 ปี ของหุ้น US และเรต ฿/$ (Yahoo Finance)
// GET /api/history?symbols=NVDA,THB=X → { series: { NVDA: [["2026-01-02", 188.9], …] }, errors }

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const FX = "THB=X";

async function series(sym) {
  const y = sym === FX ? sym : sym.replace(/\./g, "-");
  const r = await fetch(`${YAHOO}${encodeURIComponent(y)}?interval=1d&range=1y`, {
    headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
  });
  if (!r.ok) throw new Error("yahoo_" + r.status);
  const j = await r.json();
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res || !res.timestamp) throw new Error("no_data");
  if (sym !== FX && res.meta.currency !== "USD") throw new Error("not_us");
  const off = res.meta.gmtoffset || 0, c = res.indicators.quote[0].close, m = new Map();
  res.timestamp.forEach((t, i) => {
    if (c[i] > 0) m.set(new Date((t + off) * 1000).toISOString().slice(0, 10), +c[i].toFixed(4));
  });
  return [...m.entries()];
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
  const out = {}, errors = {};
  await Promise.all(symbols.map(async (s) => {
    try { out[s] = await series(s); } catch (e) { errors[s] = String((e && e.message) || e); }
  }));
  res.setHeader("cache-control", Object.keys(errors).length
    ? "public, s-maxage=60" : "public, s-maxage=1800, stale-while-revalidate=86400");
  res.status(200).json({ series: out, errors });
};
