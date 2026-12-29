// เรียกจาก pg_cron ในฐานข้อมูลเท่านั้น ต้องมี secret ที่ฐานข้อมูลสร้างเอง (ไม่อยู่ใน repo)
import { check, dividends, symbols } from "./logic.js";
import { newVapid, push } from "./webpush.js";

const SITE = "https://stock-cost-book.vercel.app";
const DB = "https://ssrfxqpdkmjvxoebmgzi.supabase.co", PUBLIC_KEY = "sb_publishable_bkE2mK3Ljaawju-3bVYQRg_M7KFuvfN";

async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${DB}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: PUBLIC_KEY, "content-type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`${fn} ${r.status}`);
  return r.status === 204 ? null : await r.json();
}
const get = async (path: string) => { const r = await fetch(SITE + path, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status}`); return r.json(); };

Deno.serve(async (req: Request) => {
  let b: { secret?: string; kind?: string };
  try { b = await req.json(); } catch { return new Response("bad", { status: 400 }); }
  if (typeof b.secret !== "string" || b.secret.length < 40) return new Response("no", { status: 401 });
  let c;
  try { c = await rpc("alerts_load", { p_secret: b.secret }); } catch { return new Response("no", { status: 401 }); }

  const out: Record<string, unknown> = {}, state = c.state || {};
  let notes: { title: string; body: string; tag: string; url: string }[] = [], note = "ok";
  if (!c.vapid) out.vapid = c.vapid = await newVapid();
  try {
    if (b.kind === "test") notes = [{ title: "Kopikabu", body: "แจ้งเตือนใช้ได้แล้ว จะเด้งแบบนี้เมื่อหุ้นถึงจุดที่ตั้งไว้", tag: "test", url: "/" }];
    else if (c.subs.length) {
      const list = symbols(c.data), ask = b.kind === "daily" ? list : list.filter((s: string) => (c.data.targets || {})[s]);
      if (ask.length && b.kind === "check") {
        const r = check(c.data, (await get("/api/quote?symbols=" + encodeURIComponent(ask.join(",")))).quotes || {}, state.levels || {});
        notes = r.notes; out.state = { ...state, levels: r.state };
      }
      if (ask.length && b.kind === "daily") {
        const r = dividends(c.data, (await get("/api/history?symbols=" + encodeURIComponent(ask.join(",")))).divs || {}, state.divs || [], new Date().toISOString().slice(0, 10));
        notes = r.notes; out.state = { ...state, divs: r.sent };
      }
    }
  } catch (e) { note = String((e as Error).message || e); }

  const gone: string[] = [], codes: number[] = [];
  for (const n of notes) await Promise.all(c.subs.map(async (s: { endpoint: string }) => {
    if (gone.includes(s.endpoint)) return;
    try { const st = await push(s, n, c.vapid, SITE); codes.push(st); if (st === 404 || st === 410) gone.push(s.endpoint); } catch { codes.push(0); }
  }));
  // ส่งไม่ถึงสักเครื่อง = ยังไม่นับว่าเตือนแล้ว รอบหน้าลองใหม่
  if (notes.length && codes.length && !codes.some((x) => x >= 200 && x < 300)) { delete out.state; note = "push " + codes.join(","); }
  await rpc("alerts_save", { p_secret: b.secret, p_out: { ...out, gone, note: `${b.kind} ${note} ส่ง ${notes.length}` } });
  return Response.json({ sent: notes.length, codes, note });
});
