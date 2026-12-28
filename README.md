# Weight Tracker PWA

Includes waist-to-height ratio, a Monday-first interactive measurement calendar, chart tooltips, and a system/light/dark theme selector. The theme is stored locally on the device.

Copy the contents of this folder into your existing repository root. Keep the existing .github/workflows/build-container.yml file; the workflow still builds the Containerfile and tests port 8080.

## Deploy using GitHub Actions

    git add Containerfile weight-tracker.html manifest.webmanifest sw.js httpd.conf icons/ .dockerignore
    git commit -m "Add installable offline PWA"
    git push origin main

Wait for the GHCR publishing job to finish. On the server:

    podman pull ghcr.io/rorybricks/weight-tracker:latest
    podman run -d --replace --name weight-tracker --restart=unless-stopped \
      --read-only --cap-drop=ALL --security-opt=no-new-privileges \
      -p 8080:8080 ghcr.io/rorybricks/weight-tracker:latest

Keep your existing Caddy reverse proxy and Let's Encrypt setup. Use the same HTTPS hostname, including the same port, to preserve the browser origin. A plain HTTP LAN IP does not provide the secure context required for service workers.

## Installation

- Android Chrome: open the HTTPS site, then use Install app if available or the browser's installation menu.
- iPhone Safari: open the HTTPS site, Share, Add to Home Screen; enable Open as Web App where offered.
- First open the app online and let the offline service worker install. Then it can load from the cached shell when the server is unreachable.

## Data

Measurements and goals are still stored in localStorage. They are not uploaded to the server or cached by the service worker. Different devices, browsers and some installed web app contexts may have separate storage. Export a JSON backup before changing origins or installing on a new device, and import it if needed.

## Verify the deployed PWA

    curl -I https://YOUR-HOST/manifest.webmanifest
    curl -I https://YOUR-HOST/sw.js

The first should serve application/manifest+json; the latter should serve JavaScript.
In Chrome DevTools, Application > Manifest and Service Workers should show the manifest and activated worker. Open the app online once, then switch to offline and reload to test.

HTML is network-first to receive updates when the server is reachable. If changing the offline shell asset list, bump the CACHE version in sw.js. Do not clear browser/site data unless you have an exported backup.
