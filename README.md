# Light Breath (Android)

A Buteyko breathing practice app: settle in, measure your Control Pause, rounds of reduced breathing with recovery, then measure again. Android port of the single-file web app, laid out for the **Unihertz Titan 2 Elite** (1080x1200, near-square 4.5" screen, physical keyboard).

## Features
- Same session engine as the web version: timed plan, breathing orb, air-hunger feedback that adapts breath size, Control Pause before/after, optional nose clearing.
- Compact layout for a 9:10 screen. Practice settings and the Start button stay reachable without much scrolling.
- Hardware keyboard: `Space` hold/release (or pause), `R` restart step, `P` pause, `S` skip, `Enter` activates the focused button.
- Data is stored as JSON files in app storage (`lightbreath.sessions.v1.json`, `lightbreath.settings.v1.json`).
- **Export JSON / Import JSON** from the History tab using the system file picker. The export format is the same array as the web app's backup, so backups move between both. Import merges by session id.
- Screen stays on during a session, Android back button handled, follows system dark mode, fully offline.

## Build
CI builds the APK on every push (Actions -> Build APK -> artifact `light-breath-debug-apk`). Tag `v*` to attach it to a release.

Locally (JDK 17 + Android SDK, Gradle 8.7+):

    gradle assembleDebug

APK: `app/build/outputs/apk/debug/app-debug.apk`. Install with `adb install -r app-debug.apk` or copy it to the phone.

The web UI lives in `app/src/main/assets/www/` and can be opened in a browser for quick iteration (storage falls back to localStorage).

Not medical advice; see the in-app "Before you start" notes.
