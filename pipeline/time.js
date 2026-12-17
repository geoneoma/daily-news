/**
 * Europe/Istanbul timezone helpers (UTC+3, no DST).
 */

const ISTANBUL_TZ = 'Europe/Istanbul';

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const PARTS_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISTANBUL_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

const TR_DISPLAY_FORMATTER = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL_TZ,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
});

/**
 * Returns Istanbul local date parts for the given Date (or ISO string).
 * @param {Date|string} [input]
 * @returns {{ dateStr: string, weekday: number, hour: number, minute: number, second: number, formattedTr: string }}
 */
export function getIstanbulDateParts(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date input: ${input}`);
  }
  const parts = PARTS_FORMATTER.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    weekday: WEEKDAY_MAP[map.weekday] ?? 0,
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
    formattedTr: TR_DISPLAY_FORMATTER.format(date),
  };
}

/**
 * Formats YYYY-MM-DD in Istanbul as a Turkish human-readable date label.
 * @param {string} dateStr
 * @returns {string}
 */
export function formatIstanbulDateTr(dateStr) {
  const date = new Date(`${dateStr}T12:00:00+03:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return TR_DISPLAY_FORMATTER.format(date);
}

/**
 * Parses KAP publishDate strings like "03.12.2026 17:59:45" (Europe/Istanbul, +03:00)
 * into an ISO-8601 UTC string.
 * @param {string} raw
 * @returns {string|null}
 */
export function parseKapDateToIso(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(
    /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (!match) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const [, dd, mm, yyyy, hh = '09', min = '00', ss = '00'] = match;
  const isoWithOffset = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+03:00`;
  const parsed = new Date(isoWithOffset);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Returns whole-day difference (dateStrB - dateStrA) between two YYYY-MM-DD strings.
 * @param {string} dateStrA
 * @param {string} dateStrB
 * @returns {number}
 */
export function daysBetweenIstanbul(dateStrA, dateStrB) {
  const msA = Date.parse(`${dateStrA}T00:00:00+03:00`);
  const msB = Date.parse(`${dateStrB}T00:00:00+03:00`);
  return Math.round((msB - msA) / 86_400_000);
}

/**
 * Computes the inclusive oldest YYYY-MM-DD date string to retain in the 30-day archive.
 * @param {number} [retentionDays]
 * @param {Date} [now]
 * @returns {string}
 */
export function cutoffDateStr(retentionDays = 30, now = new Date()) {
  const todayStr = getIstanbulDateParts(now).dateStr;
  const baseMs = Date.parse(`${todayStr}T12:00:00+03:00`);
  const cutoff = new Date(baseMs - (retentionDays - 1) * 86_400_000);
  return getIstanbulDateParts(cutoff).dateStr;
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays in Istanbul time.
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function shiftIstanbulDateStr(dateStr, deltaDays) {
  const baseMs = Date.parse(`${dateStr}T12:00:00+03:00`);
  return getIstanbulDateParts(new Date(baseMs + deltaDays * 86_400_000)).dateStr;
}
