"use strict";

const suiteNav = document.querySelector("[data-mutator-tool]");
const toolSwitcher = suiteNav?.querySelector(".mutator-suite-switcher");
let shouldConfirmSuiteExit;

window.mutatorSuite = {
  confirmBeforeLeaving(check) {
    shouldConfirmSuiteExit = check;
  },
};

if (toolSwitcher) {
  const links = document.createElement("div");
  links.className = "mutator-suite-links";

  for (const [id, label, href] of [
    ["preset", "Preset Mutator", "/preset-mutator/"],
    ["pattern", "Pattern Mutator", "/tools/pattern-mutator/"],
    ["wave", "Wave Mutator", "/tools/wave-mutator/"],
    ["song", "Song Mutator", "/tools/wave-mutator/song-mutator/"],
  ]) {
    const link = document.createElement("a");
    const presetPro = id === "preset" && suiteNav.dataset.mutatorTool === "preset-pro";
    link.href = presetPro ? "/preset-mutator-pro/" : href;
    link.textContent = label;
    if (presetPro || suiteNav.dataset.mutatorTool === id) link.setAttribute("aria-current", "page");
    if (id === "song") {
      const badge = document.createElement("span");
      badge.className = "mutator-suite-badge";
      badge.textContent = "Beta";
      link.append(badge);
    }
    links.append(link);
  }

  toolSwitcher.append(links);
  toolSwitcher.hidden = false;

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toolSwitcher.open) {
      toolSwitcher.open = false;
      toolSwitcher.querySelector("summary").focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;

    const link = event.target.closest("a");
    const isToolNavigation = link?.matches(".mutator-suite-nav a, a.mode-tab, a.song-workspace-link, a[data-suite-navigation]");
    if (isToolNavigation && link.href !== window.location.href && !event.defaultPrevented &&
        event.button === 0 && !link.target && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      const warning = shouldConfirmSuiteExit?.();
      if (warning && !window.confirm(warning)) {
        event.preventDefault();
        return;
      }
    }

    if (!toolSwitcher.contains(event.target) || isToolNavigation) toolSwitcher.open = false;
  });
}
