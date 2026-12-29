// ทดสอบการแจ้งเตือน: node test/alerts.test.mjs
import assert from "node:assert/strict";
import { check, dividends } from "../supabase/functions/alerts/logic.js";
import { b64u, encrypt, newVapid, un64, vapidHeader } from "../supabase/functions/alerts/webpush.js";
const now = Date.parse("2026-12-29T16:00:00Z"), d = (t, o = {}) => ({ lots: [{ symbol: "V", ccy: "USD", status: "open", qty: 2, date: "2026-10-01" }], watch: [{ sym: "KO", ccy: "USD" }], targets: { V: t }, settings: {}, ...o });
const q = (p, at = now) => ({ V: { price: p, at: new Date(at).toISOString() } });
const run = (t, prices, o) => { let s = {}; return prices.map((p) => { const r = check(d(t, o), q(p), s, now); s = r.state; return r.notes.map((n) => n.title).join(); }); };
const T = {
  "เตือนครั้งเดียวเมื่อถึงจุดรับ ไม่เตือนซ้ำตอนแกว่ง"() { assert.deepEqual(run({ buy: 100 }, [105, 99.9, 98, 100.5, 99.8, 103, 99]), ["", "V ถึงจุดรับแล้ว", "", "", "", "", "V ถึงจุดรับแล้ว"]); },
  "ลงถึงจุดรับ 2 เตือนเพิ่ม เด้งกลับไม่เตือน"() { assert.deepEqual(run({ buy: 100, buy2: 90 }, [99, 89, 90.5, 89.5, 95, 89]), ["V ถึงจุดรับแล้ว", "V ถึงจุดรับ 2 แล้ว", "", "", "", "V ถึงจุดรับ 2 แล้ว"]); },
  "เป้าขายและจุดตัดขาดทุน"() { assert.deepEqual(run({ sell: 120, stop: 80 }, [121, 100, 79]), ["V ถึงเป้าขายแล้ว", "", "V หลุดจุดตัดขาดทุน"]); },
  "ตลาดปิดไม่เตือน และไม่ลืมที่เตือนไปแล้ว"() { const s = { V: { tag: "ถึงจุดรับ", lv: 100 } }, r = check(d({ buy: 100 }), q(99, now - 36e5), s, now); assert.equal(r.notes.length, 0); assert.deepEqual(r.state, s); assert.equal(check(d({ buy: 100 }), q(99, now - 36e5), {}, now).notes.length, 0); },
  "กดรับทราบในแอปแล้วไม่เตือน เปลี่ยนจุดรับแล้วเตือนใหม่"() { assert.deepEqual(run({ buy: 100 }, [99], { settings: { ack: { V: "ถึงจุดรับ" } } }), [""]); assert.equal(check(d({ buy: 98 }), q(97), { V: { tag: "ถึงจุดรับ", lv: 100 } }, now).notes.length, 1); },
  "ปันผล: เฉพาะที่ถือก่อน XD และเตือนครั้งเดียว"() {
    const D = { V: [["2026-12-28", 0.78]] }, r = dividends(d({}), D, [], "2026-12-29"); assert.match(r.notes[0].body, /\$1\.33/); assert.equal(dividends(d({}), D, r.sent, "2026-12-30").notes.length, 0);
    const late = d({}); late.lots[0].date = "2026-12-28"; assert.equal(dividends(late, D, [], "2026-12-29").notes.length, 0);
    const tiny = d({}); tiny.lots[0].qty = 0.0065; assert.equal(dividends(tiny, D, [], "2026-12-29").notes.length, 0);
  },
  async "เข้ารหัสตรงกับตัวอย่างใน RFC 8291"() {
    const pub = un64("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"), jwk = { kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), ext: true }, C = { name: "ECDH", namedCurve: "P-256" };
    const keys = { publicKey: await crypto.subtle.importKey("jwk", jwk, C, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, C, true, ["deriveBits"]) };
    const out = await encrypt("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { keys, salt: un64("DGv6ra1nlYgDCS1FRnbzlw") });
    assert.equal(b64u(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  },
  async "ลายเซ็น VAPID ตรวจผ่าน"() { const v = await newVapid(), h = await vapidHeader("https://web.push.apple.com/abc", v, "https://x.test", now), t = h.match(/t=([^,]+)/)[1], [a, b, s] = t.split("."); assert.equal(JSON.parse(Buffer.from(b, "base64url")).aud, "https://web.push.apple.com"); const k = await crypto.subtle.importKey("raw", un64(v.pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, un64(s), new TextEncoder().encode(a + "." + b))); },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) try { await f(); console.log("ผ่าน  " + n); } catch (e) { bad++; console.log("ไม่ผ่าน  " + n + "\n   " + e.message); }
process.exit(bad ? 1 : 0);
