import assert from "node:assert/strict";
import { optimize } from "svgo";

// Exercise the selector/DOM dependency chain used by Astro's SVG optimizer.
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><style>.hot { fill:red }</style><g><path class="hot" d="M0 0h10v10H0z"/></g></svg>';
const result = optimize(svg, { multipass: true });
assert.match(result.data, /<svg/);
assert.match(result.data, /<path/);
assert.match(result.data, /(?:red|#f00)/);
console.log("SVG optimizer and CSS selector smoke test passed.");
