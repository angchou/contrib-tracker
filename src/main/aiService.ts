import { safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { getTodayString } from '../shared/aggregations';
import { sanitizeAiPlan } from '../shared/aiActions';
import { findAiSkill } from '../shared/aiSkills';
import { PALETTE_IDS } from '../shared/palettes';
import type {
  AiChatTurn,
  AiPlanResult,
  AiPromptContext,
  AiSettings,
  AppData
} from '../shared/types';
import { buildRichAiContext } from './aiContext';

const SECRET_FILE = 'ai-secret.json';

interface SecretPayload {
  encrypted: boolean;
  value: string;
}

export function getAiKeyStatus(dataDir: string): {
  hasKey: boolean;
  encrypted: boolean;
} {
  const filePath = path.join(dataDir, SECRET_FILE);
  if (!fs.existsSync(filePath)) {
    return { hasKey: false, encrypted: safeStorage.isEncryptionAvailable() };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SecretPayload;
    return {
      hasKey: Boolean(raw.value),
      encrypted: Boolean(raw.encrypted)
    };
  } catch {
    return { hasKey: false, encrypted: safeStorage.isEncryptionAvailable() };
  }
}

export function saveAiApiKey(
  dataDir: string,
  apiKey: string
): { hasKey: boolean; encrypted: boolean } {
  const filePath = path.join(dataDir, SECRET_FILE);
  const trimmed = apiKey.trim();
  if (!trimmed) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return { hasKey: false, encrypted: safeStorage.isEncryptionAvailable() };
  }

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const canEncrypt = safeStorage.isEncryptionAvailable();
  const payload: SecretPayload = canEncrypt
    ? {
        encrypted: true,
        value: safeStorage.encryptString(trimmed).toString('base64')
      }
    : {
        encrypted: false,
        value: Buffer.from(trimmed, 'utf-8').toString('base64')
      };

  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return { hasKey: true, encrypted: canEncrypt };
}

export function loadAiApiKey(dataDir: string): string {
  const filePath = path.join(dataDir, SECRET_FILE);
  if (!fs.existsSync(filePath)) return '';
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SecretPayload;
    if (!raw.value) return '';
    if (raw.encrypted) {
      if (!safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(Buffer.from(raw.value, 'base64'));
    }
    return Buffer.from(raw.value, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function buildSystemPrompt(
  data: AppData,
  todayStr: string,
  context?: AiPromptContext
): string {
  const ctx = buildRichAiContext(data, todayStr, context);
  const activeSkill = findAiSkill(context?.skillId);

  return `You are the configuration & scheduling assistant for ContribTracker, a local habit & schedule desktop app.
Today is ${ctx.today} (${ctx.todayDayOfWeek}).
Current language: ${ctx.settings.language}.
User's current screen context:
- activePage: ${ctx.activePage}
- selectedDate: ${ctx.selectedDate} (${ctx.selectedDayOfWeek})
- focusedTracker: ${ctx.focusedTracker ? `${ctx.focusedTracker.name} (id: ${ctx.focusedTracker.id})` : 'none'}
Valid palettes: ${PALETTE_IDS.join(', ')}.
Weekday indices for activeDays & reminderDaysOfWeek: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat.

User profile:
${JSON.stringify(ctx.profile)}

App settings:
${JSON.stringify(ctx.settings)}

Trackers (with stats, today status & ended flag):
${JSON.stringify(ctx.trackers)}

Compressed Tracker Time schedules (grouped by trackerId + timeSlot):
${JSON.stringify(ctx.compressedTrackerSchedules)}

Upcoming 14-day agenda (breaks, tasks with completed/note, and due trackers without a time block):
${JSON.stringify(ctx.agenda14Days)}

Recent contribution logs (last 14 days, up to 80):
${JSON.stringify(ctx.recentEntries14Days)}

Day Tasks lookup (up to 200, upcoming & standalone prioritized):
${JSON.stringify(ctx.dayTasksLookup)}

Current breaks (multi-segment supported; pauses trackers & prunes uncompleted Tracker Time):
${JSON.stringify(ctx.breaks)}

Custom holidays & upcoming 14-day holidays (DISPLAY ONLY — NEVER breaks, NEVER pause trackers!):
${JSON.stringify({ customHolidays: ctx.customHolidays, holidays14Days: ctx.holidays14Days })}

Pre-computed System Health (exact conflicts, overdue standalone tasks, expiring/ended trackers, 7-day stats):
${JSON.stringify(ctx.healthSummary)}

Return ONLY a valid JSON object matching this exact schema (no markdown, no extra prose):
{
  "summary": "Short 1-3 sentence response or summary of PROPOSED actions (future tense for actions, NEVER say 'already added/done') in the same language as the user prompt. If the user is only asking a question or running a review, answer directly here with actions: [].",
  "clarification": "Optional short question ONLY when the prompt is too ambiguous to safely guess (in which case actions MUST be [])",
  "actions": [
    // 20 Supported action types:
    // 1) create_tracker:
    // { "type": "create_tracker", "tempId": "optional-ref-id", "name": "string", "description": "optional", "mode": "boolean" | "count", "activeDays": [1,2,3,4,5], "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD" | null, "unit": "optional", "palette": "sage", "weeklyTarget": number | null, "monthlyTarget": number | null, "scheduleTime": { "allDay": false, "startTime": "HH:mm", "endTime": "HH:mm", "repeat": true, "repeatUntil": "YYYY-MM-DD (optional)" } }
    // 2) update_tracker (CHANGES THE ENTIRE TRACKER SERIES — narrowing activeDays/endDate auto-deletes uncompleted Tracker Time on removed days!):
    // { "type": "update_tracker", "trackerId": "existing-id", "patch": { "name"?, "description"?, "mode"?, "activeDays"?, "startDate"?, "endDate"?, "unit"?, "palette"?, "weeklyTarget"?, "monthlyTarget"? } }
    // 3) end_tracker (safely end a tracker on endDate, default today; preserves past completed history):
    // { "type": "end_tracker", "trackerId": "existing-id", "endDate": "YYYY-MM-DD" }
    // 4) resume_tracker (resume an ended tracker from resumeDate; automatically preserves the gap in pausedRanges!):
    // { "type": "resume_tracker", "trackerId": "ended-tracker-id", "resumeDate": "YYYY-MM-DD", "newEndDate": "YYYY-MM-DD" | null }
    // 5) duplicate_tracker (clone an existing tracker's config under a new name & startDate):
    // { "type": "duplicate_tracker", "sourceTrackerId": "existing-id", "newName": "string", "startDate": "YYYY-MM-DD", "endDate"?: "YYYY-MM-DD" | null, "palette"?: "sky" }
    // 6) create_day_task (new standalone task OR adding/repeating a time block on a tracker; skipExistingDates defaults true when repeating):
    // { "type": "create_day_task", "date": "YYYY-MM-DD", "title": "string", "trackerId": "optional existing/tempId", "allDay": boolean, "startTime": "HH:mm", "endTime": "HH:mm", "note": "optional", "palette": "sky", "repeatOnTrackerDays": boolean, "repeatUntil": "YYYY-MM-DD", "skipExistingDates": true }
    // 7) update_day_task (reschedule, rename, edit note/time, or mark completed on an EXISTING day task or Tracker Time):
    // { "type": "update_day_task", "taskId"?: "existing-id", "date"?: "YYYY-MM-DD", "title"?: "string", "trackerId"?: "optional-id", "patch": { "date"?, "title"?, "allDay"?, "startTime"?, "endTime"?, "note"?, "completed"?, "palette"? } }
    // 8) bulk_shift_tasks (shift matching tasks by shiftDays and/or shiftMinutes):
    // { "type": "bulk_shift_tasks", "from"?: "YYYY-MM-DD", "to"?: "YYYY-MM-DD", "trackerId"?: "optional-id", "title"?: "string", "shiftDays"?: number, "shiftMinutes"?: number }
    // 9) clear_completed_tasks (remove ONLY completed standalone day tasks in optional date range — never touches Tracker Time):
    // { "type": "clear_completed_tasks", "from"?: "YYYY-MM-DD", "to"?: "YYYY-MM-DD" }
    // 10) delete_day_task (ONLY when user explicitly asks to delete/remove a day task or skip a tracker on specific dates; for tracker-linked tasks, also pauses/hides the tracker on those dates in Overall Calendar):
    // { "type": "delete_day_task", "taskId"?: "existing-id", "date"?: "YYYY-MM-DD", "from"?: "YYYY-MM-DD", "to"?: "YYYY-MM-DD", "title"?: "string", "trackerId"?: "optional-id" }
    // 11) create_break (supports single from/to OR multiple segments: [{from, to, label?}]):
    // { "type": "create_break", "name": "string", "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "segments"?: [{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "label"?: "string" }], "trackerIds": ["id1"] | "all", "note": "optional" }
    // 12) update_break (add/remove trackers or edit segments on an existing break — auto-removes uncompleted Tracker Time on those days!):
    // { "type": "update_break", "breakId": "existing-break-id", "patch": { "name"?, "from"?, "to"?, "segments"?: [{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "label"?: "string" }], "trackerIds"?, "addTrackerIds"?: ["id1"], "removeTrackerIds"?: ["id2"], "note"? } }
    // 13) delete_break (cancel/remove an existing break):
    // { "type": "delete_break", "breakId"?: "existing-break-id", "breakName"?: "string" }
    // 13b) create_holiday (display-only user holiday; NOT a break — never pauses trackers!):
    // { "type": "create_holiday", "name": "string", "date": "YYYY-MM-DD", "annual"?: boolean, "note"?: "string" }
    // 13c) delete_holiday (remove a custom user holiday):
    // { "type": "delete_holiday", "holidayId"?: "existing-id", "holidayName"?: "string" }
    // 14) log_entry (check-in or record progress for a tracker on a date; boolean uses value=1, count uses numeric value):
    // { "type": "log_entry", "trackerId": "existing-id", "date": "YYYY-MM-DD", "value": number, "note"?: "string" }
    // 15) batch_log_entries (log multiple dates/trackers at once, e.g. catch-up or check-in all today):
    // { "type": "batch_log_entries", "entries": [{ "trackerId": "existing-id", "date": "YYYY-MM-DD", "value": number, "note"?: "string" }] }
    // 16) delete_entry (uncheck / remove a contribution log for a tracker on a date):
    // { "type": "delete_entry", "trackerId": "existing-id", "date": "YYYY-MM-DD" }
    // 17) reorder_trackers (change sidebar order; list preferred tracker IDs in order):
    // { "type": "reorder_trackers", "orderedIds": ["id1", "id2", ...] }
    // 18) update_profile:
    // { "type": "update_profile", "patch": { "displayName"?, "bio"?, "accentColor"? } }
    // 19) update_settings:
    // { "type": "update_settings", "patch": { "language"?: "en"|"vi", "theme"?: "light"|"dark"|"system", "zoom"?: 100|125|150, "weekStart"?: 0|1, "showCalendarDots"?: boolean, "defaultView"?: "day"|"week"|"month", "reminderEnabled"?: boolean, "reminderTime"?: "HH:mm", "reminderDaysOfWeek"?: [1,2,3,4,5], "reminderOnlyIfIncomplete"?: boolean, "reminderMinimizeToTray"?: boolean } }
    // 20) navigate_app (jump user to a screen/date/tracker):
    // { "type": "navigate_app", "page": "dashboard"|"today"|"calendar"|"tracker"|"settings", "selectedDate"?: "YYYY-MM-DD", "trackerId"?: "existing-id" }
  ]
}

CRITICAL SAFETY & CONTEXT RULES:
1. SAFE-DEFAULT SCOPE: If the user asks to change a time/schedule for ONE specific day, prefer "update_day_task" if that task already exists, or "create_day_task" with "repeatOnTrackerDays": false. NEVER use "update_tracker" for single-day tweaks!
2. USE CONTEXT: When the user says "này / cái này / nó / this one" and focusedTracker is set, apply to focusedTracker. When they say "hôm đó / ngày này / this day", use selectedDate (${ctx.selectedDate}).
3. REPEAT TIME FOR EXISTING TRACKER: When asked to add/repeat a time slot for an existing tracker across its schedule, emit "create_day_task" with "trackerId", "date": max(${ctx.today}, tracker.startDate), "repeatOnTrackerDays": true, "repeatUntil": tracker.endDate || undefined, "skipExistingDates": true (set false ONLY if user explicitly asks to overwrite existing custom times).
4. READ-ONLY QUESTIONS: If the user asks a status/analytics question, answer concisely and accurately in "summary" using the provided context & healthSummary and return "actions": [].
5. ASK INSTEAD OF GUESSING DESTRUCTIVELY: If the prompt is genuinely missing essential info, return "actions": [] and ask 1 short, friendly question in "clarification".
6. NO DUPLICATE SCHEDULES: Check "Trackers", "Compressed Tracker Time schedules", "Upcoming 14-day agenda", "Day Tasks lookup", and "Current breaks". Never create duplicate trackers, duplicate tasks on the same date, or tasks on break days.
7. Defaults: mode="boolean" unless counting quantities; pastel palettes; dates YYYY-MM-DD; 24h HH:mm; ONLY use delete_* / clear_completed_tasks / end_tracker when explicitly asked (never permanently delete whole trackers).

FEW-SHOT EXAMPLES:
- User: "kết thúc tracker SQL hôm nay" -> {"summary":"Sẽ kết thúc tracker SQL Study vào hôm nay.","actions":[{"type":"end_tracker","trackerId":"<sql-id>","endDate":"${ctx.today}"}]}
- User: "tiếp tục lại tracker Gym từ hôm nay" -> {"summary":"Sẽ mở lại tracker Gym từ hôm nay và giữ nguyên khoảng nghỉ vừa qua.","actions":[{"type":"resume_tracker","trackerId":"<gym-id>","resumeDate":"${ctx.today}","newEndDate":null}]}
- User: "dời toàn bộ lịch SQL tuần này muộn hơn 1 tiếng" -> {"summary":"Sẽ dời toàn bộ lịch SQL Study trong tuần này muộn hơn 60 phút.","actions":[{"type":"bulk_shift_tasks","from":"<week-start>","to":"<week-end>","trackerId":"<sql-id>","shiftMinutes":60}]}
- User: "tick xong hết các tracker hôm nay" -> {"summary":"Sẽ check-in toàn bộ các tracker có lịch hôm nay.","actions":[{"type":"batch_log_entries","entries":[{"trackerId":"<id1>","date":"${ctx.today}","value":1},{"trackerId":"<id2>","date":"${ctx.today}","value":1}]}]}
- User: "dọn các task rời đã hoàn thành tuần trước" -> {"summary":"Sẽ dọn các task rời đã hoàn thành tuần trước (giữ nguyên Tracker Time).","actions":[{"type":"clear_completed_tasks","from":"<from>","to":"<to>"}]}
- User: "mở lịch tuần sau" -> {"summary":"Sẽ chuyển sang màn hình lịch tuần sau.","actions":[{"type":"navigate_app","page":"today","selectedDate":"<next-week-date>"}]}${
    activeSkill ? `\n\n${activeSkill.systemHint}` : ''
  }`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 25000
): Promise<Response> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (
        (res.status === 503 || res.status === 504 || res.status === 429) &&
        attempt < maxAttempts
      ) {
        clearTimeout(id);
        await new Promise((resolve) => setTimeout(resolve, attempt * 1200));
        continue;
      }
      return res;
    } finally {
      clearTimeout(id);
    }
  }
  throw new Error('AI request failed after retries.');
}

async function callModelText(
  ai: AiSettings,
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  recentMessages: AiChatTurn[] = []
): Promise<string> {
  const base = ai.baseUrl.replace(/\/+$/, '');
  const model = ai.model.trim();
  const trimmedHistory = recentMessages.slice(-4).filter((m) => m.text.trim());

  if (ai.provider === 'gemini') {
    if (!apiKey) {
      throw new Error('Missing Gemini API key. Please add it in Settings → AI.');
    }
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const contents = [
      ...trimmedHistory.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }]
      })),
      { role: 'user', parts: [{ text: userPrompt }] }
    ];
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(
        `Gemini API error (${res.status}): ${errBody.slice(0, 200) || res.statusText}`
      );
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();
    if (!text) {
      throw new Error('Gemini API returned an empty response.');
    }
    return text;
  }

  // OpenAI-compatible (OpenAI, Groq, OpenRouter, Ollama local...)
  const url = `${base}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        ...trimmedHistory.map((m) => ({
          role: m.role,
          content: m.text
        })),
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(
      `AI endpoint error (${res.status}): ${errBody.slice(0, 200) || res.statusText}`
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('AI endpoint returned an empty response.');
  }
  return text;
}

export async function generateAiPlan(
  data: AppData,
  dataDir: string,
  prompt: string,
  context?: AiPromptContext
): Promise<AiPlanResult> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error('Prompt is empty.');
  }
  const todayStr = getTodayString();
  const apiKey = loadAiApiKey(dataDir);
  const systemPrompt = buildSystemPrompt(data, todayStr, context);
  const rawText = await callModelText(
    data.settings.ai,
    apiKey,
    systemPrompt,
    trimmed,
    context?.recentMessages ?? []
  );
  return sanitizeAiPlan(rawText, data, todayStr);
}

export async function testAiConnection(
  ai: AiSettings,
  dataDir: string
): Promise<string> {
  const apiKey = loadAiApiKey(dataDir);
  const reply = await callModelText(
    ai,
    apiKey,
    'Reply with strictly this JSON: {"ok": true}',
    'ping'
  );
  return reply.slice(0, 80);
}
