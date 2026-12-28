// พร็อกซีดึงราคาหุ้น — ทำงานฝั่งเซิร์ฟเวอร์เพื่อไม่ให้ API key หลุดไปหน้าเว็บ
//   หุ้นไทย (ลงท้าย .BK) → Yahoo Finance  ไม่ต้องใช้ key  ช้าราว 15 นาที
//   หุ้น US → Finnhub ถ้าตั้ง FINNHUB_KEY ใน Vercel ไว้ ไม่มี key หรือดึงไม่สำเร็จ → Yahoo Finance
// GET /api/quote?symbols=PTT.BK,CPALL.BK,NVDA

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const FINNHUB = "https://finnhub.io/api/v1/quote";
const iso = (sec) => new Date(sec > 0 ? sec * 1000 : Date.now()).toISOString();

function readKey() {
  const e = process.env;
  return e.FINNHUB_KEY || e.FINNHUB_API_KEY || e.FINNHUB_TOKEN || "";
}

async function yahoo(sym, src) {
  const r = await fetch(`${YAHOO}${encodeURIComponent(sym)}?interval=1d&range=5d`, {
    headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
  });
  if (!r.ok) throw new Error("yahoo_" + r.status);
  const j = await r.json();
  const m = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta;
  if (!m || !(m.regularMarketPrice > 0)) throw new Error("no_price");
  return {
    price: m.regularMarketPrice,
    prev: m.chartPreviousClose || m.previousClose || null,
    at: iso(m.regularMarketTime),
    ccy: m.currency || (src === "yahoo" ? "THB" : "USD"),
    src,
  };
}

async function finnhub(sym, key) {
  if (!key) throw new Error("no_key");
  const r = await fetch(`${FINNHUB}?symbol=${encodeURIComponent(sym)}&token=${key}`);
  if (r.status === 401 || r.status === 403) throw new Error("bad_key");
  if (r.status === 429) throw new Error("rate_limit");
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
  const raw = (req.query && req.query.symbols) || "";
  const symbols = String(raw)
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z0-9.\-&]{1,15}$/.test(s))
    .slice(0, 60);

  if (!symbols.length) {
    res.status(400).json({ error: "ต้องส่งพารามิเตอร์ symbols เช่น ?symbols=PTT.BK,NVDA" });
    return;
  }

  const quotes = {};
  const errors = {};

  await Promise.all(
    symbols.map(async (sym) => {
      try {
        quotes[sym] = sym.endsWith(".BK") ? await yahoo(sym, "yahoo") : await us(sym, key);
      } catch (e) {
        errors[sym] = String((e && e.message) || e);
      }
    })
  );

  res.setHeader("cache-control", "public, s-maxage=45, stale-while-revalidate=120");
  res.status(200).json({ quotes, errors, at: new Date().toISOString() });
};
