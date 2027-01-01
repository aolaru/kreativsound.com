const CACHE_NAME = "preset-mutator-shell-v29";
const CACHE_PREFIX = "preset-mutator-shell-";
const SHELL_ASSETS = [
  "/preset-workspace.js",
  "/preset-upgrade.js",
  "/preset-engine/audio-analysis.js",
  "/preset-engine/recipe.js",
  "/preset-waveform.js",
  "/preset-engine/character.js",
  "/preset-workspace.css",
  "/preset-engine/generated.js",
  "/preset-engine/vital.js",
  "/preset-engine/mutation.js",
  "/preset-engine/native-variation.js",
  "/preset-engine/serum.js",
  "/preset-engine/pigments.js",
  "/preset-engine/surge-format.js",
  "/preset-engine/surge-scratch.js",
  "/mutator-suite.css?v=1",
  "/mutator-suite.js?v=1",
  "/kreativ-sound-logo-128.svg",
  "/preset-mutator-diagnostics.js",
  "/preset-mutator-diagnostic-core.js?v=surge-xt",
  "/preset-mutator-diagnostics.css",
  "/vendor/jszip.min.js",
  "/preset-mutator-url.js?v=20261101",
  "./engine/audio-analysis.js",
  "./upgrade.js",
  "./",
  "./index.html",
  "./styles.css",
  "./app.js?v=workspace-1",
  "./preset-mutator-knob.js",
  "./variation-settings.js?v=2",
  "./variation-settings.js?v=1",
  "./variation-settings.css?v=1",
  "./variation-settings.css?v=2",
  "./scratch/",
  "./scratch/index.html",
  "./scratch/styles.css",
  "./scratch/app.js",
  "./mutate/",
  "./mutate/index.html",
  "./mutate/styles.css",
  "./mutate/app.js?v=workspace-1",
  "./audio/",
  "./audio/index.html",
  "./audio/app.js?v=workspace-1",
  "./changelog/",
  "./changelog/index.html",
  "./engine/common.js",
  "./engine/scratch-engine.js",
  "./engine/audio-engine.js",
  "./engine/preset-mutate-engine.js",
  "./engine/focused-mutation.js",
  "./engine/serum2-format.js",
  "./engine/serum2-export.js",
  "./engine/pigments-format.js",
  "./engine/pigments-export.js",
  "./engine/vital-export.js",
  "./vendor/cbor-x.min.js",
  "./vendor/spark-md5.min.js",
  "./vendor/zstd.js",
  "./assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset",
  "./assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset",
  "./assets/seeds/vital/raw/KS%20Dread%20Lantern.vital",
  "./assets/seeds/vital/raw/KS%20Frozen%20Hollow.vital",
  "./assets/seeds/vital/raw/KS%20Iron%20Wake.vital",
  "./assets/seeds/vital/raw/KS%20Shadow%20Archive.vital",
  "./manifest.webmanifest",
  "./preset-mutator-mark.svg",
];

async function matchCached(request) {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(request);
}

async function cacheShellAssets(cache) {
  await Promise.allSettled(
    SHELL_ASSETS.map(async (asset) => {
      const response = await fetch(asset, { cache: "reload" });
      if (response.ok) {
        await cache.put(asset, response);
      }
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cacheShellAssets(cache)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  const shouldPreferNetwork =
    request.mode === "navigate" ||
    ["document", "script", "style"].includes(request.destination);

  if (shouldPreferNetwork) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response.ok && request.mode === "navigate") {
            return matchCached("./index.html").then((cached) => cached || response);
          }

          if (!response.ok || response.type === "opaque") {
            return response;
          }

          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          return response;
        })
        .catch(() =>
          matchCached(request).then((cached) => {
            if (cached) {
              return cached;
            }
            if (request.mode === "navigate") {
              return matchCached("./index.html").then((fallback) => fallback || Response.error());
            }
            return Response.error();
          }),
        ),
    );
    return;
  }

  event.respondWith(
    matchCached(request).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(request)
        .then((response) => {
          if (!response.ok || response.type === "opaque") {
            return response;
          }

          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
          return response;
        })
        .catch(() => Response.error());
    }),
  );
});
