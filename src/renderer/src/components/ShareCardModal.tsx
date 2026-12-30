import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, EyeOff, Share2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  buildCombinedDayMatrix,
  calculateGlobalStats,
  getTodayString,
  isTrackerDueOnDate,
  isTrackerEnded
} from '../../../shared/aggregations';
import {
  calculateFocusSummary,
  formatFocusHoursShort
} from '../../../shared/focusUtils';
import { getLevelColor, PALETTES } from '../../../shared/palettes';
import { entryKey } from '../../../shared/types';
import type { AppData } from '../../../shared/types';
import { ToggleSwitch } from './ui/ToggleSwitch';

type ShareRange = '7d' | '30d' | 'year';
type ShareTheme = 'dark' | 'light' | 'accent';

interface ShareCardModalProps {
  data: AppData;
  onClose: () => void;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  data,
  onClose
}) => {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [range, setRange] = useState<ShareRange>('7d');
  const [cardTheme, setCardTheme] = useState<ShareTheme>('dark');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const today = getTodayString();
  const year = new Date().getFullYear();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const metrics = useMemo(() => {
    const activeTrackers = data.trackers.filter(
      (tr) => !tr.archived && !isTrackerEnded(tr, today)
    );
    const completedTrackerDates = new Set<string>();
    for (const dt of data.dayTasks ?? []) {
      if (dt.trackerId && dt.completed) {
        completedTrackerDates.add(entryKey(dt.trackerId, dt.date));
      }
    }

    const daysCount = range === '7d' ? 7 : range === '30d' ? 30 : 365;
    let due = 0;
    let done = 0;
    const activeDaysSet = new Set<string>();
    const trackerCounts = new Map<string, number>();

    for (let i = 0; i < daysCount; i++) {
      const d = addDays(today, -i);
      if (range === 'year' && !d.startsWith(String(year))) continue;
      for (const tr of activeTrackers) {
        if (!isTrackerDueOnDate(tr, d)) continue;
        due++;
        const entry = data.entries[entryKey(tr.id, d)];
        const isDone =
          (entry && entry.value > 0) ||
          completedTrackerDates.has(entryKey(tr.id, d));
        if (isDone) {
          done++;
          activeDaysSet.add(d);
          trackerCounts.set(tr.id, (trackerCounts.get(tr.id) ?? 0) + 1);
        }
      }
    }

    const ratePct = due > 0 ? Math.round((done / due) * 100) : 0;
    const globalStats = calculateGlobalStats(data.entries, data.trackers, year, today);
    const focusSummary = calculateFocusSummary(data.focusSessions, today);

    let focusSec = 0;
    const startBound =
      range === '7d'
        ? addDays(today, -6)
        : range === '30d'
          ? addDays(today, -29)
          : `${year}-01-01`;
    for (const fs of data.focusSessions ?? []) {
      if (fs.date >= startBound && fs.date <= today) {
        focusSec += fs.durationSeconds;
      }
    }

    const topTrackers = activeTrackers
      .map((tr) => ({
        name: tr.name,
        color: (PALETTES[tr.palette] ?? PALETTES.sage).swatch,
        count: trackerCounts.get(tr.id) ?? 0
      }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const matrix = buildCombinedDayMatrix(
      year,
      data.settings.weekStart,
      data.entries,
      data.trackers,
      completedTrackerDates
    );

    return {
      ratePct,
      bestStreak: globalStats.bestStreak,
      activeDays: range === 'year' ? globalStats.yearActiveDays : activeDaysSet.size,
      focusText: formatFocusHoursShort(
        focusSec || focusSummary.weekSeconds,
        data.settings.language
      ),
      topTrackers,
      matrix,
      dateRangeLabel:
        range === '7d'
          ? `${addDays(today, -6)} → ${today}`
          : range === '30d'
            ? `${addDays(today, -29)} → ${today}`
            : String(year)
    };
  }, [data, range, today, year]);

  // Paint crisp 2x HiDPI canvas card
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = 1080;
    const H = 608;
    const DPR = 2;
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(DPR, DPR);

    const paletteSpec = PALETTES[data.profile.accentColor] ?? PALETTES.sage;
    const isLight = cardTheme === 'light';
    const accent = isLight ? paletteSpec.accentLight : paletteSpec.accentDark;

    // 1. Background
    if (cardTheme === 'dark') {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#0b101b');
      grad.addColorStop(1, '#121a2b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else if (cardTheme === 'light') {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(1, '#eef2f7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#0c1220');
      grad.addColorStop(0.55, '#131d33');
      grad.addColorStop(1, '#0e1726');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Soft ambient radial glow
    const glow1 = ctx.createRadialGradient(140, 80, 20, 140, 80, 420);
    glow1.addColorStop(0, `${accent}${cardTheme === 'accent' ? '44' : '24'}`);
    glow1.addColorStop(1, 'transparent');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, W, H);

    const glow2 = ctx.createRadialGradient(W - 120, H - 80, 20, W - 120, H - 80, 380);
    glow2.addColorStop(0, `${accent}${cardTheme === 'accent' ? '33' : '18'}`);
    glow2.addColorStop(1, 'transparent');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    const textPrimary = isLight ? '#0f172a' : '#f8fafc';
    const textSecondary = isLight ? '#475569' : '#94a3b8';
    const cardBg = isLight ? 'rgba(255,255,255,0.88)' : 'rgba(22, 31, 48, 0.78)';
    const cardBorder = isLight ? 'rgba(15,23,42,0.09)' : 'rgba(148,163,184,0.16)';

    // Outer subtle frame
    drawRoundRect(ctx, 20, 20, W - 40, H - 40, 28);
    ctx.strokeStyle = cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 2. Header: Avatar + Name + Period Pill
    const padX = 56;
    const headerY = 58;
    ctx.beginPath();
    ctx.arc(padX + 26, headerY + 26, 26, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    const initials = (data.profile.displayName || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('');
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px "Bricolage Grotesque", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'U', padX + 26, headerY + 27);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = textPrimary;
    ctx.font = '700 28px "Bricolage Grotesque", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(data.profile.displayName || 'Creator', padX + 68, headerY + 26);

    ctx.fillStyle = textSecondary;
    ctx.font = '500 15px "Be Vietnam Pro", system-ui, sans-serif';
    const subtitle = caption.trim()
      ? `${data.profile.handle}  •  ${caption.trim()}`
      : `${data.profile.handle}  •  ${metrics.dateRangeLabel}`;
    ctx.fillText(subtitle, padX + 68, headerY + 50);

    // Period badge top-right
    const periodLabel =
      range === '7d'
        ? t('share.range7d')
        : range === '30d'
          ? t('share.range30d')
          : t('share.rangeYear');
    ctx.font = '700 14px "Be Vietnam Pro", system-ui, sans-serif';
    const pillW = ctx.measureText(periodLabel).width + 34;
    drawRoundRect(ctx, W - padX - pillW, headerY + 8, pillW, 34, 17);
    ctx.fillStyle = `${accent}26`;
    ctx.fill();
    ctx.strokeStyle = `${accent}66`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(periodLabel, W - padX - pillW / 2, headerY + 25);

    // 3. Four KPI Stat Cards
    const statsY = 142;
    const statsGap = 18;
    const cardW = (W - padX * 2 - statsGap * 3) / 4;
    const cardH = 104;
    const kpiItems = [
      { label: t('share.kpiRate'), value: `${metrics.ratePct}%`, accentColor: accent },
      { label: t('dashboard.kpiBestStreak'), value: `${metrics.bestStreak}d`, accentColor: '#f59e0b' },
      { label: t('share.kpiActiveDays'), value: `${metrics.activeDays}d`, accentColor: '#3b82f6' },
      { label: t('share.kpiFocus'), value: metrics.focusText, accentColor: '#10b981' }
    ];

    kpiItems.forEach((item, idx) => {
      const cx = padX + idx * (cardW + statsGap);
      drawRoundRect(ctx, cx, statsY, cardW, cardH, 18);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Top thin accent bar
      drawRoundRect(ctx, cx + 18, statsY + 14, 28, 4, 2);
      ctx.fillStyle = item.accentColor;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = textSecondary;
      ctx.font = '600 13px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(item.label, cx + 18, statsY + 42);

      ctx.fillStyle = textPrimary;
      ctx.font = '700 32px "Bricolage Grotesque", "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(item.value, cx + 18, statsY + 84);
    });

    // 4. Contribution Heatmap Panel
    const heatY = 272;
    const heatH = 224;
    const heatW = W - padX * 2;
    drawRoundRect(ctx, padX, heatY, heatW, heatH, 20);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.strokeStyle = cardBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = textPrimary;
    ctx.font = '700 15px "Bricolage Grotesque", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(t('dashboard.combinedHeatmap'), padX + 22, heatY + 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = textSecondary;
    ctx.font = '500 13px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText(metrics.dateRangeLabel, padX + heatW - 22, heatY + 32);

    const weeks =
      range === 'year'
        ? metrics.matrix.weeks
        : metrics.matrix.weeks.slice(-26);
    const cols = Math.max(1, weeks.length);
    const gridLeft = padX + 22;
    const gridTop = heatY + 52;
    const gridW = heatW - 44;
    const gridH = heatH - 74;
    const cellGap = cols > 32 ? 3.5 : 5;
    const cellSize = Math.min(
      (gridW - cellGap * (cols - 1)) / cols,
      (gridH - cellGap * 6) / 7
    );
    const actualGridW = cols * cellSize + (cols - 1) * cellGap;
    const offsetX = gridLeft + (gridW - actualGridW) / 2;
    const actualGridH = 7 * cellSize + 6 * cellGap;
    const offsetY = gridTop + (gridH - actualGridH) / 2;

    weeks.forEach((week, wIdx) => {
      week.forEach((cell, dIdx) => {
        if (!cell.inYear) return;
        const x = offsetX + wIdx * (cellSize + cellGap);
        const y = offsetY + dIdx * (cellSize + cellGap);
        const fill = getLevelColor(data.profile.accentColor, cell.level, !isLight);
        drawRoundRect(ctx, x, y, cellSize, cellSize, Math.max(2, cellSize * 0.22));
        ctx.fillStyle = fill;
        ctx.fill();
      });
    });

    // 5. Footer: Top Trackers (if not privacy mode) + Brand Watermark
    const footerY = 542;
    if (!privacyMode && metrics.topTrackers.length > 0) {
      let curX = padX;
      ctx.font = '600 13px "Be Vietnam Pro", system-ui, sans-serif';
      for (const tr of metrics.topTrackers) {
        const label = `${tr.name} (${tr.count}d)`;
        const tw = ctx.measureText(label).width + 38;
        if (curX + tw > W - padX - 200) break;
        drawRoundRect(ctx, curX, footerY - 17, tw, 32, 16);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = cardBorder;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(curX + 16, footerY - 1, 5, 0, Math.PI * 2);
        ctx.fillStyle = tr.color;
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = textPrimary;
        ctx.fillText(label, curX + 28, footerY);
        curX += tw + 10;
      }
    } else if (privacyMode) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textSecondary;
      ctx.font = '500 13px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillText(t('share.privacyActiveHint'), padX, footerY);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textSecondary;
    ctx.font = '700 14px "Bricolage Grotesque", "Be Vietnam Pro", system-ui, sans-serif';
    ctx.fillText('ContribTracker', W - padX, footerY);

    ctx.restore();
  }, [data, metrics, range, cardTheme, privacyMode, caption, t]);

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (!blob) return;
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob })
      ]);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback: trigger download if clipboard write unsupported
      handleDownloadPng();
    }
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `contrib-tracker-${range}-${today}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2200);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card ui-modal w-full max-w-3xl max-h-[92vh] overflow-y-auto space-y-4 animate-modal-in"
        style={{ borderColor: 'var(--border-strong)' }}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="icon-chip !w-8 !h-8 shrink-0">
              <Share2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base truncate">
                {t('share.title')}
              </h2>
              <p className="ui-meta truncate" style={{ color: 'var(--text-secondary)' }}>
                {t('share.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live HiDPI Canvas Preview */}
        <div
          className="rounded-2xl overflow-hidden border shadow-xl"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-auto block"
          />
        </div>

        {/* Controls Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Range */}
          <div className="space-y-1.5">
            <label className="ui-meta font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('share.periodLabel')}
            </label>
            <div className="grid grid-cols-3 gap-1.5 elevated-box p-1 rounded-xl">
              {([
                { id: '7d' as const, label: t('share.range7d') },
                { id: '30d' as const, label: t('share.range30d') },
                { id: 'year' as const, label: t('share.rangeYear') }
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`py-1.5 rounded-lg ui-meta font-semibold transition-colors ${
                    range === opt.id
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Card Theme */}
          <div className="space-y-1.5">
            <label className="ui-meta font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              {t('share.styleLabel')}
            </label>
            <div className="grid grid-cols-3 gap-1.5 elevated-box p-1 rounded-xl">
              {([
                { id: 'dark' as const, label: t('share.styleDark') },
                { id: 'light' as const, label: t('share.styleLight') },
                { id: 'accent' as const, label: t('share.styleAccent') }
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCardTheme(opt.id)}
                  className={`py-1.5 rounded-lg ui-meta font-semibold transition-colors ${
                    cardTheme === opt.id
                      ? 'accent-soft-badge'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Caption & Privacy Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value.slice(0, 48))}
            placeholder={t('share.captionPlaceholder')}
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl ui-label elevated-box focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          />

          <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl elevated-box">
            <EyeOff className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span className="ui-meta font-semibold">{t('share.privacyLabel')}</span>
            <ToggleSwitch
              checked={privacyMode}
              onChange={setPrivacyMode}
              ariaLabel={t('share.privacyLabel')}
            />
          </div>
        </div>

        {/* Actions Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
              type="button"
              onClick={handleCopyImage}
              className="ui-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{t('share.copied')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t('share.copyImage')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="ui-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ui-label font-semibold accent-btn"
            >
              {downloaded ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('share.downloaded')}</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('share.downloadPng')}</span>
                </>
              )}
            </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
