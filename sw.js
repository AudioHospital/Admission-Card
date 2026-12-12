/* Network-first with cache fallback: updates reach people on the next open, and it still works offline. */
var CACHE = "ah-card-v2";
var FILES = ["./", "index.html", "style.css", "app.js", "analysis.js", "worker.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-maskable.png", "shot-narrow.png", "shot-wide.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.map(function (f) {
      return c.add(new Request(f, { cache: "reload" })).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("ah-card-") === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    var cached = function () {
      return cache.match(req, { ignoreSearch: true }).then(function (r) {
        return r || (req.mode === "navigate" ? cache.match("index.html") : undefined);
      });
    };
    var net = fetch(req).then(function (res) {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    });
    /* on a bad connection, fall back to the cached copy after 3 seconds */
    var slow = new Promise(function (resolve) {
      setTimeout(function () { cached().then(function (r) { if (r) resolve(r); }); }, 3000);
    });
    return Promise.race([net, slow]).catch(function () {
      return cached().then(function (r) { return r || Response.error(); });
    });
  }));
});
