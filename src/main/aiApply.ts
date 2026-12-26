import {
  addDays,
  closeTrackerOnDate,
  getTrackerRepeatDates,
  resumeTrackerOnDate
} from '../shared/aggregations';
import type { AiPlannedAction, AppData, DateRange } from '../shared/types';
import type { LocalJsonStore } from './store';

function mergeManualPausedRanges(
  existing: DateRange[] | undefined,
  additions: DateRange[]
): DateRange[] {
  const breakRanges = (existing ?? []).filter((r) => Boolean(r.breakId));
  const manual = [
    ...(existing ?? []).filter((r) => !r.breakId),
    ...additions
  ]
    .filter((r) => r.from <= r.to)
    .sort((a, b) => a.from.localeCompare(b.from));

  const merged: DateRange[] = [];
  for (const r of manual) {
    const last = merged[merged.length - 1];
    if (!last) {
      merged.push({ from: r.from, to: r.to });
      continue;
    }
    // Merge overlapping or directly adjacent dates
    if (r.from <= addDays(last.to, 1)) {
      if (r.to > last.to) last.to = r.to;
    } else {
      merged.push({ from: r.from, to: r.to });
    }
  }
  return [...merged, ...breakRanges];
}

function shiftHhmm(hhmm: string | undefined, deltaMinutes: number): string | undefined {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return hhmm;
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + deltaMinutes));
  const nh = String(Math.floor(total / 60)).padStart(2, '0');
  const nm = String(total % 60).padStart(2, '0');
  return `${nh}:${nm}`;
}

/**
 * Apply user-approved AI planned actions sequentially through LocalJsonStore,
 * enforcing every store constraint (date ranges, breaks, deduplication, etc.).
 */
export function applyAiActionsToStore(
  store: LocalJsonStore,
  actions: AiPlannedAction[]
): AppData {
  const tempIdMap = new Map<string, string>();
  const resolveId = (id?: string): string | undefined => {
    if (!id) return undefined;
    return tempIdMap.get(id) ?? id;
  };

  for (const action of actions) {
    if (action.type === 'create_tracker') {
      const beforeIds = new Set(store.getData().trackers.map((t) => t.id));
      const next = store.createTracker({
        name: action.name,
        description: action.description ?? '',
        mode: action.mode,
        activeDays: action.activeDays,
        startDate: action.startDate,
        endDate: action.endDate ?? null,
        unit: action.unit ?? '',
        palette: action.palette,
        thresholds: { l1: 1, l2: 3, l3: 5, l4: 8 },
        weeklyTarget: action.weeklyTarget,
        monthlyTarget: action.monthlyTarget
      });
      const created = next.trackers.find((t) => !beforeIds.has(t.id));
      if (created) {
        if (action.tempId) tempIdMap.set(action.tempId, created.id);

        if (action.scheduleTime) {
          const st = action.scheduleTime;
          const dates = st.repeat
            ? getTrackerRepeatDates(created, created.startDate, st.repeatUntil)
            : [created.startDate];
          store.upsertDayTasksBatch(
            dates.map((d) => ({
              date: d,
              title: created.name,
              trackerId: created.id,
              note: created.description || undefined,
              allDay: st.allDay,
              startTime: st.allDay ? undefined : st.startTime,
              endTime: st.allDay ? undefined : st.endTime,
              completed: false,
              palette: created.palette
            }))
          );
        }
      }
      continue;
    }

    if (action.type === 'update_tracker') {
      const targetId = resolveId(action.trackerId);
      if (!targetId) continue;
      const existing = store.getData().trackers.find((t) => t.id === targetId);
      if (!existing) continue;
      store.updateTracker({
        ...existing,
        ...action.patch
      });
      continue;
    }

    if (action.type === 'create_day_task') {
      const linkedId = resolveId(action.trackerId);
      if (linkedId && action.repeatOnTrackerDays) {
        const snap = store.getData();
        const tracker = snap.trackers.find((t) => t.id === linkedId);
        if (tracker) {
          let dates = getTrackerRepeatDates(
            tracker,
            action.date,
            action.repeatUntil
          );
          if (action.skipExistingDates !== false) {
            const occupied = new Set(
              snap.dayTasks
                .filter((dt) => dt.trackerId === linkedId)
                .map((dt) => dt.date)
            );
            dates = dates.filter((d) => !occupied.has(d));
          }
          if (dates.length > 0) {
            store.upsertDayTasksBatch(
              dates.map((d) => ({
                date: d,
                title: action.title,
                trackerId: linkedId,
                allDay: action.allDay,
                startTime: action.allDay ? undefined : action.startTime,
                endTime: action.allDay ? undefined : action.endTime,
                note: action.note,
                completed: false,
                palette: action.palette
              }))
            );
          }
          continue;
        }
      }

      store.createDayTask({
        date: action.date,
        title: action.title,
        trackerId: linkedId,
        allDay: action.allDay,
        startTime: action.allDay ? undefined : action.startTime,
        endTime: action.allDay ? undefined : action.endTime,
        note: action.note,
        completed: false,
        palette: action.palette
      });
      continue;
    }

    if (action.type === 'update_day_task') {
      const snap = store.getData();
      const targetSet = new Set(action.matchedIds);
      const targets = snap.dayTasks.filter((dt) => targetSet.has(dt.id));
      for (const existing of targets) {
        const p = action.patch;
        const nextAllDay =
          p.allDay !== undefined
            ? p.allDay
            : p.startTime || p.endTime
              ? false
              : existing.allDay;
        store.updateDayTask({
          ...existing,
          ...(p.date ? { date: p.date } : {}),
          ...(p.title ? { title: p.title } : {}),
          ...(p.note !== undefined ? { note: p.note } : {}),
          ...(p.completed !== undefined ? { completed: p.completed } : {}),
          ...(p.palette ? { palette: p.palette } : {}),
          allDay: nextAllDay,
          startTime: nextAllDay
            ? undefined
            : (p.startTime ?? existing.startTime),
          endTime: nextAllDay ? undefined : (p.endTime ?? existing.endTime)
        });
      }
      continue;
    }

    if (action.type === 'delete_day_task') {
      const snap = store.getData();
      const targetSet = new Set(action.matchedIds);
      const matchedTasks = snap.dayTasks.filter((dt) => targetSet.has(dt.id));

      // For tracker-linked tasks, also exclude those dates from tracker.pausedRanges
      // so the tracker disappears from Overall Calendar / Dashboard / Sidebar on those days.
      const rangesByTracker = new Map<string, DateRange[]>();
      for (const dt of matchedTasks) {
        if (!dt.trackerId) continue;
        const arr = rangesByTracker.get(dt.trackerId) ?? [];
        arr.push({ from: dt.date, to: dt.date });
        rangesByTracker.set(dt.trackerId, arr);
      }

      if (
        matchedTasks.length === 0 &&
        action.trackerId &&
        action.from &&
        action.to &&
        action.to >= action.from
      ) {
        const resolved = resolveId(action.trackerId);
        if (resolved) {
          const arr = rangesByTracker.get(resolved) ?? [];
          arr.push({ from: action.from, to: action.to });
          rangesByTracker.set(resolved, arr);
        }
      }

      if (action.matchedIds.length > 0) {
        store.deleteDayTasksBatch(action.matchedIds);
      }

      for (const [trackerId, additions] of rangesByTracker.entries()) {
        const tr = store.getData().trackers.find((t) => t.id === trackerId);
        if (!tr) continue;
        store.updateTracker({
          ...tr,
          pausedRanges: mergeManualPausedRanges(tr.pausedRanges, additions)
        });
      }
      continue;
    }

    if (action.type === 'create_break') {
      const allTrackers = store.getData().trackers.filter((t) => !t.archived);
      const trackerIds =
        action.trackerIds === 'all'
          ? allTrackers.map((t) => t.id)
          : action.trackerIds
              .map((id) => resolveId(id))
              .filter((id): id is string => Boolean(id));
      store.createBreak({
        name: action.name,
        from: action.from,
        to: action.to,
        segments: action.segments,
        trackerIds,
        note: action.note
      });
      continue;
    }

    if (action.type === 'update_break') {
      const snap = store.getData();
      const existingBreak = (snap.breaks ?? []).find(
        (b) => b.id === action.breakId
      );
      if (!existingBreak) continue;
      let nextIds = new Set(existingBreak.trackerIds);
      if (action.patch.trackerIds === 'all') {
        nextIds = new Set(
          snap.trackers.filter((t) => !t.archived).map((t) => t.id)
        );
      } else if (Array.isArray(action.patch.trackerIds)) {
        nextIds = new Set(
          action.patch.trackerIds
            .map((id) => resolveId(id))
            .filter((id): id is string => Boolean(id))
        );
      }
      for (const id of action.patch.addTrackerIds ?? []) {
        const resolved = resolveId(id);
        if (resolved) nextIds.add(resolved);
      }
      for (const id of action.patch.removeTrackerIds ?? []) {
        const resolved = resolveId(id);
        if (resolved) nextIds.delete(resolved);
      }
      store.updateBreak({
        ...existingBreak,
        ...(action.patch.name ? { name: action.patch.name } : {}),
        ...(action.patch.from ? { from: action.patch.from } : {}),
        ...(action.patch.to ? { to: action.patch.to } : {}),
        ...(action.patch.segments ? { segments: action.patch.segments } : {}),
        ...(action.patch.note !== undefined ? { note: action.patch.note } : {}),
        trackerIds: Array.from(nextIds)
      });
      continue;
    }

    if (action.type === 'delete_break') {
      store.deleteBreak(action.breakId);
      continue;
    }

    if (action.type === 'create_holiday') {
      store.createCustomHoliday({
        name: action.name,
        date: action.date,
        annual: action.annual,
        note: action.note
      });
      continue;
    }

    if (action.type === 'delete_holiday') {
      store.deleteCustomHoliday(action.holidayId);
      continue;
    }

    if (action.type === 'log_entry') {
      const targetId = resolveId(action.trackerId);
      if (!targetId) continue;
      store.upsertEntry({
        trackerId: targetId,
        date: action.date,
        value: action.value,
        note: action.note
      });
      continue;
    }

    if (action.type === 'delete_entry') {
      const targetId = resolveId(action.trackerId);
      if (!targetId) continue;
      store.deleteEntry(targetId, action.date);
      continue;
    }

    if (action.type === 'reorder_trackers') {
      const resolved = action.orderedIds
        .map((id) => resolveId(id))
        .filter((id): id is string => Boolean(id));
      if (resolved.length >= 2) {
        store.reorderTrackers(resolved);
      }
      continue;
    }

    if (action.type === 'update_profile') {
      store.updateProfile(action.patch);
      continue;
    }

    if (action.type === 'end_tracker') {
      const targetId = resolveId(action.trackerId);
      if (!targetId) continue;
      const existing = store.getData().trackers.find((t) => t.id === targetId);
      if (!existing) continue;
      store.updateTracker(closeTrackerOnDate(existing, action.endDate));
      continue;
    }

    if (action.type === 'resume_tracker') {
      const targetId = resolveId(action.trackerId);
      if (!targetId) continue;
      const existing = store.getData().trackers.find((t) => t.id === targetId);
      if (!existing || !existing.endDate) continue;
      store.updateTracker(
        resumeTrackerOnDate(
          existing,
          action.resumeDate,
          action.newEndDate ?? null
        )
      );
      continue;
    }

    if (action.type === 'duplicate_tracker') {
      const sourceId = resolveId(action.sourceTrackerId);
      if (!sourceId) continue;
      const source = store.getData().trackers.find((t) => t.id === sourceId);
      if (!source) continue;
      store.createTracker({
        name: action.newName,
        description: source.description ?? '',
        mode: source.mode,
        activeDays: [...source.activeDays],
        startDate: action.startDate,
        endDate: action.endDate ?? null,
        unit: source.unit ?? '',
        palette: action.palette ?? source.palette,
        thresholds: { ...source.thresholds },
        weeklyTarget: source.weeklyTarget,
        monthlyTarget: source.monthlyTarget
      });
      continue;
    }

    if (action.type === 'batch_log_entries') {
      for (const item of action.entries) {
        const targetId = resolveId(item.trackerId);
        if (!targetId) continue;
        store.upsertEntry({
          trackerId: targetId,
          date: item.date,
          value: item.value,
          note: item.note
        });
      }
      continue;
    }

    if (action.type === 'bulk_shift_tasks') {
      const snap = store.getData();
      const targetSet = new Set(action.matchedIds);
      const targets = snap.dayTasks.filter((dt) => targetSet.has(dt.id));
      for (const existing of targets) {
        const nextDate = action.shiftDays
          ? addDays(existing.date, action.shiftDays)
          : existing.date;
        const nextStart =
          !existing.allDay && action.shiftMinutes
            ? shiftHhmm(existing.startTime, action.shiftMinutes)
            : existing.startTime;
        const nextEnd =
          !existing.allDay && action.shiftMinutes
            ? shiftHhmm(existing.endTime, action.shiftMinutes)
            : existing.endTime;
        store.updateDayTask({
          ...existing,
          date: nextDate,
          startTime: nextStart,
          endTime: nextEnd
        });
      }
      continue;
    }

    if (action.type === 'clear_completed_tasks') {
      if (action.matchedIds.length > 0) {
        store.deleteDayTasksBatch(action.matchedIds);
      }
      continue;
    }

    if (action.type === 'navigate_app') {
      // Handled on renderer side via onNavigate callback
      continue;
    }

    if (action.type === 'update_settings') {
      const current = store.getData().settings;
      const p = action.patch;
      const hasReminderPatch =
        p.reminderEnabled !== undefined ||
        Boolean(p.reminderTime) ||
        Boolean(p.reminderDaysOfWeek) ||
        p.reminderOnlyIfIncomplete !== undefined ||
        p.reminderMinimizeToTray !== undefined;
      store.updateSettings({
        ...(p.language ? { language: p.language } : {}),
        ...(p.theme ? { theme: p.theme } : {}),
        ...(p.zoom ? { zoom: p.zoom } : {}),
        ...(p.weekStart !== undefined ? { weekStart: p.weekStart } : {}),
        ...(p.showCalendarDots !== undefined
          ? { showCalendarDots: p.showCalendarDots }
          : {}),
        ...(p.defaultView ? { defaultView: p.defaultView } : {}),
        ...(hasReminderPatch
          ? {
              reminder: {
                ...current.reminder,
                ...(p.reminderEnabled !== undefined
                  ? { enabled: p.reminderEnabled }
                  : {}),
                ...(p.reminderTime ? { time: p.reminderTime } : {}),
                ...(p.reminderDaysOfWeek
                  ? { daysOfWeek: p.reminderDaysOfWeek }
                  : {}),
                ...(p.reminderOnlyIfIncomplete !== undefined
                  ? { onlyIfIncomplete: p.reminderOnlyIfIncomplete }
                  : {}),
                ...(p.reminderMinimizeToTray !== undefined
                  ? { minimizeToTray: p.reminderMinimizeToTray }
                  : {})
              }
            }
          : {})
      });
    }
  }

  return store.getData();
}
