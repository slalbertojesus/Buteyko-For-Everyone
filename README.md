# Buteyko For Everyone

A Buteyko breathing practice app: settle in, measure your Control Pause, rounds of reduced breathing with recovery, then measure again. A free, open-source Android app, laid out for the **Unihertz Titan 2 Elite** (1080x1200, near-square 4.03" screen, physical keyboard).

## Features
- Same session engine as the web version: timed plan, breathing orb, air-hunger feedback that adapts breath size, Control Pause before/after, optional nose clearing.
- One-screen layout for a 9:10 display: practice setup and the session never scroll, with large − / + buttons (press and hold to repeat).
- Breath timing: in 1.5–10 s, out 2–10 s, pause 0–10 s.
- Instructions, sound and plan details open in full-screen sheets.
- Hardware keyboard: `Space` hold/release (or pause), `R` restart step, `P` pause, `S` skip, `Enter` activates the focused button.
- Data is stored as JSON files in app storage (`lightbreath.sessions.v1.json`, `lightbreath.settings.v1.json`).
- **Export JSON / Import JSON** from the History tab using the system file picker. The export format is the same array as the web app's backup, so backups move between both. Import merges by session id.
- Screen stays on during a session, Android back button handled, follows system dark mode, fully offline.

## Build
CI builds the APK on every push (Actions -> Build APK -> artifact `buteyko-for-everyone-debug-apk`). Tag `v*` to attach it to a release.

Locally (JDK 17 + Android SDK, Gradle 8.7+):

    gradle assembleDebug

APK: `app/build/outputs/apk/debug/app-debug.apk`. Install with `adb install -r app-debug.apk` or copy it to the phone.

The web UI lives in `app/src/main/assets/www/` and can be opened in a browser for quick iteration (storage falls back to localStorage).

## Safety
Not medical advice. Skip the breath holds and strong air hunger if you have severe high blood pressure, heart disease or epilepsy, or are pregnant, unless your doctor has cleared it. Don't change asthma medication or your action plan without your healthcare provider. Stop and breathe normally if you feel dizzy or panicky.

This is an independent project, not affiliated with any Buteyko organization.

## License
[MIT](LICENSE)
