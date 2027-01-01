import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const publicDir = path.join(rootDir, "public");
const presetMutatorSourceDir = path.join(rootDir, "apps/preset-mutator/public");
const presetMutatorPublicDir = path.join(publicDir, "preset-mutator");
const presetMutatorVendorDir = path.join(presetMutatorPublicDir, "vendor");
const presetMutatorProSourceDir = path.join(rootDir, "apps/preset-mutator-pro/public");
const presetMutatorProPublicDir = path.join(publicDir, "preset-mutator-pro");
const presetMutatorProVendorDir = path.join(presetMutatorProPublicDir, "vendor");
const presetMutatorLegacyPublicDir = path.join(publicDir, "apps/preset-mutator");
const presetMutatorLegacyUiDir = path.join(presetMutatorLegacyPublicDir, "ui");
const waveMutatorSourceDir = path.join(rootDir, "apps/wave-mutator/public");
const waveMutatorPublicDir = path.join(publicDir, "tools/wave-mutator");
const waveMutatorProSourceDir = path.join(rootDir, "apps/wave-mutator-pro/public");
const waveMutatorProPublicDir = path.join(publicDir, "tools/wave-mutator-pro");
const patternMutatorSourceDir = path.join(rootDir, "apps/pattern-mutator/public");
const patternMutatorPublicDir = path.join(publicDir, "tools/pattern-mutator");

const requiredPublicEntries = [
  "favicon.svg",
  "favicon.ico",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "apple-touch-icon.png",
  "logo-128.svg",
  "kreativ-sound-logo-128.svg",
  "kreativ-sound-wordmark.svg",
  "kreativ-sound-product-badge.svg",
  "site.webmanifest",
  "og-image.svg",
  "site.js",
  "share.js",
  "robots.txt",
  "CNAME",
  "assets",
  "apps",
  "preset-mutator",
  "preset-mutator-pro"
];

const generatedFiles = ["sitemap.xml"];

if (!fs.existsSync(publicDir)) {
  throw new Error("Missing public/ directory. Static site assets should be committed under public/.");
}

if (!fs.existsSync(presetMutatorSourceDir)) {
  throw new Error("Missing apps/preset-mutator/public. Preset Mutator source must be available before syncing public assets.");
}

if (!fs.existsSync(presetMutatorProSourceDir)) {
  throw new Error("Missing apps/preset-mutator-pro/public. Preset Mutator Pro source must be available before syncing public assets.");
}

if (!fs.existsSync(waveMutatorSourceDir)) {
  throw new Error("Missing apps/wave-mutator/public. Wave Mutator Free source must be available before syncing public assets.");
}

if (!fs.existsSync(waveMutatorProSourceDir)) {
  throw new Error("Missing apps/wave-mutator-pro/public. Wave Mutator Pro source must be available before syncing public assets.");
}

if (!fs.existsSync(patternMutatorSourceDir)) {
  throw new Error("Missing apps/pattern-mutator/public. Pattern Mutator Free source must be available before syncing public assets.");
}

function redirectPage(target, message) {
  const canonical = `https://kreativsound.com${target}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Preset Mutator Free moved</title>
    <meta name="description" content="This old Preset Mutator Free URL has moved to the canonical Kreativ Sound tool page." />
    <meta name="robots" content="noindex, follow" />
    <link rel="canonical" href="${canonical}" />
    <meta http-equiv="refresh" content="0; url=${target}" />
    <script>
      window.location.replace(${JSON.stringify(target)});
    </script>
  </head>
  <body>
    <main>
      <h1>Preset Mutator Free moved</h1>
      <p>${message}</p>
      <p><a href="${target}">Open Preset Mutator Free</a></p>
    </main>
  </body>
</html>
`;
}

function writeRedirect(relativePath, target, message) {
  const filePath = path.join(presetMutatorLegacyUiDir, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, redirectPage(target, message));
}

function writeLegacyServiceWorker() {
  const serviceWorker = `function targetFor(pathname) {
  if (pathname.startsWith("/apps/preset-mutator/ui/audio")) {
    return "/preset-mutator/audio/";
  }
  if (pathname.startsWith("/apps/preset-mutator/ui/mutate")) {
    return "/preset-mutator/mutate/";
  }
  if (pathname.startsWith("/apps/preset-mutator/ui/scratch")) {
    return "/preset-mutator/scratch/";
  }
  return "/preset-mutator/";
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.registration.unregister().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith("/service-worker.js")) {
    return;
  }

  if (url.pathname.startsWith("/apps/preset-mutator/ui")) {
    event.respondWith(Response.redirect(targetFor(url.pathname), 301));
  }
});
`;
  fs.writeFileSync(path.join(presetMutatorLegacyUiDir, "service-worker.js"), serviceWorker);
}

function writeLegacyPresetMutatorRedirects() {
  fs.rmSync(presetMutatorLegacyPublicDir, { recursive: true, force: true });
  writeRedirect("index.html", "/preset-mutator/", "The old app path now redirects to the canonical Preset Mutator Free URL.");
  writeRedirect("scratch/index.html", "/preset-mutator/scratch/", "The old From Scratch path now redirects to the canonical Preset Mutator Free URL.");
  writeRedirect("mutate/index.html", "/preset-mutator/mutate/", "The old Mutate Preset path now redirects to the canonical Preset Mutator Free URL.");
  writeRedirect("audio/index.html", "/preset-mutator/audio/", "The old Audio to Preset path now redirects to the canonical Preset Mutator Free URL.");
  writeLegacyServiceWorker();
}

// Shared, edition-independent parameter conversions and mutation rules.
fs.cpSync(path.join(rootDir, "apps/preset-engine"), path.join(publicDir, "preset-engine"), { recursive: true });

fs.rmSync(presetMutatorPublicDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(presetMutatorPublicDir), { recursive: true });
fs.cpSync(presetMutatorSourceDir, presetMutatorPublicDir, { recursive: true });
fs.mkdirSync(presetMutatorVendorDir, { recursive: true });
fs.copyFileSync(
  path.join(rootDir, "node_modules/cbor-x/dist/index.min.js"),
  path.join(presetMutatorVendorDir, "cbor-x.min.js")
);
fs.copyFileSync(
  path.join(rootDir, "node_modules/spark-md5/spark-md5.min.js"),
  path.join(presetMutatorVendorDir, "spark-md5.min.js")
);
fs.copyFileSync(
  path.join(rootDir, "node_modules/@hpcc-js/wasm-zstd/dist/index.js"),
  path.join(presetMutatorVendorDir, "zstd.js")
);
fs.mkdirSync(path.join(presetMutatorPublicDir, "scratch"), { recursive: true });
fs.copyFileSync(
  path.join(presetMutatorSourceDir, "index.html"),
  path.join(presetMutatorPublicDir, "scratch/index.html")
);

fs.rmSync(presetMutatorProPublicDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(presetMutatorProPublicDir), { recursive: true });
fs.cpSync(presetMutatorProSourceDir, presetMutatorProPublicDir, { recursive: true });
fs.mkdirSync(presetMutatorProVendorDir, { recursive: true });
fs.copyFileSync(
  path.join(rootDir, "node_modules/cbor-x/dist/index.min.js"),
  path.join(presetMutatorProVendorDir, "cbor-x.min.js")
);
fs.copyFileSync(
  path.join(rootDir, "node_modules/spark-md5/spark-md5.min.js"),
  path.join(presetMutatorProVendorDir, "spark-md5.min.js")
);
fs.copyFileSync(
  path.join(rootDir, "node_modules/@hpcc-js/wasm-zstd/dist/index.js"),
  path.join(presetMutatorProVendorDir, "zstd.js")
);
fs.mkdirSync(path.join(presetMutatorProPublicDir, "scratch"), { recursive: true });
fs.copyFileSync(
  path.join(presetMutatorProSourceDir, "index.html"),
  path.join(presetMutatorProPublicDir, "scratch/index.html")
);
// The browser caches each ES module independently. Stamp the complete import
// graph, entry pages and offline shell together so an upgrade cannot combine
// a new workspace with the previous batch/settings API or engine.
function versionPresetWorkspace(directory) {
  const modules = fs.readdirSync(directory).filter(name => name.endsWith(".js") && name !== "service-worker.js");
  const files = [
    ...modules, "audio/app.js", "mutate/app.js", "scratch/app.js",
    ...fs.readdirSync(path.join(directory, "engine")).filter(name => name.endsWith(".js")).map(name => "engine/" + name),
    "styles.css", "scratch/styles.css", "mutate/styles.css",
    "index.html", "scratch/index.html", "mutate/index.html", "audio/index.html", "service-worker.js",
  ];
  const shared = [
    "preset-upgrade.js", "preset-engine/recipe.js", "preset-engine/audio-analysis.js",
    "preset-workspace.js", "preset-workspace.css", "preset-waveform.js", "mutator-suite.js",
    "preset-mutator-diagnostics.js", "preset-mutator-diagnostic-core.js",
    "preset-engine/native-variation.js", "preset-engine/serum.js", "preset-engine/pigments.js",
    "preset-engine/character.js", "preset-engine/generated.js", "preset-engine/vital.js", "preset-engine/mutation.js",
    "preset-engine/surge-format.js", "preset-engine/surge-scratch.js",
  ];
  const targets = new Set([
    ...files.map(name => path.join(directory, name)),
    ...shared.map(name => path.join(publicDir, name)),
  ]);
  const hash = createHash("sha256");
  for (const file of [...targets].sort()) {
    hash.update(path.relative(publicDir, file)).update("\0").update(fs.readFileSync(file));
  }
  const version = hash.digest("hex").slice(0, 12);
  for (const name of files) {
    if (name.endsWith(".css")) continue;
    const file = path.join(directory, name);
    const source = fs.readFileSync(file, "utf8");
    const base = "https://local.invalid/" + path.relative(publicDir, file).split(path.sep).join("/");
    // Match local file references only. The worker registration URL must
    // remain stable so existing installations can discover updates.
    let output = source.replace(/(["'])([./][^"'\s?#]+\.(?:js|css))(?:\?v=[\w.-]+)?\1/g,
      (match, quote, url) => {
        // Resolve like a browser, including ../ imports that hit the URL root.
        const target = path.join(publicDir, new URL(url, base).pathname);
        // The shared diagnostics module imports this URL with its own version.
        // Cache that exact URL so the module graph can load offline.
        if (url === "/preset-mutator-diagnostic-core.js") return match;
        if (!targets.has(target) || url.endsWith("/service-worker.js")) return match;
        return quote + url + "?v=" + version + quote;
      });
    if (name === "service-worker.js") {
      output = output.replace(/const CACHE_NAME = "([^"]+)";/, 'const CACHE_NAME = "$1-' + version + '";');
    }
    fs.writeFileSync(file, output);
  }
}

versionPresetWorkspace(presetMutatorPublicDir);
versionPresetWorkspace(presetMutatorProPublicDir);
writeLegacyPresetMutatorRedirects();

fs.rmSync(waveMutatorPublicDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(waveMutatorPublicDir), { recursive: true });
fs.cpSync(waveMutatorSourceDir, waveMutatorPublicDir, { recursive: true });

fs.rmSync(waveMutatorProPublicDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(waveMutatorProPublicDir), { recursive: true });
fs.cpSync(waveMutatorProSourceDir, waveMutatorProPublicDir, { recursive: true });

fs.rmSync(patternMutatorPublicDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(patternMutatorPublicDir), { recursive: true });
fs.cpSync(patternMutatorSourceDir, patternMutatorPublicDir, { recursive: true });

const missing = requiredPublicEntries.filter((entry) => !fs.existsSync(path.join(publicDir, entry)));
if (missing.length) {
  throw new Error(`Missing public assets: ${missing.join(", ")}`);
}

for (const filePath of generatedFiles) {
  const sourcePath = path.join(rootDir, filePath);
  if (!fs.existsSync(sourcePath)) {
    continue;
  }
  fs.copyFileSync(sourcePath, path.join(publicDir, filePath));
}
