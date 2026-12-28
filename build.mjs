// สร้าง site/index.html (หน้าเว็บที่ deploy จริง) จาก portfolio.html (ซอร์สหลัก)
// ใช้: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const body = readFileSync("portfolio.html", "utf8");

const doc = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Kopikabu — นั่งจิบกาแฟดูหุ้น บันทึกต้นทุน กำไร/ขาดทุน ปันผล และจุดรับ">
<meta name="theme-color" content="#EDEFF3">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Kopikabu">
<meta name="mobile-web-app-capable" content="yes">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon.svg">
<style>body{margin:0;font:14px system-ui;background:#EDEFF3}img{max-width:100%}[hidden]{display:none!important}
@media (prefers-color-scheme:dark){body{background:#12151A}}</style>
</head>
<body>
${body}
<script>
try{ localStorage.removeItem("scb-app-cache"); }catch(e){}   // แคชของหน้าโหลดแบบเก่า
if("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function(){});
</script>
</body>
</html>`;

writeFileSync("site/index.html", doc);
console.log("site/index.html:", Buffer.byteLength(doc), "bytes");
