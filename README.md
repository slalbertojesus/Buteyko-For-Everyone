<div align="center">

# Buteyko For Everyone

**A free, open-source Buteyko breathing practice app for Android, designed for small near-square screens.**

[![Build](https://github.com/slalbertojesus/Buteyko-For-Everyone/actions/workflows/build.yml/badge.svg)](https://github.com/slalbertojesus/Buteyko-For-Everyone/actions/workflows/build.yml)
[![Release](https://img.shields.io/github/v/release/slalbertojesus/Buteyko-For-Everyone)](https://github.com/slalbertojesus/Buteyko-For-Everyone/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[**Download the APK**](https://github.com/slalbertojesus/Buteyko-For-Everyone/releases/latest)

<img src="docs/screenshots/setup.png" width="260" alt="Practice setup: session length and In, Out and Pause timing"> <img src="docs/screenshots/session.png" width="260" alt="A reduced breathing round with the breathing orb and air hunger control"> <img src="docs/screenshots/dark.png" width="260" alt="Practice setup in dark mode">

</div>

## Features

- **Guided sessions** of 5 to 45 minutes, with a breathing orb to follow.
- **Your own pace:** breathe in 1.5–10 s, out 2–10 s, pause 0–10 s.
- **Control Pause** measured before and after each session.
- **Air hunger feedback** that adapts how small your breaths should be.
- **Optional nose clearing** before you start.
- **History** with a Control Pause chart, session notes, and JSON export and import.
- **One-screen layout:** setup and session never scroll, with large buttons. Light and dark mode.
- **Private and offline:** no internet permission, no account, no ads, no tracking.

## Install

Requires Android 10 or newer.

1. Download `buteyko-for-everyone.apk` from the [latest release](https://github.com/slalbertojesus/Buteyko-For-Everyone/releases/latest).
2. Open it on your phone and allow installing from that source when asked.

> [!IMPORTANT]
> Releases are currently debug builds, and each one is signed with a new key, so Android will not install a new version over an old one. Before updating, use **History → Export JSON**, uninstall, install the new version, then **Import JSON**.

## How a session works

1. **Settle in** and breathe through your nose.
2. **Control Pause:** after a normal exhale, hold until the first urge to breathe.
3. **Rounds** of reduced breathing, each followed by recovery.
4. **Control Pause again**, to compare with the first.

Breath holds are not counted in the session length.

## Keyboard shortcuts

For phones with a physical keyboard, such as the Unihertz Titan 2 Elite:

| Key | Action |
| --- | --- |
| `Space` | Start or release a hold, otherwise pause |
| `P` | Pause or resume |
| `R` | Restart the step |
| `S` | Skip the step |
| `Enter` | Press the focused button |

## Build from source

You need JDK 17, the Android SDK (API 34) and Gradle 8.7 or newer.

```sh
git clone https://github.com/slalbertojesus/Buteyko-For-Everyone.git
cd Buteyko-For-Everyone
gradle assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
```

The app is a small Java `WebView` shell around plain HTML, CSS and JavaScript, with no libraries:

```
app/src/main/assets/www/   interface and session engine
app/src/main/java/         Android shell: storage, file export and import, screen awake
```

You can open `app/src/main/assets/www/index.html` in a desktop browser to work on the interface; data is then kept in `localStorage`.

## Contributing

Issues and pull requests are welcome. For a larger change, please open an issue first. If you change the layout, check it on a 1080×1200 screen.

## Safety

This app is not medical advice. Skip the breath holds and strong air hunger if you have severe high blood pressure, heart disease or epilepsy, or are pregnant, unless your doctor has cleared it. Don't change asthma medication or your asthma action plan without your healthcare provider. Stop and breathe normally if you feel dizzy or panicky.

This is an independent project, not affiliated with any Buteyko organization.

## License

[MIT](LICENSE). The bundled [Inter](https://github.com/rsms/inter) font is under the [SIL Open Font License](app/src/main/assets/www/fonts/Inter-LICENSE.txt).
