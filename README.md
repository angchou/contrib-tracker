# ContribTracker

![Latest Release](https://img.shields.io/github/v/release/angchou/contrib-tracker?style=flat-square&color=22c55e)
![Downloads](https://img.shields.io/github/downloads/angchou/contrib-tracker/total?style=flat-square&color=3b82f6)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-64748b?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-a855f7?style=flat-square)

A local-first desktop habit, contribution, and schedule tracker built with Electron, React, TypeScript, and Tailwind CSS. Track daily consistency with GitHub-style heatmaps, organize your week in a visual calendar, and configure your workspace with a built-in AI assistant — all stored locally on your machine.

## Download

Go to **[Latest Release](https://github.com/angchou/contrib-tracker/releases/latest)** to download the installer for your OS, or browse **[All Versions](https://github.com/angchou/contrib-tracker/releases)**.

| Platform | File | Notes |
| :--- | :--- | :--- |
| **Windows (Installer)** | `ContribTracker-*-win-x64.exe` | Recommended — Start Menu & Desktop shortcut, **auto-update** |
| **Windows (Portable)** | `ContribTracker-*-win-portable-x64.exe` | No install required, run directly |
| **Linux (Arch / CachyOS)** | `ContribTracker-*-linux-x64.pacman` | Install with `sudo pacman -U <file>` |
| **Linux (Ubuntu / Debian)** | `ContribTracker-*-linux-amd64.deb` | Install with `sudo apt install ./<file>` |
| **Linux (Universal)** | `ContribTracker-*-linux-x86_64.AppImage` | Works on most distros, **auto-update** |

> **Tip:** To pick an older version, open **[All Versions](https://github.com/angchou/contrib-tracker/releases)** and expand **Assets** under the version you want.

## Key Features

- **Heatmaps & Analytics Dashboard**: GitHub-style contribution heatmaps (day, week, and month views) with streaks, completion rates, and quick check-ins.
- **Weekly Schedule (7-Day Grid)**: Drag-and-drop timeline with 30-minute snapping, drag-to-create tasks, resize blocks, all-day tasks, break banners, and sidebar tracker scheduling.
- **Overall Calendar**: Unified monthly calendar combining tracker due dots, Tracker Time blocks (merged star indicator), standalone day tasks, and break periods — with tracker filtering and Shift+Click jump to the weekly schedule.
- **Flexible Trackers & Breaks**: Boolean (Yes/No) or count-based trackers with active weekdays, start/end dates, automatic end-date handling, resume with preserved paused gaps, and independent Break periods that automatically prune uncompleted Tracker Time.
- **Built-in AI Assistant (`Ctrl+K`)**: Sliding right-side chat drawer supporting **Google Gemini** and **OpenAI-compatible / local Ollama** endpoints. Includes context-aware planning, duplicate prevention, impact warnings, 1-click Undo, 20 system actions, and 8 quick slash skills (`/review-week`, `/plan-today`, `/auto-schedule`, `/catch-up`, `/check-conflicts`, `/tidy`, `/new-habit`, `/break`).
- **Google Calendar `.ics` Import**: Zero-dependency RFC 5545 parser with preview and duplicate detection.
- **Local-First & Bilingual**: 100% local JSON storage (with JSON/CSV backup & restore), encrypted API key storage via Electron `safeStorage`, light/dark/system themes, Vietnamese & English UI, system tray, and daily reminders.
- **Auto-Updates**: Integrated `electron-updater` via GitHub Releases with automated cross-platform builds (Windows & Linux).

## Development

```bash
npm install
npm run dev
```

### Scripts

```bash
npm run typecheck   # Type-check main and renderer
npm run test        # Run Vitest unit tests
npm run build       # Build production bundles
npm run dist:linux  # Package Linux AppImage, deb, pacman
npm run dist:win    # Package Windows NSIS & portable installers
```

## Releasing a New Version

Bump the `version` in `package.json`, then commit and push a `v*` tag:

```bash
git add .
git commit -m "release: v1.0.1"
git tag v1.0.1
git push && git push --tags
```

GitHub Actions automatically tests, builds for Windows and Linux, and publishes the release assets with auto-update metadata.

## License

MIT
