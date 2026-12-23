import type { Language } from "../../shared/i18n.js";
import { addWeeks, format, parseISO } from "date-fns";

export function currentWeek(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  const date = new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const year = date.getUTCFullYear();
  const week = Math.ceil(((date.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function dateFormats(language: Language) {
  const locale = language === "nl" ? "nl-NL" : "en-GB";
  return {
    day: new Intl.DateTimeFormat(locale, {
      timeZone: "Europe/Amsterdam", weekday: "long", day: "numeric", month: "long",
    }),
    time: new Intl.DateTimeFormat(locale, {
      timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit",
    }),
  };
}

export function weekStart(week: string): Date {
  return parseISO(week);
}

export function weekForDate(date: Date): string {
  return format(date, "RRRR-'W'II");
}

export function adjacentWeek(week: string, direction: -1 | 1): string | null {
  const result = weekForDate(addWeeks(weekStart(week), direction));
  return /^\d{4}-W\d{2}$/.test(result) && result >= "1970-W01" ? result : null;
}
