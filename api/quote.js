// พร็อกซีดึงราคาหุ้น US และเรตดอลลาร์ ทำงานฝั่งเซิร์ฟเวอร์เพื่อไม่ให้ API key หลุดไปหน้าเว็บ
//   หุ้น → Finnhub ถ้าตั้ง FINNHUB_KEY ใน Vercel ไว้ ไม่มี key หรือดึงไม่สำเร็จ → Yahoo Finance
//   เรต ฿/$ → Yahoo Finance (THB=X)
// GET /api/quote?symbols=NVDA,AAPL,THB=X

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const FINNHUB = "https://finnhub.io/api/v1/quote";
const FX = "THB=X", BX = "SPY.TR"; // BX = กองทุน SPY ใช้เทียบ S&P 500
const iso = (sec) => new Date(sec > 0 ? sec * 1000 : Date.now()).toISOString();

function readKey() {
  const e = process.env;
  return e.FINNHUB_KEY || e.FINNHUB_API_KEY || e.FINNHUB_TOKEN || "";
}

// ราคาปิดก่อนหน้า = แท่งสุดท้ายที่วันที่อยู่ก่อนวันของราคาล่าสุด
// (chartPreviousClose ของ Yahoo คือราคาก่อนช่วงที่ขอทั้งช่วง ไม่ใช่ของเมื่อวาน)
function prevClose(res) {
  const m = res.meta;
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: m.exchangeTimezoneName || "UTC", year: "numeric", month: "2-digit", day: "2-digit" });
  const day = (t) => f.format(new Date(t * 1000));
  const now = day(m.regularMarketTime);
  const c = (((res.indicators || {}).quote || [])[0] || {}).close || [];
  const t = res.timestamp || [];
  for (let i = t.length - 1; i >= 0; i--) if (c[i] > 0 && day(t[i]) < now) return c[i];
  return null;
}

async function yahoo(sym, src) {
  const r = await fetch(`${YAHOO}${encodeURIComponent(sym)}?interval=1d&range=10d`, {
    signal: AbortSignal.timeout(7000),
    headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
  });
  if (!r.ok) throw new Error("yahoo_" + r.status);
  const j = await r.json();
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  const m = res && res.meta;
  if (!m || !(m.regularMarketPrice > 0)) throw new Error("no_price");
  if (src !== "fx" && m.currency !== "USD") throw new Error("not_us");
  return {
    price: m.regularMarketPrice,
    prev: prevClose(res),
    at: iso(m.regularMarketTime),
    ccy: "USD",
    name: m.shortName || m.longName || "",
    src,
  };
}

async function finnhub(sym, key) {
  const r = await fetch(`${FINNHUB}?symbol=${encodeURIComponent(sym)}&token=${key}`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("finnhub_" + r.status);
  const j = await r.json();
  if (!(j.c > 0)) throw new Error("no_price");
  return { price: j.c, prev: j.pc || null, at: iso(j.t), ccy: "USD", src: "finnhub" };
}

async function us(sym, key) {
  if (key) {
    try { return await finnhub(sym, key); } catch (e) { /* ใช้ Yahoo แทน */ }
  }
  return yahoo(sym.replace(/\./g, "-"), "yahoo-us");
}

module.exports = async (req, res) => {
  const key = readKey();
  const symbols = [...new Set(String((req.query && req.query.symbols) || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s === FX || /^[A-Z0-9.\-]{1,12}$/.test(s)))]
    .slice(0, 60);

  if (!symbols.length) {
    res.status(400).json({ error: "ต้องส่งพารามิเตอร์ symbols เช่น ?symbols=NVDA,AAPL" });
    return;
  }

  const quotes = {};
  const errors = {};
  await Promise.all(
    symbols.map(async (sym) => {
      try {
        quotes[sym] = sym === FX ? await yahoo(FX, "fx") : await us(sym === BX ? "SPY" : sym, key);
      } catch (e) {
        errors[sym] = String((e && e.message) || e);
      }
    })
  );

  res.setHeader("cache-control", "public, s-maxage=30, stale-while-revalidate=60");
  res.status(200).json({ quotes, errors, at: new Date().toISOString() });
};
