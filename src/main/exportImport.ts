import fs from 'fs';
import path from 'path';
import { dialog, nativeImage } from 'electron';
import type { BrowserWindow } from 'electron';
import { getTodayString } from '../shared/aggregations';
import { parseIcsContent } from '../shared/icsParser';
import type { ActionResult, AppData, IcsImportPayload } from '../shared/types';
import type { LocalJsonStore } from './store';

function escapeCsv(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportJsonDialog(
  win: BrowserWindow | null,
  store: LocalJsonStore
): Promise<ActionResult<string>> {
  const data = store.getData();
  const isVi = data.settings.language === 'vi';
  const res = await dialog.showSaveDialog(win ?? undefined!, {
    title: isVi ? 'Xuất dữ liệu sao lưu JSON' : 'Export JSON Backup',
    defaultPath: `contrib-tracker-backup-${getTodayString()}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePath) {
    return { ok: false, canceled: true };
  }
  try {
    fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { ok: true, data: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function importJsonDialog(
  win: BrowserWindow | null,
  store: LocalJsonStore,
  mode: 'merge' | 'replace'
): Promise<ActionResult<AppData>> {
  const isVi = store.getData().settings.language === 'vi';
  const res = await dialog.showOpenDialog(win ?? undefined!, {
    title: isVi ? 'Nhập dữ liệu JSON' : 'Import JSON Backup',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (res.canceled || res.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }
  try {
    const content = fs.readFileSync(res.filePaths[0], 'utf-8');
    const parsed = JSON.parse(content);
    const imported = store.importData(parsed, mode);
    if (!imported.ok || !imported.data) {
      return { ok: false, error: imported.error };
    }
    return { ok: true, data: imported.data };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function exportCsvDialog(
  win: BrowserWindow | null,
  store: LocalJsonStore,
  trackerId: string | 'all'
): Promise<ActionResult<string>> {
  const data = store.getData();
  const isVi = data.settings.language === 'vi';
  const trackerMap = new Map(data.trackers.map((t) => [t.id, t]));
  const selectedName =
    trackerId === 'all'
      ? 'all-trackers'
      : (trackerMap.get(trackerId)?.name ?? 'tracker').replace(/[^a-zA-Z0-9_-]+/g, '-');

  const res = await dialog.showSaveDialog(win ?? undefined!, {
    title: isVi ? 'Xuất lịch sử CSV' : 'Export Contributions CSV',
    defaultPath: `contrib-${selectedName}-${getTodayString()}.csv`,
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (res.canceled || !res.filePath) {
    return { ok: false, canceled: true };
  }

  try {
    const rows = Object.values(data.entries)
      .filter((e) => trackerId === 'all' || e.trackerId === trackerId)
      .sort((a, b) => a.date.localeCompare(b.date));

    const header = ['tracker', 'mode', 'date', 'value', 'unit', 'note'].join(',');
    const lines = rows.map((entry) => {
      const tr = trackerMap.get(entry.trackerId);
      return [
        escapeCsv(tr?.name ?? entry.trackerId),
        escapeCsv(tr?.mode ?? 'count'),
        escapeCsv(entry.date),
        escapeCsv(entry.value),
        escapeCsv(tr?.mode === 'boolean' ? 'yes/no' : tr?.unit ?? ''),
        escapeCsv(entry.note ?? '')
      ].join(',');
    });

    // UTF-8 BOM so Excel on Windows renders Vietnamese diacritics properly
    const csvContent = '\uFEFF' + [header, ...lines].join('\r\n');
    fs.writeFileSync(res.filePath, csvContent, 'utf-8');
    return { ok: true, data: res.filePath };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pickAvatarImageDialog(
  win: BrowserWindow | null,
  isVi: boolean
): Promise<ActionResult<string>> {
  const res = await dialog.showOpenDialog(win ?? undefined!, {
    title: isVi ? 'Chọn ảnh đại diện' : 'Choose Profile Avatar',
    properties: ['openFile'],
    filters: [
      {
        name: 'Images',
        extensions: ['png', 'jpg', 'jpeg', 'webp']
      }
    ]
  });

  if (res.canceled || res.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }

  try {
    const filePath = res.filePaths[0];
    const ext = path.extname(filePath).toLowerCase();
    const img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) {
      return { ok: false, error: 'Could not read image file' };
    }
    const size = img.getSize();
    const side = Math.min(size.width, size.height);
    const cropped = img.crop({
      x: Math.floor((size.width - side) / 2),
      y: Math.floor((size.height - side) / 2),
      width: side,
      height: side
    });
    const resized = cropped.resize({ width: 192, height: 192, quality: 'good' });
    const dataUrl =
      ext === '.jpg' || ext === '.jpeg'
        ? `data:image/jpeg;base64,${resized.toJPEG(85).toString('base64')}`
        : `data:image/png;base64,${resized.toPNG().toString('base64')}`;
    return { ok: true, data: dataUrl };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pickAndParseIcsDialog(
  win: BrowserWindow | null,
  store: LocalJsonStore
): Promise<ActionResult<IcsImportPayload>> {
  const data = store.getData();
  const isVi = data.settings.language === 'vi';
  const res = await dialog.showOpenDialog(win ?? undefined!, {
    title: isVi ? 'Nhập file Google Calendar (.ics)' : 'Import Google Calendar (.ics)',
    properties: ['openFile'],
    filters: [{ name: 'iCalendar (.ics)', extensions: ['ics'] }]
  });

  if (res.canceled || res.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }

  try {
    const filePath = res.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    if (!content.includes('BEGIN:VCALENDAR') && !content.includes('BEGIN:VEVENT')) {
      return {
        ok: false,
        error: isVi
          ? 'File không đúng định dạng Google Calendar (.ics)'
          : 'File is not a valid iCalendar (.ics) file'
      };
    }
    const events = parseIcsContent(content, {
      todayStr: getTodayString(),
      existingDayTasks: data.dayTasks ?? []
    });
    return {
      ok: true,
      data: {
        fileName: path.basename(filePath),
        events,
        totalFound: events.length
      }
    };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
