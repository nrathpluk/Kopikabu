// คำนวณระดับราคาจากกราฟย้อนหลัง 1 ปี (ข้อมูลจาก Yahoo Finance)
//   1) จุดที่เคยเด้ง — swing low/high แบบ fractal แล้วรวมจุดที่ราคาใกล้กันเป็นระดับเดียว
//   2) Pivot points สูตรคลาสสิก คำนวณจากสัปดาห์และเดือนที่จบไปแล้ว
// เป็นการคำนวณเชิงกลจากราคาในอดีตเท่านั้น ไม่ใช่คำแนะนำการลงทุน
// GET /api/levels?symbol=NVDA

const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const K = 5;          // ต้องเป็นจุดต่ำ/สูงสุดในช่วง ±5 แท่ง ถึงจะนับเป็นจุดกลับตัว
const TOL = 0.018;    // ราคาห่างกันไม่เกิน 1.8% ถือเป็นระดับเดียวกัน

async function bars(sym) {
  const r = await fetch(`${YAHOO}${encodeURIComponent(sym)}?interval=1d&range=1y`, {
    signal: AbortSignal.timeout(7000),
    headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
  });
  if (!r.ok) throw new Error("yahoo_" + r.status);
  const j = await r.json();
  const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res) throw new Error("no_data");
  const q = res.indicators.quote[0];
  const out = [];
  res.timestamp.forEach((t, i) => {
    if (q.high[i] != null && q.low[i] != null && q.close[i] != null) {
      out.push({ t: t * 1000, h: q.high[i], l: q.low[i], c: q.close[i] });
    }
  });
  if (out.length < 30) throw new Error("not_enough_history");
  return { bars: out, price: res.meta.regularMarketPrice, ccy: res.meta.currency || "USD" };
}

function pivotsOf(group) {
  const h = Math.max(...group.map((b) => b.h));
  const l = Math.min(...group.map((b) => b.l));
  const c = group[group.length - 1].c;
  const p = (h + l + c) / 3;
  return { P: p, R1: 2 * p - l, S1: 2 * p - h, R2: p + (h - l), S2: p - (h - l) };
}

function groupBy(bs, fn) {
  const m = new Map();
  bs.forEach((b) => {
    const k = fn(new Date(b.t));
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(b);
  });
  return [...m.values()];
}

function swingLevels(bs) {
  const lows = [], highs = [];
  for (let i = K; i < bs.length - K; i++) {
    let isLow = true, isHigh = true;
    for (let j = i - K; j <= i + K && (isLow || isHigh); j++) {
      if (j === i) continue;
      if (bs[j].l < bs[i].l || (j < i && bs[j].l === bs[i].l)) isLow = false; // ราคาเท่ากันติดกันนับครั้งเดียว
      if (bs[j].h > bs[i].h || (j < i && bs[j].h === bs[i].h)) isHigh = false;
    }
    if (isLow) lows.push({ v: bs[i].l, t: bs[i].t });
    if (isHigh) highs.push({ v: bs[i].h, t: bs[i].t });
  }
  const cluster = (pts) => {
    const sorted = pts.slice().sort((a, b) => a.v - b.v);
    const out = [];
    sorted.forEach((p) => {
      const last = out[out.length - 1];
      if (last && Math.abs(p.v - last.value) / last.value <= TOL) {
        last.sum += p.v; last.touches++;
        last.value = last.sum / last.touches;
        last.lastSeen = Math.max(last.lastSeen, p.t);
      } else {
        out.push({ sum: p.v, touches: 1, value: p.v, lastSeen: p.t });
      }
    });
    return out.map((o) => ({ value: o.value, touches: o.touches, lastSeen: o.lastSeen }));
  };
  return { lows: cluster(lows), highs: cluster(highs) };
}

module.exports = async (req, res) => {
  const sym = String((req.query && req.query.symbol) || "").trim().toUpperCase();
  if (!/^[A-Z0-9.\-&]{1,15}$/.test(sym)) {
    res.status(400).json({ error: "ต้องส่ง symbol เช่น ?symbol=NVDA" });
    return;
  }
  try {
    const { bars: bs, price, ccy } = await bars(sym.replace(/\./g, "-"));
    const levels = [];

    const sw = swingLevels(bs);
    sw.lows.forEach((o) =>
      levels.push({
        value: o.value, kind: "support", method: "swing",
        label: "จุดที่เคยเด้ง" + (o.touches > 1 ? " " + o.touches + " ครั้ง" : ""),
        touches: o.touches, lastSeen: new Date(o.lastSeen).toISOString().slice(0, 10),
      })
    );
    sw.highs.forEach((o) =>
      levels.push({
        value: o.value, kind: "resistance", method: "swing",
        label: "จุดที่เคยชนแล้วลง" + (o.touches > 1 ? " " + o.touches + " ครั้ง" : ""),
        touches: o.touches, lastSeen: new Date(o.lastSeen).toISOString().slice(0, 10),
      })
    );

    const weeks = groupBy(bs, (d) => {
      const x = new Date(d); x.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return x.toISOString().slice(0, 10);
    });
    const months = groupBy(bs, (d) => d.toISOString().slice(0, 7));
    const add = (pv, per) => {
      ["S2", "S1", "R1", "R2"].forEach((k) =>
        levels.push({
          value: pv[k], kind: k[0] === "S" ? "support" : "resistance",
          method: "pivot", label: "Pivot " + k + " " + per, touches: 0, lastSeen: null,
        })
      );
    };
    // ใช้ช่วงล่าสุดที่จบแล้วจริง: เสาร์อาทิตย์ถือว่าสัปดาห์ล่าสุดจบแล้ว และเดือนจบเมื่อขึ้นเดือนใหม่
    const now = new Date(Date.now() - 5 * 36e5), last = new Date(bs[bs.length - 1].t), wd = now.getUTCDay();
    const weekDone = wd === 0 || wd === 6 || now - last > 4 * 864e5 || (wd > 0 && wd < last.getUTCDay());
    const monthDone = now.toISOString().slice(0, 7) !== last.toISOString().slice(0, 7);
    const w = weeks[weeks.length - (weekDone ? 1 : 2)], m = months[months.length - (monthDone ? 1 : 2)];
    if (w) add(pivotsOf(w), "รายสัปดาห์");
    if (m) add(pivotsOf(m), "รายเดือน");

    // ระดับที่ราคาทะลุขึ้นมาแล้วถือเป็นแนวรับ ที่ยังอยู่เหนือราคาถือเป็นแนวต้าน
    // จัดประเภทตามตำแหน่งจริงเทียบราคาปัจจุบัน ไม่ใช่ตามที่มาของจุด
    const merged = [];
    levels
      .filter((l) => l.value > 0 && isFinite(l.value))
      .sort((a, b) => a.value - b.value)
      .forEach((l) => {
        const last = merged[merged.length - 1];
        if (last && Math.abs(l.value - last.value) / last.value <= 0.008) {
          if (l.touches > last.touches) { last.value = l.value; last.touches = l.touches; }
          if (last.notes.indexOf(l.label) < 0) last.notes.push(l.label);
        } else {
          merged.push({ value: l.value, touches: l.touches, lastSeen: l.lastSeen, notes: [l.label] });
        }
      });

    const withMeta = merged.map((l) => ({
      value: l.value,
      kind: l.value < price ? "support" : "resistance",
      label: l.notes.join(" · "),
      touches: l.touches,
      lastSeen: l.lastSeen,
      dist: ((l.value - price) / price) * 100,
    }));

    // เอาเฉพาะที่อยู่ใกล้ราคาปัจจุบัน ไกลเกินไปไม่ได้ใช้ตัดสินใจ
    const below = withMeta.filter((l) => l.kind === "support").sort((a, b) => b.value - a.value).slice(0, 6);
    const above = withMeta.filter((l) => l.kind === "resistance").sort((a, b) => a.value - b.value).slice(0, 4);
    const clean = above.concat(below).sort((a, b) => b.value - a.value);

    res.setHeader("cache-control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({ symbol: sym, price, ccy, bars: bs.length, levels: clean });
  } catch (e) {
    res.status(200).json({ symbol: sym, error: String((e && e.message) || e), levels: [] });
  }
};
