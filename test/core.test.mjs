// ทดสอบสูตรและการรวมข้อมูล: node test/core.test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const src = readFileSync(new URL("../portfolio.html", import.meta.url), "utf8");
const a = src.indexOf("const Core=("), b = src.indexOf("\n(()=>{'use strict';", a);
const Core = vm.runInThisContext(src.slice(a, b) + ";Core");
const near = (x, y, e = 0.011) => assert.ok(Math.abs(x - y) <= e, `${x} ≠ ${y}`);
const NOW = Date.parse("2026-12-29T16:00:00Z"); // อังคาร 11:00 นิวยอร์ก
const mk = (o) => Core.normalize({ v: 5, updatedAt: "2026-12-01T00:00:00Z", ...o });
const lot = (o) => ({ id: "a", symbol: "NVDA", ccy: "USD", qty: 10, price: 100, date: "2026-10-01", fxBuy: 33, status: "open", ...o });
const T = {
  "ข้อมูล v4 ของจริงเปิดได้ครบ"() {
    const s = Core.normalize({ v: 4, isSample: false, updatedAt: "2026-12-20T00:00:00Z", settings: { fx: 36.2, fee: 0.157 }, lots: [{ id: "x1", symbol: "nvda", ccy: "USD", qty: 0.6660059, price: 227.01, date: "2026-09-04", note: "", status: "open", fxBuy: 36.2 }], targets: { NVDA: { buy: 120, stop: 100 } }, sectors: { NVDA: "เทคโนโลยี (US)" } });
    assert.equal(s.lots[0].qty, 0.6660059); assert.equal(s.lots[0].symbol, "NVDA"); assert.equal(s.targets.NVDA.stop, 100); assert.equal(s.sectors.NVDA, "เทคโนโลยี"); assert.equal(s.isSample, false);
    assert.deepEqual(JSON.parse(JSON.stringify(Core.normalize(s))), JSON.parse(JSON.stringify(s)));
  },
  "ข้อมูลตัวอย่างเก่าไม่หลุดเข้ามา"() { const s = Core.normalize({ isSample: true, lots: [lot()] }); assert.equal(s.lots.length, 0); assert.equal(s.isSample, true); },
  "มูลค่า ต้นทุน กำไร และผลจากค่าเงิน"() {
    const s = mk({ lots: [lot({ fee: 5 })], prices: { NVDA: { price: 120, prev: 118, at: "2026-12-29T15:59:00Z" }, "THB=X": { price: 34, prev: 33.9, at: "2026-12-29T15:59:00Z" } } });
    const { T: t, H, DP } = Core.build(s, {}, NOW), h = H[0];
    assert.equal(DP, 0); near(t.val, 40800); near(t.cost, 1005 * 33); near(t.pl, 40800 - 33165); near(h.avg, 100.5, 1e-9); near(t.day, 20 * 34); near(t.fxe, 1005); near(t.fxd, 118); // 10 หุ้น × ราคาปิดก่อนหน้า 118 × เรตที่ขยับ 0.1
  },
  "หุ้นที่ซื้อวันนี้นับกำไรจากราคาที่จ่าย"() {
    const s = mk({ lots: [lot({ date: "2026-12-29", price: 119 })], prices: { NVDA: { price: 120, prev: 110, at: "2026-12-29T15:59:00Z" } }, settings: { fxFix: 30 } });
    near(Core.build(s, {}, NOW).T.day, 300);
  },
  "ขายบางส่วนแบบซื้อก่อนขายก่อน แล้วยกเลิกได้เหมือนเดิม"() {
    const s = mk({ lots: [lot({ fee: 4 }), lot({ id: "b", qty: 5, price: 130, date: "2026-11-01", fxBuy: 32 })] }), before = JSON.stringify(s.lots.map((l) => [l.id, l.qty, l.fee]).sort());
    assert.ok(Core.sell(s, { sym: "NVDA", qty: 12, price: 150, date: "2026-12-01", fx: 34, fee: 6 }));
    const o = s.lots.filter((l) => l.status === "open"), m = Core.build(s, {}, NOW);
    assert.equal(o.length, 1); near(o[0].qty, 3, 1e-9); assert.equal(m.DB.sold.length, 1); near(m.DB.sold[0].qty, 12, 1e-9);
    near(m.DB.sold[0].pl, (12 * 150 - 6) * 34 - (1004 * 33 + 2 * 130 * 32), 1);
    assert.equal(Core.sell(s, { sym: "NVDA", qty: 4, price: 1, date: "2026-12-02", fx: 1, fee: 0 }), false);
    Core.unsell(s, m.DB.sold[0].key); assert.equal(JSON.stringify(s.lots.map((l) => [l.id, l.qty, l.fee]).sort()), before);
  },
  "ผลตอบแทนย้อนหลังไม่พองเพราะเติมเงิน"() {
    const HX = { NVDA: [["2026-12-21", 100], ["2026-12-22", 110], ["2026-12-23", 110], ["2026-12-24", 121]], "THB=X": [["2026-12-20", 30]] };
    const s = mk({ settings: { fxFix: 30 }, lots: [lot({ date: "2026-12-21", fxBuy: 30 }), lot({ id: "b", qty: 90, price: 110, date: "2026-12-23", fxBuy: 30 })], prices: { NVDA: { price: 121, prev: 110, at: "2026-12-24T18:00:00Z" } } });
    const { hist } = Core.build(s, HX, NOW); near(hist.at(-1).w, 1.21, 1e-6); near(hist.at(-1).v, 121 * 100 * 30);
  },
  "ผลตอบแทนต่อปี"() { const s = mk({ settings: { fxFix: 30 }, lots: [lot({ date: "2025-12-29", fxBuy: 30 })], prices: { NVDA: { price: 110, prev: 110, at: "2026-12-29T15:00:00Z" } } }); near(Core.build(s, {}, NOW).T.irr, 10, 0.05); },
  "เงินสด"() { const s = mk({ settings: { fxFix: 34 }, lots: [lot()], cash: [{ id: "c", kind: "in", ccy: "THB", amount: 66000, fx: 33, date: "2026-09-01" }], dividends: [{ id: "d", symbol: "NVDA", ccy: "USD", gross: 10, tax: 1.5, fx: 34, date: "2026-12-01" }] }); near(Core.build(s, {}, NOW).T.cUSD, 2000 - 1000 + 8.5); },
  "เตือนเรตตั้งต้นเก่าเฉพาะที่ยังไม่ยืนยัน"() { const HX = { "THB=X": [["2026-10-01", 32.9]] }; assert.equal(Core.build(mk({ lots: [lot({ fxBuy: 36.2 })] }), HX, NOW).fxBad.length, 1); assert.equal(Core.build(mk({ lots: [lot({ fxBuy: 36.2, fxOk: true })] }), HX, NOW).fxBad.length, 0); },
  "สองเครื่องแก้คนละรายการ รวมได้ครบ"() {
    const base = mk({ lots: [lot()] }), me = Core.clone(base), th = Core.clone(base); me.lots.push(lot({ id: "m" })); me.updatedAt = "2026-12-02T00:00:00Z"; th.lots.push(lot({ id: "t" })); th.settings.taxUS = 30; th.updatedAt = "2026-12-03T00:00:00Z";
    const r = Core.merge(me, th, base); assert.deepEqual(r.state.lots.map((l) => l.id).sort().join(), "a,m,t"); assert.equal(r.state.settings.taxUS, 30); assert.equal(r.push, true);
  },
  "เครื่องที่ข้อมูลเก่าไม่ทับของใหม่"() { const base = mk({ lots: [lot()] }), th = Core.clone(base); th.lots = []; th.updatedAt = "2026-12-03T00:00:00Z"; const r = Core.merge(Core.clone(base), th, base); assert.equal(r.state.lots.length, 0); assert.equal(r.push, false); },
  "เลิกทำไม่ลบของที่ซิงก์เข้ามาทีหลัง"() { const s = mk({ lots: [lot()] }), x = Core.owned(s); s.lots = []; const y = Core.owned(s); s.lots.push(lot({ id: "z" })); Core.revert(s, x, y); assert.equal(s.lots.map((l) => l.id).sort().join(), "a,z"); },
  "เวลาตลาดและวันหยุด"() {
    const m = (t) => Core.market(Date.parse(t)), i = (n) => new Date(n).toISOString();
    assert.equal(m("2026-12-29T15:00:00Z").open, true); assert.equal(i(m("2026-12-29T05:00:00Z").next), "2026-12-29T14:30:00.000Z"); assert.equal(i(m("2026-12-29T05:00:00Z").last), "2026-12-28T21:00:00.000Z");
    assert.equal(i(m("2026-12-31T22:00:00Z").next), "2027-01-04T14:30:00.000Z"); assert.equal(i(m("2026-07-06T03:00:00Z").next), "2026-07-06T13:30:00.000Z");
  },
};
/* ---------- ตัวคำนวณอิสระ: จำลองทีละวันแบบตรงไปตรงมา แล้วเทียบกับ Core บนพอร์ตสุ่ม ---------- */
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, pick = (a) => a[Math.floor(rnd() * a.length)];
const DAYS = []; for (let t = Date.parse("2025-12-29"); t <= Date.parse("2026-12-29"); t += 864e5) { const w = new Date(t).getUTCDay(); if (w % 6) DAYS.push(new Date(t).toISOString().slice(0, 10)); }
const walk = (p, v) => DAYS.map((d) => [d, (p *= 1 + (rnd() - 0.49) * v)]);
function random() {
  const HX = { AAA: walk(100, 0.05), BBB: walk(40, 0.06), CCC: walk(600, 0.03), "SPY.TR": walk(700, 0.02), "THB=X": walk(33, 0.008) }, at = (k, d) => HX[k].filter((x) => x[0] <= d).at(-1)[1];
  const lots = [], n = 1 + Math.floor(rnd() * 8);
  for (let i = 0; i < n; i++) {
    const y = pick(["AAA", "BBB", "CCC"]), a = Math.floor(rnd() * DAYS.length), date = DAYS[a], l = lot({ id: "l" + i, symbol: y, qty: +(rnd() * 20 + 0.01).toFixed(7), price: at(y, date) * (0.98 + rnd() * 0.04), date, fxBuy: at("THB=X", date) * (0.99 + rnd() * 0.02), fee: rnd() < 0.5 ? rnd() * 3 : 0 });
    if (rnd() < 0.35) { const sd = DAYS[a + Math.floor(rnd() * (DAYS.length - a))]; Object.assign(l, { status: "closed", sellPrice: at(y, sd) * (0.98 + rnd() * 0.04), sellDate: sd, fxSell: at("THB=X", sd), sellFee: rnd() }); }
    lots.push(l);
  }
  const dividends = lots.filter(() => rnd() < 0.4).map((l, i) => { const a = DAYS.indexOf(l.date), e = l.sellDate ? DAYS.indexOf(l.sellDate) : DAYS.length - 1, d = DAYS[a + Math.floor(rnd() * (e - a + 1))]; return { id: "d" + i, symbol: l.symbol, ccy: "USD", gross: 2, tax: 0.3, fx: at("THB=X", d), date: d }; });
  const q = (k) => ({ price: HX[k].at(-1)[1], prev: HX[k].at(-2)[1], at: "2026-12-29T15:59:00Z" });
  return { HX, at, s: mk({ lots, dividends, prices: Object.fromEntries(Object.keys(HX).map((k) => [k, q(k)])) }) };
}
T["พอร์ตสุ่ม 400 แบบ ตรงกับตัวคำนวณอิสระทุกยอด"] = () => {
  let checked = 0;
  for (let k = 0; k < 400; k++) {
    const { HX, at, s } = random(), m = Core.build(s, HX, NOW), { T: t, H, hist } = m, D = DAYS.at(-1), Y = DAYS.at(-2), tol = 0.02 * (H.length + s.lots.length + s.dividends.length + 2) * (m.DP ? 1 : 100);
    const fx = at("THB=X", D), fy = at("THB=X", Y), open = s.lots.filter((l) => l.status === "open"), shut = s.lots.filter((l) => l.status === "closed");
    const paid = (l) => (l.qty * l.price + l.fee) * l.fxBuy, got = (l) => (l.qty * l.sellPrice - l.sellFee) * l.fxSell, sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
    const val = sum(open, (l) => l.qty * at(l.symbol, D) * fx), dv = sum(s.dividends, (d) => 1.7 * d.fx);
    near(t.val, val, tol); near(t.cost, sum(open, paid), tol); near(t.all, val + sum(shut, got) + dv - sum(s.lots, paid), tol);
    /* กำไรวันนี้ + ผลค่าเงินวันนี้ = มูลค่าที่เปลี่ยนไปจริงของหุ้นที่ยังถือ (ไม่นับที่ขายวันนี้) */
    const v0 = sum(open.filter((l) => l.date < D), (l) => l.qty * at(l.symbol, Y) * fy), new_ = sum(open.filter((l) => l.date === D), (l) => l.qty * l.price * l.fxBuy);
    near(sum(H, (h) => h.day) + sum(H, (h) => h.fxd), val - v0 - new_, tol);
    /* ผลตอบแทนแบบกองทุนรวม: ออกหน่วยเมื่อเงินเข้า ไถ่ถอนเมื่อเงินออก แล้วดูราคาต่อหน่วย */
    let nav = 1, units = 0; const spy = new Map();
    for (const d of DAYS) {
      units += sum(s.lots.filter((l) => l.date === d), paid) / nav;
      s.lots.filter((l) => l.date === d).forEach((l) => spy.set(l.id, paid(l) / (at("SPY.TR", d) * at("THB=X", d))));
      if (!units) continue;
      const out = sum(shut.filter((l) => l.sellDate === d), got) + sum(s.dividends.filter((x) => x.date === d), (x) => 1.7 * x.fx);
      const held = sum(s.lots.filter((l) => l.date <= d && !(l.sellDate && l.sellDate <= d)), (l) => l.qty * at(l.symbol, d) * at("THB=X", d));
      nav = (held + out) / units; units = held ? units - out / nav : 0;
      const h = hist.find((x) => x.d === d); if (h) { near(h.w / nav, 1, 2e-4); near(h.v, held, tol); checked++; }
    }
    /* S&P 500: ถือหน่วย SPY จริงต่อการซื้อแต่ละครั้ง */
    near(t.bpl, sum(s.lots, (l) => { const e = l.sellDate || D; return spy.get(l.id) * at("SPY.TR", e) * at("THB=X", e) - paid(l); }), tol);
    if (open.length) near(hist.at(-1).b, sum(open, (l) => spy.get(l.id) * at("SPY.TR", D) * fx), tol);
  }
  assert.ok(checked > 20000, "ตรวจ " + checked + " วัน");
};
T["ผลตอบแทนต่อปีทำให้เงินเข้าออกหักล้างกันพอดี"] = () => {
  for (let k = 0; k < 200; k++) { const { HX, s } = random(); s.lots[0].date = "2025-12-29"; const m = Core.build(s, HX, NOW); if (m.T.irr == null) continue; const y = (d) => (Date.parse(d) - Date.parse("2025-12-29")) / 31557600000, g = 1 + m.T.irr / 100; let v = m.T.val / g ** y("2026-12-29"), size = 0;
    s.lots.forEach((l) => { const c = (l.qty * l.price + l.fee) * l.fxBuy; v -= c / g ** y(l.date); size += c; if (l.sellDate) v += (l.qty * l.sellPrice - l.sellFee) * l.fxSell / g ** y(l.sellDate); }); s.dividends.forEach((d) => (v += 1.7 * d.fx / g ** y(d.date))); near(v / size, 0, 1e-4); }
};
T["ขายหมดในวันนี้ % ต้องเทียบกับมูลค่าที่ขาย"] = () => { const s = mk({ settings: { fxFix: 30 }, lots: [lot({ status: "closed", sellPrice: 105, sellDate: "2026-12-29", fxSell: 30, sellFee: 0 }), lot({ id: "b", symbol: "KO", qty: 1, price: 50 })], prices: { NVDA: { price: 104, prev: 100, at: "2026-12-29T15:00:00Z" }, KO: { price: 50, prev: 50, at: "2026-12-29T15:00:00Z" } } }); const t = Core.build(s, {}, NOW).T; near(t.day, 1500); near(t.dayp, 5 / 1.05, 0.001); };
T["หุ้นที่ราคายังเป็นของเมื่อวานไม่ถูกนับเป็นกำไรวันนี้"] = () => { const s = mk({ settings: { fxFix: 30 }, lots: [lot(), lot({ id: "b", symbol: "KO", qty: 1, price: 50 })], prices: { NVDA: { price: 104, prev: 100, at: "2026-12-28T20:00:00Z" }, KO: { price: 51, prev: 50, at: "2026-12-29T15:00:00Z" } } }); near(Core.build(s, {}, NOW).T.day, 30); };
T["บันทึกซื้อก่อนตลาดเปิด กราฟไม่กระโดด"] = () => { const HX = { NVDA: [["2026-12-24", 100], ["2026-12-28", 100]], "THB=X": [["2026-12-01", 30]] }; const s = mk({ settings: { fxFix: 30 }, lots: [lot({ date: "2026-12-24", fxBuy: 30 }), lot({ id: "b", qty: 90, date: "2026-12-29", fxBuy: 30 })], prices: { NVDA: { price: 100, prev: 100, at: "2026-12-28T21:00:00Z" } } }); near(Core.build(s, HX, Date.parse("2026-12-29T06:00:00Z")).hist.at(-1).w, 1, 1e-9); };
T["แตกหุ้น 10 ต่อ 1 เงินเท่าเดิม และเลิกถาม"] = () => {
  const SP = { NVDA: [["2026-11-02", 10]] }, s = mk({ lots: [lot({ fee: 3 }), lot({ id: "n", date: "2026-11-02" })], targets: { NVDA: { buy: 90, sell: 12 } } }); let d = Core.splitsDue(s, SP, "2026-12-29"); assert.equal(d.length, 1); assert.equal(d[0].ids.join(), "a");
  Core.applySplit(s, d[0], 10.5); near(s.lots[0].qty, 100, 1e-9); near(s.lots[0].price, 10, 1e-9); assert.equal(s.lots[1].qty, 10); near(s.targets.NVDA.buy, 9, 1e-9); assert.equal(s.targets.NVDA.sell, 12); assert.equal(Core.splitsDue(Core.normalize(s), SP, "2026-12-29").length, 0);
};
T["วันตลาดปิดครึ่งวัน"] = () => { const m = Core.market(Date.parse("2027-11-26T17:00:00Z")); assert.equal(m.open, true); assert.equal(new Date(m.next).toISOString(), "2027-11-26T18:00:00.000Z"); assert.equal(Core.market(Date.parse("2027-11-26T19:00:00Z")).open, false); };
/* ---------- สลิป (ตัวเลขสมมติ วางตำแหน่งแบบหน้า "รายละเอียดคำสั่ง" ของ Dime) ---------- */
const row = (y, k, v) => [[k, 0.119, y, 0.18, 0.018], [v, 0.7, y + 0.004, 0.17, 0.018]];
const slip = (o = {}) => { const d = { side: "ซื้อ", sym: "KO", total: "3,415.00 THB", price: "50.00 USD", qty: "2.0000000", value: "3,400.00 THB", com: "14.02 THB", vat: "0.98 THB", rate: "1 USD = 34.00 THB", done: "29 ธ.ค. 69 - 02:15 น.", ...o };
  return [["13:19", 0.09, 0.026, 0.1, 0.017], [`${d.side} ${d.sym}`, 0.119, 0.167, 0.09, 0.02], [d.total, 0.119, 0.203, 0.28, 0.028], ["ราคาที่คุณตั้ง 49.00 USD", 0.119, 0.238, 0.36, 0.02], ["ราคาที่ได้จริง", 0.125, 0.278, 0.17, 0.02], ["จำนวนหุ้น", 0.5, 0.279, 0.136, 0.018], [d.price, 0.119, 0.311, 0.19, 0.015], [d.qty, 0.5, 0.311, 0.167, 0.017],
    ...row(0.348, "มูลค่าหุ้น", d.value), ...row(0.381, "ค่าคอมมิชชัน", d.com), ...row(0.41, "ภาษีมูลค่าเพิ่ม 7% (VAT)", d.vat), ...(d.rate ? row(0.47, "อัตราแลกเปลี่ยน", d.rate) : []), ...row(0.541, "จำนวนเงิน (USD)", "100.44 USD"), ...row(0.725, "วันที่ส่งคำสั่ง", "28 ธ.ค. 69 - 19:30 น."), ...(d.done ? row(0.826, "วันที่คำสั่งสำเร็จ", d.done) : [])].map(([t, x, y, w, h]) => ({ t, x, y, w, h })); };
T["สลิปจ่ายบาท: อ่านครบ คิดค่าคอมเป็นดอลลาร์ และใช้วันของนิวยอร์ก"] = () => { const o = Core.readSlip(slip()); assert.equal(o.bad.join(), ""); assert.equal([o.side, o.sym, o.qty, o.price, o.rate, o.date].join(), "buy,KO,2,50,34,2026-12-28"); near((o.qty * o.price + o.fee) * o.rate, 3415, 0.01); };
T["สลิปจ่ายดอลลาร์ ไม่มีเรตในใบ"] = () => { const o = Core.readSlip(slip({ total: "100.15 USD", value: "100.00 USD", com: "0.1402 USD", vat: "0.0098 USD", rate: "" })); assert.equal(o.bad.join(), ""); near(o.fee, 0.15, 1e-9); assert.equal(o.rate, 0); };
T["สลิปขาย: ค่าธรรมเนียมหักออกจากยอดที่ได้"] = () => { const o = Core.readSlip(slip({ side: "ขาย", total: "3,385.00 THB" })); assert.equal(o.side, "sell"); assert.equal(o.bad.join(), ""); };
T["อ่านตัวเลขผิดหรือไม่ครบ ต้องไม่ผ่าน"] = () => { for (const x of [{ qty: "2.0100000" }, { price: "58.00 USD" }, { total: "3,475.00 THB" }, { com: "74.02 THB" }, { com: "-" }, { rate: "" }, { done: "" }, { done: "39 ธ.ค. 69 - 02:15 น." }, { value: "3,400.00 USD" }, { sym: "" }]) assert.ok(Core.readSlip(slip(x)).bad.length, JSON.stringify(x)); assert.equal(Core.readSlip([{ t: "แมว", x: 0, y: 0, w: 1, h: 1 }]).error, "none"); };
T["สลิปใบเดิมถูกจับได้ว่าซ้ำ"] = () => { const o = Core.readSlip(slip()), s = mk({ lots: [lot({ symbol: "KO", qty: 2, price: 50, date: "2026-12-28" })] }); assert.equal(Core.slipDup(s, o), true); s.lots[0].qty = 2.1; assert.equal(Core.slipDup(s, o), false); };
T["เป้าหมาย: เงินที่ซื้อแต่ละเดือนและจำนวนเดือนต่อเนื่อง"] = () => {
  const s = mk({ lots: [lot({ qty: 1, date: "2026-10-05", fee: 1 }), lot({ id: "b", qty: 1, date: "2026-11-20" }), lot({ id: "c", qty: 0.5, date: "2026-11-02", status: "closed", sellPrice: 1, sellDate: "2026-12-01", fxSell: 33 }), lot({ id: "d", qty: 1, date: "2026-08-01" })] }), g = Core.saving(s, "2026-12-29");
  assert.equal(g.now, 0); assert.equal(g.streak, 2); near(g.months[3].v, 101 * 33); near(g.months[4].v, 150 * 33); assert.equal(g.months.map((m) => m.m).join(), "2026-07,2026-08,2026-09,2026-10,2026-11,2026-12"); assert.equal(Core.saving(s, "2027-01-05").streak, 0); assert.equal(Core.saving(s, "2026-11-30").streak, 2);
};
T["ปันผลที่น่าจะได้: ถือก่อน XD ขายหลัง XD ยังได้ และไม่ถามซ้ำ"] = () => {
  const DV = { KO: [["2025-12-01", 0.51], ["2026-03-13", 0.53], ["2026-06-15", 0.53], ["2026-09-15", 0.53], ["2026-12-01", 0.53]] }, k = (o) => lot({ symbol: "KO", qty: 10, ...o });
  const s = mk({ lots: [k({ date: "2026-11-30" }), k({ id: "b", date: "2026-12-01" }), k({ id: "c", qty: 4, date: "2026-10-01", status: "closed", sellPrice: 1, sellDate: "2026-12-01", fxSell: 33 }), k({ id: "e", qty: 5, date: "2026-10-01", status: "closed", sellPrice: 1, sellDate: "2026-11-30", fxSell: 33 })] }), a = Core.divsAhead(s, DV, "2026-12-29");
  assert.equal(a.due.length, 1); assert.equal(a.due[0].n, 14); near(a.due[0].net, 14 * 0.53 * 0.85, 1e-9); assert.equal(a.next[0].n, 20); assert.ok(a.next[0].ex > "2027-02-20" && a.next[0].ex < "2027-03-25", a.next[0].ex);
  s.dividends.push({ id: "d", symbol: "KO", ccy: "USD", date: "2026-12-15", gross: 7, tax: 1, fx: 33 }); assert.equal(Core.divsAhead(s, DV, "2026-12-29").due.length, 0); s.dividends = []; s.settings.divskip = { "KO 2026-12-01": 1 }; assert.equal(Core.divsAhead(s, DV, "2026-12-29").due.length, 0);
};
let bad = 0;
for (const [n, f] of Object.entries(T)) try { f(); console.log("ผ่าน  " + n); } catch (e) { bad++; console.log("ไม่ผ่าน  " + n + "\n   " + e.message); }
process.exit(bad ? 1 : 0);
