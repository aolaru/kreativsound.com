#!/usr/bin/env python3
from __future__ import annotations

import sys
import threading
import json
import re
import subprocess
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
TOOL_RELEASES = ROOT / "src" / "data" / "tool-releases.json"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

    def translate_path(self, path: str) -> str:
        resolved = Path(super().translate_path(path))
        if not resolved.exists() and not resolved.suffix and not urlparse(path).path.endswith("/"):
            html_file = Path(f"{resolved}.html")
            if html_file.exists():
                return str(html_file)
        return str(resolved)

    def handle(self) -> None:
        try:
            super().handle()
        except BrokenPipeError:
            pass


def fetch_html(url: str) -> str:
    with urlopen(url, timeout=10) as response:
        return response.read().decode("utf-8")


def require(dom: str, needle: str, label: str, errors: list[str]) -> None:
    if needle not in dom:
        errors.append(f"{label}: missing `{needle}`")


def forbid(dom: str, needle: str, label: str, errors: list[str]) -> None:
    if needle in dom:
        errors.append(f"{label}: unexpected `{needle}`")


def main() -> int:
    if not DIST.exists():
        print("dist/ is required for smoke-site.py. Run npm run build first.")
        return 1

    releases = json.loads(TOOL_RELEASES.read_text(encoding="utf-8"))
    offers = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        'import { burnshaperOffer } from "./src/lib/plugin-offers.ts"; console.log(JSON.stringify({ burnshaper: burnshaperOffer }));'
    ], cwd=ROOT, text=True))
    preset_mutator_free = releases["presetMutatorFree"]
    preset_mutator_pro = releases["presetMutatorPro"]
    wave_mutator = releases["waveMutator"]
    pattern_mutator = releases["patternMutator"]

    handler = partial(QuietHandler, directory=str(DIST))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base_url = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        errors: list[str] = []

        catalog = json.loads(fetch_html(base_url + "/product-catalog.json"))
        catalog_products = {product["id"]: product for product in catalog["products"]}
        expected_pilot = {"ghostform", "burnshaper", "preset-mutator", "preset-mutator-pro", "kreativ-kollection-v2", "legacy-loops-collection", "acid-legacy", "circuit-legacy", "pulse-legacy", "rust-legacy", "haze-legacy"}
        if not expected_pilot.issubset(catalog_products):
            errors.append("product catalog: missing pilot products")
        if "obsidian-serum-2-presets" not in catalog_products:
            errors.append("product catalog: missing expanded catalog products")
        for slug in ("pattern-mutator", "wave-mutator", "song-mutator", "kreativ-sound-companion"):
            if slug not in catalog_products:
                errors.append(f"product catalog: missing {slug}")
            elif not catalog_products[slug].get("image"):
                errors.append(f"product catalog: missing {slug} image")
        if catalog_products.get("burnshaper", {}).get("price", {}).get("verifiedAt") != "2027-01-02":
            errors.append("product catalog: missing BurnShaper price verification date")
        if not catalog_products.get("preset-mutator-pro", {}).get("image"):
            errors.append("product catalog: missing Preset Mutator Pro image")
        if catalog_products.get("abyss-pro-53-presets", {}).get("price", {}).get("amount") != 0:
            errors.append("product catalog: ABYSS should be free")
        if len(catalog_products.get("legacy-loops-collection", {}).get("demoUrls", [])) != 5:
            errors.append("product catalog: Legacy collection should link to all five demos")
        for slug, amount in {"ghostform": 0, "burnshaper": 19.95, "preset-mutator": 0, "preset-mutator-pro": 19.95, "kreativ-kollection-v2": 59.95, "legacy-loops-collection": 9.95, "acid-legacy": 3.95, "circuit-legacy": 3.95, "pulse-legacy": 3.95, "rust-legacy": 3.95, "haze-legacy": 3.95}.items():
            item = catalog_products.get(slug, {})
            if item.get("price", {}).get("amount") != amount:
                errors.append(f"product catalog: {slug} has an unexpected price")
            if not item.get("requirements") or not item.get("url"):
                errors.append(f"product catalog: {slug} is missing requirements or a product URL")
        for slug in ("ghostform", "burnshaper", "preset-mutator", "kreativ-kollection-v2", "legacy-loops-collection", "acid-legacy", "circuit-legacy", "pulse-legacy", "rust-legacy", "haze-legacy"):
            item = catalog_products.get(slug)
            if item:
                page = fetch_html(base_url + urlparse(item["url"]).path)
                require(page, "At a glance", slug, errors)
        # Test directory-style product URLs against the deployed artifact, not
        # Astro's more permissive dev routing. This catches missing index files
        # that cause GitHub Pages to return 404 for a trailing slash.
        sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8")
        product_routes = [
            urlparse(url).path
            for url in re.findall(r"<loc>([^<]+)</loc>", sitemap)
            if re.fullmatch(r"/(?:sounds|plugins)/[^/]+", urlparse(url).path)
        ]
        if not product_routes:
            errors.append("Product routing: no product URLs found in the sitemap")
        for route in product_routes:
            try:
                normal = fetch_html(base_url + route)
                trailing = fetch_html(base_url + route + "/")
                if normal != trailing:
                    errors.append(f"{route}: trailing-slash URL must serve the same product page")
                require(trailing, f'href="https://kreativsound.com{route}"', route + "/ canonical", errors)
                if route.startswith("/sounds/"):
                    flat = fetch_html(base_url + route + ".html")
                    if flat != normal:
                        errors.append(f"{route}: legacy .html URL must serve the same product page")
            except Exception as error:
                errors.append(f"{route}: product URL variant failed: {error}")

        pages = {
            "/": ["Sounds", "Updates", "About", "Support", "Featured release", "KS BurnShaper", "KS Ghostform", "VELVET RUINS 2", "Preset Mutator Free", "Kreativ Kollection V2", "Optional analytics"],
            "/news/": ["News moved to Updates", "Kreativ Sound Updates"],
            "/updates/": ["Kreativ Sound Updates and Changelog", "New releases, updates, and practical guides.", "Monthly product updates", "September 2026", "August 2026", f"{preset_mutator_pro['name']} v{preset_mutator_pro['version']}", f"{preset_mutator_free['name']} v{preset_mutator_free['version']}", f"{wave_mutator['name']} {wave_mutator['releaseLabel']} v{wave_mutator['version']}", "Website maintenance", "Read release notes", "Practical sound-design guides", "Earlier launches", "More guides", "Browse Tools", "Browse Plugins", "KS Ghostform", "144 factory presets"],
            "/posts/ghostform-release-2026-10-07.html": ["144 factory presets", "macOS 11", "64-bit VST3", "Ghostform User Manual v1.0", "September 25, 2026", "Published October 7, 2026", "https://kreativ.gumroad.com/l/ks-ghostform"],
            "/posts/callisto-drift-release-2026-10-07.html": ["128 presets", "32 presets", ".jup4x", "4.6.4.6366", "Published October 7, 2026", "https://kreativ.gumroad.com/l/callisto-drift-lite-jup-8-v4-presets", "https://kreativ.gumroad.com/l/callisto-drift-jup-8-v4-presets"],
            "/posts/catalog-discovery-update-2026-08-19.html": ["Historical announcement.", "Published August 19, 2026", "See current releases and updates."],
            "/posts/black-arcology-release-2026-04-30.html": ["128 presets", "32 free presets", "Last updated October 7, 2026", "Requirements"],
            "/sounds/brutus-imposcar-presets": ["134 individual", "132 individual", "not 266 separate sounds", "Windows installation has not been verified", "https://kreativ.gumroad.com/l/brutus-imposcar-presets", "/sounds/brutus-lite-imposcar-presets"],
            "/sounds/brutus-lite-imposcar-presets": ["16 individual", "Windows installation has not been verified", "https://kreativ.gumroad.com/l/brutus-lite-imposcar-presets", "/sounds/brutus-imposcar-presets"],
            "/sounds/strange-signals-sylenth1-presets": ["122 presets", "Sylenth1", "https://kreativ.gumroad.com/l/strange-signals-sylenth1-presets", "/sounds/strange-signals-lite-sylenth1-presets"],
            "/sounds/strange-signals-lite-sylenth1-presets": ["16 presets", "Sylenth1", "https://kreativ.gumroad.com/l/strange-signals-free-sylenth1-presets", "/sounds/strange-signals-sylenth1-presets"],
            "/sounds/surgical-cz-surge-xt-presets": ["132 presets", "Surge XT", "eight KS XTRA", "https://kreativ.gumroad.com/l/surgical-cz-surge-xt-presets"],
            "/plugins/ghostform": ["KS Ghostform", "Download Free", "144 factory presets", "macOS AU and VST3", "Windows 64-bit VST3", "Product Specifications", "Requirements", "Version 1.0.1", "Release notes", "Ghostform User Manual v1.0.1", "Watch the official Ghostform 1.0.1 demo", "Installation", "not a standalone application", "unsigned 64-bit VST3 ZIP", "100% to 200%", "Fit mode", "Cmd/Ctrl+0", "Smoother voice stealing", "select a factory preset again"],
            "/plugins/burnshaper": ["KS BurnShaper", "Buy on Gumroad", "144 factory presets", "macOS 12", "14.44", "unsigned", "Reason 13 on Windows", "a minimum supported Windows version has not been established", "do not disable protections", "Direct, Tube, Tape, Hard, Fold, or Digital", "fixed 4x oversampling", "Gumroad licence key", "Unactivated copies pass dry audio", "Requirements", "Installation", "Release notes", "30-day full refunds", "https://kreativ.gumroad.com/l/ks-burnshaper", "/assets/thumbs/burnshaper-interface.webp"],
            "/posts/burnshaper-release-2026-10-10.html": ["KS BurnShaper", "144 factory presets", "macOS 12", "Windows", "unsigned", "November 9", "€19", "https://kreativ.gumroad.com/l/ks-burnshaper"],
            "/tools/": ["Mutator Suite", "Preset Mutator Free", "Free + Pro", "Open Preset Mutator Pro", "Get Pro for $19.95", "Wave Mutator Free", "Pattern Mutator Free", "Song Mutator", "Kreativ Sound Companion"],
            "/tools/pattern-mutator/": ["Pattern Mutator Free", "Generate. Lock. Mutate.", "Set the musical boundaries", "Download MIDI", "Selected velocity"],
            "/tools/pattern-mutator/changelog/": ["Pattern Mutator Free", "Changelog", "Current release", f"v{pattern_mutator['version']}", "Back to Pattern Mutator Free"],
            "/tools/wave-mutator/changelog/": ["Wave Mutator Free", "Changelog", "Current beta release", f"v{wave_mutator['version']}", "Current beta limits"],
            "/tools/preset-mutator/": ["Preset Mutator Free", "Free + Pro", "Open Preset Mutator Pro", "Get Pro for $19.95", "Free vs Pro", "Presets per run", "Up to 32", "Mixed set or 9 directions", "Stay close, Explore, or Reimagine", "Optional diagnostic reports are created locally for support.", "Supported synths", "Activate Pro", "Gumroad license-key verification", "Earlier signed Pro tokens still work"],
            "/sounds/preset-mutator": ["Serum 2", "Arturia Pigments", "Supported synths", "Activate Pro", "Gumroad license-key verification"],
            "/learn/": ["Sounds", "Practical guides now live with Updates.", "Browse practical guides", "Search guides"],
            "/music/": ["Music", "Olaru", "Memories", "bandcamp.com/EmbeddedPlayer/album=3005188030"],
            "/plugins/": ["Instruments and effects.", "KS BurnShaper", "KS Ghostform", "144 factory presets", "Buy on Gumroad", "Download Free", "Product Details", "https://kreativ.gumroad.com/l/ks-burnshaper", "https://kreativ.gumroad.com/l/ks-ghostform"],
            "/archive/": ["A history in sounds and words.", "From the beginning.", "Listen to the archive.", "Original page captures"],
            "/about/": ["Independent sound design by Andrei Olaru.", "I'm Andrei, the creator of Kreativ Sound.", "my music as Olaru", "free and Pro browser tools", "KS Ghostform", "/assets/thumbs/ghostform-interface.png", 'aria-label="Explore Kreativ Sound"', "Purchases and downloads are handled through Gumroad.", "contact Support"],
            "/contact/": ["Support | Kreativ Sound", "Get help with a product or purchase.", "info@kreativsound.com", '<option value="Callisto Drift"', '<option value="Callisto Drift Lite"', 'name="product_version"', 'id="contact-product-help"', 'action="https://formsubmit.co/info@kreativsound.com"', 'data-help-url="/plugins/ghostform#product-installation-title"', 'data-help-url="/tools/preset-mutator/#preset-mutator-activation-title"'],
            "/privacy/": ["Privacy Policy", "Optional analytics", "Google Analytics", "Cloudflare Web Analytics"],
            "/terms/": ["Terms of Use", "Purchases", "Product License"],
            "/refunds/": ["Refund Policy", "30-day money-back guarantee", "Gumroad and PayPal purchases"],
            "/license/": ["Product License", "What the license allows", "What the license does not allow"],
            "/posts/how-to-use-juno-nocturnes-for-dark-ambient-2026-07-18.html": ["By Andrei Olaru", "Published July 18, 2026", "How to Use JUNO NOCTURNES for Dark Ambient"],
            "/search/": ["Find sounds, music, tools, and articles.", "Search Kreativ Sound", "Enter a product, album, artist, synth, format, guide, or tool."],
            "/sounds/": ["Browse Sound", "Need placement ideas?", "JUNO NOCTURNES", "Juno Nocturnes Lite", "Preset Packs", "Sample Packs", "Free Packs", "Legacy Archive"],
            "/sounds/obsidian-serum-2-presets": ["OBSIDIAN", "128 unique presets", "Serum 2.1.5", "Serum 1", ".SerumPreset", "Installation", "https://kreativ.gumroad.com/l/obsidian-serum-2-presets", "https://www.youtube.com/watch?v=mls4PLTaqXY", "video and audio demos were recorded before version 1.1"],
            "/sounds/obsidian-lite-serum-2-presets": ["OBSIDIAN Lite", "32 presets", "128 unique sounds, not 160", "Enter 0", "Serum 2.1.5", "Installation", "Get OBSIDIAN Full"],
            "/sounds/analog-drift-mini-v-presets": ["ANALOG DRIFT", "256 presets per edition", ".minibank", ".minix", ".min4x", "licensed V2 installation remains unverified", "Native menu import", "Installation"],
            "/sounds/analog-drift-lite-mini-v-presets": ["ANALOG DRIFT Lite", "32 presets per edition", "8 basses, 8 sequences, 8 pads, and 8 effects", "Free", "Get ANALOG DRIFT Full", "Installation"],
            "/sounds/kreativ-kollection-v2": ["Get the bundle on Gumroad", "59.95 USD", "28 products", "Kreativ Kollection V2", "JUNO NOCTURNES", "14 preset banks", "12 WAV", "579 WAV", "applicable taxes, calculated at checkout", "Synth instruments are not included", "Vital Free", "Model 72 (20)", "Model 80 (24)", "Model 84 (20)", "V1 owners and future updates", "verify your purchase and arrange your V2 update", "KS BurnShaper", "Preset Mutator Pro", "Refunds and Support", "terms displayed at checkout", "Description", "What's Included", "Product Specifications", "Requirements"],
            "/sounds/juno-nocturnes-jun-6-v-presets": ["Buy on Gumroad", "Try Lite free", "JUNO NOCTURNES", "96 presets", "Arturia JUN-6 V", "Product Specifications", "Requirements", "Related sounds", "View full catalog"],
            "/sounds/callisto-drift-jup-8-v4-presets": ["Buy on Gumroad", "Try Lite free", "128 presets", "9.95 USD", ".jup4x", "4.6.4.6366", "PDF preset catalogue", "https://kreativ.gumroad.com/l/callisto-drift-jup-8-v4-presets"],
            "/sounds/callisto-drift-lite-jup-8-v4-presets": ["Download Free", "32 presets", "Lite vs Full", "Get full Callisto Drift", ".jup4x", "4.6.4.6366", "https://kreativ.gumroad.com/l/callisto-drift-lite-jup-8-v4-presets"],
            "/sounds/daft-plasticz-presets": ["Download Free", "128 presets", "reFX PlastiCZ", "1.2 MB", "discontinued legacy instrument"],
            "/sounds/operators-fm8-presets": ["Buy on Gumroad", "Try Lite free", "OPERATORS", "64 presets", "Product Specifications", "Requirements"],
            "/sounds/juno-nocturnes-lite-jun-6-v-presets": ["Download Free", "Juno Nocturnes Lite", "16 presets", "Lite vs Full", "Upgrade to full Juno Nocturnes"],
            "/sounds/velvet-ruins-vital-presets": ["Buy on Gumroad", "Try Lite free", "VELVET RUINS 2", "256 presets", "ATMOS, MOTION, DUST, and SPACE", "backward compatibility", "Installation guide", "30-day money-back guarantee", "Vital or Vital Free", "Product Specifications", "Requirements"],
            "/sounds/velvet-ruins-lite-vital-presets": ["Download Free", "VELVET RUINS Lite", "32 presets", "8 cinematic experiments", "ATMOS, MOTION, DUST, and SPACE", "Vital or Vital Free", "Lite vs Full", "Upgrade to VELVET RUINS 2"],
            "/sounds/black-arcology-pigments-presets": ["Buy on Gumroad", "Try Lite free", "BLACK ARCOLOGY", "Product Specifications", "Requirements"],
            "/sounds/neolith-softube-models-presets": ["Buy on Gumroad", "NEOLITH", "64 presets", "2.09 MB", "Product Specifications", "Requirements"],
            "/sounds/bioforms-synplant-2-presets": ["Buy on Gumroad", "BIOFORMS 2", "128", "93 cinematic", "22 FX", "29 MULTI", ".synplant", "Synplant 1", "minimum tested point version is not recorded", "Installation", "bioforms-2-cover.webp"],
            "/sounds/legacy-loops-collection": ["Legacy Loops Collection", "579 WAV files", "9.95 USD", "Acid Legacy", "Circuit Legacy", "Pulse Legacy", "Rust Legacy", "Haze Legacy", "https://kreativ.gumroad.com/l/ooyvu"],
            "/sounds/acid-legacy": ["Acid Legacy", "111 WAV files", "3.95 USD", "/sounds/legacy-loops-collection", "https://www.youtube-nocookie.com/embed/L25-BWOUzDA", "nine selected loops"],
            "/sounds/circuit-legacy": ["Circuit Legacy", "144 WAV files", "3.95 USD", "/sounds/legacy-loops-collection", "https://www.youtube-nocookie.com/embed/Nj7AHIQZ1nc", "nine selected loops"],
            "/sounds/pulse-legacy": ["Pulse Legacy", "186 WAV files", "3.95 USD", "/sounds/legacy-loops-collection", "https://www.youtube-nocookie.com/embed/WKnyxX-8T1g", "nine selected loops"],
            "/sounds/rust-legacy": ["Rust Legacy", "81 WAV files", "3.95 USD", "/sounds/legacy-loops-collection", "https://www.youtube-nocookie.com/embed/9tAKv0_DNPk", "nine selected loops"],
            "/sounds/haze-legacy": ["Haze Legacy", "57 WAV files", "3.95 USD", "/sounds/legacy-loops-collection", "https://www.youtube-nocookie.com/embed/11RSB-G2Bpk", "nine selected loops"],
            "/sounds/bioforms-lite-synplant-2-presets": ["Download Free", "BIOFORMS Lite", "16 presets", "Enter 0", "2 FX", "2 MULTI", ".synplant", "Get BIOFORMS 2 Full", "128 unique sounds, not 144", "Installation", "bioforms-lite-16-cover.webp"],
            "/sounds/sfxs-2-sound-effects": ["SFXS 2", "Listen to demo", "34 original sound effects", "24-bit WAV", "116 MB", "/assets/audio/sfxs-2-demo-01.mp3"],
            "/sounds/noize-2-noise-textures": ["NOIZE 2", "32 sounds", "44.1 kHz", "Listen to demo", "/assets/audio/noize-2-demo-01.mp3"],
            "/sounds/enigma-2-cinematic-atmospheres": ["ENIGMA 2", "12 sounds", "44.1 kHz", "Listen to demo", "/assets/audio/enigma-2-demo-01.mp3"],
            "/sounds/bleeps-2-percussion-sounds": ["BLEEPS 2", "Listen to demo", "44 sounds", "43 files at 24-bit PCM; 1 at 16-bit PCM", "44.1 kHz", "5.15 MB", "/assets/audio/bleeps-2-demo-01.mp3"],
            "/sounds/space-2-atmospheres-textures": ["SPACE 2", "10 sounds", "44.1 kHz", "Listen to demo", "/assets/audio/space-2-demo-01.mp3"],
            "/sounds/tectonic-2-dark-subs-textures": ["TECTONIC 2", "7 sounds", "6 files at 24-bit PCM; 1 at 16-bit PCM", "44.1 kHz", "Listen to demo", "/assets/audio/tectonic-2-demo-01.mp3"],
            "/sounds/horror-2-cinematic-textures": ["HORROR 2", "8 sounds", "7 files at 44.1 kHz; 1 at 48 kHz", "7 files at 24-bit PCM; 1 at 32-bit float", "Listen to demo", "/assets/audio/horror-2-demo-01.mp3"],
        }

        for hub in ("sounds", "plugins"):
            for page in (DIST / hub).rglob("*.html"):
                dom = page.read_text(encoding="utf-8")
                installation_heading = '<h2 id="product-installation-title"'
                if installation_heading not in dom:
                    continue
                label = str(page.relative_to(DIST))
                requirements_position = dom.find('<h2 id="product-requirements-title"')
                installation_position = dom.find(installation_heading)
                if requirements_position == -1 or requirements_position > installation_position:
                    errors.append(f"{label}: Installation must follow Requirements.")
                if dom.count(installation_heading) != 1:
                    errors.append(f"{label}: expected exactly one Installation heading.")

        retired_lite_route = "/sounds/bioforms-2-lite-synplant-2-presets"
        if retired_lite_route in sitemap:
            errors.append("Retired BIOFORMS Lite URL must not appear in the sitemap")
        for suffix in ("", "/", ".html"):
            route = retired_lite_route + suffix
            dom = fetch_html(base_url + route)
            for text in ("BIOFORMS Lite has moved", 'content="noindex,follow"', 'href="https://kreativsound.com/sounds/bioforms-lite-synplant-2-presets"', 'content="0; url=/sounds/bioforms-lite-synplant-2-presets"'):
                require(dom, text, route, errors)

        # Product CTAs must report the same action type as their catalog cards.
        for route, event in (
            ("/plugins/ghostform", "generate_lead"),
            ("/sounds/brutus-lite-imposcar-presets", "generate_lead"),
            ("/sounds/abyss-pro-53-presets", "select_content"),
            ("/sounds/brutus-imposcar-presets", "begin_checkout"),
        ):
            dom = fetch_html(base_url + route)
            for placement in ("product_hero", "product_footer"):
                if not re.search(rf'data-track="{event}"[^>]*data-track-placement="{placement}"', dom):
                    errors.append(f"{route}: {placement} must use {event}")

        suite_paths = (
            "/preset-mutator/",
            "/tools/pattern-mutator/",
            "/tools/wave-mutator/",
            "/tools/wave-mutator/song-mutator/",
        )
        suite_home = fetch_html(base_url + "/tools/")
        room = "/tools/preset-mutator/listen/"
        for route, dom in [("/tools/", suite_home), ("/tools/preset-mutator/", fetch_html(base_url + "/tools/preset-mutator/"))]:
            require(dom, f'href="{room}"', route, errors)
        player = fetch_html(base_url + room)
        synths = set(re.findall(r'data-synth="([^"]+)"', player))
        modes = set(re.findall(r'data-mode="([^"]+)"', player))
        directions = set(re.findall(r'data-direction="([^"]+)"', player))
        if synths != {"vital", "serum2", "pigments", "surge-xt"} or modes != {"scratch", "preset", "audio"} or len(directions) != 9:
            errors.append("Listening room needs four synths, three modes and nine directions")
        recordings = {
            f"{synth}-{prefix}{sound}.mp3"
            for synth in synths
            for prefix in ("", "preset-", "audio-")
            for sound in directions | {"original"}
        }
        published = {p.name for p in (DIST / "preset-listen").iterdir()}
        if recordings != published:
            errors.append(f"Listening room recordings differ from the player: {recordings ^ published}")
        for route in suite_paths:
            require(suite_home, f'href="{route}"', "Mutator Suite home", errors)
            workspace = fetch_html(base_url + route)
            require(workspace, 'aria-label="Mutator Suite"', route, errors)
            require(workspace, "<summary>Switch tool</summary>", route, errors)
        suite_script = fetch_html(base_url + "/mutator-suite.js?v=1")
        for route in suite_paths:
            require(suite_script, f'"{route}"', "Mutator Suite switcher", errors)

        for route, needles in pages.items():
            dom = fetch_html(base_url + route)
            forbid(dom, "BIOFORMS 2 Lite", route, errors)
            for needle in needles:
                require(dom, needle, route, errors)

            if route in ("/sounds/acid-legacy", "/sounds/circuit-legacy", "/sounds/pulse-legacy", "/sounds/rust-legacy", "/sounds/haze-legacy"):
                forbid(dom, 'class="product-landing-image"', route + " must use the video as its cover", errors)

            if route == "/sounds/legacy-loops-collection":
                require(dom, 'Legacy Loops Collection by Kreativ Sound · 5 packs · 579 WAV files', route, errors)
                require(dom, 'content="https://kreativsound.com/assets/thumbs/legacy-loops.webp"', route, errors)
                schemas = [json.loads(value) for value in re.findall(r'<script[^>]+type="application/ld\+json"[^>]*>(.*?)</script>', dom)]
                product_schema = next((schema for schema in schemas if schema.get("@type") == "Product"), {})
                product_image = product_schema.get("image", {})
                if not isinstance(product_image, dict) or product_image.get("url") != "https://kreativsound.com/assets/thumbs/legacy-loops.webp" or product_image.get("width") != 600 or product_image.get("height") != 600:
                    errors.append(route + ": product schema must identify the correct collection artwork")

            if route == "/plugins/burnshaper":
                for text in ("Version 1.0.1", "100%, 125%, 150%, and 175%", "remembered independently of presets and projects", "does not change the sound, presets, or existing projects", "30-day full-refund guarantee."):
                    require(dom, text, route, errors)
                forbid(dom, "Includes a lifetime, no-questions-asked refund promise.", route, errors)
                schema = next((json.loads(value) for value in re.findall(r'<script\b[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', dom, re.S)
                               if json.loads(value).get("@type") == "Product"), None)
                if not schema or not schema.get("offers") or any(float(offer.get("price", -1)) != offers["burnshaper"]["priceAmount"]
                                     or offer.get("priceValidUntil") != offers["burnshaper"].get("priceValidUntil")
                                     for offer in schema.get("offers", [])):
                    errors.append(f"{route}: structured price and expiry must match the current BurnShaper offer")
                forbid(dom, "Windows DAW and minimum-OS qualification remain unverified", route, errors)
                if dom.find('id="product-installation-title"') > dom.find('id="burnshaper-release-title"'):
                    errors.append(f"{route}: release notes must follow Installation.")
                forbid(dom, "Download Free", route, errors)
            if route in ("/", "/plugins/", "/plugins/burnshaper"):
                require(dom, offers["burnshaper"]["price"], route, errors)
            if route in ("/sounds/obsidian-serum-2-presets", "/sounds/obsidian-lite-serum-2-presets"):
                for text in ("Version 1.2", "Version 1.1", "two-page", "PDF manual available separately", "alongside 1.1", "Some macros depend on note range", "listening demos predate 1.1"):
                    require(dom, text, route, errors)
                if dom.find('id="product-installation-title"') > dom.find('id="obsidian-release-title"'):
                    errors.append(f"{route}: release notes must follow Installation")
            if route in ("/tools/preset-mutator/", "/sounds/preset-mutator"):
                forbid(dom, "Not included", route, errors)
                forbid(dom, "Three stable formats", route, errors)
                for edition in (preset_mutator_free, preset_mutator_pro):
                    require(dom, f'href="{edition["changelog"]}"', route, errors)
                    require(dom, f'{edition["name"]} v{edition["version"]} changelog', route, errors)
            if route == "/tools/preset-mutator/":
                for mode, target in (("scratch", "/preset-mutator/"), ("preset", "/preset-mutator/mutate/"), ("audio", "/preset-mutator/audio/")):
                    image = f"/assets/preset-product/{mode}.webp"
                    require(dom, f'src="{image}"', route, errors)
                    require(dom, f'href="{target}"', route, errors)
                    if not (DIST / image.lstrip("/")).is_file():
                        errors.append(f"{route}: missing screenshot {image}")
                for synth, extension in (("Vital", ".vital"), ("Serum 2", ".SerumPreset"), ("Arturia Pigments", ".pgtx"), ("Surge XT", ".fxp")):
                    if not re.search(rf'<li\b[^>]*>\s*{re.escape(synth)}\s*<code\b[^>]*>{re.escape(extension)}</code>\s*</li>', dom):
                        errors.append(f"{route}: missing supported format for {synth}")
            if route == "/sounds/preset-mutator":
                for synth in ("Vital", "Serum 2", "Arturia Pigments", "Surge XT"):
                    row = re.search(rf'<tr\b[^>]*>\s*<th\b[^>]*>{synth}[\s\S]*?</tr>', dom)
                    if not row or re.findall(r'<td\b[^>]*>\s*(Stable)\s*</td>', row.group()) != ["Stable", "Stable"]:
                        errors.append(f"{route}: {synth} must be stable in both Free and Pro.")
            if route == "/plugins/":
                if dom.find('id="burnshaper-title"') > dom.find('id="ghostform-title"'):
                    errors.append(f"{route}: the new BurnShaper release must precede Ghostform.")
            if route == "/updates/":
                require(dom, "BIOFORMS 2 and free Lite added to the website", route, errors)
                require(dom, 'href="/posts/bioforms-2-catalog-2026-10-25.html"', route, errors)
                for title in ["OBSIDIAN and Lite added to the catalog", "ANALOG DRIFT and Lite added to the catalog", "ABYSS v3.3 catalog updated", "VELVET RUINS 2 and Lite details refreshed"]:
                    require(dom, title, route, errors)
                require(dom, "KS BurnShaper added to Plugins", route, errors)
                require(dom, 'href="/posts/burnshaper-release-2026-10-10.html"', route, errors)
            if route == "/privacy/":
                for text in ["Last updated November 2, 2026", "Preset Mutator diagnostic reports are optional ZIP downloads created locally", "Pattern Mutator Free", "preset-mutator-pro-license", "Gumroad over HTTPS", "Bandcamp's privacy policy", "historical PayPal purchases", "Embedded video demos", "Some demos connect to YouTube when the player loads"]:
                    require(dom, text, route, errors)
                forbid(dom, "Purchases are completed through Gumroad or PayPal", route, errors)
            if route == "/plugins/ghostform":
                for text in ["Hear Ghostform in action", "Mack Beats Studio", "Shared with permission", "data-ghostform-demo-play", "https://www.youtube.com/watch?v=w1Lz60S_qPA", "YouTube loads only when you press play"]:
                    require(dom, text, route, errors)
                forbid(dom, "<iframe", route + " must not load YouTube before interaction", errors)
                forbid(dom, "https://i.ytimg.com/", route + " must use a local preview", errors)
            if route == "/sounds/kreativ-kollection-v2":
                require(dom, "30-day money-back guarantee", route, errors)
                forbid(dom, "932+", route, errors)
                rows = re.findall(r'<th\b[^>]*scope="row"[^>]*>[^<]+</th>\s*<td\b[^>]*>[^<]+</td>', dom)
                if len(rows) != 14:
                    errors.append(f"{route}: compatibility table must list all 14 preset banks")
                if not re.search(r'<th\b[^>]*scope="row"[^>]*>BIOFORMS 2</th>\s*<td\b[^>]*>128</td>', dom):
                    errors.append(f"{route}: BIOFORMS 2 must list 128 presets")
            if route == "/refunds/":
                require(dom, "KS BurnShaper", route, errors)
                require(dom, "30-day full-refund guarantee", route, errors)
                forbid(dom, "lifetime refund", route, errors)
            if route == "/license/":
                require(dom, "KS BurnShaper plugin", route, errors)

            if route == "/about/":
                forbid(dom, "New: Kreativ Sound Plugins", route, errors)
                forbid(dom, "brand-plugin-facts", route, errors)
                forbid(dom, "Start with what you need.", route, errors)
                content = re.search(r'<nav\b[^>]*aria-label="Explore Kreativ Sound"[^>]*>(.*?)</nav>', dom, re.S)
                if not content:
                    errors.append(f"{route}: missing compact exploration navigation.")
                elif re.findall(r'href="([^"]+)"', content.group(1)) != ["/plugins/", "/sounds/", "/tools/", "/music/", "/archive/"]:
                    errors.append(f"{route}: expected Plugins, Sounds, Tools, Music, Archive in that order.")
                main_content = re.search(r'<main\b[^>]*>(.*?)</main>', dom, re.S)
                if main_content and len(re.sub(r'<[^>]+>', ' ', main_content.group(1)).split()) > 130:
                    errors.append(f"{route}: keep the About page at 130 words or fewer.")

            if route == "/contact/":
                require(dom, '<option value="BIOFORMS 2"', route, errors)
                require(dom, '<option value="BIOFORMS Lite"', route, errors)
                for name in ["OBSIDIAN", "OBSIDIAN Lite", "ANALOG DRIFT", "ANALOG DRIFT Lite"]:
                    require(dom, f'<option value="{name}"', route, errors)
                require(dom, '<option value="KS BurnShaper"', route, errors)
                require(dom, 'data-help-url="/plugins/burnshaper#product-installation-title"', route, errors)
                forbid(dom, "Browse releases and free downloads.", route, errors)
                forbid(dom, "contact-other-links", route, errors)
                for help_url in re.findall(r'data-help-url="([^"]+)"', dom):
                    path, _, fragment = help_url.partition("#")
                    if not path.startswith("/") or path.startswith("//"):
                        errors.append(f"{route}: expected internal product help URL, got {help_url}")
                        continue
                    help_dom = fetch_html(base_url + path)
                    if fragment:
                        require(help_dom, f'id="{fragment}"', f"{route} help link {help_url}", errors)
                version_field = re.search(r'<input\b[^>]*id="contact-version"[^>]*>', dom)
                if not version_field or "required" in version_field.group():
                    errors.append(f"{route}: product version must be an optional form field.")

            if route == "/":
                require(dom, 'class="home-feature-grid"', route, errors)
                if len(re.findall(r'<article\b[^>]*class="card home-feature-card"', dom)) != 4:
                    errors.append(f"{route}: expected four compact product cards below the main feature.")
                require(dom, 'href="#latest-featured"', route, errors)
                require(dom, 'id="main-content"', route, errors)
                require(dom, 'class="site-header"', route, errors)
                require(dom, 'href="/sounds/"', route, errors)
                forbid(dom, 'href="/sounds/callisto-drift-jup-8-v4-presets"', route, errors)
                forbid(dom, 'href="/sounds/operators-fm8-presets"', route, errors)
                require(dom, 'href="/sounds/velvet-ruins-vital-presets"', route, errors)
                homepage_titles = re.findall(r'<h2\b[^>]*id="(?:latest-title|home-feature-title-\d+)"[^>]*>(.*?)</h2>', dom)
                if homepage_titles != ["KS BurnShaper", "KS Ghostform", "Kreativ Kollection V2", "Preset Mutator Free", "VELVET RUINS 2"]:
                    errors.append(f"{route}: homepage must show only the five selected cards in order, got {homepage_titles!r}.")
                require(dom, 'href="/sounds/kreativ-kollection-v2"', route, errors)
                require(dom, 'href="/sounds/preset-mutator"', route, errors)
                require(dom, 'href="/preset-mutator/"', route, errors)
                require(dom, 'href="/plugins/"', route, errors)
                forbid(dom, 'href="/learn/"', route, errors)
                require(dom, "Flagship bundle", route, errors)
                require(dom, 'id="latest-title">KS BurnShaper</h2>', route, errors)
                require(dom, "Creative tool", route, errors)
                require(dom, "Explore Sounds", route, errors)
                require(dom, "Open Tools", route, errors)
                require(dom, 'href="/privacy/"', route, errors)
                forbid(dom, 'action="https://www.google.com/search"', route, errors)
                require(dom, 'action="/search/"', route, errors)
            if route == "/sounds/":
                require(dom, "Callisto Drift", route, errors)
                require(dom, "Callisto Drift Lite", route, errors)
                require(dom, 'class="catalog-anchor-links"', route, errors)
                require(dom, 'href="#catalog-presets"', route, errors)
                require(dom, 'href="#catalog-samples"', route, errors)
                require(dom, 'href="#catalog-loops"', route, errors)
                for section_id, expected, forbidden in (("catalog-bundle", ["Kreativ Kollection V2"], ["Legacy Loops Collection"]), ("catalog-samples", ["SFXS 2"], ["Legacy Loops Collection", "Acid Legacy"]), ("catalog-loops", ["Legacy Loops Collection", "Acid Legacy", "Circuit Legacy", "Pulse Legacy", "Rust Legacy", "Haze Legacy"], [])):
                    section = re.search(rf'<section\b[^>]*id="{section_id}"[^>]*>(.*?)</section>', dom, re.S)
                    if not section:
                        errors.append(f"{route}: missing {section_id} section")
                        continue
                    for text in expected:
                        require(section.group(1), text, section_id, errors)
                    for text in forbidden:
                        forbid(section.group(1), text, section_id, errors)
                require(dom, 'href="#catalog-free"', route, errors)
                require(dom, 'href="#catalog-legacy"', route, errors)
                forbid(dom, 'data-catalog-query', route, errors)
                forbid(dom, 'data-catalog-category=', route, errors)
                forbid(dom, 'data-catalog-more', route, errors)
                require(dom, 'class="product-card-demo-player"', route, errors)
                require(dom, 'controls preload="none"', route, errors)
            if route.startswith("/sounds/") and route != "/sounds/":
                require(dom, 'class="product-breadcrumbs"', route, errors)
                require(dom, 'href="/sounds/"', route, errors)
            if route.startswith("/plugins/") and route != "/plugins/":
                require(dom, 'class="product-breadcrumbs"', route, errors)
                require(dom, 'href="/plugins/"', route, errors)
            if route == "/plugins/ghostform":
                section_ids = ["product-requirements-title", "product-installation-title", "ghostform-release-title"]
                positions = [dom.find(f'<h2 id="{section_id}"') for section_id in section_ids]
                if -1 in positions or positions != sorted(positions):
                    errors.append(f"{route}: expected Requirements → Installation → Release notes.")
                for section_id in section_ids:
                    if dom.count(f'<h2 id="{section_id}"') != 1:
                        errors.append(f"{route}: expected exactly one {section_id} heading.")
            if route == "/music/":
                forbid(dom, "Rethyn", route, errors)
                forbid(dom, "Holo Signal", route, errors)
                require(dom, "data-music-player-toggle", route, errors)
                require(dom, "data-src=", route, errors)
            if route.startswith("/posts/"):
                require(dom, '"@type":"Article"' if "how-to-" in route else '"@type":"NewsArticle"', route, errors)
                require(dom, '"name":"Andrei Olaru"', route, errors)
                require(dom, 'href="/updates/"', route, errors)
            if route == "/posts/black-arcology-release-2026-04-30.html":
                forbid(dom, "Press release", route, errors)

        updates_dom = fetch_html(base_url + "/updates/")
        launches = re.search(r'<ul[^>]*data-latest-launches[^>]*>(.*?)</ul>', updates_dom, re.S)
        if not launches or len(re.findall(r"<li\b", launches.group(1))) != 6:
            errors.append("/updates/: expected exactly six visible launches.")
        if launches and re.search(r"Preset Mutator (Free|Pro) v", launches.group(1)):
            errors.append("/updates/: tool versions must be monthly updates, not launches.")
        months = re.findall(r'<details\b[^>]*data-update-month="[^"]+"[^>]*>', updates_dom)
        if not months or [bool(re.search(r"\bopen(?:\s|=|>)", month)) for month in months] != [True] + [False] * (len(months) - 1):
            errors.append("/updates/: only the newest product-update month should start open.")
        maintenance = re.search(r'<details\b[^>]*id="site-maintenance"[^>]*>', updates_dom)
        if not maintenance or re.search(r"\bopen(?:\s|=|>)", maintenance.group(0)):
            errors.append("/updates/: website maintenance must start collapsed.")
        log_source = (ROOT / "src" / "lib" / "site-updates.ts").read_text(encoding="utf-8")
        descriptions = re.findall(r'description: "([^"]+)"', log_source)
        for description in descriptions:
            if len(description.split()) > 20 or len(re.findall(r"[.!?](?:\s|$)", description)) != 1 or not description.endswith((".", "!", "?")):
                errors.append(f"/updates/: expected a single log sentence of at most 20 words: {description}")
        for removed in ("Useful first", "updates-tool-grid", "updates-quick-stats"):
            forbid(updates_dom, removed, "/updates/", errors)
        for slug in ("ghostform-release-2026-10-07", "callisto-drift-release-2026-10-07"):
            require(updates_dom, f'href="/posts/{slug}.html"', "/updates/", errors)

        repaired_guides = [
            "crafting-ambient-textures",
            "how-to-layer-bioforms-for-organic-motion-2026-03-14",
            "how-to-shape-vital-presets-for-dark-motion-2026-03-27",
            "how-to-use-audio-alchemy-free-2026-04-02",
            "how-to-use-tectonic-2-for-low-end-pressure-2026-03-14",
            "three-ways-to-use-neolith-for-cinematic-tension-2026-03-14",
        ]
        for guide in repaired_guides:
            route = f"/posts/{guide}.html"
            dom = fetch_html(base_url + route)
            require(dom, "<h2>1.", route, errors)
            require(dom, "<h2>3.", route, errors)
            forbid(dom, "&lt;h2", route, errors)
            forbid(dom, "&lt;a ", route, errors)
            if guide != "crafting-ambient-textures":
                require(dom, 'class="article-cta"', route, errors)
                require(dom, 'href="/updates/#guides"', route, errors)

        for source in (ROOT / "src" / "content" / "posts").glob("*.md"):
            text = source.read_text(encoding="utf-8")
            if "section: learn" not in text or "draft: true" in text:
                continue
            route = f"/posts/{source.stem}.html"
            dom = fetch_html(base_url + route)
            for required in ("You need:", "Result:", 'href="/updates/#guides"'):
                require(dom, required, route, errors)
            updated = re.search(r'^updated: "([^"]+)"', text, re.M)
            if updated:
                require(dom, "Last updated", route, errors)
                require(dom, f'"dateModified":"{updated.group(1)}"', route, errors)
            require(updates_dom, f'href="{route}"', "/updates/", errors)
            forbid(dom, "planned to expand later", route, errors)

        search = json.loads(fetch_html(base_url + "/search-index.json"))
        for slug in ["callisto-drift-jup-8-v4-presets", "callisto-drift-lite-jup-8-v4-presets"]:
            if not any(entry["url"].rstrip("/") == f"/sounds/{slug}" for entry in search):
                errors.append(f"Search index: missing {slug}")

        if errors:
            print("Smoke test failed:")
            for error in errors:
                print(f"- {error}")
            return 1

        print("Rendered smoke checks passed.")
        return 0
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    sys.exit(main())
