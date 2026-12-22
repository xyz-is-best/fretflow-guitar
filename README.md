# FretFlow — Smart Guitar Coach (PWA)

Free, offline-ready guitar learning Progressive Web App with real-time pitch & chord detection, spaced repetition (SM-2), adaptive skill progression, barre-free Easy Swaps, Wait Mode songs, and sample-accurate Web Audio metronome.

## Quick Local Commands
```bash
npm install        # Install dependencies
npm run dev        # Start local dev server
npm test           # Run Vitest DSP / theory / SM-2 test suite
npm run typecheck  # Strict TypeScript check
npm run build      # Build production PWA to ./dist
```

## Easy Customization Map
Everything is structured so you can tailor FretFlow to your future needs in seconds:

- **`src/config/defaults.ts`** — Default guitar type (`acoustic`), handedness, daily goal (`10` min), `adaptiveSkill`, `easyChordSwaps`, and stage promotion thresholds.
- **`src/music/musicTheory.ts`** — Chord shapes (`CHORD_LIBRARY`), **Easy Swaps** (`EASY_CHORD_SWAPS`), tunings (`TUNINGS`), scales (`SCALES`), and transition anchor analyzer.
- **`src/data/curriculum.ts`** — 5-stage roadmap (`ROADMAP_STAGES`) and playable songs/melody tabs (`SONG_LIBRARY`).
- **`src/audio/`** — Real-time MPM pitch detector, dual-resolution Goertzel chord detector, fractional-delay Karplus-Strong guitar synth, Web Audio lookahead scheduler, and mic engine.
- **`src/store/`** — Motor-skill SM-2 algorithm, adaptive stage calculation, and `localStorage` state store.

## Free HTTPS Deployment to Your Phone
Mobile browsers require HTTPS for microphone access.
1. Push this repository to GitHub (branch `main`).
2. In GitHub repo → **Settings → Pages → Build and deployment → Source**, pick **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` builds and publishes automatically to `https://<your-username>.github.io/<repo-name>/`.
4. Open that URL on your phone:
   - **iPhone (Safari)**: Share → **Add to Home Screen**
   - **Android (Chrome)**: Menu (`⋮`) → **Install App**

*(Note: Cloudflare Pages also works cleanly on mobile with zero login gates — connect the same GitHub repo with build command `npm run build` and output directory `dist`.)*
