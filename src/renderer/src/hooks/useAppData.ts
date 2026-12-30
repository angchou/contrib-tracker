import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PALETTES } from '../../../shared/palettes';
import type {
  AiPlannedAction,
  AppData,
  AppRuntimeInfo,
  AppSettings,
  BreakPeriod,
  CompletedWorkLog,
  CustomHoliday,
  DayTask,
  FocusSessionRecord,
  StoredTemplatePack,
  Tracker,
  UserProfile
} from '../../../shared/types';

export function useAppData() {
  const { i18n } = useTranslation();
  const [data, setData] = useState<AppData | null>(null);
  const [appInfo, setAppInfo] = useState<AppRuntimeInfo | null>(null);
  const [isDark, setIsDark] = useState<boolean>(true);

  const refreshInfo = useCallback(async () => {
    const info = await window.api.getAppInfo();
    setAppInfo(info);
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([window.api.getData(), window.api.getAppInfo()]).then(
      ([initialData, info]) => {
        if (!mounted) return;
        setData(initialData);
        setAppInfo(info);
      }
    );

    const unsubscribe = window.api.onDataChanged((updated) => {
      if (mounted) setData(updated);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Sync i18n language
  useEffect(() => {
    if (data && i18n.language !== data.settings.language) {
      i18n.changeLanguage(data.settings.language);
    }
  }, [data, i18n]);

  // Sync Dark/Light theme + Profile accent CSS variables
  useEffect(() => {
    if (!data) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const dark =
        data.settings.theme === 'dark' ||
        (data.settings.theme === 'system' && media.matches);
      setIsDark(dark);
      const root = document.documentElement;
      root.classList.toggle('dark', dark);

      const palette = PALETTES[data.profile.accentColor] ?? PALETTES.sage;
      const accent = dark ? palette.accentDark : palette.accentLight;
      const accentSoft = dark ? palette.accentSoftDark : palette.accentSoftLight;
      root.style.setProperty('--accent', accent);
      root.style.setProperty('--accent-soft', accentSoft);
      root.style.setProperty('--accent-border', `${accent}55`);
      root.style.setProperty('--accent-glow', `${accent}2b`);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [data?.settings.theme, data?.profile.accentColor, data]);

  const updateProfile = useCallback(async (partial: Partial<UserProfile>) => {
    const next = await window.api.updateProfile(partial);
    setData(next);
    return next;
  }, []);

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next = await window.api.updateSettings(partial);
      setData(next);
      if (partial.storageMode) {
        await refreshInfo();
      }
      return next;
    },
    [refreshInfo]
  );

  const createTracker = useCallback(
    async (input: Omit<Tracker, 'id' | 'createdAt'>) => {
      const next = await window.api.createTracker(input);
      setData(next);
      return next;
    },
    []
  );

  const updateTracker = useCallback(async (tracker: Tracker) => {
    const next = await window.api.updateTracker(tracker);
    setData(next);
    return next;
  }, []);

  const deleteTracker = useCallback(async (trackerId: string) => {
    const next = await window.api.deleteTracker(trackerId);
    setData(next);
    return next;
  }, []);

  const reorderTrackers = useCallback(async (orderedIds: string[]) => {
    const next = await window.api.reorderTrackers(orderedIds);
    setData(next);
    return next;
  }, []);

  const upsertEntry = useCallback(
    async (input: { trackerId: string; date: string; value: number; note?: string }) => {
      const next = await window.api.upsertEntry(input);
      setData(next);
      return next;
    },
    []
  );

  const deleteEntry = useCallback(async (trackerId: string, date: string) => {
    const next = await window.api.deleteEntry(trackerId, date);
    setData(next);
    return next;
  }, []);

  const createDayTask = useCallback(
    async (input: Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>) => {
      const next = await window.api.createDayTask(input);
      setData(next);
      return next;
    },
    []
  );

  const upsertDayTasksBatch = useCallback(
    async (inputs: Array<Omit<DayTask, 'id' | 'createdAt' | 'updatedAt'>>) => {
      const next = await window.api.upsertDayTasksBatch(inputs);
      setData(next);
      return next;
    },
    []
  );

  const updateDayTask = useCallback(async (task: DayTask) => {
    const next = await window.api.updateDayTask(task);
    setData(next);
    return next;
  }, []);

  const deleteDayTask = useCallback(async (taskId: string) => {
    const next = await window.api.deleteDayTask(taskId);
    setData(next);
    return next;
  }, []);

  const deleteDayTasksBatch = useCallback(async (taskIds: string[]) => {
    const next = await window.api.deleteDayTasksBatch(taskIds);
    setData(next);
    return next;
  }, []);

  const createBreak = useCallback(
    async (input: Omit<BreakPeriod, 'id' | 'createdAt' | 'updatedAt'>) => {
      const next = await window.api.createBreak(input);
      setData(next);
      return next;
    },
    []
  );

  const updateBreak = useCallback(async (bp: BreakPeriod) => {
    const next = await window.api.updateBreak(bp);
    setData(next);
    return next;
  }, []);

  const deleteBreak = useCallback(async (breakId: string) => {
    const next = await window.api.deleteBreak(breakId);
    setData(next);
    return next;
  }, []);

  const createCustomHoliday = useCallback(
    async (input: Omit<CustomHoliday, 'id' | 'createdAt' | 'updatedAt'>) => {
      const next = await window.api.createCustomHoliday(input);
      setData(next);
      return next;
    },
    []
  );

  const updateCustomHoliday = useCallback(async (hol: CustomHoliday) => {
    const next = await window.api.updateCustomHoliday(hol);
    setData(next);
    return next;
  }, []);

  const deleteCustomHoliday = useCallback(async (holidayId: string) => {
    const next = await window.api.deleteCustomHoliday(holidayId);
    setData(next);
    return next;
  }, []);

  const createFocusSession = useCallback(
    async (input: Omit<FocusSessionRecord, 'id'>) => {
      const next = await window.api.createFocusSession(input);
      setData(next);
      return next;
    },
    []
  );

  const deleteFocusSession = useCallback(async (sessionId: string) => {
    const next = await window.api.deleteFocusSession(sessionId);
    setData(next);
    return next;
  }, []);

  const createCompletedWorkLog = useCallback(
    async (input: Omit<CompletedWorkLog, 'id' | 'completedAt'>) => {
      if (!window.api.createCompletedWorkLog) return null;
      try {
        const next = await window.api.createCompletedWorkLog(input);
        setData(next);
        return next;
      } catch {
        return null;
      }
    },
    []
  );

  const deleteCompletedWorkLog = useCallback(async (logId: string) => {
    if (!window.api.deleteCompletedWorkLog) return null;
    try {
      const next = await window.api.deleteCompletedWorkLog(logId);
      setData(next);
      return next;
    } catch {
      return null;
    }
  }, []);

  const createTemplatePack = useCallback(
    async (input: Omit<StoredTemplatePack, 'id' | 'createdAt'>) => {
      const next = await window.api.createTemplatePack(input);
      setData(next);
      return next;
    },
    []
  );

  const deleteTemplatePack = useCallback(async (packId: string) => {
    const next = await window.api.deleteTemplatePack(packId);
    setData(next);
    return next;
  }, []);

  const restoreStarterTemplatePacks = useCallback(async () => {
    const next = await window.api.restoreStarterTemplatePacks();
    setData(next);
    return next;
  }, []);

  const applyAiPlan = useCallback(async (actions: AiPlannedAction[]) => {
    const res = await window.api.aiApplyPlan(actions);
    if (res.ok && res.data) {
      setData(res.data);
    }
    return res;
  }, []);

  const undoAiPlan = useCallback(async () => {
    const res = await window.api.aiUndoLastApply();
    if (res.ok && res.data) {
      setData(res.data);
    }
    return res;
  }, []);

  const reloadData = useCallback(async () => {
    const [fresh, info] = await Promise.all([
      window.api.getData(),
      window.api.getAppInfo()
    ]);
    setData(fresh);
    setAppInfo(info);
  }, []);

  return {
    data,
    appInfo,
    isDark,
    updateProfile,
    updateSettings,
    createTracker,
    updateTracker,
    deleteTracker,
    reorderTrackers,
    upsertEntry,
    deleteEntry,
    createDayTask,
    upsertDayTasksBatch,
    updateDayTask,
    deleteDayTask,
    deleteDayTasksBatch,
    createBreak,
    updateBreak,
    deleteBreak,
    createCustomHoliday,
    updateCustomHoliday,
    deleteCustomHoliday,
    createFocusSession,
    deleteFocusSession,
    createCompletedWorkLog,
    deleteCompletedWorkLog,
    createTemplatePack,
    deleteTemplatePack,
    restoreStarterTemplatePacks,
    applyAiPlan,
    undoAiPlan,
    reloadData
  };
}
