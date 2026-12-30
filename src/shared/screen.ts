import type { ScreenSchedule } from "./types.js";

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Amsterdam", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function defaultScreenSchedule(): ScreenSchedule {
  return {
    enabled: false,
    days: Array.from({ length: 7 }, (_, index) => ({
      enabled: index < 5,
      start: "07:30",
      end: "15:00",
    })),
  };
}

export function screenMode(schedule: ScreenSchedule | undefined, now = new Date()): "legacy" | "school" | "outside" {
  if (!schedule?.enabled) return "legacy";
  const parts = clock.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  const index = weekdays.indexOf(part("weekday") ?? "");
  const day = schedule.days[index];
  const time = `${part("hour")}:${part("minute")}`;
  return day?.enabled && time >= day.start && time < day.end ? "school" : "outside";
}
