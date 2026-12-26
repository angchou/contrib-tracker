import { describe, expect, it } from 'vitest';
import { parseIcsContent } from '../src/shared/icsParser';
import type { DayTask } from '../src/shared/types';

describe('parseIcsContent', () => {
  it('parses all-day and multi-day events with exclusive DTEND', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:holiday-1',
      'DTSTART;VALUE=DATE:20261225',
      'DTEND;VALUE=DATE:20261228',
      'SUMMARY:Winter Holiday',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const events = parseIcsContent(ics, { todayStr: '2026-12-20' });
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.date)).toEqual([
      '2026-12-25',
      '2026-12-26',
      '2026-12-27'
    ]);
    expect(events.every((e) => e.allDay && e.title === 'Winter Holiday')).toBe(
      true
    );
  });

  it('handles folded lines, unescaped Vietnamese text, location, and TZID timed events', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:meet-1',
      'DTSTART;TZID=Asia/Ho_Chi_Minh:20261226T093000',
      'DTEND;TZID=Asia/Ho_Chi_Minh:20261226T110000',
      'SUMMARY:Họp dự án\\, sprint mới',
      'LOCATION:Phòng 302',
      'DESCRIPTION:Chuẩn bị báo cáo\\nXem lại roadmap; chốt ',
      ' deadline tuần sau',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:cancelled-1',
      'STATUS:CANCELLED',
      'DTSTART;VALUE=DATE:20261226',
      'SUMMARY:Should skip',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const events = parseIcsContent(ics, { todayStr: '2026-12-25' });
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('Họp dự án, sprint mới');
    expect(events[0].date).toBe('2026-12-26');
    expect(events[0].startTime).toBe('09:30');
    expect(events[0].endTime).toBe('11:00');
    expect(events[0].note).toContain('Phòng 302');
    expect(events[0].note).toContain('Chuẩn bị báo cáo\nXem lại roadmap; chốt deadline tuần sau');
  });

  it('converts UTC Z timestamps to local date and time', () => {
    const utcStart = new Date(Date.UTC(2026, 11, 26, 10, 0, 0));
    const expectedDate = `${utcStart.getFullYear()}-${String(utcStart.getMonth() + 1).padStart(2, '0')}-${String(utcStart.getDate()).padStart(2, '0')}`;
    const expectedTime = `${String(utcStart.getHours()).padStart(2, '0')}:${String(utcStart.getMinutes()).padStart(2, '0')}`;

    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:utc-1',
      'DTSTART:20261226T100000Z',
      'DTEND:20261226T110000Z',
      'SUMMARY:UTC Sync',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\n');

    const events = parseIcsContent(ics, { todayStr: '2026-12-25' });
    expect(events).toHaveLength(1);
    expect(events[0].date).toBe(expectedDate);
    expect(events[0].startTime).toBe(expectedTime);
  });

  it('expands DAILY, WEEKLY BYDAY, and detects duplicates safely without infinite loops', () => {
    const existing: DayTask[] = [
      {
        id: 't1',
        date: '2026-12-28',
        title: 'Gym',
        allDay: false,
        startTime: '18:00',
        endTime: '19:30',
        completed: false,
        palette: 'sky',
        createdAt: '',
        updatedAt: ''
      }
    ];

    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:gym-rec',
      'DTSTART;TZID=Asia/Ho_Chi_Minh:20261228T180000', // Mon
      'DTEND;TZID=Asia/Ho_Chi_Minh:20261228T193000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL=20270108',
      'SUMMARY:Gym',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:daily-inf',
      'DTSTART;VALUE=DATE:20261225',
      'RRULE:FREQ=DAILY',
      'SUMMARY:Infinite Habit',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\n');

    const events = parseIcsContent(ics, {
      todayStr: '2026-12-25',
      horizonDays: 14,
      existingDayTasks: existing
    });

    const gymEvents = events.filter((e) => e.title === 'Gym');
    expect(gymEvents.map((e) => e.date)).toEqual([
      '2026-12-28',
      '2026-12-30',
      '2027-01-01',
      '2027-01-04',
      '2027-01-06',
      '2027-01-08'
    ]);
    expect(gymEvents[0].isDuplicate).toBe(true);
    expect(gymEvents[1].isDuplicate).toBe(false);

    const dailyEvents = events.filter((e) => e.title === 'Infinite Habit');
    expect(dailyEvents).toHaveLength(15); // 2026-12-25 .. 2027-01-08 inclusive
  });
});
