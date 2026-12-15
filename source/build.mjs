import { build } from 'esbuild'; import { execSync } from 'child_process'; import fs from 'fs';
execSync('npx tailwindcss -c tailwind.config.cjs -i src/in.css -o dist/app.css --minify', { stdio: 'inherit' });
const r = await build({ entryPoints: ['src/App.jsx'], bundle: true, minify: true, write: false, format: 'iife', jsx: 'automatic', external: ['html2canvas', 'dompurify', 'canvg'], define: { 'process.env.NODE_ENV': '"production"' } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('dist/app.css', 'utf8');
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Mixed Americano</title>
<meta name="claude:search" content="A courtside scoring app for a Mixed Americano padel tournament with 16 players on 4 courts over 8 rounds. Set up the roster, generate a balanced draw where every man partners every woman once, enter scores with big steppers or a countdown timer, and follow live standings and per-player match history. Dark scoreboard look with lime accents and a widescreen TV board mode.">
<meta name="theme-color" content="#0B1117"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${css}</style></head><body><div id="root"><p style="padding:24px;color:#fff;font-family:system-ui">Loading tournament…</p></div><script>${js}</script></body></html>`;
const icon = 'data:image/png;base64,' + fs.readFileSync('pwa/icon-180.png').toString('base64');
const artifactHtml = html.replace('<meta name="theme-color"', `<link rel="apple-touch-icon" href="${icon}"><link rel="icon" type="image/png" href="${icon}"><meta name="theme-color"`);
fs.writeFileSync('dist/index.html', artifactHtml);
// Offline (PWA) copy: same app plus manifest, icons and a service worker.
const pwaHead = '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" type="image/png" href="icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Americano"><meta name="theme-color"';
const swReg = `<script>if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost')){addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))}</script>`;
fs.mkdirSync('dist-pwa', { recursive: true });
fs.writeFileSync('dist-pwa/index.html', html.replace('<meta name="theme-color"', pwaHead).replace(/<\/body><\/html>$/, swReg + '</body></html>'));
for (const f of ['sw.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']) fs.copyFileSync('pwa/' + f, 'dist-pwa/' + f); console.log('bytes', html.length);
