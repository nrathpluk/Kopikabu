// ตัดสินว่าต้องแจ้งเตือนอะไร ไม่แตะเครือข่าย ทดสอบใน test/alerts.test.mjs
const usd = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BACK = 0.01; // ราคาต้องออกห่างจากจุดเกิน 1% ก่อน จึงจะเตือนจุดเดิมซ้ำได้
const FRESH = 20 * 60e3; // ราคาเก่ากว่านี้ = ตลาดปิด ไม่เตือน

// ชื่อสถานะต้องตรงกับในแอป (ฟังก์ชัน status) เพราะใช้เทียบกับที่ผู้ใช้กด "รับทราบ"
export function reached(t, p) {
  if (t.stop && p <= t.stop) return { tag: "หลุดจุดตัด", lv: t.stop, txt: "หลุดจุดตัดขาดทุน" };
  if (t.buy2 && p <= t.buy2) return { tag: "ถึงจุดรับ 2", lv: t.buy2, txt: "ถึงจุดรับ 2 แล้ว" };
  if (t.buy && p <= t.buy) return { tag: "ถึงจุดรับ", lv: t.buy, txt: "ถึงจุดรับแล้ว" };
  if (t.sell && p >= t.sell) return { tag: "ถึงเป้าขาย", lv: t.sell, txt: "ถึงเป้าขายแล้ว" };
  return null;
}

export const symbols = (d) => [...new Set([
  ...(d.lots || []).filter((l) => l.status === "open" && l.ccy === "USD").map((l) => l.symbol),
  ...(d.watch || []).filter((w) => w.ccy === "USD").map((w) => w.sym)])];

// state = { V: { tag, lv } } สิ่งที่เตือนไปแล้ว  คืน { state, notes }
export function check(d, quotes, state, now = Date.now()) {
  const next = {}, notes = [], ack = (d.settings || {}).ack || {};
  for (const s of symbols(d)) {
    const t = (d.targets || {})[s], q = quotes[s], was = state[s];
    if (!t) continue;
    if (!q || !(q.price > 0) || now - Date.parse(q.at) > FRESH) { if (was) next[s] = was; continue; }
    const r = reached(t, q.price);
    const still = was && [t.buy, t.buy2, t.sell, t.stop].includes(was.lv) && Math.abs(q.price / was.lv - 1) <= BACK;
    if (!r) { if (still) next[s] = was; continue; }
    // ขยับกลับขึ้นจากจุดรับ 2 มาอยู่ช่วงจุดรับ ไม่ใช่เรื่องใหม่
    const up = was && was.tag === "ถึงจุดรับ 2" && r.tag === "ถึงจุดรับ" && was.lv === t.buy2;
    if (up && still) { next[s] = was; continue; }
    next[s] = { tag: r.tag, lv: r.lv };
    if (up || (was && was.tag === r.tag && was.lv === r.lv) || ack[s] === r.tag) continue;
    notes.push({ title: `${s} ${r.txt}`, body: `ราคา ${usd(q.price)} · ตั้งไว้ ${usd(r.lv)}`, tag: "lv-" + s, url: "/#levels" });
  }
  return { state: next, notes };
}

// ปันผล: เตือนครั้งเดียวเมื่อหุ้นที่ถือขึ้น XD ในช่วง 4 วันที่ผ่านมา  divs = { V: [["2026-11-10", 0.78]] }
export function dividends(d, divs, sent, today) {
  const notes = [], keep = sent.filter((k) => k.slice(-10) > new Date(Date.parse(today) - 60 * 864e5).toISOString().slice(0, 10));
  const tax = ((d.settings || {}).taxUS ?? 15) / 100;
  for (const s of symbols(d)) for (const [ex, amt] of divs[s] || []) {
    const k = s + " " + ex, age = (Date.parse(today) - Date.parse(ex)) / 864e5;
    if (age < 0 || age > 4 || keep.includes(k)) continue;
    const n = (d.lots || []).filter((l) => l.symbol === s && l.date < ex && !(l.status === "closed" && l.sellDate < ex)).reduce((a, l) => a + l.qty, 0), net = n * amt * (1 - tax);
    if (net < 0.005) continue;
    keep.push(k);
    notes.push({ title: `${s} ขึ้น XD แล้ว`, body: `น่าจะได้ปันผลราว ${usd(net)} หลังหักภาษี เงินมักเข้าใน 2 ถึง 5 สัปดาห์`, tag: "dv-" + s, url: "/#money" });
  }
  return { sent: keep, notes };
}
