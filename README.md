# ATOMIX — 3D Chemistry Lab

Cross-platform project prepared for GitHub Actions builds. The existing ChemLab 3D experience is retained as the shared web UI.

## Project layout

- `web/` — browser/PWA edition for Android, Windows, Linux and classroom smartboards with a modern browser.
- `android/` — Android WebView application with Google ML Kit Digital Ink and Text Recognition bridges.
- `desktop/` — Electron desktop wrappers for Windows and Linux.
- `.github/workflows/build.yml` — builds Android APK, web artifact, Windows installer and Linux packages in GitHub Actions.

## Build using GitHub Actions (no Android Studio required on your phone)

1. Upload the **contents** of this ZIP to the root of your private GitHub repository (so `.github`, `android`, `desktop`, `web`, and `README.md` appear at the repository root).
2. Commit the upload to `main` (or `master`).
3. Open the repository's **Actions** tab and wait for **Build ATOMIX** to finish.
4. Open the completed workflow run and download the artifacts: `ATOMIX-Android-APK`, `ATOMIX-Web`, `ATOMIX-Windows`, and `ATOMIX-Linux`.
5. Download `app-debug.apk` from the Android artifact to your phone to test.

You may also run the workflow manually from Actions → Build ATOMIX → Run workflow.

## Platform notes

- The web edition is the broadest compatibility route for smartboards. It requires a modern browser; exact touch/stylus behaviour depends on the board.
- Google ML Kit is included only in the Android native wrapper. Browser/Windows/Linux use the app's built-in browser recognition unless a separate native recognition provider is added later.
- The Android APK produced by this workflow is a **debug/testing APK**, not a production-signed Play Store release. Commercial release signing and subscription/payment services must be configured separately before selling.
- This repository intentionally has no open-source licence. Keep it private while developing the commercial product.
- No payment keys, signing keys, or API secrets are included. Never commit secrets.

## Commercial roadmap

ATOMIX standard edition: intended one-time purchase. ATOMIX JEE SPECIAL: separate product with yearly subscription. Payment verification must happen on a secure backend; never trust a client-side payment flag.
