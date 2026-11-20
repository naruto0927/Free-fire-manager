import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import isBetween from 'dayjs/plugin/isBetween';
import type { DateRangePreset } from '@/types/database';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isBetween);

export const IST_TIMEZONE = 'Asia/Kolkata';

export function nowIST() {
  return dayjs().tz(IST_TIMEZONE);
}

export function toIST(dateInput: string | Date) {
  return dayjs(dateInput).tz(IST_TIMEZONE);
}

export function formatISTDate(dateInput: string | Date, fmt = 'DD MMM YYYY'): string {
  return toIST(dateInput).format(fmt);
}

export function formatISTDateTime(dateInput: string | Date): string {
  return toIST(dateInput).format('DD MMM YYYY, hh:mm A');
}

export function formatISTTime(dateInput: string | Date): string {
  return toIST(dateInput).format('hh:mm A');
}

/**
 * Converts an ISO timestamp to an HTML `<input type="datetime-local">` value in IST.
 */
export function toISTDatetimeLocalValue(dateInput: string | Date = new Date()): string {
  return toIST(dateInput).format('YYYY-MM-DDTHH:mm');
}

/**
 * Parses an HTML `<input type="datetime-local">` string (assumed to be in IST)
 * into a full ISO-8601 string with +05:30 offset.
 */
export function fromISTDatetimeLocalValue(localValue: string): string {
  return dayjs.tz(localValue, 'YYYY-MM-DDTHH:mm', IST_TIMEZONE).toISOString();
}

/**
 * Checks whether a timestamp falls within the daily operating window in Asia/Kolkata.
 * Default window: 12:00 PM (hour 12) to 11:59:59 PM (hour < 24).
 */
export function isWithinOperatingWindow(
  dateInput: string | Date,
  startHour = 12,
  endHour = 24
): boolean {
  const ist = toIST(dateInput);
  const hour = ist.hour();
  return hour >= startHour && hour < endHour;
}

/**
 * Returns the YYYY-MM-DD calendar day key in Asia/Kolkata.
 */
export function getISTDayKey(dateInput: string | Date): string {
  return toIST(dateInput).format('YYYY-MM-DD');
}

/**
 * Returns ISO start & end bounds for a given DateRangePreset in IST.
 */
export function getDateRangeBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): { startISO: string; endISO: string; label: string } {
  const now = nowIST();

  switch (preset) {
    case 'today':
      return {
        startISO: now.startOf('day').toISOString(),
        endISO: now.endOf('day').toISOString(),
        label: 'Today',
      };
    case 'yesterday': {
      const y = now.subtract(1, 'day');
      return {
        startISO: y.startOf('day').toISOString(),
        endISO: y.endOf('day').toISOString(),
        label: 'Yesterday',
      };
    }
    case 'last_7_days':
      return {
        startISO: now.subtract(6, 'day').startOf('day').toISOString(),
        endISO: now.endOf('day').toISOString(),
        label: 'Last 7 Days',
      };
    case 'last_30_days':
      return {
        startISO: now.subtract(29, 'day').startOf('day').toISOString(),
        endISO: now.endOf('day').toISOString(),
        label: 'Last 30 Days',
      };
    case 'this_month':
      return {
        startISO: now.startOf('month').toISOString(),
        endISO: now.endOf('month').toISOString(),
        label: 'This Month',
      };
    case 'previous_month': {
      const prev = now.subtract(1, 'month');
      return {
        startISO: prev.startOf('month').toISOString(),
        endISO: prev.endOf('month').toISOString(),
        label: 'Previous Month',
      };
    }
    case 'custom': {
      const s = customStart
        ? dayjs.tz(customStart, 'YYYY-MM-DD', IST_TIMEZONE).startOf('day')
        : now.subtract(29, 'day').startOf('day');
      const e = customEnd
        ? dayjs.tz(customEnd, 'YYYY-MM-DD', IST_TIMEZONE).endOf('day')
        : now.endOf('day');
      return {
        startISO: s.toISOString(),
        endISO: e.toISOString(),
        label: `${s.format('DD MMM')} – ${e.format('DD MMM YYYY')}`,
      };
    }
  }
}

export function formatWindowLabel(startHour: number, endHour: number): string {
  const fmt = (h: number) => {
    if (h === 0 || h === 24) return '12:00 AM';
    if (h === 12) return '12:00 PM';
    return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
  };
  return `${fmt(startHour)} – ${fmt(endHour)} IST`;
}
