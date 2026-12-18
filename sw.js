// Steward's static shell is cached for fast, offline home-screen launches.
// Cloud personal data is stored separately by Steward/Firebase, never by this worker.
// v37 adds on-device Read Aloud and device-local reader appearance controls.
// EPUB structure-based automatic plans refresh cached reader code and work offline.
const CACHE_NAME = "steward-shell-v43";
const PRELOAD = [
  "./",
  "./index.html",
  "./release.json",
  "./release-info.js",
  "./install.js",
  "./manifest.webmanifest",
  "./cloud-vault.js",
  "./device-pair-crypto.js",
  "./device-pairing.js",
  "./vendor/qrcode.min.js",
  "./cloud-sync.js",
  "./privacy.js",
  "./shift-utils.js",
  "./reading-data.js",
  "./reading-plan.js",
  "./reading-schedule.js",
  "./worship.js",
  "./family-flow.js",
  "./public-family.js",
  "./public-family.css",
  "./worship.css",
  "./discipleship.css",
  "./discipleship-prayer.js",
  "./hymn-library.js",
  "./hymn-library.css",
  "./steward-simple.css",
  "./discipleship-hymns.js",
  "./discipleship-catechism.js",
  "./discipleship-confession.js",
  "./faith-guide-data.js",
  "./faith-guides.js",
  "./personal-study.js",
  "./discipleship-presence.js",
  "./books.js",
  "./books.css",
  "./epub-outline.js",
  "./reader-prep.js",
  "./local-reader.js",
  "./books-files.js",
  "./reader-neural.js",
  "./reader-neural-worker.js",
  "./reader-compact.js",
  "./reader-saved.js",
  "./book-drive-package.js",
  "./reader-drive.js",
  "./reader-saved-ui.js",
  "./reader-buffered.js",
  "./reader-audio.js",
  "./reader-tools.js",
  "./reader-tools.css",
  "./bible-reader.js",
  "./bible-reader.css",
  "./firebase-config.js",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/lbcf-1689.json",
  "./assets/baptist-catechism-1695.json",
  "./assets/bibles/manifest.json",
  "./assets/bibles/bsb-01.json",
  "./assets/bibles/bsb-02.json",
  "./assets/bibles/bsb-03.json",
  "./assets/bibles/bsb-04.json",
  "./assets/bibles/bsb-05.json",
  "./assets/bibles/bsb-06.json",
  "./assets/bibles/bsb-07.json",
  "./assets/bibles/bsb-08.json",
  "./assets/bibles/bsb-09.json",
  "./assets/bibles/bsb-10.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRELOAD))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name.startsWith("steward-shell-") && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  // A latest-version check must never be answered by an offline cache.
  if (url.pathname === new URL("./release.json", scope).pathname && url.searchParams.has("latest")) return;

  event.respondWith((async () => {
    // Optional voice runtime is immutable and separately downloaded, never preloaded.
    if(url.pathname.startsWith(new URL('./vendor/kokoro/',scope).pathname)){
      const voiceCache=await caches.open('steward-natural-voices-v1');
      const installed=await voiceCache.match(request);
      if(installed)return installed;
      return fetch(request);
    }
    const cache = await caches.open(CACHE_NAME);
    try {
      // Serve fresh code whenever the network is available; retain a backup.
      const response = await fetch(request);
      if (response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      // Never cache or return a fabricated Firestore/Google response.
      const cached = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
      if (cached) return cached;
      if (request.mode === "navigate") {
        return await cache.match("./index.html") || Response.error();
      }
      return Response.error();
    }
  })());
});
