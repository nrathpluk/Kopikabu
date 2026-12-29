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
    assert.equal(DP, 0); near(t.val, 40800); near(t.cost, 1005 * 33); near(t.pl, 40800 - 33165); near(h.avg, 100.5, 1e-9); near(t.day, 20 * 34); near(t.fxe, 1005); near(t.fxd, 120);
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
    const { hist } = Core.build(s, HX, NOW); let r = 1; for (let i = 1; i < hist.length; i++) r *= (hist[i].v - (hist[i].f - hist[i - 1].f)) / hist[i - 1].v;
    near(r, 1.21, 1e-6); near(hist.at(-1).v, 121 * 100 * 30);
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
let bad = 0;
for (const [n, f] of Object.entries(T)) try { f(); console.log("ผ่าน  " + n); } catch (e) { bad++; console.log("ไม่ผ่าน  " + n + "\n   " + e.message); }
process.exit(bad ? 1 : 0);
