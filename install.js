/* Steward home-screen installation: native Android prompt when supported,
   friendly platform-specific instructions otherwise. Optional, never forced. */
(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const banner = byId("install-invite");
  const installPanel = byId("install-panel");
  const installButton = byId("install-open");
  const settingsButton = byId("install-from-settings");
  const dismissButton = byId("install-later");
  const helpDialog = byId("install-dialog");
  const helpTitle = byId("install-dialog-title");
  const helpStep = byId("install-dialog-steps");
  const helpClose = byId("install-dialog-close");
  if (![banner, installPanel, installButton, settingsButton, dismissButton,
        helpDialog, helpTitle, helpStep, helpClose].every(Boolean)) return;

  const DISMISSED_KEY = "steward.install.dismissed";
  const ua = navigator.userAgent || "";
  const isApple = /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isApple || isAndroid ||
    (window.matchMedia && matchMedia("(pointer: coarse)").matches);
  const isInstalled = () => Boolean(
    (window.matchMedia && matchMedia("(display-mode: standalone)").matches) ||
    navigator.standalone === true
  );
  let installEvent = null;

  function dismissed() {
    try { return localStorage.getItem(DISMISSED_KEY) === "yes"; }
    catch { return false; }
  }
  function refresh() {
    const available = !isInstalled();
    installPanel.hidden = !available;
    banner.hidden = !available || !isMobile || dismissed();
    if (available) {
      installButton.textContent = installEvent ? "Install Steward" : "Add to home screen";
      settingsButton.textContent = installEvent ? "Install Steward" : "Add to home screen";
    }
  }
  function showHelp() {
    if (isApple) {
      helpTitle.textContent = "Add Steward on iPhone or iPad";
      helpStep.textContent = "Open this link in Safari. Tap the Share icon (a square with an upward arrow), choose Add to Home Screen, and tap Add. Turn on Open as Web App if offered.";
    } else if (isAndroid) {
      helpTitle.textContent = "Add Steward on Android";
      helpStep.textContent = "Open Steward in Chrome, tap the three-dot menu (⋮), choose Add to Home screen, then Install or Create shortcut. Afterward, open Steward from the new icon.";
    } else {
      helpTitle.textContent = "Add Steward to your home screen";
      helpStep.textContent = "On Android, use Chrome's menu > Add to Home screen. On iPhone or iPad, use Safari's Share menu > Add to Home Screen. Your browser may also show an Install app option.";
    }
    helpDialog.showModal();
  }

  async function install() {
    if (isInstalled()) return;
    if (!installEvent) { showHelp(); return; }
    const prompt = installEvent;
    installEvent = null;
    // Browsers require prompt() to begin from the direct button interaction.
    try {
      await prompt.prompt();
      const decision = await prompt.userChoice;
      if (decision?.outcome === "accepted") {
        banner.hidden = true;
      } else {
        refresh();
      }
    } catch (error) {
      console.warn("Steward install:", error);
      showHelp();
    }
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // show the in-app install button, not a disruptive prompt
    installEvent = event;
    refresh();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    try { localStorage.setItem(DISMISSED_KEY, "yes"); } catch {}
    banner.hidden = true;
    installPanel.hidden = true;
  });
  window.addEventListener("pageshow", refresh);

  installButton.addEventListener("click", install);
  settingsButton.addEventListener("click", install);
  dismissButton.addEventListener("click", () => {
    try { localStorage.setItem(DISMISSED_KEY, "yes"); } catch {}
    refresh();
  });
  helpClose.addEventListener("click", () => helpDialog.close());
  helpDialog.addEventListener("click", (event) => {
    if (event.target === helpDialog) helpDialog.close();
  });
  refresh();
})();
