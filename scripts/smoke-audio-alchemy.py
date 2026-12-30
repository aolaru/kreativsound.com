#!/usr/bin/env python3
from __future__ import annotations

import re
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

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


def main() -> int:
    if not DIST.exists():
        print("dist/ is required for smoke-audio-alchemy.py. Run npm run build first.")
        return 1

    handler = partial(QuietHandler, directory=str(DIST))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base_url = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        errors: list[str] = []

        dom = fetch_html(base_url + "/preset-mutator/")
        for needle in [
            "Preset Mutator Free",
            "From Scratch",
            "Create a synth preset from intent",
            "Preset Intent",
            "Mutation Intensity",
            "Fine tune",
            "/preset-workspace.css",
            "Generate 3 Variants",
            "<h2>Variations</h2>",
        ]:
            require(dom, needle, "/preset-mutator/", errors)

        mutate_dom = fetch_html(base_url + "/preset-mutator/mutate/")
        for needle in [
            "Preset Mutator Free",
            "Mutate one synth preset",
            "into new variants",
            "Scratch",
            "Preset",
            "Audio",
            "Source Preset",
            "Mutation Intensity",
            "Fine tune",
            "/preset-workspace.css",
            "Generate 3 Variants",
            "Kreativ Sound browser tool for preset-driven mutation.",
        ]:
            require(mutate_dom, needle, "/preset-mutator/mutate/", errors)

        audio_dom = fetch_html(base_url + "/preset-mutator/audio/")
        for needle in [
            "Preset Mutator Free",
            "Turn audio into synth preset variants",
            "Input Audio",
            "Mutation Intensity",
            "Synth Target",
            "Fine tune",
            "/preset-workspace.css",
            "Generate 3 Variants",
            "<h2>Variations</h2>",
        ]:
            require(audio_dom, needle, "/preset-mutator/audio/", errors)

        scratch_dom = fetch_html(base_url + "/preset-mutator/scratch/")
        for needle in [
            "Preset Mutator Free",
            "Create a synth preset from intent",
            "From Scratch",
            "Scratch",
            "Preset",
            "Audio",
            "Preset Intent",
            "Mutation Intensity",
            "Fine tune",
            "/preset-workspace.css",
            "Generate 3 Variants",
            'value="pigments">Arturia Pigments</option>',
        ]:
            require(scratch_dom, needle, "/preset-mutator/scratch/", errors)

        # Returning browsers may still have the previous unversioned scripts.
        for edition, settings in [("preset-mutator", "variation-settings"), ("preset-mutator-pro", "pro-batch")]:
            root = base_url + "/" + edition + "/"
            worker = fetch_html(root + "service-worker.js")
            require(worker, "/preset-mutator-diagnostic-core.js?v=surge-xt", edition + " offline cache", errors)
            for mode in ["", "mutate/", "audio/"]:
                page = fetch_html(root + mode)
                if mode == "mutate/":
                    require(page, "Surge XT support is in beta.", edition + "/" + mode, errors)
                else:
                    for key, name in [("serum2", "Serum 2"), ("pigments", "Arturia Pigments")]:
                        require(page, f'<option value="{key}">{name}</option>', edition + "/" + mode, errors)
                    if not mode:
                        require(page, 'value="surge-xt">Surge XT (Beta)</option>', edition, errors)
                        if page.count('class="target-badge">Beta</span>') != 1:
                            errors.append(f"{edition}: only Surge XT should have a beta badge")
                version = re.search(r'app\.js(\?v=[0-9a-f]{12})"', page)
                if not version:
                    errors.append(f"{edition}/{mode} missing release version on entry script")
                    continue
                suffix = version.group(1)
                app = fetch_html(root + mode + "app.js" + suffix)
                require(worker, mode + "app.js" + suffix, edition, errors)
                modules = [settings + ".js", "preset-mutator-knob.js", "preset-workspace.js", "engine/common.js"]
                if mode == "audio/":
                    modules.append("preset-waveform.js")
                if mode == "":
                    modules.extend(["preset-engine/character.js", "preset-engine/surge-scratch.js", "preset-engine/surge-format.js"])
                if mode == "mutate/":
                    modules.append("preset-engine/surge-format.js")
                for module in modules:
                    require(app, module + suffix, edition + "/" + mode, errors)
                    require(worker, module + suffix, edition + " offline cache", errors)
                require(page, "preset-workspace.css" + suffix, edition, errors)
                require(page, "mutator-suite.js" + suffix, edition, errors)

        if errors:
            print("Preset Mutator Free smoke test failed:")
            for error in errors:
                print(f"- {error}")
            return 1

        print("Preset Mutator Free smoke checks passed.")
        return 0
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    sys.exit(main())
