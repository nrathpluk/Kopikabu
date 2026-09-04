// สร้าง index-full.html (เอกสารเต็มสำหรับ deploy) จาก portfolio.html (ซอร์สหลัก)
// ใช้: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const body = readFileSync("portfolio.html", "utf8");

// ฝังโลโก้เดียวกับที่เว็บใช้เป็น favicon (data URI) ไฟล์จึงเปิดเดี่ยวๆ ได้
const iconUri = "data:image/svg+xml," + encodeURIComponent(
  readFileSync("site/icon.svg", "utf8").replace(/\n\s*/g, " ").trim()
);

const doc = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Kopikabu — นั่งจิบกาแฟดูหุ้น บันทึกต้นทุน กำไร/ขาดทุน ปันผล และจุดรับ">
<meta name="theme-color" content="#EDEFF3">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Kopikabu">
<link rel="icon" href="${iconUri}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${iconUri}">
<style>body{margin:0;font:14px system-ui;background:#EDEFF3}img{max-width:100%}[hidden]{display:none!important}
@media (prefers-color-scheme:dark){body{background:#12151A}}</style>
</head>
<body>
${body}
</body>
</html>`;

writeFileSync("index-full.html", doc);
console.log("index-full.html:", Buffer.byteLength(doc), "bytes");
