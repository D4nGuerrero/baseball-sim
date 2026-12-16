# ⚾ Baseball Sim

A browser baseball game: step up to the plate, watch the defense, or fast-forward a game. It runs on a Rust simulation engine compiled to WebAssembly and a Three.js 3D view.

Live at **https://dannyg.dev/baseball-sim/** (the short address https://dannyg.dev/baseballsim/ forwards there).

This project was split out of [D4nGuerrero/mlb](https://github.com/D4nGuerrero/mlb), where it lived at the `/underground-baseball` route. The game's git history came along with it.

## Getting started

```sh
npm ci
npm run dev        # dev server
npm run build      # production build into dist/
npm run preview    # serve dist/
```

The base path is a single constant, `BASE_PATH` in [`src/config/site.js`](src/config/site.js). Vite's `base`, the router basename and the PWA scope all come from it.

## Engine and tests

The engine lives in [`engine/`](engine/README.md) (Rust, crate `diamond`). The compiled `src/features/simulation/diamond.wasm` is committed, so a normal build doesn't need Rust.

```sh
npm run build:engine   # rebuild diamond.wasm (needs Rust + wasm32-unknown-unknown)
npm run check:sim      # TypeScript check of the game code
npm run test:engine    # cargo test + the headless Node engine tests
```

## Layout

- `src/features/simulation/`: game code, styles, audio and the compiled engine
- `src/main.jsx`, `index.html`: the standalone app shell (routes `/` and `/simulator`)
- `src/utils/`, `src/hooks/`, `src/components/`: small helpers copied from the MLB app
- `public/`: 3D models (`.glb`) and icons
- `scripts/`: offline tools that bake the game audio

## Credits and licenses

- **Bat model:** ["Simple Bat"](https://sketchfab.com/3d-models/simple-bat-5a82c01f6d284e3089b8c0069cb8773f) by Blender3D, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It was rescaled and converted for the game (`public/simple-bat.glb`).
- **Audio:** the stadium sounds in `src/features/simulation/audio/` are CC0, as far as I know. `mitt.mp3` is synthesized by `scripts/mitt.py`. The other clips were cut by `scripts/stadium-sound.py` from a supplied recording (`sound.mp4`), which is not in the repo, so confirm that recording is CC0 before publishing.
- **UI components:** the buttons and tabs in `src/features/simulation/ui.tsx` are adapted from shadcn/ui (MIT).
- ⚠️ **Viking helmet:** `public/viking-helmet.glb` is a fan-made copy of the Iron Helmet from The Elder Scrolls V: Skyrim. It's fine for testing, but **don't use it in a published build** unless it's replaced with an original or properly licensed model.
- Team names, logos and player names belong to MLB and the clubs. This is an unofficial fan project.

Private. All rights reserved unless noted above.
