import { isTrackerActiveOnDate, isTrackerDueOnDate } from './aggregations';
import { getBreakSegments } from './holidays';
import { PALETTE_IDS } from './palettes';
import { entryKey } from './types';
import type {
  ActivePage,
  AiPlannedAction,
  AiPlanResult,
  AiScheduleTime,
  AppData,
  BreakSegment,
  PaletteId,
  Tracker,
  ViewMode,
  ZoomLevel
} from './types';
import {
  DATE_RE,
  sanitizeActiveDays,
  sanitizeOptionalTarget,
  TIME_RE
} from './validation';

function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === 'string' && PALETTE_IDS.includes(v as PaletteId);
}

/**
 * Extract JSON object from raw model text (handles plain JSON or ```json ... ``` fences).
 */
export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try fenced code block
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim());
    }
    // Try outermost braces
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Response is not valid JSON');
  }
}

function sanitizeScheduleTime(raw: unknown): AiScheduleTime | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  const startTime =
    typeof s.startTime === 'string' && TIME_RE.test(s.startTime)
      ? s.startTime
      : undefined;
  const endTime =
    typeof s.endTime === 'string' && TIME_RE.test(s.endTime)
      ? s.endTime
      : undefined;
  const allDay = s.allDay === true || (!startTime && !endTime);
  const repeatUntil =
    typeof s.repeatUntil === 'string' && DATE_RE.test(s.repeatUntil)
      ? s.repeatUntil
      : undefined;
  return {
    allDay,
    startTime: allDay ? undefined : startTime,
    endTime: allDay ? undefined : endTime,
    repeat: Boolean(s.repeat),
    repeatUntil
  };
}

export function sanitizeAiPlan(
  rawTextOrObj: string | unknown,
  currentData: AppData,
  todayStr: string
): AiPlanResult {
  const parsed =
    typeof rawTextOrObj === 'string'
      ? extractJsonFromText(rawTextOrObj)
      : rawTextOrObj;

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI returned an invalid plan payload');
  }

  const obj = parsed as Record<string, unknown>;
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : '';
  const clarification =
    typeof obj.clarification === 'string' && obj.clarification.trim()
      ? obj.clarification.trim()
      : undefined;
  const rawActions = Array.isArray(obj.actions) ? obj.actions : [];
  const warnings: string[] = [];
  const actions: AiPlannedAction[] = [];

  const existingTrackersById = new Map(
    currentData.trackers.map((t) => [t.id, t])
  );
  const existingTrackersByName = new Map(
    currentData.trackers.map((t) => [t.name.toLowerCase(), t])
  );
  const createdTempIds = new Set<string>();
  const createdTrackerNames = new Set<string>();
  const existingDayTaskKeys = new Set(
    (currentData.dayTasks ?? []).map(
      (dt) => `${dt.date}::${dt.title.trim().toLowerCase()}`
    )
  );
  const existingTrackerTimeExactKeys = new Set(
    (currentData.dayTasks ?? [])
      .filter((dt) => dt.trackerId)
      .map(
        (dt) =>
          `${dt.trackerId}::${dt.date}::${dt.allDay ? 'all' : `${dt.startTime ?? ''}-${dt.endTime ?? ''}`}`
      )
  );
  const plannedStandaloneKeys = new Set<string>();
  const plannedTrackerTimeKeys = new Set<string>();

  const resolveTrackerId = (rawId: unknown): string | undefined => {
    if (typeof rawId !== 'string' || !rawId.trim()) return undefined;
    const key = rawId.trim();
    if (existingTrackersById.has(key) || createdTempIds.has(key)) return key;
    const byName = existingTrackersByName.get(key.toLowerCase());
    return byName?.id;
  };

  for (const item of rawActions) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const type = a.type;

    if (type === 'create_tracker') {
      const name = typeof a.name === 'string' ? a.name.trim() : '';
      if (!name) {
        warnings.push('Skipped create_tracker with missing name');
        continue;
      }
      const normName = name.toLowerCase();
      const dupExisting = currentData.trackers.find(
        (t) => !t.archived && t.name.trim().toLowerCase() === normName
      );
      if (dupExisting || createdTrackerNames.has(normName)) {
        warnings.push(`Skipped duplicate tracker "${name}" (already exists)`);
        continue;
      }
      createdTrackerNames.add(normName);
      const startDate =
        typeof a.startDate === 'string' && DATE_RE.test(a.startDate)
          ? a.startDate
          : todayStr;
      let endDate: string | null =
        typeof a.endDate === 'string' && DATE_RE.test(a.endDate)
          ? a.endDate
          : null;
      if (endDate && endDate < startDate) {
        warnings.push(`Ignored invalid endDate (${endDate}) for "${name}"`);
        endDate = null;
      }
      const tempId =
        typeof a.tempId === 'string' && a.tempId.trim()
          ? a.tempId.trim()
          : undefined;
      if (tempId) createdTempIds.add(tempId);

      actions.push({
        type: 'create_tracker',
        tempId,
        name,
        description:
          typeof a.description === 'string' ? a.description.trim() : '',
        mode: a.mode === 'count' ? 'count' : 'boolean',
        activeDays: sanitizeActiveDays(
          a.activeDays,
          undefined,
          currentData.settings.weekStart
        ),
        startDate,
        endDate,
        unit: typeof a.unit === 'string' ? a.unit.trim() : '',
        palette: isPaletteId(a.palette) ? a.palette : 'sage',
        weeklyTarget: sanitizeOptionalTarget(a.weeklyTarget),
        monthlyTarget: sanitizeOptionalTarget(a.monthlyTarget),
        scheduleTime: sanitizeScheduleTime(a.scheduleTime)
      });
      continue;
    }

    if (type === 'update_tracker') {
      const resolvedId = resolveTrackerId(a.trackerId ?? a.trackerName);
      const existing = resolvedId ? existingTrackersById.get(resolvedId) : undefined;
      if (!existing) {
        warnings.push(
          `Skipped update_tracker: tracker "${String(a.trackerId ?? a.trackerName ?? '')}" not found`
        );
        continue;
      }
      const rawPatch =
        a.patch && typeof a.patch === 'object'
          ? (a.patch as Record<string, unknown>)
          : a;
      const patch: Extract<AiPlannedAction, { type: 'update_tracker' }>['patch'] =
        {};
      if (typeof rawPatch.name === 'string' && rawPatch.name.trim()) {
        patch.name = rawPatch.name.trim();
      }
      if (typeof rawPatch.description === 'string') {
        patch.description = rawPatch.description.trim();
      }
      if (rawPatch.mode === 'boolean' || rawPatch.mode === 'count') {
        patch.mode = rawPatch.mode;
      }
      if (Array.isArray(rawPatch.activeDays) && rawPatch.activeDays.length > 0) {
        patch.activeDays = sanitizeActiveDays(
          rawPatch.activeDays,
          undefined,
          currentData.settings.weekStart
        );
      }
      if (
        typeof rawPatch.startDate === 'string' &&
        DATE_RE.test(rawPatch.startDate)
      ) {
        patch.startDate = rawPatch.startDate;
      }
      if (rawPatch.endDate === null) {
        patch.endDate = null;
      } else if (
        typeof rawPatch.endDate === 'string' &&
        DATE_RE.test(rawPatch.endDate)
      ) {
        const effStart = patch.startDate ?? existing.startDate;
        if (rawPatch.endDate >= effStart) {
          patch.endDate = rawPatch.endDate;
        } else {
          warnings.push(
            `Ignored invalid endDate (${rawPatch.endDate}) on "${existing.name}"`
          );
        }
      }
      if (typeof rawPatch.unit === 'string') {
        patch.unit = rawPatch.unit.trim();
      }
      if (isPaletteId(rawPatch.palette)) {
        patch.palette = rawPatch.palette;
      }
      if (rawPatch.weeklyTarget !== undefined) {
        patch.weeklyTarget = sanitizeOptionalTarget(rawPatch.weeklyTarget);
      }
      if (rawPatch.monthlyTarget !== undefined) {
        patch.monthlyTarget = sanitizeOptionalTarget(rawPatch.monthlyTarget);
      }
      if (Object.keys(patch).length > 0) {
        actions.push({
          type: 'update_tracker',
          trackerId: existing.id,
          trackerName: existing.name,
          patch
        });
      }

      // If the model mistakenly put scheduleTime inside update_tracker, convert it to create_day_task
      const straySchedule = sanitizeScheduleTime(
        rawPatch.scheduleTime ?? a.scheduleTime
      );
      if (straySchedule) {
        const effStart = patch.startDate ?? existing.startDate;
        const baseDate = effStart > todayStr ? effStart : todayStr;
        actions.push({
          type: 'create_day_task',
          date: baseDate,
          title: patch.name ?? existing.name,
          trackerId: existing.id,
          allDay: straySchedule.allDay,
          startTime: straySchedule.startTime,
          endTime: straySchedule.endTime,
          palette: patch.palette ?? existing.palette,
          repeatOnTrackerDays: straySchedule.repeat ?? true,
          repeatUntil:
            straySchedule.repeatUntil ??
            patch.endDate ??
            existing.endDate ??
            undefined
        });
      }
      continue;
    }

    if (type === 'create_day_task') {
      const title = typeof a.title === 'string' ? a.title.trim() : '';
      let date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : todayStr;
      if (!title) {
        warnings.push('Skipped create_day_task with missing title');
        continue;
      }
      const linkedTrackerId = resolveTrackerId(a.trackerId);
      const linkedExisting = linkedTrackerId
        ? existingTrackersById.get(linkedTrackerId)
        : undefined;
      if (linkedExisting && date < linkedExisting.startDate) {
        date = linkedExisting.startDate;
        warnings.push(
          `Adjusted "${title}" start date to ${linkedExisting.startDate}`
        );
      }
      const startTime =
        typeof a.startTime === 'string' && TIME_RE.test(a.startTime)
          ? a.startTime
          : undefined;
      const endTime =
        typeof a.endTime === 'string' && TIME_RE.test(a.endTime)
          ? a.endTime
          : undefined;
      const allDay = a.allDay === true || (!startTime && !endTime);
      const repeatUntil =
        typeof a.repeatUntil === 'string' && DATE_RE.test(a.repeatUntil)
          ? a.repeatUntil
          : undefined;
      const repeatOnTrackerDays = Boolean(linkedTrackerId && a.repeatOnTrackerDays);
      const normTitle = title.toLowerCase();

      if (!linkedTrackerId) {
        const key = `${date}::${normTitle}`;
        if (existingDayTaskKeys.has(key) || plannedStandaloneKeys.has(key)) {
          warnings.push(
            `Skipped duplicate task "${title}" on ${date} (already scheduled)`
          );
          continue;
        }
        plannedStandaloneKeys.add(key);
      } else if (!repeatOnTrackerDays) {
        const slotKey = `${linkedTrackerId}::${date}::${allDay ? 'all' : `${startTime ?? ''}-${endTime ?? ''}`}`;
        if (
          existingTrackerTimeExactKeys.has(slotKey) ||
          plannedTrackerTimeKeys.has(slotKey)
        ) {
          warnings.push(
            `Skipped duplicate schedule for "${title}" on ${date} (${allDay ? 'all-day' : `${startTime ?? ''}-${endTime ?? ''}`})`
          );
          continue;
        }
        if (linkedExisting && !isTrackerDueOnDate(linkedExisting, date)) {
          warnings.push(
            `Skipped "${title}" on ${date} (outside schedule or covered by a break)`
          );
          continue;
        }
        plannedTrackerTimeKeys.add(slotKey);
      }

      actions.push({
        type: 'create_day_task',
        date,
        title,
        trackerId: linkedTrackerId,
        allDay,
        startTime: allDay ? undefined : startTime,
        endTime: allDay ? undefined : endTime,
        note: typeof a.note === 'string' && a.note.trim() ? a.note.trim() : undefined,
        palette: isPaletteId(a.palette)
          ? a.palette
          : linkedExisting?.palette ?? currentData.profile.accentColor ?? 'sage',
        repeatOnTrackerDays,
        repeatUntil,
        skipExistingDates:
          repeatOnTrackerDays ? a.skipExistingDates !== false : undefined
      });
      continue;
    }

    if (type === 'update_day_task') {
      const taskId =
        typeof a.taskId === 'string' && a.taskId.trim()
          ? a.taskId.trim()
          : undefined;
      const date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : undefined;
      const titleQuery =
        typeof a.title === 'string' && a.title.trim()
          ? a.title.trim().toLowerCase()
          : undefined;
      const linkedTrackerId = resolveTrackerId(a.trackerId);

      const rawPatch =
        a.patch && typeof a.patch === 'object'
          ? (a.patch as Record<string, unknown>)
          : {};
      const patch: Extract<
        AiPlannedAction,
        { type: 'update_day_task' }
      >['patch'] = {};
      if (typeof rawPatch.date === 'string' && DATE_RE.test(rawPatch.date)) {
        patch.date = rawPatch.date;
      }
      if (typeof rawPatch.title === 'string' && rawPatch.title.trim()) {
        patch.title = rawPatch.title.trim();
      }
      if (typeof rawPatch.allDay === 'boolean') {
        patch.allDay = rawPatch.allDay;
      }
      if (
        typeof rawPatch.startTime === 'string' &&
        TIME_RE.test(rawPatch.startTime)
      ) {
        patch.startTime = rawPatch.startTime;
      }
      if (
        typeof rawPatch.endTime === 'string' &&
        TIME_RE.test(rawPatch.endTime)
      ) {
        patch.endTime = rawPatch.endTime;
      }
      if (typeof rawPatch.note === 'string') {
        patch.note = rawPatch.note.trim();
      }
      if (typeof rawPatch.completed === 'boolean') {
        patch.completed = rawPatch.completed;
      }
      if (isPaletteId(rawPatch.palette)) {
        patch.palette = rawPatch.palette;
      }
      if (Object.keys(patch).length === 0) {
        warnings.push('Skipped update_day_task with empty patch');
        continue;
      }

      const matched = (currentData.dayTasks ?? []).filter((dt) => {
        if (taskId) return dt.id === taskId;
        if (date && dt.date !== date) return false;
        if (linkedTrackerId && dt.trackerId !== linkedTrackerId) return false;
        if (titleQuery && !dt.title.toLowerCase().includes(titleQuery)) {
          return false;
        }
        return Boolean(date || linkedTrackerId || titleQuery);
      });

      if (matched.length === 0) {
        warnings.push(
          `Skipped update_day_task: no matching task found${titleQuery ? ` for "${a.title}"` : ''}${date ? ` on ${date}` : ''}`
        );
        continue;
      }

      actions.push({
        type: 'update_day_task',
        taskId,
        date: date ?? matched[0].date,
        title:
          typeof a.title === 'string' && a.title.trim()
            ? a.title.trim()
            : matched[0].title,
        trackerId: linkedTrackerId,
        matchedIds: matched.map((m) => m.id),
        matchedCount: matched.length,
        patch
      });
      continue;
    }

    if (type === 'delete_day_task') {
      const taskId =
        typeof a.taskId === 'string' && a.taskId.trim()
          ? a.taskId.trim()
          : undefined;
      const date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : undefined;
      const from =
        typeof a.from === 'string' && DATE_RE.test(a.from) ? a.from : date;
      const to =
        typeof a.to === 'string' && DATE_RE.test(a.to) ? a.to : date;
      const titleQuery =
        typeof a.title === 'string' && a.title.trim()
          ? a.title.trim().toLowerCase()
          : undefined;
      const linkedTrackerId = resolveTrackerId(a.trackerId);

      const matched = (currentData.dayTasks ?? []).filter((dt) => {
        if (taskId) return dt.id === taskId;
        if (from && dt.date < from) return false;
        if (to && dt.date > to) return false;
        if (linkedTrackerId && dt.trackerId !== linkedTrackerId) return false;
        if (titleQuery && !dt.title.toLowerCase().includes(titleQuery)) {
          return false;
        }
        return Boolean(from || to || linkedTrackerId || titleQuery);
      });

      if (matched.length === 0) {
        if (linkedTrackerId && from && to && to >= from) {
          const tr = existingTrackersById.get(linkedTrackerId);
          actions.push({
            type: 'delete_day_task',
            taskId,
            date,
            from,
            to,
            title:
              typeof a.title === 'string' && a.title.trim()
                ? a.title.trim()
                : tr?.name ?? 'Tracker',
            trackerId: linkedTrackerId,
            matchedIds: [],
            matchedCount: 1
          });
          continue;
        }
        warnings.push(
          `Skipped delete_day_task: no matching task found${titleQuery ? ` for "${a.title}"` : ''}${date ? ` on ${date}` : ''}`
        );
        continue;
      }

      actions.push({
        type: 'delete_day_task',
        taskId,
        date,
        from,
        to,
        title:
          typeof a.title === 'string' && a.title.trim()
            ? a.title.trim()
            : matched[0].title,
        trackerId: linkedTrackerId,
        matchedIds: matched.map((m) => m.id),
        matchedCount: matched.length
      });
      continue;
    }

    if (type === 'create_break') {
      const name = typeof a.name === 'string' ? a.name.trim() : '';
      const rawSegs = Array.isArray(a.segments)
        ? a.segments
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => ({
              from: typeof s.from === 'string' && DATE_RE.test(s.from) ? s.from : '',
              to: typeof s.to === 'string' && DATE_RE.test(s.to) ? s.to : '',
              ...(typeof s.label === 'string' && s.label.trim()
                ? { label: s.label.trim() }
                : {})
            }))
            .filter((s) => s.from && s.to && s.from <= s.to)
            .sort((x, y) => x.from.localeCompare(y.from))
        : [];
      const fallbackFrom =
        typeof a.from === 'string' && DATE_RE.test(a.from) ? a.from : '';
      const fallbackTo =
        typeof a.to === 'string' && DATE_RE.test(a.to) ? a.to : fallbackFrom;
      const segments: BreakSegment[] =
        rawSegs.length > 0
          ? rawSegs
          : fallbackFrom && fallbackTo && fallbackTo >= fallbackFrom
            ? [{ from: fallbackFrom, to: fallbackTo }]
            : [];
      if (!name || segments.length === 0) {
        warnings.push(`Skipped invalid break "${name || 'unnamed'}"`);
        continue;
      }
      const from = segments.reduce(
        (acc, s) => (s.from < acc ? s.from : acc),
        segments[0].from
      );
      const to = segments.reduce(
        (acc, s) => (s.to > acc ? s.to : acc),
        segments[0].to
      );
      let trackerIds: string[] | 'all' = [];
      if (a.trackerIds === 'all') {
        trackerIds = 'all';
      } else if (Array.isArray(a.trackerIds)) {
        trackerIds = Array.from(
          new Set(
            a.trackerIds
              .map((id) => resolveTrackerId(id))
              .filter((id): id is string => Boolean(id))
          )
        );
      }
      actions.push({
        type: 'create_break',
        name,
        from,
        to,
        segments,
        trackerIds,
        note: typeof a.note === 'string' && a.note.trim() ? a.note.trim() : undefined
      });
      continue;
    }

    if (type === 'update_break') {
      const existingBreak = (currentData.breaks ?? []).find(
        (b) =>
          b.id === a.breakId ||
          (typeof a.breakName === 'string' &&
            b.name.toLowerCase() === a.breakName.trim().toLowerCase())
      );
      if (!existingBreak) {
        warnings.push(
          `Skipped update_break: break "${String(a.breakId ?? a.breakName ?? '')}" not found`
        );
        continue;
      }
      const rawPatch =
        a.patch && typeof a.patch === 'object'
          ? (a.patch as Record<string, unknown>)
          : a;
      const patch: Extract<AiPlannedAction, { type: 'update_break' }>['patch'] =
        {};
      if (typeof rawPatch.name === 'string' && rawPatch.name.trim()) {
        patch.name = rawPatch.name.trim();
      }
      if (typeof rawPatch.from === 'string' && DATE_RE.test(rawPatch.from)) {
        patch.from = rawPatch.from;
      }
      if (typeof rawPatch.to === 'string' && DATE_RE.test(rawPatch.to)) {
        patch.to = rawPatch.to;
      }
      if (Array.isArray(rawPatch.segments)) {
        const validSegs = rawPatch.segments
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            from: typeof s.from === 'string' && DATE_RE.test(s.from) ? s.from : '',
            to: typeof s.to === 'string' && DATE_RE.test(s.to) ? s.to : '',
            ...(typeof s.label === 'string' && s.label.trim()
              ? { label: s.label.trim() }
              : {})
          }))
          .filter((s) => s.from && s.to && s.from <= s.to)
          .sort((x, y) => x.from.localeCompare(y.from));
        if (validSegs.length > 0) {
          patch.segments = validSegs;
        }
      }
      if (typeof rawPatch.note === 'string') {
        patch.note = rawPatch.note.trim();
      }
      if (rawPatch.trackerIds === 'all') {
        patch.trackerIds = 'all';
      } else if (Array.isArray(rawPatch.trackerIds)) {
        patch.trackerIds = Array.from(
          new Set(
            rawPatch.trackerIds
              .map((id) => resolveTrackerId(id))
              .filter((id): id is string => Boolean(id))
          )
        );
      }
      if (Array.isArray(rawPatch.addTrackerIds)) {
        patch.addTrackerIds = Array.from(
          new Set(
            rawPatch.addTrackerIds
              .map((id) => resolveTrackerId(id))
              .filter((id): id is string => Boolean(id))
          )
        );
      }
      if (Array.isArray(rawPatch.removeTrackerIds)) {
        patch.removeTrackerIds = Array.from(
          new Set(
            rawPatch.removeTrackerIds
              .map((id) => resolveTrackerId(id))
              .filter((id): id is string => Boolean(id))
          )
        );
      }
      if (Object.keys(patch).length === 0) continue;

      actions.push({
        type: 'update_break',
        breakId: existingBreak.id,
        breakName: existingBreak.name,
        patch
      });
      continue;
    }

    if (type === 'delete_break') {
      const existingBreak = (currentData.breaks ?? []).find(
        (b) =>
          b.id === a.breakId ||
          (typeof a.breakName === 'string' &&
            b.name.toLowerCase() === a.breakName.trim().toLowerCase()) ||
          (typeof a.name === 'string' &&
            b.name.toLowerCase() === a.name.trim().toLowerCase())
      );
      if (!existingBreak) {
        warnings.push(
          `Skipped delete_break: break "${String(a.breakId ?? a.breakName ?? a.name ?? '')}" not found`
        );
        continue;
      }
      actions.push({
        type: 'delete_break',
        breakId: existingBreak.id,
        breakName: existingBreak.name
      });
      continue;
    }

    if (type === 'create_holiday') {
      const name = typeof a.name === 'string' ? a.name.trim() : '';
      const date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : '';
      if (!name || !date) {
        warnings.push(`Skipped invalid holiday "${name || 'unnamed'}"`);
        continue;
      }
      actions.push({
        type: 'create_holiday',
        name,
        date,
        annual: a.annual !== false,
        note: typeof a.note === 'string' && a.note.trim() ? a.note.trim() : undefined
      });
      continue;
    }

    if (type === 'delete_holiday') {
      const existingHol = (currentData.customHolidays ?? []).find(
        (h) =>
          h.id === a.holidayId ||
          (typeof a.holidayName === 'string' &&
            h.name.toLowerCase() === a.holidayName.trim().toLowerCase()) ||
          (typeof a.name === 'string' &&
            h.name.toLowerCase() === a.name.trim().toLowerCase())
      );
      if (!existingHol) {
        warnings.push(
          `Skipped delete_holiday: holiday "${String(a.holidayId ?? a.holidayName ?? a.name ?? '')}" not found`
        );
        continue;
      }
      actions.push({
        type: 'delete_holiday',
        holidayId: existingHol.id,
        holidayName: existingHol.name
      });
      continue;
    }

    if (type === 'log_entry') {
      const resolvedId = resolveTrackerId(a.trackerId ?? a.trackerName);
      const existing = resolvedId
        ? existingTrackersById.get(resolvedId)
        : undefined;
      if (!existing) {
        warnings.push(
          `Skipped log_entry: tracker "${String(a.trackerId ?? a.trackerName ?? '')}" not found`
        );
        continue;
      }
      const date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : todayStr;
      if (!isTrackerActiveOnDate(existing, date)) {
        warnings.push(
          `Skipped log_entry for "${existing.name}" on ${date} (outside active range or on break)`
        );
        continue;
      }
      const rawVal = typeof a.value === 'number' && Number.isFinite(a.value)
        ? a.value
        : 1;
      const value =
        existing.mode === 'boolean'
          ? rawVal > 0
            ? 1
            : 0
          : Math.max(0, Math.round(rawVal * 100) / 100);
      actions.push({
        type: 'log_entry',
        trackerId: existing.id,
        trackerName: existing.name,
        date,
        value,
        note: typeof a.note === 'string' && a.note.trim() ? a.note.trim() : undefined
      });
      continue;
    }

    if (type === 'delete_entry') {
      const resolvedId = resolveTrackerId(a.trackerId ?? a.trackerName);
      const existing = resolvedId
        ? existingTrackersById.get(resolvedId)
        : undefined;
      if (!existing) {
        warnings.push(
          `Skipped delete_entry: tracker "${String(a.trackerId ?? a.trackerName ?? '')}" not found`
        );
        continue;
      }
      const date =
        typeof a.date === 'string' && DATE_RE.test(a.date) ? a.date : todayStr;
      const existingEntry = currentData.entries[entryKey(existing.id, date)];
      if (!existingEntry || existingEntry.value <= 0) {
        warnings.push(
          `Skipped delete_entry: no entry found for "${existing.name}" on ${date}`
        );
        continue;
      }
      actions.push({
        type: 'delete_entry',
        trackerId: existing.id,
        trackerName: existing.name,
        date
      });
      continue;
    }

    if (type === 'reorder_trackers') {
      const rawList = Array.isArray(a.orderedIds) ? a.orderedIds : [];
      const resolvedIds: string[] = [];
      const seen = new Set<string>();
      for (const item of rawList) {
        const id = resolveTrackerId(item);
        if (id && existingTrackersById.has(id) && !seen.has(id)) {
          seen.add(id);
          resolvedIds.push(id);
        }
      }
      for (const tr of currentData.trackers) {
        if (!seen.has(tr.id)) {
          seen.add(tr.id);
          resolvedIds.push(tr.id);
        }
      }
      if (resolvedIds.length < 2) {
        warnings.push('Skipped reorder_trackers: not enough trackers to reorder');
        continue;
      }
      actions.push({
        type: 'reorder_trackers',
        orderedIds: resolvedIds,
        orderedNames: resolvedIds
          .map((id) => existingTrackersById.get(id)?.name ?? id)
          .slice(0, 5)
      });
      continue;
    }

    if (type === 'update_profile') {
      const rawPatch =
        a.patch && typeof a.patch === 'object'
          ? (a.patch as Record<string, unknown>)
          : a;
      const patch: Extract<
        AiPlannedAction,
        { type: 'update_profile' }
      >['patch'] = {};
      if (
        typeof rawPatch.displayName === 'string' &&
        rawPatch.displayName.trim()
      ) {
        patch.displayName = rawPatch.displayName.trim();
      }
      if (typeof rawPatch.bio === 'string') {
        patch.bio = rawPatch.bio.trim();
      }
      if (isPaletteId(rawPatch.accentColor)) {
        patch.accentColor = rawPatch.accentColor;
      }
      if (Object.keys(patch).length > 0) {
        actions.push({ type: 'update_profile', patch });
      }
      continue;
    }

    if (type === 'end_tracker') {
      const resolvedId = resolveTrackerId(a.trackerId ?? a.trackerName);
      const existing = resolvedId
        ? existingTrackersById.get(resolvedId)
        : undefined;
      if (!existing) {
        warnings.push(
          `Skipped end_tracker: tracker "${String(a.trackerId ?? a.trackerName ?? '')}" not found`
        );
        continue;
      }
      const endDate =
        typeof a.endDate === 'string' && DATE_RE.test(a.endDate)
          ? a.endDate
          : todayStr;
      if (endDate < existing.startDate) {
        warnings.push(
          `Skipped end_tracker for "${existing.name}": endDate (${endDate}) is before startDate (${existing.startDate})`
        );
        continue;
      }
      actions.push({
        type: 'end_tracker',
        trackerId: existing.id,
        trackerName: existing.name,
        endDate
      });
      continue;
    }

    if (type === 'resume_tracker') {
      const resolvedId = resolveTrackerId(a.trackerId ?? a.trackerName);
      const existing = resolvedId
        ? existingTrackersById.get(resolvedId)
        : undefined;
      if (!existing || !existing.endDate) {
        warnings.push(
          `Skipped resume_tracker: ended tracker "${String(a.trackerId ?? a.trackerName ?? '')}" not found`
        );
        continue;
      }
      const resumeDate =
        typeof a.resumeDate === 'string' && DATE_RE.test(a.resumeDate)
          ? a.resumeDate
          : todayStr;
      const newEndDate =
        typeof a.newEndDate === 'string' &&
        DATE_RE.test(a.newEndDate) &&
        a.newEndDate >= resumeDate
          ? a.newEndDate
          : null;
      actions.push({
        type: 'resume_tracker',
        trackerId: existing.id,
        trackerName: existing.name,
        resumeDate,
        newEndDate
      });
      continue;
    }

    if (type === 'duplicate_tracker') {
      const resolvedId = resolveTrackerId(
        a.sourceTrackerId ?? a.trackerId ?? a.sourceTrackerName
      );
      const source = resolvedId ? existingTrackersById.get(resolvedId) : undefined;
      const newName = typeof a.newName === 'string' ? a.newName.trim() : '';
      if (!source || !newName) {
        warnings.push('Skipped duplicate_tracker with missing source or newName');
        continue;
      }
      const normName = newName.toLowerCase();
      if (
        currentData.trackers.some(
          (t) => !t.archived && t.name.trim().toLowerCase() === normName
        ) ||
        createdTrackerNames.has(normName)
      ) {
        warnings.push(
          `Skipped duplicate_tracker "${newName}" (already exists)`
        );
        continue;
      }
      createdTrackerNames.add(normName);
      const startDate =
        typeof a.startDate === 'string' && DATE_RE.test(a.startDate)
          ? a.startDate
          : todayStr;
      const endDate =
        typeof a.endDate === 'string' &&
        DATE_RE.test(a.endDate) &&
        a.endDate >= startDate
          ? a.endDate
          : null;
      actions.push({
        type: 'duplicate_tracker',
        sourceTrackerId: source.id,
        sourceTrackerName: source.name,
        newName,
        startDate,
        endDate,
        palette: isPaletteId(a.palette) ? a.palette : source.palette
      });
      continue;
    }

    if (type === 'batch_log_entries') {
      const rawEntries = Array.isArray(a.entries) ? a.entries : [];
      const validEntries: Extract<
        AiPlannedAction,
        { type: 'batch_log_entries' }
      >['entries'] = [];
      const seenKeys = new Set<string>();

      for (const raw of rawEntries) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        const resolvedId = resolveTrackerId(r.trackerId ?? r.trackerName);
        const existing = resolvedId
          ? existingTrackersById.get(resolvedId)
          : undefined;
        if (!existing) continue;
        const date =
          typeof r.date === 'string' && DATE_RE.test(r.date) ? r.date : todayStr;
        if (!isTrackerActiveOnDate(existing, date)) continue;
        const k = `${existing.id}::${date}`;
        if (seenKeys.has(k)) continue;
        seenKeys.add(k);
        const rawVal =
          typeof r.value === 'number' && Number.isFinite(r.value) ? r.value : 1;
        const value =
          existing.mode === 'boolean'
            ? rawVal > 0
              ? 1
              : 0
            : Math.max(0, Math.round(rawVal * 100) / 100);
        validEntries.push({
          trackerId: existing.id,
          trackerName: existing.name,
          date,
          value,
          note:
            typeof r.note === 'string' && r.note.trim()
              ? r.note.trim()
              : undefined
        });
      }

      if (validEntries.length === 0) {
        warnings.push('Skipped batch_log_entries: no valid entries');
        continue;
      }
      actions.push({
        type: 'batch_log_entries',
        entries: validEntries
      });
      continue;
    }

    if (type === 'bulk_shift_tasks') {
      const from =
        typeof a.from === 'string' && DATE_RE.test(a.from) ? a.from : undefined;
      const to =
        typeof a.to === 'string' && DATE_RE.test(a.to) ? a.to : undefined;
      const linkedTrackerId = resolveTrackerId(a.trackerId);
      const titleQuery =
        typeof a.title === 'string' && a.title.trim()
          ? a.title.trim().toLowerCase()
          : undefined;
      const shiftDays =
        typeof a.shiftDays === 'number' && Number.isFinite(a.shiftDays)
          ? Math.max(-365, Math.min(365, Math.round(a.shiftDays)))
          : 0;
      const shiftMinutes =
        typeof a.shiftMinutes === 'number' && Number.isFinite(a.shiftMinutes)
          ? Math.max(-720, Math.min(720, Math.round(a.shiftMinutes)))
          : 0;

      if (shiftDays === 0 && shiftMinutes === 0) {
        warnings.push('Skipped bulk_shift_tasks with 0 shift');
        continue;
      }

      const matched = (currentData.dayTasks ?? []).filter((dt) => {
        if (from && dt.date < from) return false;
        if (to && dt.date > to) return false;
        if (linkedTrackerId && dt.trackerId !== linkedTrackerId) return false;
        if (titleQuery && !dt.title.toLowerCase().includes(titleQuery)) {
          return false;
        }
        return Boolean(from || to || linkedTrackerId || titleQuery);
      });

      if (matched.length === 0) {
        warnings.push('Skipped bulk_shift_tasks: no matching tasks found');
        continue;
      }
      actions.push({
        type: 'bulk_shift_tasks',
        from,
        to,
        trackerId: linkedTrackerId,
        title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : undefined,
        shiftDays: shiftDays || undefined,
        shiftMinutes: shiftMinutes || undefined,
        matchedIds: matched.map((m) => m.id),
        matchedCount: matched.length
      });
      continue;
    }

    if (type === 'clear_completed_tasks') {
      const from =
        typeof a.from === 'string' && DATE_RE.test(a.from) ? a.from : undefined;
      const to =
        typeof a.to === 'string' && DATE_RE.test(a.to) ? a.to : undefined;
      const matched = (currentData.dayTasks ?? []).filter((dt) => {
        if (dt.trackerId) return false; // NEVER remove Tracker Time history
        if (!dt.completed) return false;
        if (from && dt.date < from) return false;
        if (to && dt.date > to) return false;
        return true;
      });
      if (matched.length === 0) {
        warnings.push('Skipped clear_completed_tasks: no completed standalone tasks found');
        continue;
      }
      actions.push({
        type: 'clear_completed_tasks',
        from,
        to,
        matchedIds: matched.map((m) => m.id),
        matchedCount: matched.length
      });
      continue;
    }

    if (type === 'navigate_app') {
      const validPages: ActivePage[] = [
        'dashboard',
        'today',
        'calendar',
        'tracker',
        'settings'
      ];
      const page = validPages.includes(a.page as ActivePage)
        ? (a.page as ActivePage)
        : undefined;
      if (!page) continue;
      const selectedDate =
        typeof a.selectedDate === 'string' && DATE_RE.test(a.selectedDate)
          ? a.selectedDate
          : undefined;
      const trackerId = resolveTrackerId(a.trackerId);
      actions.push({
        type: 'navigate_app',
        page,
        selectedDate,
        trackerId,
        label:
          typeof a.label === 'string' && a.label.trim()
            ? a.label.trim()
            : undefined
      });
      continue;
    }

    if (type === 'update_settings') {
      const rawPatch =
        a.patch && typeof a.patch === 'object'
          ? (a.patch as Record<string, unknown>)
          : a;
      const patch: Extract<AiPlannedAction, { type: 'update_settings' }>['patch'] =
        {};
      if (rawPatch.language === 'en' || rawPatch.language === 'vi') {
        patch.language = rawPatch.language;
      }
      if (
        rawPatch.theme === 'light' ||
        rawPatch.theme === 'dark' ||
        rawPatch.theme === 'system'
      ) {
        patch.theme = rawPatch.theme;
      }
      if (
        rawPatch.zoom === 100 ||
        rawPatch.zoom === 125 ||
        rawPatch.zoom === 150
      ) {
        patch.zoom = rawPatch.zoom as ZoomLevel;
      }
      if (rawPatch.weekStart === 0 || rawPatch.weekStart === 1) {
        patch.weekStart = rawPatch.weekStart;
      }
      if (typeof rawPatch.showCalendarDots === 'boolean') {
        patch.showCalendarDots = rawPatch.showCalendarDots;
      }
      if (
        rawPatch.defaultView === 'day' ||
        rawPatch.defaultView === 'week' ||
        rawPatch.defaultView === 'month'
      ) {
        patch.defaultView = rawPatch.defaultView as ViewMode;
      }
      if (typeof rawPatch.reminderEnabled === 'boolean') {
        patch.reminderEnabled = rawPatch.reminderEnabled;
      }
      if (
        typeof rawPatch.reminderTime === 'string' &&
        TIME_RE.test(rawPatch.reminderTime)
      ) {
        patch.reminderTime = rawPatch.reminderTime;
      }
      if (
        Array.isArray(rawPatch.reminderDaysOfWeek) &&
        rawPatch.reminderDaysOfWeek.length > 0
      ) {
        patch.reminderDaysOfWeek = sanitizeActiveDays(
          rawPatch.reminderDaysOfWeek,
          undefined,
          currentData.settings.weekStart
        );
      }
      if (typeof rawPatch.reminderOnlyIfIncomplete === 'boolean') {
        patch.reminderOnlyIfIncomplete = rawPatch.reminderOnlyIfIncomplete;
      }
      if (typeof rawPatch.reminderMinimizeToTray === 'boolean') {
        patch.reminderMinimizeToTray = rawPatch.reminderMinimizeToTray;
      }
      if (Object.keys(patch).length > 0) {
        actions.push({ type: 'update_settings', patch });
      }
      continue;
    }
  }

  return { summary, clarification, actions, warnings };
}

/**
 * Dry-run calculation of how many uncompleted Tracker Time blocks would be removed
 * by update_tracker (narrowing schedule) or create_break actions.
 */
export function computeActionImpactWarnings(
  actions: AiPlannedAction[],
  currentData: AppData
): { totalRemovedCount: number } {
  const removedTaskIds = new Set<string>();
  const dayTasks = currentData.dayTasks ?? [];

  for (const action of actions) {
    if (action.type === 'update_tracker') {
      const existing = currentData.trackers.find(
        (t) => t.id === action.trackerId
      );
      if (!existing) continue;
      const simulated: Tracker = {
        ...existing,
        ...action.patch
      };
      for (const dt of dayTasks) {
        if (dt.trackerId !== existing.id) continue;
        if (dt.completed) continue;
        const entry = currentData.entries[entryKey(existing.id, dt.date)];
        if (entry && entry.value > 0) continue;
        if (!isTrackerDueOnDate(simulated, dt.date)) {
          removedTaskIds.add(dt.id);
        }
      }
      continue;
    }

    if (action.type === 'delete_day_task' || action.type === 'clear_completed_tasks') {
      for (const id of action.matchedIds) {
        removedTaskIds.add(id);
      }
      continue;
    }

    if (action.type === 'end_tracker') {
      const existing = currentData.trackers.find(
        (t) => t.id === action.trackerId
      );
      if (!existing) continue;
      for (const dt of dayTasks) {
        if (dt.trackerId !== existing.id) continue;
        if (dt.date <= action.endDate) continue;
        if (dt.completed) continue;
        const entry = currentData.entries[entryKey(existing.id, dt.date)];
        if (entry && entry.value > 0) continue;
        removedTaskIds.add(dt.id);
      }
      continue;
    }

    if (action.type === 'update_break') {
      const existingBreak = (currentData.breaks ?? []).find(
        (b) => b.id === action.breakId
      );
      if (!existingBreak) continue;
      const effSegs =
        action.patch.segments && action.patch.segments.length > 0
          ? action.patch.segments
          : action.patch.from || action.patch.to
            ? [
                {
                  from: action.patch.from ?? existingBreak.from,
                  to: action.patch.to ?? existingBreak.to
                }
              ]
            : getBreakSegments(existingBreak);
      let nextIds = new Set(existingBreak.trackerIds);
      if (action.patch.trackerIds === 'all') {
        nextIds = new Set(
          currentData.trackers.filter((t) => !t.archived).map((t) => t.id)
        );
      } else if (Array.isArray(action.patch.trackerIds)) {
        nextIds = new Set(action.patch.trackerIds);
      }
      for (const id of action.patch.addTrackerIds ?? []) nextIds.add(id);
      for (const id of action.patch.removeTrackerIds ?? []) nextIds.delete(id);

      for (const dt of dayTasks) {
        if (!dt.trackerId || !nextIds.has(dt.trackerId)) continue;
        if (!effSegs.some((s) => dt.date >= s.from && dt.date <= s.to)) continue;
        if (dt.completed) continue;
        const entry = currentData.entries[entryKey(dt.trackerId, dt.date)];
        if (entry && entry.value > 0) continue;
        removedTaskIds.add(dt.id);
      }
      continue;
    }

    if (action.type === 'create_break') {
      const segs =
        action.segments && action.segments.length > 0
          ? action.segments
          : [{ from: action.from, to: action.to }];
      const affectedIds =
        action.trackerIds === 'all'
          ? new Set(
              currentData.trackers.filter((t) => !t.archived).map((t) => t.id)
            )
          : new Set(action.trackerIds);
      for (const dt of dayTasks) {
        if (!dt.trackerId || !affectedIds.has(dt.trackerId)) continue;
        if (!segs.some((s) => dt.date >= s.from && dt.date <= s.to)) continue;
        if (dt.completed) continue;
        const entry = currentData.entries[entryKey(dt.trackerId, dt.date)];
        if (entry && entry.value > 0) continue;
        removedTaskIds.add(dt.id);
      }
    }
  }

  return { totalRemovedCount: removedTaskIds.size };
}
