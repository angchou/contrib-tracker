import { addDays, isTrackerDueOnDate } from './aggregations';
import { entryKey } from './types';
import type {
  AppData,
  BreakPeriod,
  ContributionEntry,
  DayTask,
  FocusSessionRecord,
  Tracker
} from './types';

/**
 * Generates a realistic, localized (VI/EN) in-memory demo workspace relative to `today`.
 * Never mutates `baseData` or touches disk — safe for live Tutorial previewing.
 */
export function buildDemoSandboxData(baseData: AppData, today: string): AppData {
  const isVi = baseData.settings.language === 'vi';
  const startDate = addDays(today, -45);
  const nowIso = new Date().toISOString();

  const trackers: Tracker[] = [
    {
      id: 'demo-deep-work',
      name: isVi ? 'Tự học sâu' : 'Deep Study',
      description: isVi ? 'Tập trung học môn chính không xao nhãng' : 'Focused core study blocks',
      mode: 'count',
      activeDays: [1, 2, 3, 4, 5, 6],
      startDate,
      endDate: null,
      unit: isVi ? 'phiên' : 'sessions',
      palette: 'cobalt',
      thresholds: { l1: 1, l2: 2, l3: 3, l4: 4 },
      weeklyTarget: 12,
      monthlyTarget: 45,
      createdAt: nowIso
    },
    {
      id: 'demo-coding',
      name: isVi ? 'Luyện Code / Thuật toán' : 'Coding Practice',
      description: isVi ? 'Giải bài tập và làm đồ án' : 'Problem solving & projects',
      mode: 'boolean',
      activeDays: [1, 2, 3, 4, 5],
      startDate,
      endDate: null,
      unit: '',
      palette: 'emerald',
      thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
      weeklyTarget: 5,
      monthlyTarget: 20,
      createdAt: nowIso
    },
    {
      id: 'demo-reading',
      name: isVi ? 'Đọc sách & Tài liệu' : 'Reading & Notes',
      description: isVi ? 'Đọc ít nhất 20 phút mỗi ngày' : 'Read 20+ mins every day',
      mode: 'count',
      activeDays: [0, 1, 2, 3, 4, 5, 6],
      startDate,
      endDate: null,
      unit: isVi ? 'trang' : 'pages',
      palette: 'violet',
      thresholds: { l1: 5, l2: 15, l3: 25, l4: 40 },
      weeklyTarget: 100,
      monthlyTarget: 400,
      createdAt: nowIso
    },
    {
      id: 'demo-exercise',
      name: isVi ? 'Tập thể dục' : 'Exercise',
      description: isVi ? 'Giữ sức khoẻ & chống burnout' : 'Stay active & energized',
      mode: 'boolean',
      activeDays: [0, 1, 3, 5],
      startDate,
      endDate: null,
      unit: '',
      palette: 'coral',
      thresholds: { l1: 1, l2: 1, l3: 1, l4: 1 },
      weeklyTarget: 4,
      monthlyTarget: 16,
      createdAt: nowIso
    }
  ];

  // Deterministic pseudo-random pattern so charts, sparklines & heatmap look vibrant and realistic
  const entries: Record<string, ContributionEntry> = {};
  for (let offset = 40; offset >= 0; offset--) {
    const d = addDays(today, -offset);
    for (let tIdx = 0; tIdx < trackers.length; tIdx++) {
      const tr = trackers[tIdx];
      if (!isTrackerDueOnDate(tr, d)) continue;
      // Leave 2 trackers pending today so the user sees both done & pending states
      if (offset === 0 && (tIdx === 0 || tIdx === 2)) continue;

      const seed = (offset * 7 + tIdx * 13) % 10;
      const shouldLog = offset <= 3 ? true : seed >= 2;
      if (!shouldLog) continue;

      const value =
        tr.mode === 'boolean'
          ? 1
          : tr.id === 'demo-reading'
          ? 10 + (seed % 4) * 10
          : 1 + (seed % 3);

      entries[entryKey(tr.id, d)] = {
        trackerId: tr.id,
        date: d,
        value,
        updatedAt: nowIso
      };
    }
  }

  // Day tasks including intentional overlapping blocks today -> live Tetris L-shape demo!
  const tomorrow = addDays(today, 1);
  const dayTasks: DayTask[] = [
    {
      id: 'demo-task-1',
      date: today,
      title: isVi ? 'Ôn tập Cấu trúc dữ liệu' : 'Data Structures Review',
      trackerId: 'demo-deep-work',
      note: isVi ? 'Chương Cây & Đồ thị' : 'Trees & Graphs chapter',
      startTime: '09:00',
      endTime: '11:00',
      allDay: false,
      completed: false,
      palette: 'cobalt',
      createdAt: nowIso,
      updatedAt: nowIso
    },
    {
      id: 'demo-task-2',
      date: today,
      title: isVi ? 'Họp nhóm đồ án' : 'Team Project Sync',
      note: isVi ? 'Chốt giao diện & phân công' : 'Review UI & milestones',
      startTime: '10:00',
      endTime: '11:30',
      allDay: false,
      completed: false,
      palette: 'amber',
      createdAt: nowIso,
      updatedAt: nowIso
    },
    {
      id: 'demo-task-3',
      date: today,
      title: isVi ? 'Nộp bài lab tuần này' : 'Submit Weekly Lab',
      startTime: '14:00',
      endTime: '15:30',
      allDay: false,
      completed: false,
      palette: 'crimson',
      createdAt: nowIso,
      updatedAt: nowIso
    },
    {
      id: 'demo-task-4',
      date: today,
      title: isVi ? 'Đọc 25 trang sách' : 'Read 25 Pages',
      trackerId: 'demo-reading',
      startTime: '20:00',
      endTime: '21:00',
      allDay: false,
      completed: false,
      palette: 'violet',
      createdAt: nowIso,
      updatedAt: nowIso
    },
    {
      id: 'demo-task-5',
      date: tomorrow,
      title: isVi ? 'Luyện đề tiếng Anh' : 'English Mock Test',
      startTime: '08:30',
      endTime: '10:00',
      allDay: false,
      completed: false,
      palette: 'sky',
      createdAt: nowIso,
      updatedAt: nowIso
    }
  ];

  // Realistic upcoming Break Period (visible as amber pill on Overall Calendar)
  const breakFrom = addDays(today, 4);
  const breakTo = addDays(today, 6);
  const breaks: BreakPeriod[] = [
    {
      id: 'demo-break-1',
      name: isVi ? 'Tuần nghỉ / Ôn thi' : 'Exam & Rest Break',
      from: breakFrom,
      to: breakTo,
      segments: [
        {
          from: breakFrom,
          to: breakTo,
          trackerIds: ['demo-deep-work', 'demo-coding']
        }
      ],
      trackerIds: ['demo-deep-work', 'demo-coding'],
      note: isVi
        ? 'Tạm nghỉ mà vẫn giữ nguyên chuỗi streak'
        : 'Pause selected trackers without losing streaks',
      createdAt: nowIso,
      updatedAt: nowIso
    }
  ];

  // Realistic 14-day Focus Sessions -> lights up Focus Ring & Dual Area green curve
  const focusSessions: FocusSessionRecord[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i);
    if (i % 4 === 2) continue; // occasional rest day
    const mins = i === 0 ? 45 : 25 + ((i * 11) % 45);
    const tr = trackers[i % 2];
    focusSessions.push({
      id: `demo-focus-${i}`,
      date: d,
      startedAt: `${d}T09:00:00.000Z`,
      endedAt: `${d}T09:${String(Math.min(59, mins)).padStart(2, '0')}:00.000Z`,
      durationSeconds: mins * 60,
      kind: 'tracker',
      title: tr.name,
      trackerId: tr.id,
      palette: tr.palette
    });
  }

  return {
    ...baseData,
    trackers,
    entries,
    dayTasks,
    breaks,
    focusSessions
  };
}
