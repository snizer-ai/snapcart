# SnapCart — Picture-Driven Household Shopping List (PWA)

A picture-driven household shopping list Progressive Web App (PWA). Snap or upload photos of household items, organize them into customizable categories, tap items running low to add them to your shopping cart, and shop offline with an aisle-grouped visual shopping list with pictures.

## Features
- **Installable PWA (`manifest.webmanifest` + `sw.js`)**: Installable on Android, desktop Chrome/Edge, and iOS ("Add to Home Screen") with offline caching for in-store use.
- **Photo-First Catalog**: Live webcam (`getUserMedia`), native phone camera/gallery upload, drag-and-drop, and clipboard paste with automatic client-side image compression.
- **Customizable Categories & Aisle Order**: Group, filter, add, reorder, and color-code categories.
- **Picture Shopping List**: Add items with quantities to your cart, check them off into an "In Basket" section, switch between Photo Cards and Compact Checklist views, print, or export/import JSON backups.

## Running & Installing

### Local Server (PC & LAN)
```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```
- On this PC: open `http://localhost:8765/` (supports Service Worker offline mode, live camera, and Chrome/Edge **Install App**).
- From another PC or phone on the same Wi-Fi: open `http://<your-pc-ip>:8765/`.

### Deploying for Android Install (Recommended)
To install SnapCart onto your Android phone with full offline caching and live camera support, host this folder on any static **HTTPS** host (such as GitHub Pages, Cloudflare Pages, or Netlify), open the URL in Android Chrome, and tap **Install App** / **Add to Home screen**.
