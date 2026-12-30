<p align="left">
  <img src="resources/icon.png" alt="SteadyGrid Icon" width="52" align="left" />
</p>

# SteadyGrid

![Latest Release](https://img.shields.io/github/v/release/angchou/contrib-tracker?style=flat-square&color=22c55e)
![Downloads](https://img.shields.io/github/downloads/angchou/contrib-tracker/total?style=flat-square&color=3b82f6)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-64748b?style=flat-square)
![Tests](https://img.shields.io/badge/tests-83%20passing-10b981?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-a855f7?style=flat-square)

Students and working professionals often split their habits, class/work schedules, focus timers, and rest planning across half a dozen disconnected apps — losing sight of consistency and burning out without noticing. **SteadyGrid** brings them all into one fast, **100% local-first** desktop workspace: track daily progress with GitHub-style heatmaps, organize your week visually, stay in deep focus without distractions, and monitor your workload sustainably.

![SteadyGrid Dashboard](docs/screenshots/dashboard.png)

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/daycontrib.png" alt="Tracker Contribution Heatmap — Day View" width="100%" />
      <br />
      <em>Tracker Heatmap — Day View &amp; Streak Stats</em>
      <img src="docs/screenshots/daycontrib-1.png" alt="Tracker Contribution Heatmap — Day View" width="100%" />
      <br />
      <em>Tracker Heatmap — Day View &amp; Streak Stats</em>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/monthcontrib.png" alt="Tracker Contribution Heatmap — Week View" width="100%" />
      <br />
      <em>Tracker Progress — Week View &amp; Weekly Targets</em>
    </td>
  </tr>
</table>

## Standout Highlights

- **Single-Screen Visual Analytics Dashboard**: Zero-scroll overview featuring 5 KPI gauges (including Momentum), a dual-area **Activity vs. Focus** trend chart with adaptive theme-aware contrast colors, quick check-in sparklines, a tracker share donut, a Heatmap / 14-day bar toggle, and a borderless proportional **Today's Timeline**.
- **Smart Workload & Anti-Burnout Indicator**: Transparent 5-signal sustainability score (`0–100`) that merges overlapping time blocks (never double-counting), retains finished task hours via `completedWorkLogs`, flags unbroken stretches and late-night work, rewards upcoming recovery Breaks, and adapts to `7h / 8h / 10h` daily caps.
- **Dual-Mode Focus Engine & Desktop Edge Tag**:
  - **Fullscreen Zen Mode**: Pure solid light/dark distraction-free stage showing `HH:MM:SS` in **Stopwatch** or **Countdown** (`15m–60m` quick presets + direct `H:M:S` input), automatically hiding mode controls once started.
  - **Always-on-Top Edge Tag**: Frameless transparent floating tag that hides the main window, auto-docks to the left or right screen edge as you work across other apps, or hides silently into the background via the **System Tray**.
  - Both Stopwatch and Countdown sessions `>= 60s` automatically feed Focus Analytics.
- **Community Template Packs Library**: Starts with 4 deletable starter packs (*Student & Exam*, *Work & Deep Focus*, *Health & Balance*, *Project / Hackathon*), supports 1-click deduplicated pack installs, lets you export your active trackers to portable `.contrib-pack.json` files, and imports community packs straight into your persistent local library.
- **Interactive Live-Demo Onboarding**: First-time guided spotlight tour powered by a non-destructive in-memory demo dataset — explore real charts, schedules, and micro-demos before choosing **Keep Sample Data** or **Start Fresh**.
- **Shareable Progress Cards**: Export 2× HiDPI Canvas Bento recap cards in `16:9` or `1:1`, choose from 4 curated themes, include your avatar, toggle **Privacy Mode** to hide individual tracker names, and **Copy Image** or **Download PNG** in one click.
- **Unified Weekly Schedule & Overall Calendar**: Drag-and-drop 7-day grid with 30-minute snapping, resize handles, multi-lane overlap packing, all-day tasks, flexible boolean/count trackers, independent **Break** periods that automatically prune uncompleted scheduled blocks, and zero-dependency **Google Calendar `.ics` import** with duplicate detection.
- **Built-in AI Assistant**: Docked right-edge tab supporting **Google Gemini** and **OpenAI-compatible / local Ollama** endpoints. Context-aware planning with review-before-apply previews, duplicate prevention, impact warnings, 1-click **Undo**, 20 system actions, and 8 slash skills (`/review-week`, `/plan-today`, `/auto-schedule`, `/catch-up`, `/check-conflicts`, `/tidy`, `/new-habit`, `/break`).
- **Local-First, Bilingual & Auto-Updating**: All data stays on disk as portable JSON/CSV, API keys are encrypted locally via Electron `safeStorage`, full **Vietnamese & English** UI, Light/Dark/System themes, System Tray quick-logging, customizable reminders, and seamless auto-updates via GitHub Releases.

## Download

Go to **[Latest Release](https://github.com/angchou/contrib-tracker/releases/latest)** to download the installer for your OS, or browse **[All Versions](https://github.com/angchou/contrib-tracker/releases)**.

| Platform | File | Notes |
| :--- | :--- | :--- |
| **Windows (Installer)** | `SteadyGrid-*-win-x64.exe` | Recommended — Start Menu & Desktop shortcut, **auto-update** |
| **Windows (Portable)** | `SteadyGrid-*-win-portable-x64.exe` | No install required, run directly |
| **Linux (Ubuntu / Debian)** | `SteadyGrid-*-linux-amd64.deb` | Install with `sudo apt install ./<file>` |
| **Linux (Universal)** | `SteadyGrid-*-linux-x86_64.AppImage` | Works on most distros, **auto-update** |

> **Tip:** To pick an older version, open **[All Versions](https://github.com/angchou/contrib-tracker/releases)** and expand **Assets** under the version you want.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Desktop Shell** | Electron (frameless overlay window, System Tray, `safeStorage`, `electron-updater`) |
| **Frontend** | React 18, TypeScript, Vite (`electron-vite`), Tailwind CSS, Lucide Icons |
| **Charts & Sharing** | Custom zero-dependency SVG charts & 2× HiDPI HTML5 Canvas renderer |
| **Data & Validation** | Local atomic JSON store (`data.json`), CSV/JSON export, RFC 5545 `.ics` parser |
| **Localization** | `i18next` / `react-i18next` (English & Vietnamese) |
| **Testing & CI/CD** | Vitest (**83 unit tests** across **15 test files**), GitHub Actions (Windows & Linux) |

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
git commit -m "release: v1.4.2"
git tag v1.4.2
git push && git push --tags
```

GitHub Actions automatically tests, builds for Windows and Linux, and publishes the release assets with auto-update metadata.

## License

MIT
