const CACHE_NAME = "cadence-static-v21";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/app.js",
  "./js/store.js",
  "./js/topic-service.js",
  "./js/image-service.js",
  "./js/audio-engine.js",
  "./js/gemini-live.js",
  "./js/coach-copilot.js",
  "./js/learning-cards.js",
  "./js/pcm-worklet.js",
  "./js/personas.js",
  "./js/dictation-corpus.js",
  "./js/dictation-service.js",
  "./js/dictation-view.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./images/personas/cadence-avatar.jpg",
  "./images/personas/cadence-bg.jpg",
  "./images/personas/hermione-avatar.jpg",
  "./images/personas/hermione-bg.jpg",
  "./images/personas/elon-avatar.jpg",
  "./images/personas/elon-bg.jpg",
  "./images/phrases/slow-morning-tea.jpg",
  "./images/phrases/recharge-battery.jpg",
  "./images/phrases/cafe-chat.jpg",
  "./images/phrases/work-compass.jpg",
  "./images/phrases/team-same-page.jpg",
  "./images/phrases/window-opportunity.jpg",
  "./images/phrases/scenic-detour.jpg",
  "./images/phrases/train-window.jpg",
  "./images/phrases/luggage-map.jpg",
  "./images/phrases/balance-scales.jpg",
  "./images/phrases/quiet-reflection.jpg",
  "./images/phrases/light-bulb-book.jpg",
  "./images/phrases/weight-lifted.jpg",
  "./images/phrases/bittersweet-sunset.jpg",
];
const OFFLINE_URL = new URL("./index.html", self.location.href).toString();

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((asset) => new URL(asset, self.location.href).toString())))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("cadence-static-") && name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(OFFLINE_URL, response.clone()));
          return response;
        })
        .catch(() => caches.match(OFFLINE_URL)),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && ["style", "script", "image", "manifest", "audioworklet"].includes(request.destination)) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
