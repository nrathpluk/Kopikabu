// ส่ง Web Push ด้วย WebCrypto ล้วน (RFC 8291 เข้ารหัสข้อความ + RFC 8292 VAPID)
const enc = new TextEncoder();
export const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const P256 = { name: "ECDH", namedCurve: "P-256" };

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

// test = { salt, keys } ใช้ตรวจกับค่ามาตรฐานเท่านั้น
export async function encrypt(text, p256dh, auth, test) {
  const ua = un64(p256dh), keys = test ? test.keys : await crypto.subtle.generateKey(P256, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey)), salt = test ? test.salt : crypto.getRandomValues(new Uint8Array(16));
  const peer = await crypto.subtle.importKey("raw", ua, P256, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, keys.privateKey, 256));
  const ikm = await hkdf(un64(auth), shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body);
}

export async function newVapid() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { pub: b64u(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}

export async function vapidHeader(endpoint, vapid, subject, now = Date.now()) {
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const t = part({ typ: "JWT", alg: "ES256" }) + "." + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 43200, sub: subject });
  const k = await crypto.subtle.importKey("jwk", vapid.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return `vapid t=${t}.${b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(t)))}, k=${vapid.pub}`;
}

// คืนสถานะ HTTP  404/410 = เครื่องนั้นปิดแจ้งเตือนแล้ว
export async function push(sub, message, vapid, subject) {
  const r = await fetch(sub.endpoint, {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { authorization: await vapidHeader(sub.endpoint, vapid, subject), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "14400", urgency: "high" },
    body: await encrypt(JSON.stringify(message), sub.p256dh, sub.auth),
  });
  await r.body?.cancel();
  return r.status;
}
