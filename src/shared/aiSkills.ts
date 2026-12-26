import type { Language } from './types';

export type AiSkillId =
  | 'review-week'
  | 'plan-today'
  | 'auto-schedule'
  | 'catch-up'
  | 'check-conflicts'
  | 'tidy'
  | 'new-habit'
  | 'break';

export interface AiSkillDefinition {
  id: AiSkillId;
  command: string;
  label: Record<Language, string>;
  description: Record<Language, string>;
  defaultPrompt: Record<Language, string>;
  /** Focused reasoning hint appended to system prompt ONLY when this skill is invoked. */
  systemHint: string;
}

export const AI_SKILLS: AiSkillDefinition[] = [
  {
    id: 'review-week',
    command: '/review-week',
    label: { vi: 'Đánh giá tuần', en: 'Weekly Review' },
    description: {
      vi: 'Phân tích tiến độ 7 ngày qua, streak & điểm cần cải thiện',
      en: 'Analyze last 7 days progress, streaks & weak spots'
    },
    defaultPrompt: {
      vi: 'Đánh giá tiến độ 7 ngày vừa qua của tôi, chỉ ra tracker nào làm tốt, tracker nào đang tụt và gợi ý điều chỉnh cụ thể.',
      en: 'Review my last 7 days of progress, highlight strong and lagging trackers, and suggest concrete adjustments.'
    },
    systemHint:
      'ACTIVE SKILL (/review-week): Use healthSummary.weekStats, trackers[].stats, and recentEntries14Days. Give a crisp, encouraging review in "summary" with exact numbers (logged/due, streaks). Only emit actions if the user asked for changes; otherwise return actions: [] or minimal high-value adjustments.'
  },
  {
    id: 'plan-today',
    command: '/plan-today',
    label: { vi: 'Xếp lịch hôm nay', en: 'Plan Today' },
    description: {
      vi: 'Sắp xếp khung giờ trống cho các tracker & việc cần làm hôm nay',
      en: 'Assign conflict-free time blocks for today’s due trackers'
    },
    defaultPrompt: {
      vi: 'Lập kế hoạch khung giờ hợp lý cho hôm nay với các tracker chưa có giờ, tránh trùng lịch đang có.',
      en: 'Plan realistic non-overlapping time slots for today’s unscheduled due trackers.'
    },
    systemHint:
      'ACTIVE SKILL (/plan-today): Inspect agenda14Days[0] (today). Look at existing tasks and unscheduledDueTrackers. Propose create_day_task (repeatOnTrackerDays: false) in free time windows that do NOT overlap existing tasks. Respect breaks.'
  },
  {
    id: 'auto-schedule',
    command: '/auto-schedule',
    label: { vi: 'Tự điền giờ trống', en: 'Auto-Schedule' },
    description: {
      vi: 'Gán Tracker Time cho các tracker còn thiếu giờ trong 7–14 ngày tới',
      en: 'Fill missing Tracker Time blocks across upcoming days'
    },
    defaultPrompt: {
      vi: 'Tự động xếp khung giờ lặp hợp lý cho các tracker đang thiếu Tracker Time trong 2 tuần tới, tránh trùng giờ đang có.',
      en: 'Automatically schedule repeating Tracker Time slots for trackers missing a schedule over the next 2 weeks without overlapping existing tasks.'
    },
    systemHint:
      'ACTIVE SKILL (/auto-schedule): Compare trackers[] against compressedTrackerSchedules and agenda14Days. For active trackers without a time block, emit create_day_task with repeatOnTrackerDays: true, skipExistingDates: true, choosing time windows that avoid existing busy slots.'
  },
  {
    id: 'catch-up',
    command: '/catch-up',
    label: { vi: 'Cứu chuỗi / Bù log', en: 'Streak Rescue' },
    description: {
      vi: 'Kiểm tra tracker chưa check-in hôm nay hoặc sắp mất chuỗi',
      en: 'Find pending trackers today or at-risk streaks to log or reschedule'
    },
    defaultPrompt: {
      vi: 'Kiểm tra các tracker hôm nay tôi chưa check-in hoặc sắp mất chuỗi, giúp tôi xử lý nhanh.',
      en: 'Check which trackers I have not logged today or have streaks at risk, and help me catch up.'
    },
    systemHint:
      'ACTIVE SKILL (/catch-up): Check trackers[] where dueToday=true and loggedToday=false, plus high currentStreak trackers. Summarize what is still pending. If the user confirms they completed items, use batch_log_entries or log_entry; otherwise summarize clearly and ask or offer quick check-in.'
  },
  {
    id: 'check-conflicts',
    command: '/check-conflicts',
    label: { vi: 'Kiểm tra xung đột', en: 'Conflict Audit' },
    description: {
      vi: 'Phát hiện lịch trùng giờ, tracker sắp hết hạn và gợi ý dời lịch',
      en: 'Detect overlapping time slots & expiring trackers and suggest fixes'
    },
    defaultPrompt: {
      vi: 'Kiểm tra xem trong 2 tuần tới có lịch nào bị trùng giờ hoặc tracker nào sắp hết hạn không, và đề xuất cách xử lý.',
      en: 'Audit the next 2 weeks for overlapping time slots or expiring trackers and propose clean fixes.'
    },
    systemHint:
      'ACTIVE SKILL (/check-conflicts): Read healthSummary.timeConflicts and healthSummary.expiringSoonTrackers directly. If conflicts exist, propose minimal update_day_task or bulk_shift_tasks to resolve overlaps cleanly. If none exist, report that the schedule is conflict-free with actions: [].'
  },
  {
    id: 'tidy',
    command: '/tidy',
    label: { vi: 'Dọn dẹp lịch', en: 'Tidy Up' },
    description: {
      vi: 'Xử lý task rời bị trễ hạn và dọn các task rời đã hoàn thành',
      en: 'Reschedule overdue standalone tasks & clear completed one-offs'
    },
    defaultPrompt: {
      vi: 'Kiểm tra các task rời đã quá hạn chưa làm và các task rời đã xong để giúp tôi dọn dẹp gọn gàng.',
      en: 'Inspect overdue standalone tasks and completed one-off tasks, and help me tidy them up.'
    },
    systemHint:
      'ACTIVE SKILL (/tidy): Use healthSummary.overdueStandaloneTasks and dayTasksLookup. Propose clear_completed_tasks for old completed standalone tasks and/or update_day_task / bulk_shift_tasks to move overdue standalone tasks to today. Never touch Tracker Time history.'
  },
  {
    id: 'new-habit',
    command: '/new-habit',
    label: { vi: 'Tạo thói quen mới', en: 'Habit Builder' },
    description: {
      vi: 'Thiết kế tracker mới kèm mục tiêu tuần & khung giờ trống phù hợp',
      en: 'Design a new tracker with realistic target & free time slot'
    },
    defaultPrompt: {
      vi: 'Giúp tôi tạo một thói quen mới phù hợp với lịch trống hiện tại của tôi: ',
      en: 'Help me design a new habit tracker that fits my current free schedule: '
    },
    systemHint:
      'ACTIVE SKILL (/new-habit): If the user did not specify what habit they want, ask 1 short question in clarification. Otherwise create a well-structured create_tracker (with realistic activeDays, weeklyTarget, pastel palette, and non-overlapping scheduleTime).'
  },
  {
    id: 'break',
    command: '/break',
    label: { vi: 'Quản lý kỳ nghỉ', en: 'Break Manager' },
    description: {
      vi: 'Thêm, chỉnh sửa hoặc huỷ kỳ nghỉ (tự gỡ Tracker Time trùng ngày)',
      en: 'Create, update, or remove a break period safely'
    },
    defaultPrompt: {
      vi: 'Giúp tôi cấu hình kỳ nghỉ: ',
      en: 'Help me configure a break period: '
    },
    systemHint:
      'ACTIVE SKILL (/break): Use create_break, update_break, or delete_break. Remember adding a tracker to a break automatically removes uncompleted Tracker Time on those dates. If dates or scope are missing, ask 1 short question in clarification.'
  }
];

export function findAiSkill(skillId?: string): AiSkillDefinition | undefined {
  if (!skillId) return undefined;
  return AI_SKILLS.find((s) => s.id === skillId || s.command === skillId);
}

export function matchSlashSkill(
  input: string
): { skill: AiSkillDefinition; restPrompt: string } | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const spaceIdx = trimmed.search(/\s/);
  const cmd = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const rest = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();
  const skill = AI_SKILLS.find((s) => s.command === cmd);
  return skill ? { skill, restPrompt: rest } : null;
}
