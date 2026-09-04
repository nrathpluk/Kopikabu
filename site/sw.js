var C = "scb-v1";
self.addEventListener("install", function(){ self.skipWaiting(); });
self.addEventListener("activate", function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function(e){
  var r = e.request;
  if (r.method !== "GET") return;
  var u = new URL(r.url);
  if (u.pathname.indexOf("/api/") === 0) return;   // ราคาสด ห้ามแคช
  var mine = u.origin === self.location.origin ||
             u.href.indexOf("/storage/v1/object/public/app/") > -1;
  if (!mine) return;
  e.respondWith(
    fetch(r).then(function(res){
      if (res && res.ok) { var cp = res.clone(); caches.open(C).then(function(c){ c.put(r, cp); }); }
      return res;
    }).catch(function(){
      return caches.match(r).then(function(m){ return m || Response.error(); });
    })
  );
});
