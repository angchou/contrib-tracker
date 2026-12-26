# ContribTracker Design Rules

All typography, card/modal sizing, border widths, radii, and zoom density rules live in a single file:

- **[`src/renderer/src/styles/design-rules.css`](../src/renderer/src/styles/design-rules.css)**

Edit tokens in that file to adjust the entire application consistently across **100%**, **125%**, and **150%** zoom levels.

## Zoom Rules (`html[data-zoom]`)

`App.tsx` automatically syncs `document.documentElement.dataset.zoom` (`"100"`, `"125"`, `"150"`) from `settings.zoom`.

| Zoom | `--border-w` | `--ring-w` | `--pad-card` | `--pad-subcard` | `--pad-modal` | `--h-control` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `100%` | `1px` | `1.5px` | `16px` | `12px` | `20px` | `34px` |
| `125%` | `0.85px` | `1.25px` | `15px` | `11px` | `18px` | `33px` |
| `150%` | `0.75px` | `1px` | `13px` | `10px` | `16px` | `31px` |

## Typography Scale

| Role | Class | Token | Default |
| :--- | :--- | :--- | :--- |
| Page Title (`h1`) | `.ui-page-title` | `--fs-page-title` | `24px` |
| Section / Card Title | `.ui-card-title` | `--fs-card-title` | `14px` |
| Body / Input / Primary Button | `.ui-body` | `--fs-body` | `13px` |
| Secondary / Tab / Filter / Label | `.ui-label` | `--fs-label` | `12px` |
| Meta / Caption / Badge / Time | `.ui-meta` | `--fs-meta` | `11px` |
| Heatmap / Chart Axis Only | `.ui-micro` | `--fs-micro` | `10px` |

## Container & Control Classes

- `.ui-card`: Primary cards (`surface-card`, `hero-card`, `kpi-card`) — uses `--pad-card` and `--radius-card`.
- `.ui-subcard`: Nested cards (`elevated-box`) — uses `--pad-subcard` and `--radius-subcard`.
- `.ui-modal`: Dialog containers — uses `--pad-modal` and `--radius-card`.
- `.ui-control`: Buttons, inputs, filter pills — uses `--h-control`, `--radius-control`, `--fs-label`.
- `.ui-chip`: Compact badges and chips — uses `--radius-chip`, `--fs-meta`.

## Rules to Follow

1. **Never use arbitrary `text-[9px]`** anywhere in UI components.
2. **Never use `text-[10px]`** for labels, badges, or buttons — use `.ui-meta` (`11px`). Reserve `.ui-micro` (`10px`) strictly for compact chart/heatmap axes.
3. **Never hardcode `border: 1px`** in CSS — always use `var(--border-w)`.
4. **Layout widths:**
   - Full-width workspace views (`TodayTimelineView`, `SettingsModal`): `w-full pr-14`.
   - Centered dashboard/calendar views (`DashboardView`, `OverallCalendarView`, `TrackerDetailView`): `max-w-6xl w-full mx-auto`.

## Motion Tokens (`design-rules.css` + `index.css`)
- Single source of truth tokens: `--ease-smooth`, `--ease-pop`, `--dur-instant` (`110ms`), `--dur-fast` (`155ms`), `--dur-base` (`210ms`), `--dur-slow` (`280ms`), `--stagger-step` (`28ms`).
- **GPU-only rule:** animate only `transform` (`translate3d`/`scale`) and `opacity`. Never animate `box-shadow`, layout dimensions, or `backdrop-filter`.
- Utility classes: `.animate-page-in`, `.animate-tab-in`, `.animate-card-in`, `.animate-modal-in`, `.animate-popover-in`, `.animate-drawer-in`, `.animate-toast-in`, `.animate-pop`, `.ui-press`.
- Reduced motion is enforced automatically via `@media (prefers-reduced-motion: reduce)` and user toggle `html[data-motion="reduced"]`.
