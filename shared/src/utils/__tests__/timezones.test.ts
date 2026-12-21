import { describe, expect, it } from 'vitest';
import {
  computeCalendarStreak,
  isValidIanaTimeZone,
  shiftIsoCalendarDate,
  splitDurationAcrossLocalMidnight,
  toLocalIsoDate
} from '../timezones.js';

describe('TC-AH-P6-03 IANA Timezone, DST (23h/25h), Leap Day & Midnight Split Math', () => {
  it('handles spring-forward 23h DST and fall-back 25h DST days without breaking streaks (EC-041)', () => {
    expect(isValidIanaTimeZone('America/New_York')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Calcutta')).toBe(true);
    expect(isValidIanaTimeZone('Not/A_Zone')).toBe(false);

    // 2026-03-08 is a 23-hour spring-forward DST day in America/New_York
    const springDates = [
      toLocalIsoDate(new Date('2026-03-07T18:00:00Z'), 'America/New_York'), // 2026-03-07
      toLocalIsoDate(new Date('2026-03-08T18:00:00Z'), 'America/New_York'), // 2026-03-08 (23h day)
      toLocalIsoDate(new Date('2026-03-09T18:00:00Z'), 'America/New_York') // 2026-03-09
    ];
    expect(springDates).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
    expect(computeCalendarStreak(springDates, '2026-03-09')).toEqual({
      currentStreak: 3,
      longestStreak: 3
    });

    // 2026-11-01 is a 25-hour fall-back DST day in America/New_York
    const fallDates = [
      toLocalIsoDate(new Date('2026-10-31T18:00:00Z'), 'America/New_York'),
      toLocalIsoDate(new Date('2026-11-01T18:00:00Z'), 'America/New_York'), // 25h day
      toLocalIsoDate(new Date('2026-11-02T18:00:00Z'), 'America/New_York')
    ];
    expect(fallDates).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
    expect(computeCalendarStreak(fallDates, '2026-11-02')).toEqual({
      currentStreak: 3,
      longestStreak: 3
    });

    // Leap day Feb 29 continuity (EC-145)
    expect(shiftIsoCalendarDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftIsoCalendarDate('2024-02-29', 1)).toBe('2024-03-01');
    expect(computeCalendarStreak(['2024-02-28', '2024-02-29', '2024-03-01'], '2024-03-01')).toEqual(
      { currentStreak: 3, longestStreak: 3 }
    );

    // Missed day resets currentStreak while preserving longestStreak
    expect(
      computeCalendarStreak(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-06'], '2026-05-06')
    ).toEqual({ currentStreak: 1, longestStreak: 3 });
  });

  it('splits coding heartbeats cleanly across local midnight boundaries (EC-142)', () => {
    // 2026-06-15T18:30:20Z == 2026-06-16 00:00:20 in Asia/Kolkata (+05:30)
    const endInstant = new Date('2026-06-15T18:30:20Z');
    const splits = splitDurationAcrossLocalMidnight(endInstant, 60, 'Asia/Kolkata');
    expect(splits).toEqual([
      { localDate: '2026-06-15', seconds: 40 },
      { localDate: '2026-06-16', seconds: 20 }
    ]);

    // Same-day heartbeat stays in one bucket
    const midday = new Date('2026-06-15T10:00:00Z');
    expect(splitDurationAcrossLocalMidnight(midday, 30, 'UTC')).toEqual([
      { localDate: '2026-06-15', seconds: 30 }
    ]);
  });
});
