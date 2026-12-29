// สร้าง site/index.html (หน้าเว็บที่ deploy จริง) จาก portfolio.html (ซอร์สหลัก)
// ใช้: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";

const [head, body] = readFileSync("portfolio.html", "utf8").split("<!--/head-->");
if (!body) throw new Error("portfolio.html ต้องมีบรรทัด <!--/head-->");

const doc = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Kopikabu นั่งจิบกาแฟดูหุ้น สมุดบันทึกพอร์ตหุ้น US ส่วนตัว">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#DDE7E1" media="(prefers-color-scheme:light)">
<meta name="theme-color" content="#101714" media="(prefers-color-scheme:dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Kopikabu">
<meta name="mobile-web-app-capable" content="yes">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
${head.trim()}
</head>
<body>
${body.trim()}
<script>
if("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function(){});
</script>
</body>
</html>`;

writeFileSync("site/index.html", doc);
console.log("site/index.html:", Buffer.byteLength(doc), "bytes");
