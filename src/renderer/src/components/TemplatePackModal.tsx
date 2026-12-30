import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BookmarkPlus,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  GraduationCap,
  HeartPulse,
  LayoutTemplate,
  Package,
  Plus,
  Rocket,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PALETTES } from '../../../shared/palettes';
import {
  exportTrackersToTemplatePack,
  filterNewExportedItems,
  parsePortableTemplatePack,
  portablePackToStoredInput,
  resolveStoredPackItems,
  resolveStoredPackName,
  slugifyPackFileName,
  storedPackToPortable
} from '../../../shared/trackerTemplates';
import type {
  Language,
  StarterTemplatePackId,
  StoredTemplateItem,
  StoredTemplatePack,
  Tracker,
  WeekStart
} from '../../../shared/types';

interface TemplatePackModalProps {
  language: Language;
  weekStart: WeekStart;
  templatePacks: StoredTemplatePack[];
  existingTrackers: Tracker[];
  defaultAuthor?: string;
  onClose: () => void;
  onSelectSingle: (item: StoredTemplateItem) => void;
  onAddPack: (pack: StoredTemplatePack) => Promise<void>;
  onCreatePack: (
    input: Omit<StoredTemplatePack, 'id' | 'createdAt'>
  ) => Promise<StoredTemplatePack | null>;
  onDeletePack: (packId: string) => Promise<void>;
  onRestoreStarterPacks: () => Promise<void>;
}

const STARTER_ICONS: Record<
  StarterTemplatePackId,
  React.FC<{ className?: string; style?: React.CSSProperties }>
> = {
  student: GraduationCap,
  work: Briefcase,
  wellness: HeartPulse,
  sprint: Rocket
};

function triggerJsonDownload(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const TemplatePackModal: React.FC<TemplatePackModalProps> = ({
  language,
  weekStart,
  templatePacks,
  existingTrackers,
  defaultAuthor,
  onClose,
  onSelectSingle,
  onAddPack,
  onCreatePack,
  onDeletePack,
  onRestoreStarterPacks
}) => {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const packsScrollRef = useRef<HTMLDivElement | null>(null);
  const wheelTargetRef = useRef<number | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState<string>(
    () => templatePacks[0]?.id ?? ''
  );
  const [viewMode, setViewMode] = useState<'browse' | 'export'>('browse');
  const [importError, setImportError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedPackId, setCopiedPackId] = useState<string | null>(null);

  // Export current trackers state
  const activeTrackers = useMemo(
    () => existingTrackers.filter((tr) => !tr.archived),
    [existingTrackers]
  );
  const [exportName, setExportName] = useState('');
  const [exportAuthor, setExportAuthor] = useState(defaultAuthor ?? '');
  const [selectedExportIds, setSelectedExportIds] = useState<Set<string>>(
    () => new Set(activeTrackers.map((tr) => tr.id))
  );
  const [copiedExportJson, setCopiedExportJson] = useState(false);
  const [savingExportPack, setSavingExportPack] = useState(false);

  // Keep selectedPackId valid when packs are added or deleted
  useEffect(() => {
    if (templatePacks.length === 0) {
      if (selectedPackId !== '') setSelectedPackId('');
      return;
    }
    if (!templatePacks.some((p) => p.id === selectedPackId)) {
      setSelectedPackId(templatePacks[0].id);
    }
  }, [templatePacks, selectedPackId]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [selectedPackId, viewMode]);

  const updateScrollArrows = () => {
    const el = packsScrollRef.current;
    if (!el) {
      setHasOverflow((prev) => (prev ? false : prev));
      setCanScrollLeft((prev) => (prev ? false : prev));
      setCanScrollRight((prev) => (prev ? false : prev));
      return;
    }
    const overflow = el.scrollWidth > el.clientWidth + 2;
    const nextLeft = el.scrollLeft > 2;
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setHasOverflow((prev) => (prev === overflow ? prev : overflow));
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
  };

  useEffect(() => {
    updateScrollArrows();
    window.addEventListener('resize', updateScrollArrows);
    return () => window.removeEventListener('resize', updateScrollArrows);
  }, [templatePacks.length, viewMode]);

  useEffect(() => {
    const el = packsScrollRef.current;
    if (!el) return;

    const stopRaf = () => {
      if (wheelRafRef.current !== null) {
        window.cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      wheelTargetRef.current = null;
    };

    const tick = () => {
      const target = wheelTargetRef.current;
      if (target === null) {
        wheelRafRef.current = null;
        return;
      }
      const diff = target - el.scrollLeft;
      if (Math.abs(diff) < 0.6) {
        el.scrollLeft = target;
        stopRaf();
        return;
      }
      el.scrollLeft += diff * 0.22;
      wheelRafRef.current = window.requestAnimationFrame(tick);
    };

    const handleWheel = (e: WheelEvent) => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const scale =
          e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientWidth : 1;
        const base = wheelTargetRef.current ?? el.scrollLeft;
        const nextTarget = Math.max(0, Math.min(maxScroll, base + e.deltaY * scale));
        wheelTargetRef.current = nextTarget;
        if (wheelRafRef.current === null) {
          wheelRafRef.current = window.requestAnimationFrame(tick);
        }
      } else {
        // Trackpad horizontal scroll: let browser handle natively and drop any wheel glide
        stopRaf();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      stopRaf();
    };
  }, [templatePacks.length, viewMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activePack =
    templatePacks.find((p) => p.id === selectedPackId) ?? templatePacks[0] ?? null;

  const resolvedItems = useMemo(
    () => (activePack ? resolveStoredPackItems(activePack, language) : []),
    [activePack, language]
  );

  const newItemsInPack = useMemo(
    () => filterNewExportedItems(resolvedItems, existingTrackers),
    [resolvedItems, existingTrackers]
  );

  const newItemNameSet = useMemo(
    () => new Set(newItemsInPack.map((i) => i.name.trim().toLowerCase())),
    [newItemsInPack]
  );

  const weekdaysShort = t(
    weekStart === 1 ? 'weekdaysShortMonFirst' : 'weekdaysShortSunFirst',
    { returnObjects: true }
  ) as string[];
  const dayOrder = weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  const formatDaysLabel = (days: number[]) => {
    if (days.length === 7) return t('templates.everyDay');
    const orderedLabels = dayOrder
      .map((dow, idx) => (days.includes(dow) ? weekdaysShort[idx] : null))
      .filter((x): x is string => Boolean(x));
    return orderedLabels.join(', ');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const result = parsePortableTemplatePack(text);
      if (!result.ok) {
        setImportError(t('templates.invalidPackError'));
        return;
      }
      const created = await onCreatePack(portablePackToStoredInput(result.pack));
      if (created) {
        setSelectedPackId(created.id);
      }
      setViewMode('browse');
    } catch {
      setImportError(t('templates.invalidPackError'));
    }
  };

  const handleDownloadActivePack = () => {
    if (!activePack) return;
    const portable = storedPackToPortable(activePack, language);
    triggerJsonDownload(slugifyPackFileName(portable.name), portable);
  };

  const handleCopyActivePack = async () => {
    if (!activePack) return;
    const portable = storedPackToPortable(activePack, language);
    try {
      await navigator.clipboard.writeText(JSON.stringify(portable, null, 2));
      setCopiedPackId(activePack.id);
      window.setTimeout(() => setCopiedPackId(null), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDeleteActivePack = async () => {
    if (!activePack) return;
    if (confirmDeleteId !== activePack.id) {
      setConfirmDeleteId(activePack.id);
      return;
    }
    const idToDelete = activePack.id;
    setConfirmDeleteId(null);
    await onDeletePack(idToDelete);
  };

  const buildExportPack = () => {
    const chosen = activeTrackers.filter((tr) => selectedExportIds.has(tr.id));
    return exportTrackersToTemplatePack(chosen, {
      name: exportName.trim() || t('templates.defaultPackName'),
      author: exportAuthor.trim() || undefined
    });
  };

  const handleDownloadExportTrackers = () => {
    const pack = buildExportPack();
    triggerJsonDownload(slugifyPackFileName(pack.name), pack);
  };

  const handleCopyExportTrackers = async () => {
    const pack = buildExportPack();
    try {
      await navigator.clipboard.writeText(JSON.stringify(pack, null, 2));
      setCopiedExportJson(true);
      window.setTimeout(() => setCopiedExportJson(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSaveExportToLibrary = async () => {
    const pack = buildExportPack();
    if (pack.items.length === 0) return;
    setSavingExportPack(true);
    try {
      const created = await onCreatePack(portablePackToStoredInput(pack));
      if (created) {
        setSelectedPackId(created.id);
      }
      setExportName('');
      setViewMode('browse');
    } finally {
      setSavingExportPack(false);
    }
  };

  const toggleExportId = (id: string) => {
    setSelectedExportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedExportCount = activeTrackers.filter((tr) =>
    selectedExportIds.has(tr.id)
  ).length;

  return createPortal(
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card ui-modal w-full max-w-2xl h-[460px] max-h-[88vh] flex flex-col overflow-hidden animate-modal-in"
        style={{ borderColor: 'var(--border-strong)' }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportFile}
        />

        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 pb-3 border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {viewMode === 'export' ? (
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setViewMode('browse');
                }}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] shrink-0"
                style={{ color: 'var(--text-secondary)' }}
                aria-label={t('common.back')}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <span className="icon-chip !w-8 !h-8 shrink-0">
                <LayoutTemplate className="w-4 h-4" />
              </span>
            )}
            <h2 className="font-display font-bold text-base truncate">
              {viewMode === 'export'
                ? t('templates.exportTitle')
                : t('templates.title')}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'browse' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setImportError(null);
                    fileInputRef.current?.click();
                  }}
                  className="ui-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-micro font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                >
                  <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>{t('templates.importBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={activeTrackers.length === 0}
                  onClick={() => {
                    setImportError(null);
                    setSelectedExportIds(new Set(activeTrackers.map((tr) => tr.id)));
                    setViewMode('export');
                  }}
                  className="ui-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-micro font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>{t('templates.exportBtn')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline import error */}
        {importError && (
          <div className="mt-2 px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 ui-micro font-semibold shrink-0">
            {importError}
          </div>
        )}

        {/* BROWSE VIEW */}
        {viewMode === 'browse' && (
          <>
            {templatePacks.length === 0 ? (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-center">
                <span className="icon-chip !w-10 !h-10">
                  <Package className="w-5 h-5" />
                </span>
                <div className="ui-label font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {t('templates.emptyPacks')}
                </div>
                <div className="flex items-center flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImportError(null);
                      fileInputRef.current?.click();
                    }}
                    className="ui-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ui-label font-semibold accent-btn"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t('templates.importBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void onRestoreStarterPacks();
                    }}
                    className="ui-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('templates.restoreStarters')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Pack Tabs (horizontal scrollable, wheel + fixed arrows, supports 1..N packs) */}
                <div className="relative flex items-center gap-1 py-3 shrink-0">
                  {hasOverflow && (
                    <button
                      type="button"
                      disabled={!canScrollLeft}
                      onClick={() => {
                        if (wheelRafRef.current !== null) {
                          window.cancelAnimationFrame(wheelRafRef.current);
                          wheelRafRef.current = null;
                        }
                        wheelTargetRef.current = null;
                        packsScrollRef.current?.scrollBy({ left: -200, behavior: 'smooth' });
                      }}
                      className="ui-press shrink-0 w-7 h-7 rounded-lg elevated-box hover:bg-[var(--bg-hover)] flex items-center justify-center transition-opacity disabled:opacity-30 disabled:pointer-events-none"
                      style={{ color: 'var(--text-secondary)' }}
                      aria-label="Scroll left"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div
                    ref={packsScrollRef}
                    onScroll={updateScrollArrows}
                    className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar"
                  >
                    {templatePacks.map((pack) => {
                      const Icon = pack.starterId
                        ? STARTER_ICONS[pack.starterId]
                        : Package;
                      const active = pack.id === activePack?.id;
                      const sw = (
                        PALETTES[pack.accent ?? pack.items[0]?.palette ?? 'sage'] ??
                        PALETTES.sage
                      ).swatch;
                      const displayName = resolveStoredPackName(pack, language);
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          onClick={(e) => {
                            setSelectedPackId(pack.id);
                            e.currentTarget.scrollIntoView({
                              behavior: 'smooth',
                              inline: 'nearest',
                              block: 'nearest'
                            });
                          }}
                          className={`ui-press shrink-0 min-w-[144px] max-w-[190px] p-2.5 rounded-xl border text-left transition-all flex items-center gap-2 ${
                            active
                              ? 'accent-soft-badge border-[var(--accent)]'
                              : 'elevated-box hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                            style={{ backgroundColor: `${sw}22`, color: sw }}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="ui-label font-semibold truncate">
                              {displayName}
                            </div>
                            <div
                              className="ui-micro tabular-num"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {t('templates.trackerCount', { count: pack.items.length })}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {hasOverflow && (
                    <button
                      type="button"
                      disabled={!canScrollRight}
                      onClick={() => {
                        if (wheelRafRef.current !== null) {
                          window.cancelAnimationFrame(wheelRafRef.current);
                          wheelRafRef.current = null;
                        }
                        wheelTargetRef.current = null;
                        packsScrollRef.current?.scrollBy({ left: 200, behavior: 'smooth' });
                      }}
                      className="ui-press shrink-0 w-7 h-7 rounded-lg elevated-box hover:bg-[var(--bg-hover)] flex items-center justify-center transition-opacity disabled:opacity-30 disabled:pointer-events-none"
                      style={{ color: 'var(--text-secondary)' }}
                      aria-label="Scroll right"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Trackers Preview List */}
                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2 pb-1">
                  {resolvedItems.map((item, idx) => {
                    const sw = (PALETTES[item.palette] ?? PALETTES.sage).swatch;
                    const alreadyExists = !newItemNameSet.has(
                      item.name.trim().toLowerCase()
                    );
                    return (
                      <div
                        key={`${activePack?.id}-${idx}`}
                        className={`px-3 py-2.5 min-h-[52px] rounded-xl elevated-box flex items-center justify-between gap-3 transition-opacity ${
                          alreadyExists ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sw }}
                          />
                          <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                            <span className="text-xs font-semibold truncate">
                              {item.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md ui-micro font-semibold surface-card shrink-0">
                              {item.mode === 'boolean'
                                ? t('tracker.modeBoolean')
                                : item.unit
                                  ? `${t('tracker.modeCount')} (${item.unit})`
                                  : t('tracker.modeCount')}
                            </span>
                            <span
                              className="ui-micro tabular-num shrink-0 whitespace-nowrap"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              • {formatDaysLabel(item.activeDays)}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {alreadyExists ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ui-micro font-semibold text-emerald-500">
                              <Check className="w-3 h-3" />
                              {t('templates.alreadyAdded')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectSingle(item)}
                              className="ui-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-micro font-semibold surface-card hover:bg-[var(--bg-hover)]"
                            >
                              <SlidersHorizontal
                                className="w-3 h-3"
                                style={{ color: 'var(--accent)' }}
                              />
                              <span>{t('templates.useSingle')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer: Selected Pack Actions + Add Entire Pack */}
                {activePack && (
                  <div
                    className="flex items-center justify-between gap-2 pt-3 mt-2 border-t shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={handleDownloadActivePack}
                        className="ui-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg ui-micro font-semibold elevated-box hover:bg-[var(--bg-hover)]"
                        title={t('templates.exportPackTooltip')}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.json</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyActivePack}
                        className="ui-press p-1.5 rounded-lg elevated-box hover:bg-[var(--bg-hover)]"
                        title={t('templates.copyJson')}
                      >
                        {copiedPackId === activePack.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteActivePack}
                        className={`ui-press inline-flex items-center gap-1 px-2 py-1.5 rounded-lg ui-micro font-semibold transition-colors ${
                          confirmDeleteId === activePack.id
                            ? 'bg-rose-500 text-white'
                            : 'elevated-box text-rose-500 hover:bg-rose-500/10'
                        }`}
                        title={t('templates.deletePack')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {confirmDeleteId === activePack.id && (
                          <span>{t('templates.confirmDelete')}</span>
                        )}
                      </button>
                      {activePack.author && (
                        <span
                          className="ui-micro truncate ml-1"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          @{activePack.author}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={adding || newItemsInPack.length === 0}
                      onClick={async () => {
                        setAdding(true);
                        try {
                          await onAddPack(activePack);
                        } finally {
                          setAdding(false);
                        }
                      }}
                      className="ui-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ui-label font-semibold accent-btn disabled:opacity-40 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {t('templates.addPack', { count: newItemsInPack.length })}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* EXPORT CURRENT TRACKERS COMPOSER */}
        {viewMode === 'export' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 py-3 shrink-0">
              <input
                type="text"
                value={exportName}
                onChange={(e) => setExportName(e.target.value)}
                placeholder={t('templates.packNamePlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl text-xs elevated-box focus:outline-none focus:border-[var(--accent)] transition-colors"
                style={{ color: 'var(--text-primary)' }}
              />
              <input
                type="text"
                value={exportAuthor}
                onChange={(e) => setExportAuthor(e.target.value)}
                placeholder={t('templates.authorPlaceholder')}
                className="w-full px-3.5 py-2 rounded-xl text-xs elevated-box focus:outline-none focus:border-[var(--accent)] transition-colors"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2 pb-1">
              {activeTrackers.map((tr) => {
                const sw = (PALETTES[tr.palette] ?? PALETTES.sage).swatch;
                const checked = selectedExportIds.has(tr.id);
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => toggleExportId(tr.id)}
                    className={`w-full px-3 py-2.5 min-h-[52px] rounded-xl border flex items-center justify-between gap-3 text-left transition-all ${
                      checked
                        ? 'elevated-box border-[var(--accent)]'
                        : 'elevated-box opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: sw }}
                      />
                      <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                        <span className="text-xs font-semibold truncate">{tr.name}</span>
                        <span className="px-1.5 py-0.5 rounded-md ui-micro font-semibold surface-card shrink-0">
                          {tr.mode === 'boolean'
                            ? t('tracker.modeBoolean')
                            : tr.unit
                              ? `${t('tracker.modeCount')} (${tr.unit})`
                              : t('tracker.modeCount')}
                        </span>
                        <span
                          className="ui-micro tabular-num shrink-0 whitespace-nowrap"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          • {formatDaysLabel(tr.activeDays)}
                        </span>
                      </div>
                    </div>
                    <span
                      className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: checked ? 'var(--accent)' : 'transparent',
                        borderColor: checked ? 'var(--accent)' : 'var(--border-strong)',
                        color: '#ffffff'
                      }}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center justify-between gap-2 pt-3 mt-2 border-t shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                disabled={savingExportPack || selectedExportCount === 0}
                onClick={handleSaveExportToLibrary}
                className="ui-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-40"
              >
                <BookmarkPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>{t('templates.savePack')}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedExportCount === 0}
                  onClick={handleCopyExportTrackers}
                  className="ui-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl ui-label font-semibold elevated-box hover:bg-[var(--bg-hover)] disabled:opacity-40"
                >
                  {copiedExportJson ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedExportJson
                      ? t('templates.copiedJson')
                      : t('templates.copyJson')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedExportCount === 0}
                  onClick={handleDownloadExportTrackers}
                  className="ui-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ui-label font-semibold accent-btn disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {t('templates.downloadPack', { count: selectedExportCount })}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
