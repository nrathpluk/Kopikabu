// สร้าง index-full.html (เอกสารเต็มสำหรับ deploy) จาก portfolio.html (ซอร์สหลัก)
// ใช้: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const body = readFileSync("portfolio.html", "utf8");

const doc = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="สมุดบันทึกต้นทุนหุ้นส่วนตัว — ต้นทุนเฉลี่ย กำไร/ขาดทุน ปันผล และจุดรับ">
<meta name="theme-color" content="#EDEFF3">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="สมุดหุ้น">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 100 100%27%3E%3Ctext y=%27.9em%27 font-size=%2790%27%3E📈%3C/text%3E%3C/svg%3E">
<style>body{margin:0;font:14px system-ui;background:#EDEFF3}img{max-width:100%}[hidden]{display:none!important}
@media (prefers-color-scheme:dark){body{background:#12151A}}</style>
</head>
<body>
${body}
</body>
</html>`;

writeFileSync("index-full.html", doc);
console.log("index-full.html:", Buffer.byteLength(doc), "bytes");
