# ATOMIX — 3D Chemistry Lab

Cross-platform project for ATOMIX 3D Chemistry Lab. The shared HTML renderer is included for web, Android WebView and Electron desktop builds. The web edition can be hosted online; the Rxn AI endpoint is included as a Vercel serverless function.

## Project layout

- `index.html` — root web entry point for Vercel.
- `web/` — browser/PWA edition and its static assets.
- `api/reaction.js` — secure server-side online reaction research endpoint.
- `android/` — Android WebView project sources, including the ML Kit bridges.
- `desktop/` — Electron desktop wrapper sources.

## Handwriting (pen) reading

The pen pad uses three layers, then shows suggestions you tap to confirm (nothing is added silently):

1. **On-device readers** - Google ML Kit digital ink (Android app) and the built-in glyph matcher.
2. **Tesseract.js** (`ink-reader.js`) - free OCR that runs in the browser, desktop app and Android WebView; it loads from the jsDelivr CDN, so it needs internet the first time.
3. **Online chemistry-aware corrector** (`api/formula.py`, Python on Vercel, free, no AI key). It combines all readings, repairs look-alike mistakes with a handwriting-confusion model (`H3PN8` -> `H3PO4`, `H2S04` -> `H2SO4`, `NaCI` -> `NaCl`), rejects formulas whose oxidation states cannot balance, and confirms the best candidates in PubChem.

Android / desktop builds must know where the API lives: set `window.ATOMIX_API_BASE = "https://your-project.vercel.app"` in `api-config.js` (all copies), and set `APP_ORIGIN` in Vercel for CORS. Test the corrector offline with `python3 -I tests/test_formula_ai.py`.

## Platform notes

- The web edition is the broadest compatibility route for smartboards. It requires a modern browser; exact touch/stylus behaviour depends on the board.
- Google ML Kit is included only in the Android native wrapper. Browser/Windows/Linux use the app's built-in browser recognition unless a separate native recognition provider is added later.
- This ZIP contains Android project source, not a prebuilt APK or Gradle wrapper. Build it in Android Studio or a configured Gradle environment. A debug APK is for testing only; production signing must be configured separately.
- This repository intentionally has no open-source licence. Keep it private while developing the commercial product.
- No payment keys, signing keys, or API secrets are included. Never commit secrets.

## Commercial roadmap

ATOMIX standard edition: intended one-time purchase. ATOMIX JEE SPECIAL: separate product with yearly subscription. Payment verification must happen on a secure backend; never trust a client-side payment flag.

## Latest changes

- **Drag handle** (no labeled buttons): drag toward the top for full 3D structure, toward the bottom for full properties, or leave in the middle for split. Snaps on release.
- **Rxn tab**: enter reactants only (for example `Pb(NO3)2 + KI`), or paste a full equation. Curated rules infer supported products, balance common ionic precipitation reactions, and automatically launch the 3D Lab animation. When the online predictor returns a product equation for reactants that have known ATOMIX 3D models but no custom lab rule, ATOMIX uses a clearly labelled schematic, reaction-type-driven animation. Unknown formulas or unknown physical states can still be researched, but are not given a misleading beaker animation. Hosted online AI prediction and source-backed compound records use a Vercel serverless function; the Gemini key stays on the server, never in the app.
  - The reaction review includes a balanced equation, reactants/products, reaction classification, net ionic equation when returned by the online model, mechanism overview, reagents/catalysts, conditions and factors, redox roles, significance, related reaction families, energy/rate, expected observations, uncertainty and safety context.
- **Sodium thiosulfate (Na₂S₂O₃)** curated structure (fixes wrong Na2O3S2 atom packing). Formula-order aliases map variants to curated models.
- Gemini UI removed. Handwriting pad enlarged. Lab molecule models scaled down.
- Precipitation visuals: added a 560-point suspended-solid cloud that nucleates, drifts, aggregates and settles into the beaker sediment; colour is driven by the predicted precipitate. It is a qualitative visual effect, not molecular dynamics.
- Rxn reliability: added a startup API health check with explicit local/online/AI-configured states; excluded `/api/*` from service-worker caching to prevent stale app-shell responses from masking the live API; bounded the Gemini request to avoid hanging serverless invocations.
- Graphics: upgraded molecule and lab rendering with higher-resolution geometry, physically based materials, subtle procedural surface detail, multi-direction studio lighting, ACES tone mapping and improved glass/liquid highlights. The same renderer is used by web, Android and desktop builds.

## Online reaction research setup (required for full online product prediction)

The app must be opened from its deployed HTTPS website (not a `content://` or `file://` preview). The repository includes `api/reaction.js` and `vercel.json` for the online endpoint. The Rxn screen now performs a visible startup health check and distinguishes: hosted API connected with AI enabled, hosted API connected without a Gemini key, local-only mode, and a genuine endpoint/network failure. The service worker explicitly bypasses `/api/*` so it cannot accidentally serve the cached app shell in place of an API response.

1. Import this repository into Vercel and deploy it with the repository root as the project root. The root `index.html` and `api/reaction.js` are included for this deployment path.
2. In Vercel → Project → Settings → Environment Variables, add `GEMINI_API_KEY` with a key created in Google AI Studio. Add `GEMINI_MODEL=gemini-3.8-flash` and `APP_ORIGIN=https://YOUR-PROJECT.vercel.app`. For an Electron `file://` build, set `ALLOW_NULL_ORIGIN=true` only if you want that desktop renderer to call the public endpoint. For Android builds, edit `android/app/src/main/assets/api-config.js` and set `window.ATOMIX_API_BASE` to that same HTTPS URL before creating the APK. The web/PWA uses the same-origin API automatically.
3. Redeploy, then open the deployed `https://...vercel.app` URL. The endpoint `https://YOUR-DOMAIN/api/reaction` should answer a GET health check and the Rxn tab should show online status.
4. Rebuild the Android APK after changing `api-config.js` if you want the installed app to use the online endpoint. Never paste the API key into `index.html`, `api-config.js`, commit it to GitHub, or share it in a screenshot.

Without a deployed endpoint and server key, the curated local reaction rules still work for supported pairs, but unrestricted product inference and AI-generated information are not available. Online source requests are made by the server-side function, not directly from the mobile browser. `content://` file previews cannot use the hosted same-origin API.


## Handwriting chemistry AI and platform configuration

The handwriting formula endpoint uses the local formula parser, common-chemistry
plausibility checks and a Gemini second opinion. Gemini is server-side only:
set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.8-flash` in the Vercel project
environment and redeploy. The app never embeds the secret. When the key is
absent or Gemini is unavailable, the deterministic local corrector remains
available and the interface identifies that state rather than claiming that
Gemini checked the formula.

AI output is not treated as chemical proof. Each suggested formula is parsed
and screened locally, compared with the observed handwriting, and shown as a
tap-to-confirm suggestion. Model-generated suggestions are not represented as
PubChem-verified records.

The Electron renderer uses `desktop/renderer/api-config.js` to reach the same
HTTPS API as the Android WebView. The browser/PWA continues to use same-origin
API routes.
