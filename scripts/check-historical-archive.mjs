import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const data = JSON.parse(readFileSync(path.join(root, "src/data/historical-archive.json"), "utf8"));
const problems = [];
const seenIds = new Set();
const checkedAssets = new Set();
let previousDate = "";

function checkAsset(url, expectedBytes) {
  if (!url.startsWith("/assets/")) {
    problems.push(`Unexpected local asset URL: ${url}`);
    return;
  }
  const file = path.join(root, "public", url.slice(1));
  if (!existsSync(file) || !statSync(file).isFile()) {
    problems.push(`Missing archive asset: ${url}`);
    return;
  }
  if (expectedBytes != null && statSync(file).size !== expectedBytes) {
    problems.push(`Unexpected asset size: ${url}`);
  }
  if (url.startsWith("/assets/history/") && !checkedAssets.has(url)) {
    const expectedPrefix = path.basename(file).split(".")[0];
    const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
    if (!digest.startsWith(expectedPrefix)) problems.push(`Asset checksum mismatch: ${url}`);
  }
  checkedAssets.add(url);
}

for (const entry of data.entries) {
  if (seenIds.has(entry.id)) problems.push(`Duplicate entry: ${entry.id}`);
  seenIds.add(entry.id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || entry.date < previousDate) problems.push(`Invalid chronological order: ${entry.id}`);
  if (!entry.text.trim() || !entry.sources.length) problems.push(`Missing text or provenance: ${entry.id}`);
  previousDate = entry.date;
  for (const image of entry.images) checkAsset(image.url);
}

for (const item of data.sounds) {
  checkAsset(item.url, item.bytes);
  if (!/^https?:\/\//.test(item.source)) problems.push(`Missing sound provenance: ${item.name}`);
  if (item.type === "partial" && !/partial|truncated/i.test(item.note)) problems.push(`Partial package lacks a clear label: ${item.name}`);
}
for (const item of data.manuals) {
  if (!item.external) checkAsset(item.url);
  if (!/^https?:\/\//.test(item.source)) problems.push(`Missing manual provenance: ${item.name}`);
}
if (!data.entries.length || !data.sounds.length || !data.captures.length) problems.push("The archive is unexpectedly empty.");
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(`Historical archive validated: ${data.entries.length} entries, ${data.sounds.length} sound files, ${data.manuals.length} manuals and ${checkedAssets.size} local assets.`);
