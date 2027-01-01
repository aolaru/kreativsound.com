const CACHE_NAME = "preset-mutator-pro-shell-v25";
const CACHE_PREFIX = "preset-mutator-pro-shell-";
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
  "./pro-variation-controls.js",
  "./pro-batch.js",
  "./pro-studio.js",
  "./engine/sound-direction.js",
  "./engine/variation-controls.js",
  "/preset-mutator-url.js?v=20261101",
  "./mutate/styles.css",
  "./vendor/jszip.min.js",
  "./assets/seeds/vital/velvet-ruins/KS%20Ash%20Bell%20Ritual.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Black%20Tonnage.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Burial%20Bloom.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Crypt%20Foundation.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Fracture%20Bloom.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Haze%20Reliquary.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Hollow%20Bellframe.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Monolith%20Haze.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Mourning%20Engine.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Ritual%20Ivory.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Ruin%20Sleep.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Sable%20Dulcimer.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Sepulcher%20Glass.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Shard%20Procession.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Shard%20Relay.vital",
  "./assets/seeds/vital/velvet-ruins/KS%20Worn%20Subharmonic.vital",
  "./engine/audio-analysis.js",
  "./upgrade.js",
  "./index.html",
  "./changelog/index.html",
  "./styles.css",
  "./app.js?v=workspace-1",
  "./preset-mutator-knob.js",
  "./scratch/index.html",
  "./scratch/styles.css",
  "./scratch/app.js",
  "./mutate/index.html",
  "./mutate/app.js?v=workspace-1",
  "./audio/index.html",
  "./audio/app.js?v=workspace-1",
  "./engine/common.js",
  "./engine/license.js",
  "./engine/offline-license.js",
  "./engine/scratch-engine.js",
  "./engine/audio-engine.js",
  "./engine/preset-mutate-engine.js",
  "./engine/vital-export.js",
  "./engine/serum2-format.js",
  "./engine/serum2-export.js",
  "./engine/pigments-format.js",
  "./engine/pigments-export.js",
  "./engine/velvet-template-library.js",
  "./assets/seeds/vital/raw/KS%20Dread%20Lantern.vital",
  "./assets/seeds/vital/raw/KS%20Frozen%20Hollow.vital",
  "./assets/seeds/vital/raw/KS%20Iron%20Wake.vital",
  "./assets/seeds/vital/raw/KS%20Shadow%20Archive.vital",
  "./assets/seeds/serum2/raw/KS%20Serum%202%20Base.SerumPreset",
  "./assets/seeds/pigments/raw/KS%20Pigments%20Base.pgtpreset",
  "./vendor/cbor-x.min.js",
  "./vendor/spark-md5.min.js",
  "./vendor/zstd.js",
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
