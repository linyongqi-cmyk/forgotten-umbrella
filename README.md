# Forgotten Umbrella

An art-map website and installable PWA documenting forgotten umbrellas in public space.

## Local preview

Requires [Node.js](https://nodejs.org/) 20 or newer (see `.nvmrc`). On a new clone, install local dependencies first:

```bash
npm install
npm start
```

Then open:

- Local (with admin editor & Book Studio): `http://127.0.0.1:4173/`
- Same-Wi-Fi mobile preview (public view only; editor & API blocked with `403`): printed in the terminal on startup

Opening `index.html` via `file://` is not supported.

## Project structure

### Public site (deployed via `scripts/public-files.cjs` whitelist)
- `index.html` + `app.js` + `js/*.mjs`: map controller, topbar, search, archive, statistics, detail sheet, lightbox, and weather timeline (native ES modules).
- `styles/01~06*.css`: public stylesheets (base/welcome/map, detail/lightbox, archive/about, theme polish, motion/topbar, legend hint).
- `sw.js` + `manifest.json` + `assets/icons/`: PWA offline caching and icons.
- `config.js`: domain-restricted Google Maps JavaScript API key.
- `data/`: generated `umbrellas.json` plus editable site/theme/marker/text JSON configs.
- `filebox/records/` & `filebox/welcome-pic/`: canonical record folders (`record.json`, original media, `.thumb.webp`, `.web.webp`) and welcome background.

### Local-only tools (never deployed; `127.0.0.1` only)
- `server.js` + `scripts/editor-api.mjs` + `scripts/editor-api/*.mjs`: local dev server and `/api/*` backend handlers.
- `editor.js` + `js/editor/*.mjs` + `styles/editor/01~05*.css`: visual admin editor (bottom floating toolbar).
- `book-studio/` + `scripts/book-api.mjs`: standalone local photo-curation studio for print/InDesign exports (`/book-studio/`).
- `scripts/`: data build, image derivative generation, table/book export, Google submissions pull, translation scan, staging, and unit tests (`node --test scripts/*.test.mjs`).

## Common commands

```bash
npm run records:build        # Rebuild data/umbrellas.json from filebox/records/**/record.json
npm run records:sync-media   # Sync new/renamed media files into each record.json
npm run records:format       # Normalize all record.json files with inline Chinese notes
npm run images:build         # Generate missing .thumb.webp (400px) and .web.webp (1280px)
npm run i18n:scan            # Check untranslated/inconsistent fields (-- --all for full scan)
npm run book:export          # Export versioned InDesign CSV + shared images to iCloud
npm run submissions:pull     # Pull new Google Form submissions into submission(pending)
```

> Local editor saves update `record.json` and rebuild `data/umbrellas.json` automatically. Treat `data/umbrellas.json` as generated output — never edit it by hand.

## Documentation & publishing

- Authoritative AI & architecture guide: [`AGENTS.md`](AGENTS.md) (`CLAUDE.md` points there).
- Latest progress & frontend version: [`HANDOVER.md`](HANDOVER.md); recent changelog: [`CHANGELOG.md`](CHANGELOG.md).
- Detailed playbooks (updating, translation, submissions, UI icon spec): [`docs/`](docs/).
- Publishing uses GitHub Pages via `.github/workflows/deploy.yml` and `scripts/stage-public-site.mjs` (staging only files listed in `scripts/public-files.cjs`). Local commits stay offline until pushed.
