# Mixed Americano

Courtside scoring app for a 16-player Mixed Americano padel tournament (8 men, 8 women, 4 courts).
This repository hosts the offline, installable copy on GitHub Pages.

On an iPad or iPhone: open the Pages address in Safari, tap Share > Add to Home Screen, then open it once while online. It then works without internet. Scores and saves stay on that device.

`source/` holds the React source. Build with `npm install` then `node build.mjs` inside `source/`; copy `dist-pwa/*` to the repository root and bump `VERSION` in `sw.js` so devices pick up the new version.
