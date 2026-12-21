/**
 * Pure IANA timezone & DST-safe calendar helpers (EC-040, EC-041, EC-142, EC-145 / TC-AH-P6-03).
 * Never assumes every local day is 86,400,000 ms (handles 23h spring-forward,
 * 25h fall-back DST transitions, and leap day Feb 29 accurately).
 */

export function isValidIanaTimeZone(tz: string): boolean {
  if (!tz || tz.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeIanaTimeZone(tz: string | undefined): string {
  if (tz && isValidIanaTimeZone(tz)) return tz;
  return 'UTC';
}

/**
 * Formats an instant `Date` as `YYYY-MM-DD` in the specified IANA timezone.
 */
export function toLocalIsoDate(date: Date, timeZone: string): string {
  const safeTz = normalizeIanaTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns local wall-clock seconds elapsed since local midnight (`0..86399`) for `date` in `timeZone`.
 */
export function secondsSinceLocalMidnight(date: Date, timeZone: string): number {
  const safeTz = normalizeIanaTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const second = Number(parts.find((p) => p.type === 'second')?.value ?? '0');
  return hour * 3600 + minute * 60 + second;
}

/**
 * Adds/subtracts whole calendar days to a `YYYY-MM-DD` string using UTC calendar math
 * (immune to DST 23h/25h jumps and accurately handles leap days like 2024-02-29).
 */
export function shiftIsoCalendarDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Splits an activity interval `[endDate - durationSec, endDate]` across local midnight
 * boundaries in the user's IANA timezone (EC-142).
 */
export function splitDurationAcrossLocalMidnight(
  endDate: Date,
  durationSec: number,
  timeZone: string
): Array<{ localDate: string; seconds: number }> {
  const clamped = Math.max(0, Math.floor(durationSec));
  if (clamped === 0) return [];

  const safeTz = normalizeIanaTimeZone(timeZone);
  const startDate = new Date(endDate.getTime() - clamped * 1000);
  const startDay = toLocalIsoDate(startDate, safeTz);
  const endDay = toLocalIsoDate(endDate, safeTz);

  if (startDay === endDay) {
    return [{ localDate: endDay, seconds: clamped }];
  }

  // Crossed local midnight: assign seconds elapsed in endDay to endDay, remainder to startDay
  const secInEndDay = Math.min(clamped, Math.max(1, secondsSinceLocalMidnight(endDate, safeTz)));
  const secInStartDay = clamped - secInEndDay;

  const buckets: Array<{ localDate: string; seconds: number }> = [];
  if (secInStartDay > 0) {
    buckets.push({ localDate: startDay, seconds: secInStartDay });
  }
  if (secInEndDay > 0) {
    buckets.push({ localDate: endDay, seconds: secInEndDay });
  }
  return buckets;
}

/**
 * Computes current & longest calendar-day streak purely over `YYYY-MM-DD` local dates
 * (EC-041, EC-145 / TC-AH-P6-03). Streak resets strictly on a missed local calendar day.
 */
export function computeCalendarStreak(
  activeLocalDates: readonly string[],
  todayLocalDate: string
): { currentStreak: number; longestStreak: number } {
  const uniqueSorted = [...new Set(activeLocalDates)].sort();
  if (uniqueSorted.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const prev = uniqueSorted[i - 1]!;
    const curr = uniqueSorted[i]!;
    if (shiftIsoCalendarDate(prev, 1) === curr) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const daySet = new Set(uniqueSorted);
  let cursor = todayLocalDate;
  if (!daySet.has(cursor)) {
    const yesterday = shiftIsoCalendarDate(todayLocalDate, -1);
    if (!daySet.has(yesterday)) {
      return { currentStreak: 0, longestStreak };
    }
    cursor = yesterday;
  }

  let currentStreak = 0;
  while (daySet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftIsoCalendarDate(cursor, -1);
  }

  return { currentStreak, longestStreak };
}
