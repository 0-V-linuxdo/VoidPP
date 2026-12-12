# Privacy Policy

**Last updated:** December 11, 2026

## Overview

Void++ is a client-side userscript modification for [Grok](https://grok.com). It runs entirely in your browser and does not collect, store, or transmit any personal data.

## Data Collection

Void++ does not collect any data. There are no analytics, telemetry, error reporting, or tracking mechanisms of any kind. In fact, Void++ actively blocks Grok's own telemetry by default.

## Data Storage

All settings stay on your device. Nothing ever leaves it.

- **Plugin toggles, themes, custom CSS** — stored locally in userscript-manager storage (`GM_setValue`) and browser IndexedDB (`VoidPP`).

## Network Requests

Void++ makes the following outbound network requests, none of which transmit user data:

- **Userscript updates** — Handled by your userscript manager against the configured `@updateURL` / `@downloadURL` on GitHub.
- **Themes** — When you import a theme by URL, Void++ downloads the CSS file you provide. This is user-initiated and optional.
- **Grok APIs** — Some plugins interact with Grok's own APIs (e.g. exporting chat history, text-to-speech downloads). These go to `grok.com`, the service you are already signed into.

## Third Parties

Void++ does not share any data with third parties. There are no ads, affiliate links, or external services.

## Contact

For questions about this policy, open an issue on [GitHub](https://github.com/0-V-linuxdo/VoidPP/issues).
