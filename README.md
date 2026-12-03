# NexusCore — Essential Toolkit for Nexus Mods (Chrome MV3)

A clean-room, modular Manifest V3 Chrome extension unifying three core Nexus Mods capabilities behind a single shared download resolver, single SPA DOM bus, and zero-overlap module toggles:

1. **Instant Download** — Skip slow-download countdowns, auto-start downloads on `file_id=` URLs, auto-close tabs reliably via `chrome.tabs.remove`, skip requirements popups/tabs, force Mod Manager buttons on manual-only files, append Mod IDs to manual filenames via `chrome.downloads`, handle Cloudflare challenges, and auto-recover standalone Nexus error pages.
2. **Archive Unlocker** — Single owner of all archived-file DOM manipulation: restores the "File archive" shortcut button in `#files-tab-footer` and unlocks both standard and author-disabled archived mod files (with optional unsafe-file guard) without ever duplicating buttons.
3. **Collection Downloader** — One-click batch downloading on Nexus Collection pages via GraphQL (Vortex/MO2 `nxm://` or Browser Direct via `chrome.downloads`), local folder import to skip already-downloaded mods, Select Mods modal (persistent selections across search/sort + Shift-click range select + Export/Import JSON), Update Collection revision diffing (Updated / Added / Removed), rate-limit cooldown guard, and live collapsible log console.

## Install (Load Unpacked)

1. Unzip the `nexuscore-extension` folder.
2. Open Chrome / Brave / Edge and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `nexuscore-extension` directory.
5. Open any Nexus Mods page and click the **NexusCore** toolbar icon to toggle any combination of the 3 modules live (no reload required).
