var C = "kopikabu-v4";
self.addEventListener("install", function(){ self.skipWaiting(); });
self.addEventListener("activate", function(e){ 
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k !== C; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
 });
self.addEventListener("fetch", function(e){
  var r = e.request;
  if (r.method !== "GET") return;
  var u = new URL(r.url);
  if (u.pathname.indexOf("/api/") === 0) return;   // ราคาสด ห้ามแคช
  if (u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(r).then(function(res){
      if (res && res.ok) { var cp = res.clone(); caches.open(C).then(function(c){ c.put(r, cp); }); }
      return res;
    }).catch(function(){
      return caches.match(r).then(function(m){ return m || Response.error(); });
    })
  );
});
/* แจ้งเตือน: ข้อความเข้ารหัสมาจาก supabase/functions/alerts */
self.addEventListener("push", function(e){
  var d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || "Kopikabu", {
    body: d.body || "", tag: d.tag || "kopikabu", renotify: true, icon: "/icon-512.png", badge: "/icon-180.png", data: { url: d.url || "/" }
  }));
});
self.addEventListener("notificationclick", function(e){
  e.notification.close();
  var u = new URL((e.notification.data || {}).url || "/", self.location.origin);
  if (u.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function(cs){
    if (!cs.length) return self.clients.openWindow(u.href);
    return cs[0].focus().then(function(c){ c.postMessage({ go: u.hash.slice(1) }); });
  }));
});
