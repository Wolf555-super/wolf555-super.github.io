var CACHE = "homechat-shell-v11";
var SHELL = "/homechat/index.html";
var PRECACHE = ["/homechat/index.html", "/homechat/style.css", "/homechat/app.js"];

self.addEventListener("push", function (e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = {}; }
  e.waitUntil((async function () {
    try {
      var cls = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (var i = 0; i < cls.length; i++) {
        if (cls[i].visibilityState === "visible" && cls[i].focused) return;
      }
    } catch (err) {}
    var title = data.title || "HomeChat";
    var opts = {
      body: data.body || "Новое сообщение",
      tag: data.tag || "hc",
      icon: "/homechat/icon-192.png",
      badge: "/homechat/icon-192.png",
      data: { chat: data.chat || "" }
    };
    try { await self.registration.showNotification(title, opts); } catch (err) {}
  })());
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var tag = e.notification.tag || "";
  var cid = (e.notification.data && e.notification.data.chat) ||
            (tag.indexOf("hc-") === 0 && tag !== "hc-test" ? tag.slice(3) : "");
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if ("focus" in c) {
          if (cid && c.postMessage) {
            try { c.postMessage({ type: "open-chat", chat: cid }); } catch (err) {}
          }
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow("/");
    })
  );
});

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (u) {
        return fetch(u, { cache: "no-store" }).then(function (r) {
          if (r && r.ok) return c.put(u, r);
        }).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var p = url.pathname;
  if (p.indexOf("/api/") === 0 || p.indexOf("/media/") === 0 ||
      p.indexOf("/status/") === 0 || p.indexOf("/screen/") === 0) return;
  var isNav = req.mode === "navigate";
  if (!isNav && PRECACHE.indexOf(p) < 0 && p !== "/") return;
  e.respondWith((async function () {
    try {
      var resp = await fetch(req);
      if (!resp || resp.status >= 500) throw new Error("bad " + (resp ? resp.status : 0));
      if (resp.ok && PRECACHE.indexOf(p) >= 0) {
        var check = resp.clone();
        var copy = resp.clone();
        check.text().then(function (t) {
          if (t.indexOf("loca.lt") < 0 && t.indexOf("localtunnel") < 0 &&
              t.indexOf("Tunnel Password") < 0 && t.indexOf("serveousercontent") < 0) {
            return caches.open(CACHE).then(function (c) { return c.put(p, copy); });
          }
        }).catch(function () {});
      }
      return resp;
    } catch (err) {
      if (isNav) {
        var cached = await caches.match(SHELL);
        if (cached) return cached;
      }
      return new Response(
        "<!DOCTYPE html><meta charset=\"utf-8\"><title>HomeChat</title>" +
        "<p style=\"font-family:-apple-system,Arial,sans-serif;padding:24px;line-height:1.5\">" +
        "Сервер временно недоступен. Обновите страницу через минуту.</p>",
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
  })());
});
